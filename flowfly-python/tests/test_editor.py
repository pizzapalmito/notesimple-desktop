"""Exercise the fresh port using a historical two-page drawing and Qt events."""

import os

os.environ["QT_QPA_PLATFORM"] = "offscreen"
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from PyQt6.QtCore import QPointF, Qt
from PyQt6.QtGui import QImage
from PyQt6.QtSvg import QSvgRenderer
from PyQt6.QtTest import QTest
from PyQt6.QtWidgets import QApplication

from logic.files import atomic, parse, serialize
from logic.model import Drawing
from ui import ensure_fonts
from ui.exporter import render
from ui.main_window import Window
from ui.shapes import PALETTES

app = QApplication.instance() or QApplication([])
ensure_fonts(app)
fixture = (Path(__file__).resolve().parents[1] / "examples/review.drawio").read_bytes()
B = Qt.MouseButton.LeftButton
K = Qt.Key
M = Qt.KeyboardModifier


class Compatibility(TestCase):
    def setUp(self):
        self.doc = Drawing(fixture)

    def test_drawio_xml_and_containers(self):
        d = self.doc
        d.cells["intake"].rename("Δ & <check> ✓")
        for fmt in ["drawio", "xml", "svg", "png", "pdf"]:
            with self.subTest(fmt=fmt):
                data = render(d, fmt, embed=True, border=12, all_pages=fmt == "pdf")
                saved = Drawing(data)
                self.assertEqual(saved.cells["intake"].label, "Δ & <check> ✓")
                self.assertEqual(saved.cells["flow"].node.get("target"), "decision")
                self.assertEqual(len(saved.pages), 2)
                self.assertEqual(saved.pages[1].find('.//mxCell[@id="finish"]').get("value"), "Done")
                if fmt == "svg":
                    self.assertTrue(data.startswith(b"<svg "))
                    self.assertIn(b' content="', data)
                    self.assertTrue(QSvgRenderer(data).isValid())
                elif fmt == "pdf":
                    self.assertEqual(data.count(b"/Type /Page\n"), 2)

    def test_noneditable_images(self):
        for fmt in ("png", "jpg", "jpeg"):
            data = render(self.doc, fmt, transparent=True)
            self.assertFalse(QImage.fromData(data).isNull())
            with self.assertRaises(ValueError):
                parse(data)

    def test_previous_native_note(self):
        data = Path(__file__).with_name("legacy-note.svg").read_bytes()
        d = Drawing(data)
        self.assertEqual(d.cells["2"].label, "ReadEdit")
        d.cells["2"].rename("Revised")
        self.assertEqual(Drawing(render(d, "svg", embed=True)).cells["2"].label, "Revised")

    def test_extensions(self):
        data = (
            fixture.replace(b"<mxfile>", b'<mxfile xmlns:ac="urn:asset"><ac:data a="1"/>')
            .replace(b'<mxCell id="intake"', b'<object id="intake" label="A" equipment="001"><mxCell')
            .replace(b"</mxCell>", b"<ac:flag/></mxCell></object>", 1)
        )
        doc = Drawing(data)
        doc.cells["intake"].rename("B")
        root = parse(serialize(doc.doc, True))
        self.assertIsNotNone(root.find("{urn:asset}data"))
        self.assertIsNotNone(root.find(".//{urn:asset}flag"))
        self.assertEqual(root.find(".//object").attrib, {"id": "intake", "label": "B", "equipment": "001"})

    def test_atomic_save(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "original.drawio"
            atomic(path, fixture)
            with patch("pathlib.Path.replace", side_effect=PermissionError):
                with self.assertRaises(PermissionError):
                    atomic(path, b"bad")
            self.assertEqual(path.read_bytes(), fixture)
            other = atomic(path, b"second", True)
            self.assertNotEqual(path, other)
            self.assertEqual(other.read_bytes(), b"second")

    def test_reject_invalid_input(self):
        for bad in (
            b"<!DOCTYPE mxfile><mxfile/>",
            b"<mxfile/>",
            b"<svg/>",
            b"<mxfile><diagram>eA==</diagram></mxfile>",
        ):
            with self.assertRaises(Exception):
                Drawing(bad)

    def test_history_groups_links(self):
        d = self.doc
        d.sel = ["decision", "intake"]
        d.change(d.group)
        group = d.sel[0]
        self.assertEqual(d.cells["flow"].parent, group)
        self.assertEqual(d.bounds(d.cells["intake"]), (110, 150, 120, 60))
        d.change(lambda: d.paste(d.copy()))
        cloned = d.sel[0]
        edge = next(c for c in d.cells.values() if c.parent == cloned and c.edge)
        self.assertNotEqual(edge.node.get("target"), "decision")
        self.assertEqual(d.cells[edge.node.get("source")].parent, cloned)
        d.change(d.ungroup)
        self.assertNotIn(cloned, d.cells)
        d.undo()
        self.assertIn(cloned, d.cells)
        d.undo(True)
        self.assertNotIn(cloned, d.cells)

    def test_metadata_and_hierarchy(self):
        d = Drawing(fixture.replace(b"<mxfile>", b'<mxfile compressed="true" pages="1">'))
        self.assertIn(b'compressed="false" pages="2"', d.dump())
        self.assertIn(b'compressed="true" pages="2"', serialize(d.doc, True))
        with self.assertRaises(ValueError):
            Drawing(fixture.replace(b'parent="1"', b'parent="intake"', 1))

    def test_all_stencils(self):
        d = Drawing()
        for category in PALETTES.values():
            for title, s, w, h in category:
                x, y = divmod(len(d.objects()), 10)
                if "edgeStyle" in s:
                    d.connect((x * 300, y * 300), (x * 300 + w, y * 300 + h), s)
                else:
                    d.add(x * 300, y * 300, w, h, s)
        self.assertTrue(QSvgRenderer(render(d, "svg")).isValid())

    def test_pages(self):
        d = self.doc
        d.change(lambda: d.page_action("duplicate", "Clone"))
        d.change(lambda: d.cells["intake"].rename("Check"))
        d.change(lambda: d.page_action("delete"))
        d.undo()
        self.assertEqual(d.cells["intake"].label, "Check")
        self.assertEqual(d.pages[0].find('.//mxCell[@id="intake"]').get("value"), "Intake")


class Editor(TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        path = Path(self.temp.name) / "drawing-test" / "NoteSimple.drawio"
        path.parent.mkdir()
        path.write_bytes(fixture)
        self.window = Window(Drawing(fixture), path)
        self.window.resize(1360, 820)
        self.window.show()
        app.processEvents()
        self.c = self.window.canvas
        self.c.fit()
        self.d = self.c.doc

    def tearDown(self):
        self.c.edit_id = None
        self.d.saved = self.d.dump()
        self.window.close()
        self.window.deleteLater()
        app.processEvents()
        self.temp.cleanup()

    def at(self, x, y):
        return self.c.view(QPointF(x, y)).toPoint()

    def test_notesimple_identity(self):
        self.assertTrue(self.window.windowTitle().endswith(" — Mermaid Editor"))
        self.assertFalse(self.window.windowIcon().pixmap(32, 32).isNull())

    def test_autosave_protects_external_revision(self):
        self.window.inspector.autosave.setChecked(True)
        self.c.change(lambda: self.d.cells["intake"].rename("Local revision"))
        external = fixture.replace(b"Intake", b"External revision")
        self.window.path.write_bytes(external)
        self.window.auto()
        self.assertEqual(self.window.path.read_bytes(), external)
        self.assertFalse(self.window.inspector.autosave.isChecked())
        self.assertNotEqual(self.d.dump(), self.d.saved)

    def test_narrow_inspector_and_formats(self):
        self.window.resize(1160, 700)
        inspector = self.window.inspector
        for key in ["intake", "flow"]:
            self.d.sel = [key]
            self.window.sync()
            app.processEvents()
            self.assertEqual(inspector.widget(0).horizontalScrollBar().maximum(), 0)
        inspector.flags["endFill"][0].click()
        self.assertEqual(self.d.cells["flow"].s["endFill"], "0")
        self.d.sel = ["intake"]
        self.window.sync()
        inspector.flags["aspect"][0].click()
        inspector.geometry_fields["width"].setValue(240)
        self.assertEqual(self.d.cells["intake"].rect()[2:], (240, 120))
        inspector.flags["html"][0].click()
        self.assertEqual(self.d.cells["intake"].label, "Intake")

    def test_stack_scratchpad_and_style(self):
        p = self.window.palette
        key = next(k for k, v in p.entries.items() if v[0] == "Class")
        p.insert(key, QPointF(320, 390))
        group = self.d.selected()[0]
        self.assertEqual(len([c for c in self.d.cells.values() if c.parent == group.id]), 2)
        self.window.inspector.apply(fillColor="#99ff99")
        self.window.set_default()
        self.window.copy_style()
        p.scratch()
        p.insert(p.custom_sections[0][2][0][0].key, QPointF(550, 390))
        self.assertEqual(len(self.d.objects()), 9)
        p.insert("0", QPointF(620, 170))
        self.assertEqual(self.d.selected()[0].s["fillColor"], "#99ff99")
        self.d.sel = ["decision"]
        self.window.paste_style()
        self.assertEqual(self.d.cells["decision"].s["fillColor"], "#99ff99")
        self.assertEqual(self.d.cells["decision"].s["shape"], "rhombus")
        self.d.sel = [group.id]
        self.window.navigate("Collapse")
        self.assertEqual(len(self.d.objects()), 8)
        self.window.navigate("Enter group")
        self.assertEqual(self.d.selected()[0].parent, group.id)

    def test_autosize_and_delete_preserving_line(self):
        self.d.cells["intake"].style(autosize=1)
        self.c.begin_label(self.d.cells["intake"])
        self.c.editor.setText("A much longer title for the intake workflow")
        self.window.save()
        self.assertGreater(Drawing(self.window.path.read_bytes()).cells["intake"].rect()[2], 120)
        self.window.delete.trigger()
        self.assertNotIn("intake", self.d.cells)
        self.assertIsNone(self.d.cells["flow"].node.get("source"))
        self.assertIsNotNone(self.d.cells["flow"].g.find("mxPoint[@as='sourcePoint']"))

    def test_layouts_cycles_and_page_move(self):
        from logic.operations import arrange_graph, move_page

        d = self.d
        d.connect("decision", "intake")
        d.add(500, 100, 90, 60, "ellipse")
        d.sel = []
        for mode in [
            "Grid",
            "Circle",
            "Vertical tree",
            "Horizontal tree",
            "Vertical flow",
            "Horizontal flow",
        ]:
            initial = d.dump()
            d.change(lambda: arrange_graph(d, mode))
            coords = [c.rect()[:2] for c in d.objects() if c.vertex]
            self.assertEqual(len(set(coords)), 3)
            d.undo()
            self.assertEqual(d.dump(), initial)
        d.change(lambda: move_page(d, 1))
        self.assertEqual(d.pages[0].get("name"), "Notes")
        d.undo()
        self.assertEqual(d.pages[0].get("name"), "Review")

    def test_view_modes_and_ports(self):
        self.window.outline.show()
        app.processEvents()
        for mode in ["Fit page", "Fit page width", "Fit two pages"]:
            self.window.fit_sheet(mode)
            self.assertGreater(self.c.scale, 0)
        self.window.outline.hide()
        app.processEvents()
        self.c.fit()
        self.d.sel = ["intake"]
        self.c.points = True
        self.drag(230, 180, 400, 180)
        self.assertEqual(self.d.selected()[0].s["exitX"], "1")
        self.assertEqual(self.d.selected()[0].node.get("target"), "decision")

    def drag(self, x, y, a, b):
        QTest.mousePress(self.c, B, pos=self.at(x, y))
        QTest.mouseMove(self.c, self.at(a, b))
        QTest.mouseRelease(self.c, B, pos=self.at(a, b))

    def test_pointer_drag_resize_undo(self):
        self.drag(170, 180, 200, 220)
        self.assertEqual(self.d.cells["intake"].rect(), (140, 190, 120, 60))
        self.drag(260, 250, 300, 290)
        self.assertEqual(self.d.cells["intake"].rect(), (140, 190, 160, 100))
        QTest.keyClick(self.c, K.Key_Z, M.ControlModifier)
        self.assertEqual(self.d.cells["intake"].rect(), (140, 190, 120, 60))

    def test_connect_and_move_endpoint(self):
        self.window.tool("Connect")
        self.drag(170, 180, 400, 180)
        edge = self.d.selected()[0]
        self.assertEqual(edge.node.get("source"), "intake")
        self.assertEqual(edge.node.get("target"), "decision")
        self.window.tool("Select")
        self.drag(350, 180, 500, 320)
        self.assertIsNone(self.d.cells[edge.id].node.get("target"))

    def test_label_save_reopen(self):
        QTest.mouseDClick(self.c, B, pos=self.at(170, 180))
        self.assertTrue(self.c.editor.isVisible())
        QTest.keyClicks(self.c.editor, "Reviewed")
        QTest.keyClick(self.c.editor, K.Key_S, M.ControlModifier)
        app.processEvents()
        reloaded = Drawing(self.window.path.read_bytes())
        self.assertEqual(reloaded.cells["intake"].label, "Reviewed")
        self.assertEqual(len(reloaded.pages), 2)
        self.assertFalse(self.c.editor.isVisible())

    def test_waypoints(self):
        self.d.sel = ["flow"]
        self.c.waypoint(self.d.cells["flow"], QPointF(290, 240))
        self.drag(290, 240, 310, 270)
        self.assertEqual(self.c.handles()["bend0"], QPointF(310, 270))
        self.c.waypoint(self.d.cells["flow"])
        self.assertNotIn("bend0", self.c.handles())
        self.d.undo()
        self.assertEqual(self.c.handles()["bend0"], QPointF(310, 270))

    def test_duplicate_and_delete(self):
        QTest.mouseClick(self.c, B, pos=self.at(170, 180))
        QTest.keyClick(self.c, K.Key_D, M.ControlModifier)
        self.assertEqual(len(self.d.objects()), 4)
        QTest.keyClick(self.c, K.Key_Delete)
        self.assertEqual(len(self.d.objects()), 3)

    def test_pending_label_page_change(self):
        self.c.begin_label(self.d.cells["intake"])
        self.c.editor.setText("Hold me")
        self.window.switch(1)
        self.window.switch(0)
        self.assertEqual(self.d.cells["intake"].label, "Hold me")

    def test_palette_style(self):
        self.window.palette.insert("0", QPointF(540, 380))
        self.window.inspector.apply(fillColor="#f00")
        self.assertEqual(self.d.selected()[0].s["fillColor"], "#f00")
        self.window.inspector.geometry_fields["width"].setValue(134)
        self.assertEqual(self.d.selected()[0].rect()[2], 134)

    def test_embedded_image(self):
        from ui.images import embedded, insert_image

        insert_image(self.c, render(self.d, "png"))
        c = self.d.selected()[0]
        self.assertIsNotNone(embedded(c.s["image"]))
        self.assertIsNone(embedded("https://example.invalid/file.png"))
        self.assertIn(b"<image", render(self.d, "svg"))
        self.assertEqual(Drawing(render(self.d, "drawio")).cells[c.id].s["image"], c.s["image"])

    def test_locked_layer_blocks_insertion(self):
        self.window.inspector.layer_op("lock")
        QTest.mouseDClick(self.c, B, pos=self.at(400, 400))
        self.assertEqual(len(self.d.objects()), 3)
        self.assertFalse(self.c.editor.isVisible())


if __name__ == "__main__":
    unittest.main()
