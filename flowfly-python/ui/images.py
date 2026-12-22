"""Read embedded PNG and JPEG data only. Drawing URLs are never fetched."""

import base64
from functools import lru_cache

from PyQt6.QtCore import QBuffer, QIODevice
from PyQt6.QtGui import QImageReader


@lru_cache(maxsize=4)
def embedded(value):
    header, sep, payload = value.partition(",")
    mime = header.removesuffix(";base64").lower()
    fmt = {"data:image/png": b"png", "data:image/jpeg": b"jpeg", "data:image/jpg": b"jpeg"}.get(mime)
    if not fmt or not sep or len(payload) > 8_000_000:
        return None
    try:
        data = base64.b64decode(payload, validate=True)
    except ValueError:
        return None
    buf = QBuffer()
    buf.setData(data)
    buf.open(QIODevice.OpenModeFlag.ReadOnly)
    reader = QImageReader(buf, fmt)
    reader.setAutoDetectImageFormat(False)
    size = reader.size()
    if size.isEmpty() or size.width() * size.height() > 6_000_000:
        return None
    image = reader.read()
    return None if image.isNull() else image


def insert_image(canvas, data):
    fmt = "png" if data.startswith(b"\x89PNG\r\n\x1a\n") else "jpeg"
    value = "data:image/" + fmt + "," + base64.b64encode(data).decode("ascii")
    image = embedded(value)
    if image is None:
        raise ValueError("Choose a PNG or JPEG up to 6 MB and six megapixels.")
    factor = min(1.0, 400 / max(image.width(), image.height()))
    w, h = image.width() * factor, image.height() * factor
    center = canvas.center()
    style = "shape=image;aspect=fixed;image=" + value + ";"
    canvas.change(lambda: canvas.doc.add(center.x() - w / 2, center.y() - h / 2, w, h, style))
