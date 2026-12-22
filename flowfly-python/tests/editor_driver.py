"""Exercise the real Qt editor using NoteSimple's disposable exchange file."""

import os
import sys
from pathlib import Path

os.environ["QT_QPA_PLATFORM"] = "offscreen"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PyQt6.QtCore import QPointF, Qt
from PyQt6.QtTest import QTest
from PyQt6.QtWidgets import QApplication

from logic.model import Drawing
from ui import ensure_fonts
from ui.main_window import Window

if "--export" in sys.argv:
    from main import main

    raise SystemExit(main())

path = Path(sys.argv[1])
if path.name != "NoteSimple.drawio" or not path.parent.name.startswith("drawing-"):
    raise ValueError("Expected a temporary NoteSimple exchange file.")
app = QApplication([])
ensure_fonts(app)
window = Window(Drawing(path.read_bytes()), path)
window.resize(1360, 820)
window.show()
app.processEvents()
canvas = window.canvas
canvas.fit()
assert canvas.doc.cells["intake"].label == "Intake"
QTest.mouseDClick(canvas, Qt.MouseButton.LeftButton, pos=canvas.view(QPointF(170, 180)).toPoint())
assert canvas.editor.isVisible()
QTest.keyClicks(canvas.editor, "Verified")
QTest.keyClick(canvas.editor, Qt.Key.Key_S, Qt.KeyboardModifier.ControlModifier)
app.processEvents()
assert Drawing(path.read_bytes()).cells["intake"].label == "Verified"
window.close()
