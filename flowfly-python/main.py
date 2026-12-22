"""Run the editor or convert a local drawing in NoteSimple."""

import argparse
import os
import sys
from pathlib import Path

from version import NAME, VERSION


def main():
    p = argparse.ArgumentParser(prog=NAME)
    p.add_argument("input", nargs="?", type=Path)
    p.add_argument("--version", action="version", version=NAME + " " + VERSION)
    p.add_argument("-x", "--export", action="store_true")
    p.add_argument("-o", "--output", type=Path)
    p.add_argument("-f", "--format", default="pdf")
    p.add_argument("-s", "--scale", type=float, default=1)
    p.add_argument("-b", "--border", type=float, default=0)
    p.add_argument("-p", "--page-index", type=int)
    p.add_argument("-q", "--quality", type=int, default=90)
    p.add_argument("--screenshot", type=Path)
    for short, name in [
        ("a", "all-pages"),
        ("t", "transparent"),
        ("e", "embed-diagram"),
        ("k", "check"),
        ("u", "uncompressed"),
    ]:
        p.add_argument("-" + short, "--" + name, action="store_true")
    p.add_argument("--crop", action="store_true")
    args = p.parse_args()
    if args.screenshot or (
        (args.export or args.screenshot) and sys.platform == "linux" and not os.environ.get("DISPLAY")
    ):
        os.environ["QT_QPA_PLATFORM"] = "offscreen"
    from PyQt6.QtWidgets import QApplication, QMessageBox

    from logic.files import bounded
    from logic.model import Drawing
    from ui.exporter import export

    app = QApplication([sys.argv[0]])
    from ui import ensure_fonts

    ensure_fonts(app)
    app.setOrganizationName("NoteSimple")
    app.setApplicationName(NAME)
    app.setApplicationVersion(VERSION)
    app.setStyle("Fusion")
    try:
        if args.export and not args.input:
            p.error("Provide a drawing to export.")
        doc = Drawing(bounded(args.input)) if args.input else Drawing()
        if args.page_index is not None:
            if not 1 <= args.page_index <= len(doc.pages):
                p.error("No such page.")
            doc.index = args.page_index - 1
            doc.refresh()
        if args.export:
            if args.format.lower() not in ("xml", "drawio", "png", "svg", "pdf", "jpg", "jpeg"):
                p.error("Invalid format.")
            target = args.output or args.input.with_suffix("." + args.format)
            if target.is_dir():
                target = target / args.input.with_suffix("." + args.format).name
            if not args.check and target.resolve() == args.input.resolve():
                p.error("Choose a different output file.")
            path = export(
                doc,
                target,
                check=args.check,
                scale=args.scale,
                border=args.border,
                quality=args.quality,
                all_pages=args.all_pages and args.page_index is None,
                embed=args.embed_diagram,
                transparent=args.transparent,
                uncompressed=args.uncompressed,
                crop=args.crop,
            )
            if sys.stdout:
                print(path)
            return 0
        from ui.main_window import Window

        w = Window(doc, args.input)
        if args.screenshot:
            w.resize(w.sizeHint())
        w.show()
        if args.screenshot:
            app.processEvents()
            w.canvas.fit()
            app.processEvents()
            if not w.grab().save(str(args.screenshot)):
                raise ValueError("Cannot save screenshot.")
            return 0
        return app.exec()
    except Exception as e:
        if args.export or args.screenshot:
            if sys.stderr:
                print(str(e), file=sys.stderr)
        else:
            QMessageBox.critical(None, NAME, str(e))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
