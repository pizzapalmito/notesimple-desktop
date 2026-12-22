"""Check the frozen editor directly and prepare an isolated NoteSimple note."""

import base64
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
exe = Path(sys.argv[1]).resolve() / "resources" / "MermaidEditor.exe"
out = Path(tempfile.mkdtemp(prefix="installed-", dir=root / "output"))
source = root / "examples" / "review.drawio"


def run(*args):
    subprocess.run([exe, *args], cwd=out, check=True, timeout=30)


run(source, "--screenshot", "editor.png")
assert (out / "editor.png").stat().st_size > 10000
for ext in ["svg", "png", "pdf", "jpg", "drawio"]:
    target = out / ("preview." + ext)
    run(
        "-x",
        source,
        "-o",
        target,
        "-b",
        "12",
        *(["-a"] if ext == "pdf" else []),
        *(["-e"] if ext != "jpg" else []),
    )
    assert target.stat().st_size > 100
    if ext == "jpg":
        assert target.read_bytes().startswith(b"\xff\xd8")
        continue
    raw = target.with_suffix("." + ext + ".xml")
    run("-x", target, "-o", raw, "-u")
    doc = ElementTree.parse(raw)
    assert len(doc.findall("diagram")) == 2
    assert doc.find(".//mxCell[@id='intake']").get("value") == "Intake"
    assert doc.find(".//mxCell[@id='finish']").get("value") == "Done"
run("-x", root / "tests" / "legacy-note.svg", "-o", "legacy.xml", "-u")
assert "ReadEdit" in (out / "legacy.xml").read_text(encoding="utf8")
data = base64.b64encode(b"<!-- NoteSimple Flowfly v1 -->" + (out / "preview.svg").read_bytes()).decode()
(out / "Preview review.md").write_text(
    "# Mermaid Editor acceptance\n\n![1.00](data:image/svg+xml;base64," + data + ")\n\nKeep both pages.\n",
    encoding="utf8",
)
print("PASS: installed editor screenshot, editable SVG, PNG, PDF, drawio, JPEG and prior native SVG.")
print(out)
