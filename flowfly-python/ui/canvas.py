"""Zoomable drawing surface and gesture transactions."""

import xml.etree.ElementTree as ET
from math import atan2, ceil, degrees, floor

from PyQt6.QtCore import QPointF as P
from PyQt6.QtCore import QRectF as R
from PyQt6.QtCore import Qt, pyqtSignal
from PyQt6.QtGui import QColor, QPainter, QPainterPathStroker, QPen
from PyQt6.QtWidgets import QLineEdit, QWidget

from logic.model import num, put

from .render import box, draw, edge_origin, extent, label_rect, paper, rotate, route
from .shapes import ink, kind

B = Qt.MouseButton
K = Qt.Key
M = Qt.KeyboardModifier
BLUE = "#43a9ff"


class Canvas(QWidget):
    """The canvas keeps transient selection and drag state out of the file."""

    changed = pyqtSignal()
    view_changed = pyqtSignal()
    dropped = pyqtSignal(str, object)
    message = pyqtSignal(str)

    def __init__(self, doc):
        super().__init__()
        self.doc = doc
        self.dark = True
        self.scale = 1.0
        self.origin = P(0, 16)
        self.mode = "Select"
        self.gesture = ""
        self.start = P()
        self.at = P()
        self.space = False
        self.grid = True
        self.defaults = {}
        self.page_view = self.tooltips = self.arrows = True
        self.points = False
        self.snap = True
        self.guides = True
        self.guide = []
        self.edit_id = None
        self.editor = QLineEdit(self)
        self.editor.setObjectName("inline")
        self.editor.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.editor.hide()
        self.editor.editingFinished.connect(self.finish)
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self.setMouseTracking(True)
        self.setAcceptDrops(True)
        self.setMinimumSize(240, 210)

    @property
    def step(self):
        return max(2, min(200, num(self.doc.graph.get("gridSize"), 10)))

    def world(self, p):
        return (p - self.origin) / self.scale

    def center(self):
        return self.world(P(self.rect().center()))

    def view(self, p):
        return self.origin + p * self.scale

    def fit(self):
        self.finish()
        bounds = extent(self.doc)
        sheet = paper(self.doc)
        self.scale = max(
            0.01,
            min(
                1.0,
                (self.width() - 70) / max(1, bounds.width()),
                (self.height() - 70) / max(1, bounds.height()),
            ),
        )
        self.origin = P(self.width() / 2, self.height() / 2) - bounds.center() * self.scale
        if sheet.contains(bounds) and sheet.width() * self.scale <= self.width() - 18:
            self.origin.setX((self.width() - sheet.width() * self.scale) / 2)
        if sheet.contains(bounds) and bounds.bottom() * self.scale < self.height() - 40:
            self.origin.setY(18)
        self.update()
        self.changed.emit()

    def zoom(self, factor, point=None):
        self.finish()
        point = point or P(self.rect().center())
        old = self.world(point)
        self.scale = max(0.01, min(8.0, self.scale * factor))
        self.origin = point - old * self.scale
        self.update()
        self.changed.emit()

    def snap_point(self, p):
        if not self.snap:
            return p
        return P(round(p.x() / self.step) * self.step, round(p.y() / self.step) * self.step)

    def change(self, op):
        try:
            self.doc.change(op)
        except Exception as err:
            self.message.emit(str(err))
        self.update()
        self.changed.emit()

    def vertex_at(self, p, deep=False):
        for c in reversed(self.doc.objects()):
            if c.edge or kind(c.s) == "group":
                continue
            r = box(self.doc, c)
            local = rotate(p, r, -num(c.s.get("rotation")))
            if r.adjusted(-2, -2, 2, 2).contains(local) or (
                c.label and label_rect(self.doc, c).contains(local)
            ):
                if not deep:
                    for parent in self.doc.ancestors(c):
                        if kind(parent.s) == "group":
                            c = parent
                return c

    def hit(self, p, deep=False):
        c = self.vertex_at(p, deep)
        if c and kind(c.s) != "swimlane":
            return c
        stroke = QPainterPathStroker()
        stroke.setWidth(11 / self.scale)
        for edge in reversed(self.doc.objects()):
            if edge.edge and (
                stroke.createStroke(route(self.doc, edge)[0]).contains(p)
                or (edge.label and label_rect(self.doc, edge).contains(p))
            ):
                return edge
        return c

    def waypoint(self, c, pos=None):
        """Insert a bend on the nearest segment, or clear all manual bends."""
        if not c.edge or self.doc.locked(c):
            return

        def apply():
            geo = c.geo()
            points = geo.find("Array[@as='points']")
            if pos is None:
                if points is not None:
                    geo.remove(points)
                return
            if points is None:
                points = ET.SubElement(geo, "Array", {"as": "points"})
            pts = route(self.doc, c)[1]

            def distance(i):
                delta = pts[i + 1] - pts[i]
                t = P.dotProduct(pos - pts[i], delta) / max(0.001, P.dotProduct(delta, delta))
                v = pos - pts[i] - delta * min(1, max(0, t))
                return P.dotProduct(v, v)

            index = min(range(len(pts) - 1), key=distance)
            local = self.snap_point(pos) - edge_origin(self.doc, c)
            point = ET.Element("mxPoint")
            put(point, x=local.x(), y=local.y())
            points.insert(index, point)

        self.change(apply)

    def handles(self):
        sel = self.doc.selected()
        if len(sel) != 1:
            return {}
        c = sel[0]
        if c.edge:
            pts = route(self.doc, c)[1]
            result = {"source": pts[0], "target": pts[-1]}
            if c.g is not None:
                base = edge_origin(self.doc, c)
                for i, pt in enumerate(c.g.findall("Array[@as='points']/mxPoint")):
                    result[f"bend{i}"] = base + P(num(pt.get("x")), num(pt.get("y")))
            return result
        r = box(self.doc, c)
        result = {
            "nw": r.topLeft(),
            "ne": r.topRight(),
            "sw": r.bottomLeft(),
            "se": r.bottomRight(),
            "rotate": P(r.center().x(), r.top() - 22 / self.scale),
            "link": P(r.right() + 18 / self.scale, r.center().y()),
        }
        if not self.arrows:
            result.pop("link")
        if self.points:
            for i, (x, y) in enumerate([(0, 0.5), (1, 0.5), (0.5, 0), (0.5, 1)]):
                result[f"port{i}"] = rotate(
                    P(r.x() + r.width() * x, r.y() + r.height() * y), r, num(c.s.get("rotation"))
                )
        return result

    def paintEvent(self, event):
        q = QPainter(self)
        try:
            q.fillRect(self.rect(), QColor("#202328" if self.dark else "#e4e8ee"))
            q.translate(self.origin)
            q.scale(self.scale, self.scale)
            sheet = paper(self.doc)
            if not self.page_view:
                sheet = R(self.world(P()), self.world(P(self.width(), self.height())))
            q.fillRect(sheet.translated(2, 3), QColor(0, 0, 0, 50))
            q.fillRect(sheet, ink(self.doc.graph.get("background"), "#14171b" if self.dark else "white"))
            if self.grid:
                step = self.step
                while step * self.scale < 5:
                    step *= 2
                clipped = R(self.world(P()), self.world(P(self.width(), self.height()))).intersected(sheet)
                for axis in (0, 1):
                    lo, hi = (
                        (clipped.left(), clipped.right())
                        if axis == 0
                        else (clipped.top(), clipped.bottom())
                    )
                    for i in range(floor(lo / step) + 1, ceil(hi / step)):
                        pos = i * step
                        q.setPen(
                            QPen(
                                QColor(180, 196, 220, 12 if i % 4 else 28)
                                if self.dark
                                else QColor(70, 80, 100, 15 if i % 4 else 32),
                                0,
                            )
                        )
                        if axis:
                            q.drawLine(P(clipped.left(), pos), P(clipped.right(), pos))
                        else:
                            q.drawLine(P(pos, clipped.top()), P(pos, clipped.bottom()))
            draw(q, self.doc, self.dark)
            q.setBrush(Qt.BrushStyle.NoBrush)
            q.setPen(QPen(QColor(BLUE), 1 / self.scale, Qt.PenStyle.DashLine))
            for c in self.doc.selected(True):
                if c.edge:
                    q.drawPath(route(self.doc, c)[0])
                else:
                    q.drawRect(box(self.doc, c).adjusted(-2, -2, 2, 2))
            for pt in self.guide:
                q.drawLine(*pt)
            if self.gesture == "marquee":
                q.setBrush(QColor(60, 150, 250, 32))
                q.drawRect(R(self.start, self.at).normalized())
            if self.gesture in ("link", "source", "target", "connect"):
                q.drawLine(self.start, self.at)
            q.setPen(QPen(QColor("white"), 1 / self.scale))
            for name, pos in self.handles().items():
                size = (6 if name == "link" else 4) / self.scale
                q.setBrush(QColor("#16af94" if name == "link" else BLUE))
                if name in ("link", "rotate"):
                    q.drawEllipse(pos, size, size)
                else:
                    q.drawRect(R(pos.x() - size, pos.y() - size, 2 * size, 2 * size))
        finally:
            q.end()

    def begin_label(self, c=None, text=None):
        self.finish()
        if c is None:
            c = next(iter(self.doc.selected()), None)
        if not c or self.doc.locked(c):
            return
        self.edit_id = c.id
        self.doc.sel = [c.id]
        rect = label_rect(self.doc, c)
        center = self.view(rect.center())
        width = int(min(self.width(), max(145, rect.width() * self.scale + 10)))
        self.editor.setGeometry(
            max(0, min(self.width() - width, round(center.x() - width / 2))),
            round(center.y() - 17),
            width,
            34,
        )
        self.editor.setText(c.label if text is None else text)
        self.editor.show()
        self.editor.setFocus()
        if text is None:
            self.editor.selectAll()
        self.update()

    def finish(self):
        if not self.edit_id:
            return
        c = self.doc.cells.get(self.edit_id)
        text = self.editor.text()
        self.edit_id = None
        self.editor.hide()
        if c and text != c.label:
            self.change(lambda: self.rename(c, text))
        self.setFocus()

    def rename(self, c, text):
        c.rename(text)
        if c.vertex and c.s.get("autosize") == "1":
            from PyQt6.QtGui import QFontMetricsF

            from .render import font

            metrics = QFontMetricsF(font(c.s))
            lines = text.splitlines() or [""]
            self.doc.resize(
                c, max(metrics.horizontalAdvance(t) for t in lines) + 24, len(lines) * metrics.height() + 18
            )

    def mouseDoubleClickEvent(self, e):
        if e.button() != B.LeftButton:
            return
        pos = self.world(e.position())
        c = self.hit(pos, True)
        if c is None:
            self.change(
                lambda: self.doc.add(
                    pos.x() - 55, pos.y() - 15, 110, 30, "text;fillColor=none;strokeColor=none;", "Text"
                )
            )
            if not self.doc.selected():
                return
            c = self.doc.selected()[0]
        self.gesture = ""
        self.begin_label(c)

    def mousePressEvent(self, e):
        self.finish()
        self.setFocus()
        p = self.world(e.position())
        self.start = self.at = p
        if e.button() == B.MiddleButton or self.space or self.mode == "Pan":
            self.gesture = "pan"
            self.pan = e.position() - self.origin
            self.setCursor(Qt.CursorShape.ClosedHandCursor)
            return
        if e.button() != B.LeftButton:
            return
        d = self.doc
        self.before = d.snapshot()
        self.gesture = ""
        self.port = None
        if self.mode == "Connect":
            c = self.vertex_at(p)
            self.endpoint = c.id if c else self.snap_point(p)
            self.gesture = "connect"
            return
        for name, h in self.handles().items():
            if (h - p).manhattanLength() < 10 / self.scale:
                self.gesture = name
                if name.startswith("port"):
                    self.port = [(0, 0.5), (1, 0.5), (0.5, 0), (0.5, 1)][int(name[4:])]
                    self.gesture = "link"
                self.endpoint = d.sel[0]
                if name in ("source", "target"):
                    self.start = self.handles()["target" if name == "source" else "source"]
                return
        c = self.hit(p, bool(e.modifiers() & M.AltModifier))
        toggle = e.modifiers() & (M.ControlModifier | M.ShiftModifier)
        if c:
            if toggle:
                if c.id in d.sel:
                    d.sel.remove(c.id)
                else:
                    d.sel.append(c.id)
            elif c.id not in d.sel:
                d.sel = [c.id]
            if c.id in d.sel and not d.locked(c):
                self.gesture = "move"
        else:
            if not toggle:
                d.sel = []
            self.gesture = "marquee"
        self.before = d.snapshot()
        self.changed.emit()
        self.update()

    def mouseMoveEvent(self, e):
        self.at = self.world(e.position())
        g = self.gesture
        if not g:
            c = self.hit(self.at) if self.tooltips else None
            self.setToolTip(c.item.get("tooltip", c.item.get("link", "")) if c else "")
            cur = (
                Qt.CursorShape.OpenHandCursor
                if self.mode == "Pan" or self.space
                else Qt.CursorShape.CrossCursor
                if self.mode == "Connect"
                else Qt.CursorShape.ArrowCursor
            )
            for k, pt in self.handles().items():
                if (pt - self.at).manhattanLength() < 10 / self.scale:
                    cur = (
                        Qt.CursorShape.SizeFDiagCursor
                        if k in ("nw", "se")
                        else Qt.CursorShape.SizeBDiagCursor
                        if k in ("ne", "sw")
                        else Qt.CursorShape.CrossCursor
                    )
            self.setCursor(cur)
            return
        if g == "pan":
            self.origin = e.position() - self.pan
            self.view_changed.emit()
        elif g.startswith("bend"):
            edge = self.doc.cells[self.endpoint]
            point = edge.g.findall("Array[@as='points']/mxPoint")[int(g[4:])]
            pos = self.snap_point(self.at) - edge_origin(self.doc, edge)
            put(point, x=pos.x(), y=pos.y())
        elif g in ("move", "se", "ne", "nw", "sw", "rotate"):
            self.doc.restore(self.before)
            self.guide.clear()
            delta = self.at - self.start
            if (abs(delta.x()) + abs(delta.y())) * self.scale < 2:
                return
            sel = self.doc.top()
            if not sel:
                return
            c = sel[0]
            r = box(self.doc, c)
            if g == "move":
                if not e.modifiers() & M.AltModifier:
                    delta = self.snap_point(r.topLeft() + delta) - r.topLeft()
                    if self.guides and c.vertex:
                        for other in self.doc.objects():
                            if not other.vertex or other.id in self.doc.sel:
                                continue
                            dst = box(self.doc, other).center()
                            pt = r.center() + delta
                            if abs(dst.x() - pt.x()) * self.scale < 4:
                                delta.setX(dst.x() - r.center().x())
                                self.guide.append((dst, P(dst.x(), pt.y())))
                            if abs(dst.y() - pt.y()) * self.scale < 4:
                                delta.setY(dst.y() - r.center().y())
                                self.guide.append((dst, P(pt.x(), dst.y())))
                for node in sel:
                    node.shift(delta.x(), delta.y())
            elif g == "rotate":
                v = self.at - r.center()
                angle = degrees(atan2(v.y(), v.x())) + 90
                c.style(
                    rotation=round(angle, 1) if e.modifiers() & M.AltModifier else 15 * round(angle / 15)
                )
            else:
                xy = self.snap_point(self.at)
                x, y, w, h = c.rect()
                w = max(4, r.right() - xy.x() if "w" in g else xy.x() - r.left())
                h = max(4, r.bottom() - xy.y() if "n" in g else xy.y() - r.top())
                if (
                    (e.modifiers() & M.ShiftModifier or c.s.get("aspect") == "fixed")
                    and r.width() > 0
                    and r.height() > 0
                ):
                    factor = max(w / r.width(), h / r.height())
                    w, h = r.width() * factor, r.height() * factor
                put(
                    c.geo(),
                    x=x + (r.width() - w if "w" in g else 0),
                    y=y + (r.height() - h if "n" in g else 0),
                )
                self.doc.resize(c, w, h)
        self.update()

    def mouseReleaseEvent(self, e):
        g = self.gesture
        if not g:
            return
        if g.startswith("bend") or g in ("move", "se", "ne", "nw", "sw", "rotate"):
            self.mouseMoveEvent(e)
        self.gesture = ""
        self.guide.clear()
        self.unsetCursor()
        if g == "pan":
            return
        d = self.doc
        end = self.world(e.position())
        if g == "marquee":
            region = R(self.start, end).normalized()
            for c in d.objects():
                if (
                    region.contains(box(d, c))
                    and c.id not in d.sel
                    and not any(kind(a.s) == "group" for a in d.ancestors(c))
                ):
                    d.sel.append(c.id)
        elif g in ("connect", "link", "source", "target"):
            target = self.vertex_at(end)
            xy = self.snap_point(end)
            dest = target.id if target else (xy.x(), xy.y())
            start = self.endpoint
            if isinstance(start, P):
                start = (start.x(), start.y())
            if g in ("source", "target"):
                edge = d.cells[start]
                geo = edge.geo()
                old = geo.find(f"mxPoint[@as='{g}Point']")
                if old is not None:
                    geo.remove(old)
                if target:
                    edge.node.set(g, target.id)
                else:
                    xy -= edge_origin(d, edge)
                    edge.node.attrib.pop(g, None)
                    put(ET.SubElement(geo, "mxPoint", {"as": g + "Point"}), x=xy.x(), y=xy.y())
            elif start != dest:

                def connect():
                    key = d.connect(start, dest)
                    edge = d.cells[key]
                    if True in self.defaults:
                        edge.style(**self.defaults[True])
                    if self.port:
                        edge.style(exitX=self.port[0], exitY=self.port[1])

                self.change(connect)
                return
        d.commit(self.before)
        self.update()
        self.changed.emit()

    def wheelEvent(self, e):
        if e.modifiers() & M.ControlModifier:
            self.zoom(1.2 ** (e.angleDelta().y() / 120), e.position())
        else:
            v = e.angleDelta()
            self.origin += P(v.y(), 0) * 0.5 if e.modifiers() & M.ShiftModifier else P(v) * 0.5
            self.view_changed.emit()
            self.update()

    def keyPressEvent(self, e):
        key = e.key()
        d = self.doc
        if key == K.Key_Space:
            self.space = True
        elif key == K.Key_Escape:
            if self.gesture and self.gesture != "pan":
                d.restore(self.before)
            else:
                d.sel = []
            self.gesture = ""
            self.guide.clear()
            self.update()
            self.changed.emit()
        elif key in (K.Key_Enter, K.Key_Return, K.Key_F2):
            self.begin_label()
        elif key in (K.Key_Left, K.Key_Right, K.Key_Up, K.Key_Down):
            dx = {K.Key_Left: -1, K.Key_Right: 1}.get(key, 0)
            dy = {K.Key_Up: -1, K.Key_Down: 1}.get(key, 0)

            def move():
                step = self.step if e.modifiers() & M.ShiftModifier else 1
                for c in d.top():
                    _, _, w, h = c.rect()
                    if e.modifiers() & M.ControlModifier:
                        if c.vertex:
                            d.resize(c, w + dx * step, h + dy * step)
                    elif e.modifiers() & M.AltModifier and e.modifiers() & M.ShiftModifier and c.vertex:
                        d.sel = [c.id]
                        d.paste(d.copy(), (80 + w) * dx, (80 + h) * dy)
                        clone = d.sel[0]
                        d.connect(c.id, clone)
                        d.sel = [clone]
                    else:
                        c.shift(dx * step, dy * step)

            self.change(move)
        elif d.sel and e.text().isprintable() and e.text() and not e.modifiers() & M.ControlModifier:
            self.begin_label(text=e.text())
        else:
            super().keyPressEvent(e)

    def keyReleaseEvent(self, e):
        if e.key() == K.Key_Space:
            self.space = False
        else:
            super().keyReleaseEvent(e)

    def dragEnterEvent(self, e):
        if e.mimeData().hasFormat("application/x-flowfly-shape") or e.mimeData().hasUrls():
            e.acceptProposedAction()

    def dropEvent(self, e):
        data = e.mimeData()
        if data.hasUrls():
            self.dropped.emit("file", data.urls()[0].toLocalFile())
        else:
            self.dropped.emit(
                bytes(data.data("application/x-flowfly-shape")).decode(), self.world(e.position())
            )
        e.acceptProposedAction()
