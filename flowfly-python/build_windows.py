"""Build a directory-based Windows runtime in a new staging directory."""

import importlib.metadata as metadata
import json
import re
import subprocess
import sys
import tempfile
from hashlib import sha256
from pathlib import Path

from version import VERSION


def build():
    if sys.platform != "win32" or sys.version_info[:2] != (3, 12) or sys.maxsize <= 2**32:
        raise RuntimeError("Build with 64-bit Python 3.12 on Windows.")
    root = Path(__file__).resolve().parent
    output = root / "output"
    output.mkdir(exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix="package-", dir=output))
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)-alpha\.(\d+)", VERSION)
    if not match:
        raise ValueError("Review Windows version metadata for a new release channel.")
    numeric = tuple(map(int, match.groups()))
    fields = {
        "CompanyName": "Liel R.",
        "FileDescription": "NoteSimple Mermaid Editor",
        "FileVersion": VERSION,
        "ProductName": "NoteSimple",
        "ProductVersion": VERSION,
        "InternalName": "MermaidEditor",
        "OriginalFilename": "MermaidEditor.exe",
    }
    strings = ",".join(f"StringStruct({k!r},{v!r})" for k, v in fields.items())
    info = stage / "version.txt"
    info.write_text(
        f"""VSVersionInfo(ffi=FixedFileInfo(filevers={numeric},prodvers={numeric},mask=63,flags=2,OS=262148,fileType=1,subtype=0,date=(0,0)),kids=[StringFileInfo([StringTable('040904B0',[{strings}])]),VarFileInfo([VarStruct('Translation',[1033,1200])])])""",
        encoding="utf8",
    )
    subprocess.run(
        [
            sys.executable,
            "-m",
            "PyInstaller",
            "--onedir",
            "--windowed",
            "--noupx",
            "--name",
            "MermaidEditor",
            "--contents-directory",
            "editor-runtime",
            "--version-file",
            str(info),
            "--icon",
            str(root.parent / "assets" / "app.ico"),
            "--add-data",
            str(root.parent / "assets" / "app.ico") + ":assets",
            "--specpath",
            str(stage),
            "--workpath",
            str(stage / "work"),
            "--distpath",
            str(stage / "dist"),
            str(root / "main.py"),
        ],
        cwd=root,
        check=True,
    )
    folder = stage / "dist" / "MermaidEditor"
    notices = [
        "NoteSimple Mermaid Editor " + VERSION,
        "Internal evaluation build. See the source and licenses before distribution.",
    ]
    for name in ("PyQt6", "PyQt6-Qt6", "PyQt6-sip", "PyInstaller"):
        dist = metadata.distribution(name)
        notices.append(
            f"{name} {dist.version} {dist.metadata.get('License-Expression') or dist.metadata.get('License') or ''}"
        )
        for file in dist.files or []:
            if ".dist-info/" in str(file) and file.name.lower().startswith(("license", "copying", "gpl")):
                notices.append(file.locate().read_text(encoding="utf-8", errors="replace"))
    notices.append((Path(sys.base_prefix) / "LICENSE.txt").read_text(encoding="utf-8"))
    (folder / "MermaidEditor-NOTICES.txt").write_text("\n\n".join(notices), encoding="utf8")
    exe = folder / "MermaidEditor.exe"
    probe = stage / "preview.svg"
    subprocess.run(
        [exe, "-x", root / "examples" / "review.drawio", "-o", probe, "-e"], check=True, timeout=45
    )
    if ' content="' not in probe.read_text(encoding="utf8"):
        raise RuntimeError("No editable drawing in output.")
    files = {
        p.relative_to(folder).as_posix(): sha256(p.read_bytes()).hexdigest()
        for p in sorted(folder.rglob("*"))
        if p.is_file()
    }
    if [n for n in files if n.lower().endswith(".exe")] != ["MermaidEditor.exe"]:
        raise RuntimeError("Review executable inventory.")
    (output / "package.json").write_text(
        json.dumps({"folder": str(folder), "version": VERSION, "files": files}, indent=2), encoding="utf8"
    )
    print("Verified", VERSION, len(files), "files in", folder)


if __name__ == "__main__":
    build()
