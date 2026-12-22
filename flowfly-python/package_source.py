"""Create a versioned source archive with an explicit list of allowed files."""

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from version import VERSION


def package(destination):
    root = Path(__file__).resolve().parent
    name = f"NoteSimple-Mermaid-Editor-{VERSION}"
    destination.mkdir(exist_ok=True, parents=True)
    archive = destination / (name + "-source.zip")
    paths = [
        root / n
        for n in (
            "Mermaid Editor.pyw",
            "main.py",
            "version.py",
            "package_source.py",
            "build_windows.py",
            "build-requirements.txt",
            "README.md",
            "VERSIONING.md",
            "CHANGELOG.md",
            "requirements.txt",
            ".gitignore",
            "tests/legacy-note.svg",
            "tests/bridge.mjs",
        )
    ]
    for pattern in ("logic/*.py", "ui/*.py", "tests/*.py", "examples/*.drawio"):
        paths.extend(root.glob(pattern))
    with ZipFile(archive, "x", compression=ZIP_DEFLATED) as z:
        z.write(root.parent / "assets" / "app.ico", name + "/assets/app.ico")
        for path in sorted(paths):
            z.write(path, name + "/editor/" + path.relative_to(root).as_posix())
    with ZipFile(archive) as z:
        if z.testzip() is not None:
            raise ValueError("Corrupt source archive.")
    print(archive)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("destination", type=Path, nargs="?", default=Path("output"))
    package(p.parse_args().destination)
