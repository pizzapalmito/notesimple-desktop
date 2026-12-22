"""Native Mermaid Editor desktop views."""


def ensure_fonts(app):
    """Qt's headless Windows platform does not enumerate system fonts."""
    import os
    from pathlib import Path

    from PyQt6.QtGui import QFont, QFontDatabase

    if not QFontDatabase.families():
        folder = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
        for face in [
            "segoeui",
            "segoeuib",
            "segoeuii",
            "segoeuiz",
            "seguisym",
            "arial",
            "arialbd",
            "consola",
        ]:
            QFontDatabase.addApplicationFont(str(folder / (face + ".ttf")))
    app.setFont(QFont("Segoe UI", 10))
