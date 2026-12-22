"""Editor menus for diagram, view, selection and library operations."""

from pathlib import Path

from PyQt6.QtCore import QPointF, Qt, QUrl
from PyQt6.QtGui import QColor, QDesktopServices, QPainter, QPen
from PyQt6.QtWidgets import (
    QApplication,
    QDockWidget,
    QFileDialog,
    QInputDialog,
    QMessageBox,
    QWidget,
)

from logic.files import bounded
from logic.model import Drawing, num
from logic.operations import arrange_graph, clear_bends, detach, move_page, step_order

from .render import draw, extent, paper


class Outline(QWidget):
    def __init__(self, canvas):
        super().__init__()
        self.canvas = canvas
        self.setMinimumSize(180, 130)
        canvas.changed.connect(self.update)
        canvas.view_changed.connect(self.update)

    def paintEvent(self, event):
        c = self.canvas
        q = QPainter(self)
        bounds = extent(c.doc).united(paper(c.doc))
        self.factor = min((self.width() - 18) / bounds.width(), (self.height() - 18) / bounds.height())
        self.shift = QPointF(self.rect().center()) - bounds.center() * self.factor
        q.translate(self.shift)
        q.scale(self.factor, self.factor)
        q.fillRect(paper(c.doc), QColor("#16191f"))
        draw(q, c.doc, True)
        q.setPen(QPen(QColor("#60b8ff"), 0))
        from PyQt6.QtCore import QRectF

        q.drawRect(QRectF(c.world(QPointF()), c.world(QPointF(c.width(), c.height()))))
        q.end()

    def mousePressEvent(self, e):
        if not hasattr(self, "factor"):
            return
        c = self.canvas
        c.origin = QPointF(c.rect().center()) - (e.position() - self.shift) * c.scale / self.factor
        c.update()
        self.update()

    mouseMoveEvent = mousePressEvent


class Commands:
    def extended_menus(self, file, edit, view, arrange, extras):
        self.copied_style = None
        act = self.action
        act(file, "Import drawing…", self.import_drawing)
        act(file, "Export XML…", self.export_xml)
        act(file, "Close library…", self.palette.close_library)
        act(file, "Page setup", lambda: (self.inspector.show(), self.inspector.setCurrentIndex(1)))
        act(file, "Properties", self.properties)
        act(edit, "Edit tooltip…", lambda: self.attribute("tooltip"))
        act(edit, "Edit link…", lambda: self.attribute("link"))
        act(edit, "Open link…", self.open_link)
        act(edit, "Copy style", self.copy_style, "Ctrl+Shift+C")
        act(edit, "Paste style", self.paste_style, "Ctrl+Shift+V")
        act(edit, "Set default style", self.set_default)
        act(edit, "Clear default style", self.canvas.defaults.clear)
        act(edit, "Add to scratchpad", self.palette.scratch)
        act(edit, "Delete with connections", lambda: self.canvas.change(self.doc.remove), "Ctrl+Delete")
        act(edit, "Strikethrough", lambda: self.inspector.fontbit(8))
        for title, step in [("Increase font size", 1), ("Decrease font size", -1)]:
            act(edit, title, lambda delta=step: self.font_step(delta))
        for name in ["Fit page", "Fit two pages", "Fit page width"]:
            act(view, name, lambda mode=name: self.fit_sheet(mode))
        self.outline = QDockWidget("Outline", self)
        self.outline.setWidget(Outline(self.canvas))
        self.addDockWidget(Qt.DockWidgetArea.RightDockWidgetArea, self.outline)
        self.outline.hide()
        view.addAction(self.outline.toggleViewAction())
        act(
            view,
            "Full screen",
            lambda: self.showNormal() if self.isFullScreen() else self.showFullScreen(),
            "F11",
        )
        for key, name in [
            ("page_view", "Page view"),
            ("tooltips", "Tooltips"),
            ("arrows", "Connection arrows"),
            ("points", "Connection points"),
        ]:
            a = act(view, name, lambda k=key: self.toggle_canvas(k))
            a.setCheckable(True)
            a.setChecked(getattr(self.canvas, key))
        act(
            arrange,
            "Bring forward",
            lambda: self.canvas.change(lambda: step_order(self.doc, True)),
            "Ctrl+]",
        )
        act(
            arrange,
            "Send backward",
            lambda: self.canvas.change(lambda: step_order(self.doc, False)),
            "Ctrl+[",
        )
        act(arrange, "Remove from group", lambda: self.canvas.change(lambda: detach(self.doc)))
        act(
            arrange,
            "Clear waypoints",
            lambda: self.canvas.change(lambda: clear_bends(self.doc, set(self.doc.sel))),
        )
        for name, key in [("Flip horizontally", "flipH"), ("Flip vertically", "flipV")]:
            act(arrange, name, lambda k=key: self.flip(k))
        nav = arrange.addMenu("Navigation")
        for name in ["Collapse", "Expand", "Enter group", "Exit group", "Home"]:
            act(nav, name, lambda cmd=name: self.navigate(cmd))
        insert = arrange.addMenu("Insert")
        for name in ("Text", "Rectangle", "Ellipse", "Decision"):
            act(
                insert,
                name,
                lambda title=name: self.palette.insert(
                    next(k for k, v in self.palette.entries.items() if v[0] == title), self.canvas.center()
                ),
            )
        act(insert, "Image…", self.insert_image)
        act(insert, "Link…", self.insert_link)
        layout = arrange.addMenu("Layout")
        for mode in (
            "Horizontal flow",
            "Vertical flow",
            "Horizontal tree",
            "Vertical tree",
            "Circle",
            "Grid",
        ):
            act(layout, mode, lambda m=mode: self.canvas.change(lambda: arrange_graph(self.doc, m)))
        for title, delta in [("Move left", -1), ("Move right", 1)]:
            act(
                self.pageMenu,
                title,
                lambda step=delta: self.canvas.change(lambda: move_page(self.doc, step)),
            )
        theme = extras.addMenu("Appearance")
        for label in ("Light", "Dark", "System"):
            act(theme, label, lambda name=label: self.appearance(name))

    def appearance(self, name):
        from .theme import STYLE

        dark = (
            name == "Dark"
            or name == "System"
            and QApplication.styleHints().colorScheme() == Qt.ColorScheme.Dark
        )
        QApplication.instance().setStyleSheet(
            STYLE
            if dark
            else 'QWidget {font:13px "Segoe UI"} QToolButton#section {text-align:left;font-weight:bold;}'
        )
        self.inspector.dark.setChecked(dark)
        self.canvas.dark = dark
        self.canvas.update()

    def fit_sheet(self, mode):
        c = self.canvas
        r = paper(self.doc)
        if mode == "Fit two pages":
            r.setWidth(2 * r.width())
        factor = (c.width() - 36) / r.width()
        if mode != "Fit page width":
            factor = min(factor, (c.height() - 36) / r.height())
        c.scale = max(0.01, min(8, factor))
        c.origin = QPointF(
            (c.width() - r.width() * c.scale) / 2, max(18, (c.height() - r.height() * c.scale) / 2)
        )
        c.changed.emit()

    def toggle_canvas(self, key):
        setattr(self.canvas, key, not getattr(self.canvas, key))
        self.canvas.update()

    def properties(self):
        d = self.doc
        QMessageBox.information(
            self,
            "Drawing properties",
            f"{self.path or 'Untitled'}\n{len(d.pages)} pages\n{len(d.layers)} layers on this page\n{len(d.objects())} visible objects\n{len(d.dump()):,} bytes of XML",
        )

    def import_drawing(self):
        name, _ = QFileDialog.getOpenFileName(
            self, "Import first page", "", "Drawings (*.drawio *.xml *.svg *.png *.pdf)"
        )
        if not name:
            return
        source = Drawing(bounded(Path(name)))
        source.sel = [c.id for c in source.objects()]
        items = source.copy()
        origin = self.canvas.center() - extent(source).center()
        self.canvas.change(lambda: self.doc.paste(items, origin.x(), origin.y()))

    def export_xml(self):
        from .exporter import export

        path, _ = QFileDialog.getSaveFileName(self, "Export XML", "Diagram.xml", "XML (*.xml)")
        if path:
            target = Path(path).with_suffix(".xml")
            if self.path and self.path.resolve() == target.resolve():
                raise ValueError("Use Save to update the current file.")
            export(self.doc, target, uncompressed=True)

    def navigate(self, cmd):
        if cmd == "Home":
            self.canvas.fit()
            return
        d = self.doc

        def apply():
            for c in d.selected():
                children = [o for o in d.cells.values() if o.parent == c.id]
                if cmd == "Exit group":
                    if c.parent in d.cells and d.cells[c.parent].vertex:
                        d.sel = [c.parent]
                    break
                if not children:
                    continue
                c.node.set("collapsed", "1" if cmd == "Collapse" else "0")
                if cmd == "Enter group":
                    d.sel = [children[0].id]
                    break

        self.canvas.change(apply)

    def font_step(self, step):
        self.canvas.change(
            lambda: [
                c.style(fontSize=max(4, min(300, num(c.s.get("fontSize"), 12) + step)))
                for c in self.doc.selected()
            ]
        )

    def flip(self, key):
        self.canvas.change(
            lambda: [c.style(**{key: int(c.s.get(key) != "1")}) for c in self.doc.selected() if c.vertex]
        )

    def selected_style(self):
        c = next(iter(self.doc.selected()), None)
        if c:
            return {
                k: v
                for k, v in c.s.items()
                if k
                not in (
                    "shape",
                    "image",
                    "childLayout",
                    "startSize",
                    "locked",
                    "html",
                    "aspect",
                    "rotation",
                )
            }

    def copy_style(self):
        self.copied_style = self.selected_style()

    def paste_style(self):
        if self.copied_style:
            self.inspector.apply(**self.copied_style)

    def set_default(self):
        selected = self.doc.selected()
        if selected:
            self.canvas.defaults[selected[0].edge] = self.selected_style()

    def attribute(self, key):
        c = next(iter(self.doc.selected()), None)
        if not c:
            return
        val, ok = QInputDialog.getText(self, "Edit " + key, key.title(), text=c.item.get(key, ""))
        if ok:
            self.canvas.change(lambda: c.item.set(key, val))

    def open_link(self):
        c = next(iter(self.doc.selected(True)), None)
        if not c:
            return
        link = QUrl(c.item.get("link", ""))
        if not link.isValid() or link.scheme() not in ("http", "https") or not link.host():
            raise ValueError("Select a shape with an HTTP or HTTPS link.")
        if (
            QMessageBox.question(self, "Open in browser?", link.toDisplayString())
            == QMessageBox.StandardButton.Yes
        ):
            QDesktopServices.openUrl(link)

    def insert_link(self):
        url, ok = QInputDialog.getText(self, "Insert link", "Web address", text="https://")
        if not ok or not url:
            return
        label, ok = QInputDialog.getText(self, "Insert link", "Label", text=url)
        if not ok:
            return

        def add():
            p = self.canvas.center()
            key = self.doc.add(
                p.x() - 90, p.y() - 15, 180, 30, "text;autosize=1;fontColor=#428fe0;fontStyle=4;", label
            )
            self.doc.cells[key].item.set("link", url)

        self.canvas.change(add)
