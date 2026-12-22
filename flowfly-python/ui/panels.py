"""Shape browser and selection-sensitive format controls."""

import json

from PyQt6.QtCore import QMimeData, QSize, Qt
from PyQt6.QtCore import QPointF as P
from PyQt6.QtCore import QRectF as R
from PyQt6.QtGui import QColor, QDrag, QIcon, QPainter, QPainterPath, QPixmap
from PyQt6.QtWidgets import (
    QCheckBox,
    QColorDialog,
    QComboBox,
    QDoubleSpinBox,
    QGridLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QListWidget,
    QPushButton,
    QScrollArea,
    QTabWidget,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from logic.files import bounded, unpack, xml
from logic.model import ET, Drawing, num, put, styles, uid

from .render import connector
from .shapes import PALETTES, symbol


def button(name, fn):
    b = QPushButton(name)
    b.clicked.connect(lambda checked=False: fn())
    return b


def stack(widget=None):
    layout = QVBoxLayout(widget)
    layout.setSpacing(8)
    layout.setContentsMargins(12, 12, 12, 12)
    return layout


def row(*items):
    h = QHBoxLayout()
    h.setSpacing(6)
    for item in items:
        h.addWidget(item)
    return h


def heading(text):
    l = QLabel(text)
    l.setObjectName("heading")
    return l


class Tile(QToolButton):
    """A single stencil, available by click or drag."""

    def __init__(self, palette, key, name, style, w, h):
        super().__init__()
        self.key = key
        self.setToolTip(name)
        self.setAccessibleName(name)
        self.setFixedSize(36, 36)
        im = QPixmap(64, 64)
        im.fill(Qt.GlobalColor.transparent)
        p = QPainter(im)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        s = styles(style)
        s.update(fillColor="none", strokeColor="#b6bfcd", strokeWidth="2.2")
        if s.get("shape") == "text":
            p.setPen(QColor("#ccd4df"))
            f = p.font()
            f.setPixelSize(32)
            p.setFont(f)
            p.drawText(im.rect(), Qt.AlignmentFlag.AlignCenter, "T")
        elif "edgeStyle" in s:
            path = QPainterPath(P(7, 50))
            path.lineTo(56, 14)
            s["endSize"] = "10"
            connector(p, path, [P(7, 50), P(56, 14)], s, True)
        else:
            factor = 52 / max(w, h, 1)
            symbol(p, R(32 - w * factor / 2, 32 - h * factor / 2, w * factor, h * factor), s, True)
        p.end()
        self.setIcon(QIcon(im))
        self.setIconSize(QSize(30, 30))
        self.clicked.connect(lambda: palette.insert(key, palette.canvas.center()))

    def mouseMoveEvent(self, e):
        if e.buttons() & Qt.MouseButton.LeftButton:
            m = QMimeData()
            m.setData("application/x-flowfly-shape", self.key.encode())
            drag = QDrag(self)
            drag.setMimeData(m)
            drag.setPixmap(self.icon().pixmap(36, 36))
            self.setDown(False)
            drag.exec(Qt.DropAction.CopyAction)


class Palette(QWidget):
    def __init__(self, canvas):
        super().__init__()
        self.canvas = canvas
        self.entries = {}
        self.sections = []
        self.custom_sections = []
        self.scratch_entries = []
        self.setMinimumWidth(222)
        v = stack(self)
        v.setContentsMargins(7, 12, 7, 6)
        self.search = QLineEdit()
        self.search.setPlaceholderText("Search shapes   /")
        self.search.setClearButtonEnabled(True)
        v.addWidget(self.search)
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        body = QWidget()
        self.body = stack(body)
        self.body.setContentsMargins(0, 0, 0, 0)
        self.body.setSpacing(2)
        scroll.setWidget(body)
        v.addWidget(scroll)
        for name, entries in PALETTES.items():
            self.section(name, entries, name == "General")
        self.body.addStretch()
        self.search.textChanged.connect(self.filter)

    def section(self, name, entries, expanded=True, custom=False):
        toggle = QToolButton()
        toggle.setText(name)
        toggle.setCheckable(True)
        toggle.setChecked(expanded)
        toggle.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon)
        toggle.setObjectName("section")
        toggle.setMinimumWidth(190)
        panel = QWidget()
        grid = QGridLayout(panel)
        grid.setSpacing(1)
        grid.setContentsMargins(0, 2, 0, 8)

        def show(opened):
            panel.setVisible(opened)
            toggle.setArrowType(Qt.ArrowType.DownArrow if opened else Qt.ArrowType.RightArrow)

        toggle.toggled.connect(show)
        show(expanded)
        tiles = []
        for i, entry in enumerate(entries):
            key = uid() if custom else str(len(self.entries))
            title, style, w, h = entry[:4]
            self.entries[key] = entry
            tile = Tile(self, key, title, style, w, h)
            tiles.append((tile, (title + " " + name).lower()))
            grid.addWidget(tile, i // 5, i % 5)
        self.sections.append((toggle, panel, tiles, grid))
        if custom:
            self.custom_sections.append(self.sections[-1])
            self.body.insertWidget(0, panel)
            self.body.insertWidget(0, toggle)
        else:
            self.body.addWidget(toggle)
            self.body.addWidget(panel)

    def remove_section(self, section):
        self.sections.remove(section)
        self.custom_sections.remove(section)
        for tile, _ in section[2]:
            self.entries.pop(tile.key, None)
        for widget in section[:2]:
            self.body.removeWidget(widget)
            widget.deleteLater()

    def close_library(self):
        if not self.custom_sections:
            return
        names = [str(i + 1) + "  " + s[0].text() for i, s in enumerate(self.custom_sections)]
        choice, ok = QInputDialog.getItem(self, "Close library", "Library", names, 0, False)
        if ok:
            section = self.custom_sections[names.index(choice)]
            if section[0].text() == "Scratchpad":
                self.scratch_entries.clear()
            self.remove_section(section)

    def scratch(self):
        doc = self.canvas.doc
        selected = doc.selected()
        if not selected:
            return
        from .render import box

        r = box(doc, selected[0])
        for c in selected[1:]:
            r = r.united(box(doc, c))
        name = selected[0].label or "Selection " + str(len(self.scratch_entries) + 1)
        self.scratch_entries.append(
            (
                name,
                selected[0].node.get("style", ""),
                max(1, r.width()),
                max(1, r.height()),
                doc.copy(),
                r.x(),
                r.y(),
            )
        )
        for section in list(self.custom_sections):
            if section[0].text() == "Scratchpad":
                self.remove_section(section)
        self.section("Scratchpad", self.scratch_entries, custom=True)

    def filter(self, value):
        term = value.strip().lower()
        for toggle, panel, tiles, grid in self.sections:
            i = 0
            for tile, name in tiles:
                grid.removeWidget(tile)
                tile.setVisible(term in name)
                if term in name:
                    grid.addWidget(tile, i // 5, i % 5)
                    i += 1
            toggle.setVisible(i > 0)
            panel.setVisible(bool(i and (term or toggle.isChecked())))

    def load_library(self, path):
        root = xml(bounded(path))
        if root.tag != "mxlibrary":
            raise ValueError("Expected an mxlibrary file.")
        entries = []
        raw = json.loads(root.text or "[]")
        if not isinstance(raw, list) or len(raw) > 500:
            raise ValueError("Choose a library with up to 500 entries.")
        total = 0
        for item in raw:
            if not isinstance(item, dict) or not item.get("xml"):
                continue
            try:
                sample = Drawing(unpack(item["xml"]))
                sample.sel = [c.id for c in sample.objects()]
                copied = sample.copy()
                if not copied:
                    continue
                total += len(sample.dump())
                if total > 20000000:
                    break
                c = sample.objects()[0]
                x = min(sample.bounds(n)[0] for n in sample.objects())
                y = min(sample.bounds(n)[1] for n in sample.objects())
                entries.append(
                    (
                        str(item.get("title") or "Custom shape"),
                        c.node.get("style", ""),
                        max(1, num(item.get("w"), 100)),
                        max(1, num(item.get("h"), 60)),
                        copied,
                        x,
                        y,
                    )
                )
            except Exception:
                continue
        if not entries:
            raise ValueError("No editable entries found.")
        self.section(path.stem, entries, custom=True)
        self.canvas.message.emit(f"Loaded {len(entries)} entries, skipped {len(raw) - len(entries)}.")

    def insert(self, key, point):
        if key not in self.entries:
            return
        title, style, w, h, *extra = self.entries[key]
        c = self.canvas
        d = c.doc
        c.finish()
        origin = c.snap_point(point - P(w / 2, h / 2))

        def add():
            x, y = origin.x(), origin.y()
            if extra:
                items, left, top = extra
                d.paste(items, x - left, y - top)
            elif "edgeStyle=" in style:
                d.connect((x, y + h), (x + w, y), style + ";")
            else:
                label = (
                    "Text" if style.startswith("text") else title if style.startswith("swimlane") else ""
                )
                d.add(x, y, w, h, style + ";whiteSpace=wrap;html=1;", label)
            if not extra and d.selected():
                obj = d.selected()[0]
                if obj.edge in c.defaults:
                    obj.style(**c.defaults[obj.edge])
                if obj.s.get("childLayout") == "stackLayout":
                    labels = (
                        ["+ field: type", "+ method(): type"]
                        if title == "Class"
                        else ["Row 1", "Row 2", "Row 3"]
                    )
                    for i, text in enumerate(labels):
                        key = d.add(
                            0,
                            26 * (i + 1),
                            w,
                            26,
                            "shape=partialRectangle;top=0;align=left;spacingLeft=6;",
                            text,
                        )
                        d.cells[key].node.set("parent", obj.id)
                    d.sel = [obj.id]

        c.change(add)
        c.setFocus()
        if style.startswith("text") and not extra:
            c.begin_label()


class Inspector(QTabWidget):
    """Reflect the selected cell without overwriting unsupported style fields."""

    def __init__(self, canvas):
        super().__init__()
        self.canvas = canvas
        self.syncing = False
        self.setMinimumWidth(252)
        self.colors = {}
        self.flags = {}
        self.choices = {}
        self.geometry_fields = {}
        for title in ("Style", "Diagram"):
            area = QScrollArea()
            area.setWidgetResizable(True)
            panel = QWidget()
            layout = stack(panel)
            area.setWidget(panel)
            self.addTab(area, title)
            if title == "Style":
                self.style_panel(layout)
            else:
                self.diagram_panel(layout)
            layout.addStretch()
        self.currentChanged.connect(lambda _: self.sync())
        self.last = None

    def combo(self, v, name, key, entries):
        v.addWidget(QLabel(name))
        control = QComboBox()
        for label, value in entries:
            control.addItem(label, value)
        control.activated.connect(lambda _: self.apply(**{key: control.currentData()}))
        self.choices[key] = control
        v.addWidget(control)
        return control

    def spinner(self, key, low, high, suffix=""):
        w = QDoubleSpinBox()
        w.setRange(low, high)
        w.setDecimals(1)
        w.setSuffix(suffix)
        w.setKeyboardTracking(False)
        w.valueChanged.connect(lambda x: self.number(key, x))
        self.geometry_fields[key] = w
        return w

    def flag(self, label, key, on="1", off="0", default="0"):
        option = QCheckBox(label)
        self.flags[key] = (option, on, default)

        def update(checked):
            if key == "html":
                from html import escape

                def convert():
                    for c in self.canvas.doc.selected():
                        if (c.s.get("html") == "1") == checked:
                            continue
                        value = c.label
                        c.style(html=int(checked))
                        c.owner.set(c.key, escape(value).replace("\n", "<br>") if checked else value)

                self.canvas.change(convert)
            else:
                self.apply(**{key: on if checked else off})

        option.clicked.connect(update)
        return option

    def style_panel(self, v):
        self.summary = heading("Selection")
        v.addWidget(self.summary)
        for label, key in [("Fill", "fillColor"), ("Stroke", "strokeColor"), ("Text", "fontColor")]:
            b = button(label, lambda k=key: self.pick(k))
            self.colors[key] = b
            none = button("None", lambda k=key: self.apply(**{k: "none"}))
            none.setFixedWidth(54)
            v.addLayout(row(QLabel(label), b, none))
        chips = QGridLayout()
        chips.setSpacing(5)
        for i, (fill, line) in enumerate(
            [
                ("#dae8fc", "#6c8ebf"),
                ("#d5e8d4", "#82b366"),
                ("#fff2cc", "#d6b656"),
                ("#f8cecc", "#b85450"),
                ("#e1d5e7", "#9673a6"),
                ("#ffe6cc", "#d79b00"),
                ("#c8f3f4", "#26959c"),
                ("#f5f5f5", "#666666"),
                ("#333d4c", "#a4b1c6"),
                ("#152e52", "#629cf0"),
            ]
        ):
            b = button(
                "",
                lambda f=fill, s=line: self.apply(
                    fillColor=f,
                    strokeColor=s,
                    fontColor="#152536" if QColor(f).lightness() > 150 else "#ffffff",
                ),
            )
            b.setToolTip(fill)
            b.setFixedSize(32, 24)
            b.setStyleSheet(f"background:{fill}; border:1px solid {line};border-radius:5px;")
            chips.addWidget(b, i // 5, i % 5)
        v.addLayout(chips)
        v.addLayout(row(QLabel("Width"), self.spinner("strokeWidth", 0.1, 50, " pt")))
        v.addLayout(row(QLabel("Opacity"), self.spinner("opacity", 0, 100, " %")))
        self.dash = QCheckBox("Dashed")
        self.round = QCheckBox("Rounded")
        self.dash.clicked.connect(lambda x: self.apply(dashed=int(x)))
        self.round.clicked.connect(lambda x: self.apply(rounded=int(x)))
        v.addLayout(row(self.dash, self.round))
        v.addLayout(
            row(self.flag("Shadow", "shadow"), self.flag("Fixed ratio", "aspect", "fixed", "variable"))
        )
        v.addLayout(
            row(
                button("Gradient…", lambda: self.pick("gradientColor")),
                button("Clear", lambda: self.apply(gradientColor=None)),
            )
        )
        self.combo(
            v,
            "Gradient direction",
            "gradientDirection",
            [(a.title(), a) for a in ("south", "north", "east", "west")],
        )
        v.addWidget(heading("Text"))
        self.family = QComboBox()
        self.family.setMinimumContentsLength(6)
        self.family.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
        self.family.addItems(["Segoe UI", "Arial", "Calibri", "Consolas", "Georgia", "Times New Roman"])
        self.family.textActivated.connect(lambda text: self.apply(fontFamily=text))
        v.addLayout(row(self.family, self.spinner("fontSize", 4, 300)))
        v.addLayout(
            row(
                *[
                    button(n, lambda bit=bit: self.fontbit(bit))
                    for n, bit in [("B", 1), ("I", 2), ("U", 4), ("S", 8)]
                ]
            )
        )
        v.addLayout(
            row(*[button(n, lambda a=n: self.apply(align=a.lower())) for n in ["Left", "Center", "Right"]])
        )
        v.addLayout(
            row(self.flag("Word wrap", "whiteSpace", "wrap", "nowrap"), self.flag("Formatted", "html"))
        )
        self.combo(
            v, "Vertical alignment", "verticalAlign", [(a.title(), a) for a in ("middle", "top", "bottom")]
        )
        v.addLayout(row(QLabel("Spacing"), self.spinner("spacing", 0, 100, " pt")))
        for label, key in [
            ("Text background", "labelBackgroundColor"),
            ("Text border", "labelBorderColor"),
        ]:
            v.addLayout(
                row(
                    button(label + "…", lambda k=key: self.pick(k)),
                    button("Clear", lambda k=key: self.apply(**{k: None})),
                )
            )
        self.edgePanel = QWidget()
        ev = stack(self.edgePanel)
        ev.setContentsMargins(0, 0, 0, 0)
        ev.addWidget(heading("Connector"))
        self.route = self.combo(
            ev,
            "Path",
            "edgeStyle",
            [
                ("Elbow", "orthogonalEdgeStyle"),
                ("Straight", "none"),
                ("Entity relation", "entityRelationEdgeStyle"),
                ("Segment", "segmentEdgeStyle"),
            ],
        )
        arrows = [
            (a, a)
            for a in [
                "none",
                "classic",
                "block",
                "open",
                "diamond",
                "oval",
                "classicThin",
                "blockThin",
                "openThin",
                "diamondThin",
                "ERone",
                "ERmany",
                "ERmandOne",
                "ERzeroToOne",
                "ERzeroToMany",
                "ERoneToMany",
            ]
        ]
        self.begin = self.combo(ev, "Start", "startArrow", arrows)
        self.end = self.combo(ev, "End", "endArrow", arrows)
        ev.addLayout(
            row(
                self.flag("Fill start", "startFill", default="1"),
                self.flag("Fill end", "endFill", default="1"),
            )
        )
        ev.addWidget(self.flag("Curved", "curved"))
        for key in ("start", "end"):
            ev.addLayout(row(QLabel(key.title() + " size"), self.spinner(key + "Size", 2, 100)))
            ev.addLayout(
                row(
                    button("Line color…", lambda k=key: self.pick(k + "StrokeColor")),
                    button("Fill color…", lambda k=key: self.pick(k + "FillColor")),
                )
            )
        v.addWidget(self.edgePanel)
        self.boxPanel = QWidget()
        g = QGridLayout(self.boxPanel)
        g.setContentsMargins(0, 0, 0, 0)
        for i, (key, label) in enumerate([("x", "X"), ("y", "Y"), ("width", "W"), ("height", "H")]):
            g.addWidget(QLabel(("Left", "Top", "Width", "Height")[i]), i, 0)
            g.addWidget(self.spinner(key, 2 if i > 1 else -100000, 100000), i, 1)
        g.addWidget(QLabel("Angle"), 4, 0)
        g.addWidget(self.spinner("rotation", -360, 360, "°"), 4, 1)
        v.addWidget(heading("Geometry"))
        v.addWidget(self.boxPanel)

    def diagram_panel(self, v):
        v.addWidget(heading("Canvas"))
        for key, label in [
            ("grid", "Show grid"),
            ("snap", "Snap to grid"),
            ("guides", "Alignment guides"),
            ("dark", "Dark canvas"),
        ]:
            w = QCheckBox(label)
            w.setChecked(getattr(self.canvas, key))
            w.clicked.connect(lambda value, k=key: self.view_option(k, value))
            v.addWidget(w)
            setattr(self, key, w)
        v.addLayout(row(QLabel("Spacing"), self.spinner("gridSize", 2, 200, " pt")))
        v.addWidget(heading("Page size"))
        v.addLayout(
            row(
                button("Background…", self.background),
                button(
                    "Reset",
                    lambda: self.canvas.change(
                        lambda: self.canvas.doc.graph.attrib.pop("background", None)
                    ),
                ),
            )
        )
        self.page_shadow = QCheckBox("Page shadow")
        self.page_shadow.clicked.connect(
            lambda value: self.canvas.change(lambda: self.canvas.doc.graph.set("shadow", str(int(value))))
        )
        v.addWidget(self.page_shadow)
        for key, name in [("pageWidth", "Width"), ("pageHeight", "Height")]:
            v.addLayout(row(QLabel(name), self.spinner(key, 10, 100000, " pt")))
        v.addLayout(
            row(
                button("Letter", lambda: self.sheet(850, 1100)),
                button("A4", lambda: self.sheet(827, 1169)),
                button("Swap", self.swap),
            )
        )
        v.addWidget(heading("Layers"))
        self.layers = QListWidget()
        self.layers.currentRowChanged.connect(self.activate_layer)
        self.layers.itemDoubleClicked.connect(lambda _: self.layer_op("rename"))
        v.addWidget(self.layers)
        v.addLayout(
            row(
                button("+ Layer", lambda: self.layer_op("new")),
                button("Show / hide", lambda: self.layer_op("visible")),
            )
        )
        v.addLayout(
            row(
                button("Lock", lambda: self.layer_op("lock")),
                button("Move here", lambda: self.layer_op("move")),
            )
        )
        self.autosave = QCheckBox("Autosave local drawings")
        v.addWidget(self.autosave)
        self.autosave.setToolTip("Automatically save .drawio and XML files after editing.")

    def background(self):
        graph = self.canvas.doc.graph
        color = QColorDialog.getColor(QColor(graph.get("background", "#ffffff")), self)
        if color.isValid():
            self.canvas.change(lambda: graph.set("background", color.name()))

    def sheet(self, w, h):
        self.canvas.change(lambda: put(self.canvas.doc.graph, pageWidth=w, pageHeight=h))

    def swap(self):
        graph = self.canvas.doc.graph
        self.sheet(graph.get("pageHeight", "1100"), graph.get("pageWidth", "850"))

    def activate_layer(self, i):
        if not self.syncing and i >= 0:
            self.canvas.doc.layer = self.canvas.doc.layers[i]

    def layer_op(self, op):
        d = self.canvas.doc
        c = d.cells.get(d.layer)
        if op in ("new", "rename"):
            name, ok = QInputDialog.getText(
                self,
                "Layer",
                "Name",
                text=c.label if op == "rename" and c else "Layer " + str(1 + len(d.layers)),
            )
            if not ok or not name:
                return

        def change():
            if op == "new":
                d.layer = uid()
                ET.SubElement(d.root, "mxCell", id=d.layer, parent="0", value=name)
            elif c:
                if op == "rename":
                    c.rename(name)
                elif op == "lock":
                    c.style(locked=int(not d.locked(c)))
                elif op == "visible":
                    c.node.set("visible", "0" if d.visible(c) else "1")
                elif op == "move" and not d.locked(c):
                    for obj in d.top():
                        if obj.parent in d.layers:
                            obj.node.set("parent", d.layer)
                if op in ("lock", "visible"):
                    d.sel = []

        self.canvas.change(change)

    def view_option(self, key, value):
        setattr(self.canvas, key, value)
        if key in ("grid", "guides"):
            self.canvas.change(lambda: self.canvas.doc.graph.set(key, str(int(value))))
        self.canvas.update()

    def number(self, key, x):
        if self.syncing:
            return
        d = self.canvas.doc

        def change():
            if key in ("gridSize", "pageWidth", "pageHeight"):
                put(d.graph, **{key: x})
                return
            for c in d.selected():
                if key in ("x", "y"):
                    put(c.geo(), **{key: x})
                elif key in ("width", "height"):
                    _, _, w, h = c.rect()
                    if c.s.get("aspect") == "fixed" and min(w, h) > 0:
                        factor = x / (w if key == "width" else h)
                        d.resize(c, w * factor, h * factor)
                    else:
                        d.resize(c, x if key == "width" else w, x if key == "height" else h)
                else:
                    c.style(**{key: f"{x:g}"})

        self.canvas.change(change)

    def apply(self, **values):
        if not self.syncing:
            self.canvas.change(lambda: [c.style(**values) for c in self.canvas.doc.selected()])

    def fontbit(self, bit):
        self.canvas.change(
            lambda: [
                c.style(fontStyle=int(num(c.s.get("fontStyle"))) ^ bit) for c in self.canvas.doc.selected()
            ]
        )

    def pick(self, key):
        c = next(iter(self.canvas.doc.selected()), None)
        if c:
            color = QColorDialog.getColor(QColor(c.s.get(key, "#ffffff")), self)
            if color.isValid():
                self.apply(**{key: color.name()})

    def sync(self):
        if self.syncing:
            return
        self.syncing = True
        try:
            d = self.canvas.doc
            selection = d.selected(True)
            self.page_shadow.setChecked(d.graph.get("shadow") == "1")
            if bool(selection) != self.last:
                self.setCurrentIndex(0 if selection else 1)
                self.last = bool(selection)
            self.layers.clear()
            for i, key in enumerate(d.layers):
                l = d.cells[key]
                self.layers.addItem(
                    ("○  " if not d.visible(l) else "●  ")
                    + (l.label or "Background")
                    + ("   · locked" if d.locked(l) else "")
                )
                if key == d.layer:
                    self.layers.setCurrentRow(i)
            for k in ("grid", "guides"):
                val = d.graph.get(k, "1") != "0"
                setattr(self.canvas, k, val)
                getattr(self, k).setChecked(val)
            for key, default in [("gridSize", 10), ("pageWidth", 850), ("pageHeight", 1100)]:
                self.geometry_fields[key].setValue(num(d.graph.get(key), default))
            self.widget(0).setEnabled(bool(d.selected()))
            if not selection:
                return
            c = selection[0]
            s = c.s
            self.summary.setText(
                "Connector" if c.edge else "Shape" if len(selection) == 1 else f"{len(selection)} selected"
            )
            self.edgePanel.setVisible(c.edge)
            self.boxPanel.setVisible(not c.edge)
            for key, b in self.colors.items():
                b.setText(s.get(key, "Default")[:12])
            self.dash.setChecked(s.get("dashed") == "1")
            self.round.setChecked(s.get("rounded") == "1")
            self.family.setCurrentText(s.get("fontFamily", "Segoe UI"))
            for key, (field, on, default) in self.flags.items():
                field.setChecked(s.get(key, default) == on)
            for key in ("gradientDirection", "verticalAlign"):
                field = self.choices[key]
                field.setCurrentIndex(field.findData(s.get(key, field.itemData(0))))
            for key, default in [("startSize", 6), ("endSize", 6), ("spacing", 0)]:
                self.geometry_fields[key].setValue(num(s.get(key), default))
            for field, key, default in [
                (self.route, "edgeStyle", "none"),
                (self.begin, "startArrow", "none"),
                (self.end, "endArrow", "classic"),
            ]:
                field.setCurrentIndex(field.findData(s.get(key, default)))
            for key, val in zip(("x", "y", "width", "height"), c.rect()):
                self.geometry_fields[key].setValue(val)
            for key, default in [("rotation", 0), ("strokeWidth", 1), ("opacity", 100), ("fontSize", 12)]:
                self.geometry_fields[key].setValue(num(s.get(key), default))
        finally:
            self.syncing = False
