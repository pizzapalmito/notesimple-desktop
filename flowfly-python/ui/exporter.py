"""Render the same primitives used by the editor, without screen overlays."""

import re
import zlib
from html import escape
from math import ceil, isfinite
from pathlib import Path
from urllib.parse import quote

from PyQt6.QtCore import QBuffer, QIODevice, QMarginsF, QSize, QSizeF, Qt
from PyQt6.QtGui import QImage, QPageLayout, QPageSize, QPainter, QPdfWriter
from PyQt6.QtSvg import QSvgGenerator

from logic.files import LIMIT, atomic, parse, serialize

from .render import draw, extent, paper
from .shapes import ink


def png_content(image, data):
    body = b"zTXtmxGraphModel\0\0" + zlib.compress(quote(data).encode())
    chunk = (len(body) - 4).to_bytes(4, "big") + body + zlib.crc32(body).to_bytes(4, "big")
    return image[:-12] + chunk + image[-12:]


def print_pages(device, doc, indices, crop=False, border=0, scale=1):
    q = QPainter()
    old = (doc.index, doc.layer, doc.sel.copy())
    try:
        for i in indices:
            doc.index = i
            doc.refresh()
            rect = extent(doc) if crop else paper(doc)
            rect = rect.adjusted(-border, -border, border, border)
            size = QSizeF(rect.width() * scale * 0.72, rect.height() * scale * 0.72)
            if min(size.width(), size.height()) < 1 or max(size.width(), size.height()) > 14400:
                raise ValueError("Choose a smaller scale or a standard paper size.")
            if isinstance(device, QPdfWriter):
                device.setPageLayout(
                    QPageLayout(
                        QPageSize(
                            size, QPageSize.Unit.Point, "Drawing", QPageSize.SizeMatchPolicy.ExactMatch
                        ),
                        QPageLayout.Orientation.Portrait,
                        QMarginsF(),
                        QPageLayout.Unit.Point,
                    )
                )
            if not q.isActive():
                if not q.begin(device):
                    raise ValueError("Cannot start printing.")
            elif not device.newPage():
                raise ValueError("Cannot add the next page.")
            q.save()
            fit = min(device.width() / rect.width(), device.height() / rect.height())
            q.scale(fit, fit)
            q.translate(-rect.topLeft())
            q.fillRect(rect, ink(doc.graph.get("background"), "white"))
            draw(q, doc)
            q.restore()
    finally:
        if q.isActive():
            q.end()
        doc.index, doc.layer, doc.sel = old
        doc.refresh()


def render(
    doc,
    fmt,
    *,
    scale=1.0,
    border=0.0,
    transparent=False,
    embed=False,
    quality=90,
    all_pages=False,
    crop=False,
    uncompressed=False,
):
    if not (isfinite(scale) and scale > 0 and isfinite(border) and border >= 0 and 1 <= quality <= 100):
        raise ValueError("Check scale, border and quality.")
    if fmt in ("xml", "drawio"):
        return serialize(doc.doc, not uncompressed)
    if fmt not in ("png", "jpg", "jpeg", "svg", "pdf"):
        raise ValueError("Unsupported output format.")
    if all_pages and fmt != "pdf":
        raise ValueError("Multi-page export requires PDF or XML.")
    data = serialize(doc.doc, True) if embed else None
    buf = QBuffer()
    buf.open(QIODevice.OpenModeFlag.WriteOnly)
    if fmt == "pdf":
        pdf = QPdfWriter(buf)
        pdf.setResolution(100)
        pdf.setCreator("NoteSimple")
        if data:
            pdf.addFileAttachment("diagram.drawio", data, "application/vnd.jgraph.mxfile")
        print_pages(pdf, doc, range(len(doc.pages)) if all_pages else [doc.index], crop, border, scale)
        del pdf
        return bytes(buf.data())
    rect = extent(doc).adjusted(-border, -border, border, border)
    w, h = ceil(rect.width() * scale), ceil(rect.height() * scale)
    if min(w, h) < 1 or max(w, h) > 30000 or (fmt != "svg" and w * h > 40000000):
        raise ValueError("Export dimensions out of range. Choose a smaller scale.")
    if fmt == "svg":
        device = QSvgGenerator()
        device.setOutputDevice(buf)
        device.setResolution(96)
        device.setSize(QSize(w, h))
        device.setViewBox(rect)
    else:
        device = QImage(w, h, QImage.Format.Format_ARGB32_Premultiplied)
        device.fill(Qt.GlobalColor.transparent)
    q = QPainter(device)
    if not q.isActive():
        raise ValueError("Cannot render the requested output.")
    try:
        if fmt != "svg":
            q.scale(scale, scale)
            q.translate(-rect.topLeft())
        if not transparent or fmt in ("jpg", "jpeg"):
            q.fillRect(rect, ink(doc.graph.get("background"), "white"))
        draw(q, doc)
    finally:
        q.end()
    if fmt == "svg":
        text = bytes(buf.data()).decode()
        text = text[text.index("<svg ") :]
        text = re.sub(r' (?:width|height)="[^"]+"', "", text.split(">", 1)[0]) + ">" + text.split(">", 1)[1]
        attrs = f'width="{w}" height="{h}"'
        if data:
            attrs += ' content="' + escape(data.decode(), quote=True) + '"'
        return ("<svg " + attrs + " " + text[4:].lstrip()).encode()
    if not device.save(buf, fmt.upper(), quality if fmt != "png" else -1):
        raise ValueError("Cannot encode this image.")
    output = bytes(buf.data())
    return png_content(output, data) if data and fmt == "png" else output


def export(doc, path: Path, check=False, **kwargs):
    fmt = path.suffix[1:].lower()
    output = render(doc, fmt, **kwargs)
    if fmt in ("drawio", "xml") or (kwargs.get("embed") and fmt not in ("jpg", "jpeg")):
        if len(output) > LIMIT:
            raise ValueError("Editable output exceeds 20 MB.")
        parse(output)
    return atomic(path, output, check)
