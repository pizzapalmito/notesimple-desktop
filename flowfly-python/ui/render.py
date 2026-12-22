"""Shared connector routing, label layout and page painting."""

from math import hypot

from PyQt6.QtCore import QPointF as P
from PyQt6.QtCore import QRectF as R
from PyQt6.QtCore import Qt
from PyQt6.QtGui import (
    QColor,
    QFont,
    QFontMetricsF,
    QPainter,
    QPainterPath,
    QPen,
    QPolygonF,
    QTransform,
)

from logic.model import num

from .shapes import ink, kind, stroke, symbol


def rotate(p, r, angle):
    c = r.center()
    return QTransform().translate(c.x(), c.y()).rotate(angle).translate(-c.x(), -c.y()).map(p)


def box(doc, c):
    if c.edge:
        return route(doc, c)[0].boundingRect()
    parent = doc.cells.get(c.parent)
    if parent and parent.edge and c.g is not None and c.g.get("relative") == "1":
        x, y, w, h = c.rect()
        line = route(doc, parent)[0]
        pt = line.pointAtPercent(max(0, min(1, (x + 1) / 2)))
        offset = c.g.find("mxPoint[@as='offset']")
        if offset is not None:
            pt += P(num(offset.get("x")), num(offset.get("y")))
        return R(pt.x() - w / 2, pt.y() - h / 2 - y, w, h)
    return R(*doc.bounds(c))


def anchor(doc, c, toward, style, prefix, orthogonal):
    r = R(*doc.bounds(c))
    center = r.center()
    angle = num(c.s.get("rotation"))
    if prefix + "X" in style:
        x = num(style.get(prefix + "X"), 0.5)
        y = num(style.get(prefix + "Y"), 0.5)
        return rotate(P(r.x() + x * r.width(), r.y() + y * r.height()), r, angle)
    v = rotate(toward, r, -angle) - center
    if orthogonal:
        if abs(v.x()) >= abs(v.y()):
            v.setY(0)
        else:
            v.setX(0)
    w, h = max(0.1, r.width() / 2), max(0.1, r.height() / 2)
    a, b = abs(v.x()) / w, abs(v.y()) / h
    k = kind(c.s)
    factor = hypot(a, b) if "ellipse" in k else a + b if k in ("rhombus", "decision") else max(a, b)
    return rotate(center + v / max(0.00001, factor), r, angle)


def edge_origin(doc, c):
    parent = doc.cells.get(c.parent)
    return P(*doc.bounds(parent)[:2]) if parent and parent.vertex else P()


def route(doc, c):
    base = edge_origin(doc, c)

    def point(e):
        return base + P(num(e.get("x")), num(e.get("y")))

    g = c.g
    middle = [point(e) for e in g.findall("Array/mxPoint")] if g is not None else []
    nodes = [doc.cells.get(c.node.get(k)) for k in ("source", "target")]
    ends = []
    for key, node in zip(("source", "target"), nodes):
        pt = g.find(f"mxPoint[@as='{key}Point']") if g is not None else None
        ends.append(
            R(*doc.bounds(node)).center() if node and node.vertex else point(pt) if pt is not None else base
        )
    orthogonal = c.s.get("edgeStyle") in (
        "orthogonalEdgeStyle",
        "elbowEdgeStyle",
        "entityRelationEdgeStyle",
        "segmentEdgeStyle",
    )
    a, b = ends
    if nodes[0] and nodes[0].vertex:
        a = anchor(doc, nodes[0], middle[0] if middle else ends[1], c.s, "exit", orthogonal)
    if nodes[1] and nodes[1].vertex:
        b = anchor(doc, nodes[1], middle[-1] if middle else ends[0], c.s, "entry", orthogonal)
    if nodes[0] and nodes[0] is nodes[1] and not middle:
        r = R(*doc.bounds(nodes[0]))
        a = P(r.right(), r.center().y())
        b = P(r.center().x(), r.top())
        middle = [a + P(32, 0), P(r.right() + 32, r.top() - 32), b - P(0, 32)]
    if orthogonal and not middle and abs(a.x() - b.x()) > 0.1 and abs(a.y() - b.y()) > 0.1:
        mid = (a + b) * 0.5
        middle = (
            [P(mid.x(), a.y()), P(mid.x(), b.y())]
            if abs(a.x() - b.x()) >= abs(a.y() - b.y())
            else [P(a.x(), mid.y()), P(b.x(), mid.y())]
        )
    if orthogonal and middle and g is not None and g.findall("Array/mxPoint") and c.s.get("curved") != "1":
        bends = []
        last = a
        horizontal = abs(a.x() - ends[0].x()) >= abs(a.y() - ends[0].y())
        for pt in middle:
            if last.x() != pt.x() and last.y() != pt.y():
                bends.append(P(pt.x(), last.y()) if horizontal else P(last.x(), pt.y()))
            bends.append(pt)
            last = pt
        if last.x() != b.x() and last.y() != b.y():
            bends.append(
                P(last.x(), b.y())
                if abs(b.x() - ends[1].x()) >= abs(b.y() - ends[1].y())
                else P(b.x(), last.y())
            )
        middle = bends
    pts = [a, *middle, b]
    path = QPainterPath(a)
    if c.s.get("curved") == "1" and len(pts) > 2:
        for i, p in enumerate(middle, 1):
            path.quadTo(p, (p + pts[i + 1]) * 0.5)
    elif c.s.get("rounded") == "1":
        for i, p in enumerate(middle, 1):
            u, v = pts[i - 1] - p, pts[i + 1] - p
            path.lineTo(p + u * min(0.5, 8 / max(0.1, hypot(u.x(), u.y()))))
            path.quadTo(p, p + v * min(0.5, 8 / max(0.1, hypot(v.x(), v.y()))))
    else:
        for p in middle:
            path.lineTo(p)
    path.lineTo(b)
    return path, pts


def connector(q, path, pts, s, dark):
    q.save()
    pen = stroke(s, dark)
    q.strokePath(path, pen)
    for prefix, tip, near in [("start", pts[0], pts[1]), ("end", pts[-1], pts[-2])]:
        style = s.get(prefix + "Arrow", "classic" if prefix == "end" else "none")
        if style in ("none", ""):
            continue
        diff = tip - near
        norm = hypot(diff.x(), diff.y())
        if norm < 0.01:
            continue
        v = diff / norm
        length = max(2, min(100, num(s.get(prefix + "Size"), 6))) + pen.widthF()
        n = P(-v.y(), v.x()) * length * (0.3 if "Thin" in style else 0.5)
        tail = tip - v * length
        line = ink(s.get(prefix + "StrokeColor"), pen.color().name())
        fill = ink(s.get(prefix + "FillColor"), line.name())
        q.setPen(line)
        q.setBrush(fill if s.get(prefix + "Fill") != "0" else QColor("transparent"))
        if style.startswith("ER"):
            q.setPen(QPen(line, pen.widthF()))
            normal = P(-v.y(), v.x()) * 6
            mid = tip - v * 11
            if "many" in style.lower():
                q.drawLine(tip + normal, mid)
                q.drawLine(tip - normal, mid)
            else:
                q.drawLine(tip - v * 6 + normal, tip - v * 6 - normal)
            if "zero" in style.lower():
                q.setBrush(QColor("#16191f" if dark else "#ffffff"))
                q.drawEllipse(tip - v * 16, 4, 4)
            elif style in ("ERmandOne", "ERoneToMany"):
                q.drawLine(mid + normal, mid - normal)
        elif style == "oval":
            q.drawEllipse(tip, length / 2, length / 2)
        elif "open" in style:
            q.drawPolyline(QPolygonF([tail + n, tip, tail - n]))
        elif "diamond" in style:
            mid = (tail + tip) * 0.5
            q.drawPolygon(QPolygonF([tip, mid + n, tail, mid - n]))
        else:
            q.drawPolygon(
                QPolygonF(
                    [tip, tail + n, tail + v * length * 0.25 if "classic" in style else tail, tail - n]
                )
            )
    q.restore()


def font(s, edge=False):
    f = QFont(s.get("fontFamily", "Segoe UI"))
    f.setPixelSize(max(4, min(512, round(num(s.get("fontSize"), 11 if edge else 12)))))
    bits = int(num(s.get("fontStyle")))
    f.setBold(bool(bits & 1))
    f.setItalic(bool(bits & 2))
    f.setUnderline(bool(bits & 4))
    f.setStrikeOut(bool(bits & 8))
    return f


def label_rect(doc, c):
    r = box(doc, c)
    text = c.label
    if c.edge or r.isEmpty():
        metrics = QFontMetricsF(font(c.s, c.edge))
        w = max([metrics.horizontalAdvance(line) for line in text.splitlines()] + [0]) + 10
        h = metrics.height() * max(1, len(text.splitlines())) + 4
        center = r.center()
        if c.edge:
            path = route(doc, c)[0]
            x, y, _, _ = c.rect()
            a = max(0, min(1, (x + 1) / 2))
            center = path.pointAtPercent(a)
            direction = path.pointAtPercent(min(1, a + 0.01)) - path.pointAtPercent(max(0, a - 0.01))
            center += P(direction.y(), -direction.x()) * (
                y / max(0.01, hypot(direction.x(), direction.y()))
            )
            off = c.g.find("mxPoint[@as='offset']") if c.g is not None else None
            if off is not None:
                center += P(num(off.get("x")), num(off.get("y")))
        return R(center.x() - w / 2, center.y() - h / 2, w, h)
    if kind(c.s) == "swimlane":
        if c.s.get("horizontal") == "0":
            r.setWidth(num(c.s.get("startSize"), 30))
        else:
            r.setHeight(num(c.s.get("startSize"), 30))
    if c.s.get("verticalLabelPosition") == "bottom" or kind(c.s) == "umlactor":
        r = R(r.center().x() - 60, r.bottom() + 1, 120, 24)
    return r


def label(q, c, r, dark):
    if not c.label:
        return
    s = c.s
    q.save()
    q.setOpacity(q.opacity() * num(s.get("textOpacity"), 100) / 100)
    if s.get("horizontal") == "0":
        q.translate(r.center())
        q.rotate(-90)
        r = R(-r.height() / 2, -r.width() / 2, r.height(), r.width())
    q.setFont(font(s, c.edge))
    if c.edge or "labelBackgroundColor" in s:
        q.fillRect(r, ink(s.get("labelBackgroundColor"), "#15181e" if dark else "#ffffff"))
    if "labelBorderColor" in s:
        q.setPen(ink(s["labelBorderColor"], "#454d60"))
        q.drawRect(r)
    fill = ink(s.get("fillColor"), "#16191f" if dark else "#ffffff")
    color = "#e9ebef" if dark and (not fill.alpha() or fill.lightness() < 125) else "#111820"
    q.setPen(ink(s.get("fontColor"), color))
    A = Qt.AlignmentFlag
    flags = int(
        {"left": A.AlignLeft, "right": A.AlignRight}.get(s.get("align"), A.AlignHCenter)
        | {"top": A.AlignTop, "bottom": A.AlignBottom}.get(s.get("verticalAlign"), A.AlignVCenter)
    )
    if s.get("whiteSpace") == "wrap":
        flags |= Qt.TextFlag.TextWordWrap.value
    gap = num(s.get("spacing"))
    left, top, right, bottom = [
        gap + num(s.get("spacing" + side)) for side in ("Left", "Top", "Right", "Bottom")
    ]
    q.drawText(r.adjusted(3 + left, top, -3 - right, -bottom), flags, c.label)
    q.restore()


def draw(q, doc, dark=False):
    q.setRenderHint(QPainter.RenderHint.Antialiasing)
    for c in doc.objects():
        q.save()
        q.setOpacity(max(0, min(1, num(c.s.get("opacity"), 100) / 100)))
        if c.edge:
            connector(q, *route(doc, c), c.s, dark)
        else:
            r = box(doc, c)
            mid = r.center()
            q.translate(mid)
            q.rotate(num(c.s.get("rotation")))
            q.translate(-mid)
            style = c.s
            if doc.graph.get("shadow") == "1" and "shadow" not in style:
                style = {**style, "shadow": "1"}
            symbol(q, r, style, dark)
        if c.label:
            label(q, c, label_rect(doc, c), dark)
        q.restore()


def paper(doc):
    return R(
        0, 0, max(1, num(doc.graph.get("pageWidth"), 850)), max(1, num(doc.graph.get("pageHeight"), 1100))
    )


def extent(doc):
    bounds = None
    for c in doc.objects():
        r = box(doc, c)
        if c.label:
            r = r.united(label_rect(doc, c))
        if not c.edge:
            mid = box(doc, c).center()
            r = (
                QTransform()
                .translate(mid.x(), mid.y())
                .rotate(num(c.s.get("rotation")))
                .translate(-mid.x(), -mid.y())
                .mapRect(r)
            )
        pad = max(1, num(c.s.get("strokeWidth"), 1) / 2)
        if c.edge:
            pad += max(num(c.s.get("startSize"), 6), num(c.s.get("endSize"), 6))
        r = r.adjusted(-pad, -pad, pad, pad)
        bounds = r if bounds is None else bounds.united(r)
    return bounds if bounds else paper(doc)
