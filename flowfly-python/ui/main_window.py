"""Mermaid Editor window, document lifecycle and editor commands."""

import json
import sys
from hashlib import sha256
from pathlib import Path

from PyQt6.QtCore import QPointF as P
from PyQt6.QtCore import QSettings, QSize, Qt, QTimer
from PyQt6.QtGui import (
    QAction,
    QActionGroup,
    QFontMetricsF,
    QIcon,
    QKeySequence,
)
from PyQt6.QtPrintSupport import QPrintDialog, QPrinter
from PyQt6.QtWidgets import (
    QApplication,
    QComboBox,
    QFileDialog,
    QInputDialog,
    QLabel,
    QMainWindow,
    QMenu,
    QMessageBox,
    QSizePolicy,
    QSplitter,
    QTabBar,
    QToolBar,
    QWidget,
)

from logic.files import bounded
from logic.model import Drawing, num
from version import NAME, VERSION

from .canvas import Canvas
from .exporter import export, print_pages
from .panels import Inspector, Palette, button
from .render import font
from .theme import STYLE
from .commands import Commands


def logo():
    root = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[2]))
    return QIcon(str(root / "assets" / "app.ico"))


def disk_state(path):
    if path is None or not path.is_file():
        return None
    return sha256(bounded(path)).digest()


class Window(QMainWindow, Commands):
    """One native window per document with shared cross-page history."""

    def __init__(self, doc, path=None):
        super().__init__()
        QApplication.instance().setStyleSheet(STYLE)
        self.setWindowIcon(logo())
        self.setMinimumSize(900, 575)
        self.path = path
        self.last_disk = disk_state(path)
        self.canvas = Canvas(doc)
        self.settings = QSettings("NoteSimple", NAME)
        if not self.settings.contains("recent"):
            recent = QSettings("Flowfly", "Python").value("recent", [], type=list)
            self.settings.setValue("recent", recent)
        self.palette = Palette(self.canvas)
        self.inspector = Inspector(self.canvas)
        self.timer = QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.auto)
        self.inspector.autosave.toggled.connect(lambda _: self.sync())
        self.copied = []
        self.offset = 0
        self.split = QSplitter()
        self.split.setChildrenCollapsible(False)
        for view in (self.palette, self.canvas, self.inspector):
            self.split.addWidget(view)
        self.split.setSizes([226, 825, 255])
        self.split.setStretchFactor(1, 1)
        self.setCentralWidget(self.split)
        self.tabs = QTabBar()
        self.tabs.setExpanding(False)
        self.tabs.setDrawBase(False)
        self.tabs.currentChanged.connect(self.switch)
        self.tabs.tabBarDoubleClicked.connect(lambda i: self.page("rename") if i >= 0 else None)
        self.tabs.setContextMenuPolicy(Qt.ContextMenuPolicy.CustomContextMenu)
        self.tabs.customContextMenuRequested.connect(self.page_menu)
        bar = QToolBar()
        bar.setMovable(False)
        self.addToolBar(Qt.ToolBarArea.BottomToolBarArea, bar)
        add = button("+", lambda: self.page("new"))
        add.setToolTip("New page")
        bar.addWidget(add)
        bar.addWidget(self.tabs)
        bar.addWidget(self.spacer())
        self.status = QLabel()
        self.status.setObjectName("status")
        bar.addWidget(self.status)
        self.canvas.changed.connect(self.sync)
        self.canvas.dropped.connect(self.drop)
        self.canvas.message.connect(self.notice)
        self.canvas.setContextMenuPolicy(Qt.ContextMenuPolicy.CustomContextMenu)
        self.canvas.customContextMenuRequested.connect(self.context)
        self.menus()
        self.sync()
        self.canvas.setFocus()
        QTimer.singleShot(0, self.canvas.fit)

    @property
    def doc(self):
        return self.canvas.doc

    def sizeHint(self):
        return QSize(1360, 820)

    def spacer(self):
        w = QWidget()
        w.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Preferred)
        return w

    def notice(self, text):
        self.status.setText(text)
        QTimer.singleShot(4000, self.sync)

    def action(self, menu, title, fn, key=None):
        a = QAction(title, self)
        if key:
            a.setShortcut(QKeySequence(key))
        a.triggered.connect(lambda _: self.call(fn))
        menu.addAction(a)
        return a

    def call(self, fn):
        self.canvas.finish()
        try:
            fn()
        except Exception as err:
            QMessageBox.warning(self, NAME, str(err))

    def menus(self):
        file, edit, view, arrange, extras, help_ = [
            self.menuBar().addMenu(n) for n in ("File", "Edit", "View", "Arrange", "Extras", "Help")
        ]
        act = self.action
        act(file, "New", lambda: self.load(None), "Ctrl+N")
        op = act(file, "Open…", self.open, "Ctrl+O")
        self.recent = file.addMenu("Open recent")
        self.recent.aboutToShow.connect(self.recents)
        act(file, "Open library…", self.library)
        act(file, "Insert image…", self.insert_image)
        file.addSeparator()
        save = act(file, "Save", self.save, "Ctrl+S")
        act(file, "Save as…", lambda: self.save(True), "Ctrl+Shift+S")
        act(file, "Export…", self.export_dialog, "Ctrl+Shift+E")
        act(file, "Print…", self.print_doc, "Ctrl+P")
        file.addSeparator()
        act(file, "Close", self.close, "Ctrl+W")
        self.undo = act(edit, "Undo", self.history, "Ctrl+Z")
        self.redo = act(edit, "Redo", lambda: self.history(True), "Ctrl+Y")
        self.redo.setShortcuts([QKeySequence("Ctrl+Y"), QKeySequence("Ctrl+Shift+Z")])
        edit.addSeparator()
        self.cut = act(edit, "Cut", lambda: self.copy(True), "Ctrl+X")
        self.copyact = act(edit, "Copy", self.copy, "Ctrl+C")
        self.pasteact = act(edit, "Paste", self.paste, "Ctrl+V")
        self.dup = act(
            edit, "Duplicate", lambda: self.canvas.change(lambda: self.doc.paste(self.doc.copy())), "Ctrl+D"
        )
        self.delete = act(
            edit, "Delete", lambda: self.canvas.change(lambda: self.doc.remove(False)), "Delete"
        )
        self.delete.setShortcuts([QKeySequence(k) for k in ("Delete", "Backspace", "Ctrl+Delete")])
        act(
            edit,
            "Clear labels",
            lambda: self.canvas.change(lambda: [c.rename("") for c in self.doc.selected()]),
            "Shift+Delete",
        )
        act(edit, "Edit label…", self.label_dialog, "Shift+F2")
        act(edit, "Edit style…", self.style_dialog, "Ctrl+E")
        act(edit, "Edit data…", self.data_dialog, "Ctrl+M")
        edit.addSeparator()
        for name, kind, key in [
            ("Select all", "all", "Ctrl+A"),
            ("Select none", "none", "Ctrl+Shift+A"),
            ("Select shapes", "vertex", "Ctrl+Shift+I"),
            ("Select connectors", "edge", "Ctrl+Shift+E"),
        ]:
            act(edit, name, lambda k=kind: self.select(k), key if kind != "edge" else "Ctrl+Alt+E")
        for bit, key in [(1, "B"), (2, "I"), (4, "U")]:
            act(
                edit,
                {"B": "Bold", "I": "Italic", "U": "Underline"}[key],
                lambda b=bit: self.inspector.fontbit(b),
                "Ctrl+" + key,
            )
        plus = act(view, "Zoom in", lambda: self.canvas.zoom(1.2), "Ctrl++")
        minus = act(view, "Zoom out", lambda: self.canvas.zoom(1 / 1.2), "Ctrl+-")
        fit = act(view, "Fit", self.canvas.fit, "Ctrl+Shift+H")
        act(view, "Actual size", lambda: self.canvas.zoom(1 / self.canvas.scale), "Ctrl+0")
        act(view, "Grid", self.inspector.grid.click, "Ctrl+Shift+G")
        act(view, "Shapes", lambda: self.palette.setVisible(self.palette.isHidden()))
        act(
            view,
            "Format panel",
            lambda: self.inspector.setVisible(self.inspector.isHidden()),
            "Ctrl+Shift+P",
        )
        act(
            view,
            "Layers",
            lambda: (self.inspector.show(), self.inspector.setCurrentIndex(1)),
            "Ctrl+Shift+L",
        )
        act(view, "Dark canvas", self.inspector.dark.click)
        self.group = act(arrange, "Group", lambda: self.canvas.change(self.doc.group), "Ctrl+G")
        self.ungroup = act(arrange, "Ungroup", lambda: self.canvas.change(self.doc.ungroup), "Ctrl+Shift+U")
        act(
            arrange,
            "Lock / unlock",
            lambda: self.canvas.change(
                lambda: [
                    c.style(locked=0 if c.s.get("locked") == "1" else 1) for c in self.doc.selected(True)
                ]
            ),
            "Ctrl+L",
        )
        for title, command, key in [
            ("Bring to front", "front", "Ctrl+Shift+F"),
            ("Send to back", "back", "Ctrl+Shift+B"),
            ("Rotate 90°", "rotate", "Ctrl+R"),
            ("Autosize", "auto", "Ctrl+Shift+Y"),
        ]:
            act(arrange, title, lambda cmd=command: self.arrange(cmd), key)
        align = arrange.addMenu("Align and distribute")
        for side in (
            "Left",
            "Center",
            "Right",
            "Top",
            "Middle",
            "Bottom",
            "Distribute horizontally",
            "Distribute vertically",
        ):
            act(align, side, lambda s=side: self.arrange(s))
        self.pageMenu = extras.addMenu("Page")
        for op_ in ("new", "rename", "duplicate", "delete"):
            act(self.pageMenu, op_.title(), lambda op=op_: self.page(op))
        self.extended_menus(file, edit, view, arrange, extras)
        act(extras, "Edit diagram XML…", self.xml_dialog)
        act(extras, "Search shapes", self.palette.search.setFocus, "/")
        act(
            help_,
            "Keyboard and mouse",
            lambda: QMessageBox.information(
                self,
                "Edit a drawing",
                "Click or drag a shape into the page. Double-click to edit text. Drag the green handle to connect, or use Connect. Drag the round blue handle to rotate.\n\nCtrl + wheel zooms. Hold Space to pan. Shift + arrows moves by grid. Ctrl + arrows resizes. Alt + Shift + arrows clones and connects. Alt + click selects inside groups.",
            ),
        )
        act(
            help_,
            "About " + NAME,
            lambda: QMessageBox.about(
                self, NAME, NAME + "\nNoteSimple drawing component " + VERSION
            ),
        )
        bar = self.addToolBar("Drawing")
        bar.setMovable(False)
        mark = QLabel()
        mark.setPixmap(self.windowIcon().pixmap(28, 28))
        bar.addWidget(mark)
        self.title = QLabel()
        self.title.setObjectName("title")
        bar.addWidget(self.title)
        for a in (op, save, self.undo, self.redo):
            bar.addAction(a)
        bar.addSeparator()
        self.tools = QActionGroup(self)
        for mode in ("Select", "Connect", "Pan"):
            a = bar.addAction(mode)
            a.setCheckable(True)
            self.tools.addAction(a)
            a.setChecked(mode == "Select")
            a.triggered.connect(lambda _, m=mode: self.tool(m))
        bar.addSeparator()
        bar.addAction(self.dup)
        bar.addAction(self.delete)
        bar.addWidget(self.spacer())
        bar.addAction(minus)
        minus.setIconText("−")
        self.zoom = QComboBox()
        self.zoom.addItems([f"{z}%" for z in [25, 50, 75, 100, 125, 150, 200, 300, 400, 800]])
        self.zoom.setEditable(True)
        self.zoom.setFixedWidth(82)
        self.zoom.activated.connect(lambda _: self.set_zoom())
        self.zoom.lineEdit().returnPressed.connect(self.set_zoom)
        bar.addWidget(self.zoom)
        bar.addAction(plus)
        plus.setIconText("+")
        bar.addAction(fit)
        bar.addSeparator()
        self.exportButton = button("Export…", lambda: self.call(self.export_dialog))
        self.exportButton.setStyleSheet(
            "QPushButton{background:#276fc5;color:white;border-color:#4389dd;padding:6px 13px;} QPushButton:hover{background:#3582d8;}"
        )
        bar.addWidget(self.exportButton)

    def tool(self, mode):
        self.canvas.mode = mode
        self.canvas.setFocus()

    def set_zoom(self):
        factor = num(self.zoom.currentText().replace("%", ""), 100) / 100
        self.canvas.zoom(factor / self.canvas.scale)
        self.canvas.setFocus()

    def context(self, p):
        c = self.canvas.hit(self.canvas.world(P(p)))
        if c and c.id not in self.doc.sel:
            self.doc.sel = [c.id]
            self.sync()
        menu = QMenu(self)
        menu.addActions([self.cut, self.copyact, self.pasteact, self.dup, self.delete])
        menu.addSeparator()
        menu.addActions([self.group, self.ungroup])
        if c and c.edge and not self.doc.locked(c):
            self.action(menu, "Add waypoint", lambda: self.canvas.waypoint(c, self.canvas.world(P(p))))
            self.action(menu, "Clear waypoints", lambda: self.canvas.waypoint(c))
        self.action(menu, "Edit label…", self.label_dialog)
        self.action(menu, "Edit style…", self.style_dialog)
        menu.exec(self.canvas.mapToGlobal(p))

    def sync(self):
        d = self.doc
        dirty = d.dump() != d.saved
        name = self.path.name if self.path else "Untitled.drawio"
        self.setWindowTitle(("• " if dirty else "") + name + " — " + NAME)
        self.title.setText(
            ("• " if dirty else "") + self.fontMetrics().elidedText(name, Qt.TextElideMode.ElideMiddle, 150)
        )
        self.tabs.blockSignals(True)
        while self.tabs.count() > len(d.pages):
            self.tabs.removeTab(self.tabs.count() - 1)
        for i, page in enumerate(d.pages):
            if self.tabs.count() <= i:
                self.tabs.addTab("")
            self.tabs.setTabText(i, page.get("name", f"Page-{i + 1}"))
        self.tabs.setCurrentIndex(d.index)
        self.tabs.blockSignals(False)
        self.undo.setEnabled(bool(d.past))
        self.redo.setEnabled(bool(d.future))
        for act in [self.copyact, self.cut, self.dup, self.delete, self.group, self.ungroup]:
            act.setEnabled(bool(d.selected()))
        self.zoom.setCurrentText(f"{self.canvas.scale:.0%}")
        self.status.setText(
            f"{len(d.sel)} selected   ·   {len(d.objects())} objects   ·   "
            + ("Unsaved changes" if dirty else "Saved" if self.path else "New drawing")
        )
        self.inspector.sync()
        self.canvas.update()
        self.timer.stop()
        if (
            dirty
            and self.inspector.autosave.isChecked()
            and self.path
            and self.path.suffix.lower() in (".xml", ".drawio")
        ):
            self.timer.start(1500)

    def auto(self):
        if not self.canvas.gesture and not self.canvas.edit_id:
            self.save(automatic=True)
        else:
            self.timer.start(1500)

    def history(self, redo=False):
        self.doc.undo(redo)
        self.sync()

    def switch(self, index):
        if index < 0 or index >= len(self.doc.pages):
            return
        self.canvas.finish()
        self.doc.index = index
        self.doc.sel = []
        self.doc.refresh()
        self.canvas.fit()

    def page_menu(self, p):
        index = self.tabs.tabAt(p)
        if index >= 0:
            self.switch(index)
        self.pageMenu.exec(self.tabs.mapToGlobal(p))

    def page(self, op):
        name = ""
        if op == "delete":
            if (
                QMessageBox.question(self, "Remove page", "Remove this page from the drawing?")
                != QMessageBox.StandardButton.Yes
            ):
                return
        else:
            default = (
                "Page-" + str(len(self.doc.pages) + 1)
                if op == "new"
                else self.doc.page.get("name", "Page") + (" copy" if op == "duplicate" else "")
            )
            name, ok = QInputDialog.getText(self, "Page", "Page name", text=default)
            if not ok or not name.strip():
                return
        self.canvas.change(lambda: self.doc.page_action(op, name))
        self.canvas.fit()

    def select(self, kind):
        self.doc.sel = [c.id for c in self.doc.objects() if kind == "all" or getattr(c, kind, False)]
        self.sync()

    def copy(self, cut=False):
        self.copied = self.doc.copy()
        self.offset = 0
        if not self.copied:
            return
        from xml.etree import ElementTree as ET

        graph = ET.Element("mxGraphModel")
        root = ET.SubElement(graph, "root")
        ET.SubElement(root, "mxCell", id="0")
        ET.SubElement(root, "mxCell", id="1", parent="0")
        root.extend(self.copied)
        QApplication.clipboard().setText(ET.tostring(graph, "unicode"))
        if cut:
            self.canvas.change(self.doc.remove)

    def paste(self):
        data = QApplication.clipboard().text().strip()
        if data.startswith(("<mxGraphModel", "<mxfile")):
            temp = Drawing(data.encode())
            temp.sel = [c.id for c in temp.objects()]
            self.offset += self.canvas.step
            self.canvas.change(lambda: self.doc.paste(temp.copy(), self.offset, self.offset))
        elif data:
            center = self.canvas.center()
            self.canvas.change(
                lambda: self.doc.add(
                    center.x() - 70, center.y() - 30, 140, 60, "text;whiteSpace=wrap;", data
                )
            )

    def arrange(self, cmd):
        d = self.doc

        def run():
            cells = d.top()
            if not cells:
                return
            if cmd in ("front", "back"):
                for c in cells if cmd == "front" else reversed(cells):
                    d.root.remove(c.item)
                    if cmd == "front":
                        d.root.append(c.item)
                    else:
                        d.root.insert(1 + len(d.layers), c.item)
                return
            cells = [c for c in cells if c.vertex]
            if not cells:
                return
            if cmd.startswith("Distribute"):
                if len(cells) < 3:
                    return
                axis = 0 if cmd.endswith("horizontally") else 1
                cells.sort(key=lambda c: d.bounds(c)[axis])
                start, end = d.bounds(cells[0])[axis], d.bounds(cells[-1])[axis]
                for i, c in enumerate(cells):
                    diff = start + (end - start) * i / (len(cells) - 1) - d.bounds(c)[axis]
                    c.shift(0 if axis else diff, diff if axis else 0)
                return
            a, b, w, h = d.bounds(cells[0])
            for c in cells:
                x, y, cw, ch = d.bounds(c)
                if cmd == "rotate":
                    c.style(rotation=(num(c.s.get("rotation")) + 90) % 360)
                elif cmd == "auto":
                    m = QFontMetricsF(font(c.s))
                    lines = c.label.splitlines() or [""]
                    d.resize(
                        c, max(m.horizontalAdvance(t) for t in lines) + 24, len(lines) * m.height() + 18
                    )
                else:
                    c.shift(
                        {"Left": a - x, "Center": a - x + (w - cw) / 2, "Right": a - x + w - cw}.get(
                            cmd, 0
                        ),
                        {"Top": b - y, "Middle": b - y + (h - ch) / 2, "Bottom": b - y + h - ch}.get(
                            cmd, 0
                        ),
                    )

        self.canvas.change(run)

    def label_dialog(self):
        c = next(iter(self.doc.selected()), None)
        if c:
            val, ok = QInputDialog.getMultiLineText(self, "Label", "Text", c.label)
            if ok:
                self.canvas.change(lambda: self.canvas.rename(c, val))

    def style_dialog(self):
        cells = self.doc.selected()
        if not cells:
            return
        val, ok = QInputDialog.getMultiLineText(
            self, "Style", "mxGraph style", cells[0].node.get("style", "")
        )
        if ok:
            self.canvas.change(lambda: [c.node.set("style", val.strip()) for c in cells])

    def data_dialog(self):
        c = next(iter(self.doc.selected()), None)
        if not c:
            return
        reserved = {"id", "vertex", "edge", "value", "label", "source", "target", "parent", "style"}
        existing = {k: v for k, v in c.item.attrib.items() if k not in reserved}
        val, ok = QInputDialog.getMultiLineText(
            self, "Custom data", "Properties (JSON)", json.dumps(existing, indent=2)
        )
        if not ok:
            return
        data = json.loads(val)
        import re

        if not isinstance(data, dict) or any(
            k in reserved or not re.fullmatch(r"[A-Za-z_][\w.-]*", k) for k in data
        ):
            raise ValueError("Use simple property names without reserved fields.")

        def apply():
            for k in existing:
                c.item.attrib.pop(k)
            c.item.attrib.update({k: str(v) for k, v in data.items()})

        self.canvas.change(apply)

    def xml_dialog(self):
        raw, ok = QInputDialog.getMultiLineText(
            self, "Edit drawing", "Full document XML", self.doc.dump().decode()
        )
        if ok:
            new = Drawing(raw.encode())
            self.canvas.change(lambda: self.doc.restore(new.snapshot()))
            self.canvas.fit()

    def maybe_save(self):
        self.canvas.finish()
        if self.doc.dump() == self.doc.saved:
            return True
        b = QMessageBox.StandardButton
        answer = QMessageBox.question(
            self,
            "Unsaved drawing",
            "Save your changes before closing?",
            b.Save | b.Cancel | b.Discard,
            b.Save,
        )
        return answer == b.Discard or (answer == b.Save and self.save())

    def closeEvent(self, e):
        if self.maybe_save():
            self.timer.stop()
            e.accept()
        else:
            e.ignore()

    def drop(self, key, point):
        if key == "file" and point:
            self.call(lambda: self.load(Path(point)))
        else:
            self.palette.insert(key, point)

    def remember(self):
        if not self.path or self.path.parent.name.startswith("drawing-"):
            return
        name = str(self.path.resolve())
        old = self.settings.value("recent", [], type=list)
        self.settings.setValue("recent", [name] + [p for p in old if p != name][:9])

    def recents(self):
        self.recent.clear()
        for name in self.settings.value("recent", [], type=list):
            self.action(self.recent, name, lambda n=name: self.load(Path(n)))

    def load(self, path):
        if not self.maybe_save():
            return
        candidate = Drawing(bounded(path)) if path else Drawing()
        candidate.objects()
        self.timer.stop()
        self.path = path
        self.last_disk = disk_state(path)
        self.canvas.doc = candidate
        self.canvas.gesture = ""
        self.remember()
        self.canvas.fit()

    def open(self):
        file, _ = QFileDialog.getOpenFileName(
            self, "Open drawing", "", "Drawings (*.drawio *.xml *.svg *.png *.pdf)"
        )
        if file:
            self.load(Path(file))

    def insert_image(self):
        from .images import insert_image

        file, _ = QFileDialog.getOpenFileName(self, "Insert image", "", "Pictures (*.png *.jpg *.jpeg)")
        if file:
            insert_image(self.canvas, bounded(Path(file)))

    def library(self):
        file, _ = QFileDialog.getOpenFileName(
            self, "Open shape library", "", "Shape libraries (*.xml *.mxlibrary)"
        )
        if file:
            self.palette.load_library(Path(file))

    def save(self, as_new=False, automatic=False):
        self.canvas.finish()
        path = self.path
        if not path or as_new or path.suffix.lower() not in (".drawio", ".xml"):
            file, _ = QFileDialog.getSaveFileName(
                self,
                "Save editable drawing",
                str(path.with_suffix(".drawio") if path else "Untitled.drawio"),
                "Drawing (*.drawio);;XML (*.xml)",
            )
            if not file:
                return False
            path = Path(file)
            if not path.suffix:
                path = path.with_suffix(".drawio")
            if path.suffix.lower() not in (".xml", ".drawio"):
                self.notice("Use Save As for XML or Export for images.")
                return False
        try:
            if self.path and path.resolve() == self.path.resolve() and disk_state(path) != self.last_disk:
                self.inspector.autosave.setChecked(False)
                self.timer.stop()
                self.notice("File changed on disk. Autosave stopped. Save a copy to retain your changes.")
                if automatic:
                    return False
                if (
                    QMessageBox.question(
                        self,
                        "File changed on disk",
                        "Keep the external version and save your edits to another file?",
                        QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.Cancel,
                    )
                    == QMessageBox.StandardButton.Yes
                ):
                    return self.save(True)
                return False
            export(self.doc, path, uncompressed=True)
            self.path = path
            self.last_disk = disk_state(path)
            self.doc.saved = self.doc.dump()
            self.remember()
            self.sync()
            return True
        except Exception as e:
            self.timer.stop()
            QMessageBox.warning(self, "Could not save", str(e))
            return False

    def export_dialog(self):
        filters = "SVG (*.svg);;PNG (*.png);;PDF (*.pdf);;JPEG (*.jpg)"
        file, which = QFileDialog.getSaveFileName(
            self, "Export drawing", (self.path.stem if self.path else "Diagram"), filters
        )
        if not file:
            return
        path = Path(file)
        if not path.suffix:
            path = path.with_suffix(which.split("*")[1][:-1])
        if self.path and path.resolve() == self.path.resolve():
            raise ValueError("Export to a different file.")
        fmt = path.suffix.lower()
        if fmt not in (".svg", ".png", ".pdf", ".jpg", ".jpeg"):
            raise ValueError("Choose SVG, PNG, PDF or JPEG.")
        embed = (
            fmt in (".svg", ".png", ".pdf")
            and QMessageBox.question(
                self,
                "Editable export",
                "Include the editable drawing with all pages and custom data?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                QMessageBox.StandardButton.No,
            )
            == QMessageBox.StandardButton.Yes
        )
        export(self.doc, path, embed=embed, border=0 if fmt == ".pdf" else 12, all_pages=fmt == ".pdf")
        self.notice("Exported " + path.name)

    def print_doc(self):
        printer = QPrinter()
        if QPrintDialog(printer, self).exec():
            print_pages(printer, self.doc, range(len(self.doc.pages)))
