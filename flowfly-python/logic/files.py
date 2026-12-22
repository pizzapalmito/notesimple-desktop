"""Bounded mxGraph serialization, editable image containers and atomic writes."""

import base64
import os
import re
import tempfile
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path
from urllib.parse import quote, unquote

LIMIT = 20_000_000
PNG = b"\x89PNG\r\n\x1a\n"
BLANK = b'<mxfile><diagram name="Page-1"><mxGraphModel grid="1" gridSize="10" pageWidth="850" pageHeight="1100"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>'


def bounded(path: Path) -> bytes:
    with path.open("rb") as f:
        data = f.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError("The drawing exceeds 20 MB.")
    return data


def xml(data: bytes) -> ET.Element:
    if len(data) > LIMIT or b"\x00" in data or re.search(rb"<!\s*(?:DOCTYPE|ENTITY)", data, re.I):
        raise ValueError("Expected UTF-8 XML without a DTD, up to 20 MB.")
    depth = 0
    parser = ET.XMLPullParser(events=("start", "end"))
    root = None
    for i in range(0, len(data), 65536):
        parser.feed(data[i : i + 65536])
        for event, elem in parser.read_events():
            if root is None:
                root = elem
            depth += 1 if event == "start" else -1
            if depth > 100:
                raise ValueError("Excessive XML nesting.")
    parser.close()
    if root is None:
        raise ValueError("Empty document.")
    return root


def inflate(data: bytes, raw: bool = False, limit: int = LIMIT) -> bytes:
    if limit <= 0:
        raise ValueError("Oversized drawing.")
    dec = zlib.decompressobj(-15 if raw else 15)
    value = dec.decompress(data, limit + 1)
    if not dec.eof or len(value) > limit:
        raise ValueError("Truncated or oversized diagram.")
    return value


def unpack(text: str, limit: int = LIMIT) -> bytes:
    text = text.strip()
    if text.startswith("<"):
        return text.encode()
    if text.lower().startswith("%3c"):
        return unquote(text, errors="strict").encode()
    encoded = base64.b64decode("".join(text.split()), validate=True)
    return unquote(inflate(encoded, True, limit).decode(), errors="strict").encode()


def pack(data: bytes) -> str:
    token = quote(data, safe="~()*!.'-_").encode()
    return base64.b64encode(zlib.compress(token, 6, wbits=-15)).decode()


def image_xml(data: bytes) -> bytes:
    if data.startswith(PNG):
        pos = len(PNG)
        while pos + 12 <= len(data):
            size = int.from_bytes(data[pos : pos + 4], "big")
            tag = data[pos + 4 : pos + 8]
            body = data[pos + 8 : pos + 8 + size]
            pos += size + 12
            if tag not in (b"tEXt", b"zTXt", b"iTXt"):
                continue
            key, _, value = body.partition(b"\0")
            if key not in (b"mxGraphModel", b"mxfile"):
                continue
            if zlib.crc32(tag + body) != int.from_bytes(data[pos - 4 : pos], "big"):
                raise ValueError("Invalid PNG diagram checksum.")
            if tag == b"zTXt":
                value = inflate(value[1:])
            if tag == b"iTXt":
                encoded = value[:1] == b"\x01"
                value = value[2:].split(b"\0", 2)[-1]
                if encoded:
                    value = inflate(value)
            return unpack(value.decode())
        raise ValueError("PNG contains no editable drawing.")
    if data.startswith(b"%PDF-"):
        starts = [m.start() for m in re.finditer(rb"/Type\s*/EmbeddedFile\b", data)]
        # Qt places the attachment MIME type in its file specification.
        spec = re.search(
            rb"/EF\s*<<\s*/F\s+(\d{1,10}) 0 R>>\s*/Type/Filespec\s*/Subtype/application#2Fvnd.jgraph.mxfile",
            data,
        )
        if spec:
            marker = b"\n" + spec[1] + b" 0 obj\n"
            at = data.find(marker)
            if at >= 0:
                starts.append(at + len(marker))
        for begin in starts[:8]:
            block = data[begin : begin + 2048]
            start = re.search(rb"\bstream\r?\n", block)
            if not start:
                continue
            header = block[: start.start()]
            offset = begin + start.end()
            if b"/FlateDecode" in header:
                value = inflate(data[offset:])
            else:
                value = data[offset:].split(b"endstream", 1)[0].rstrip()
            if value.lstrip().startswith((b"<mxfile", b"<mxGraphModel")):
                return value
        raise ValueError("No supported editable PDF attachment.")
    return data


def parse(data: bytes) -> ET.Element:
    doc = xml(image_xml(data))
    if doc.tag.split("}")[-1] == "svg":
        if not doc.get("content"):
            raise ValueError("SVG contains no editable drawing.")
        doc = xml(unpack(doc.get("content")))
    if doc.tag == "mxGraphModel":
        graph, doc = doc, ET.Element("mxfile")
        ET.SubElement(doc, "diagram", name="Page-1").append(graph)
    if doc.tag != "mxfile" or not doc.findall("diagram"):
        raise ValueError("Expected an mxfile or mxGraphModel drawing.")
    remaining = LIMIT
    for page in doc.findall("diagram"):
        if page.find("mxGraphModel") is None:
            graph = unpack(page.text or "", remaining)
            page.text = None
            page.append(xml(graph))
        roots = page.findall("mxGraphModel/root")
        if len(roots) != 1 or len(page.findall("mxGraphModel")) != 1:
            raise ValueError("Each page needs one drawing model and root.")
        remaining -= len(ET.tostring(page, "utf-8"))
        if remaining < 0:
            raise ValueError("Expanded document exceeds 20 MB.")
    return doc


def serialize(doc: ET.Element, compressed: bool = False) -> bytes:
    result = ET.Element("mxfile", doc.attrib)
    if "compressed" in result.attrib:
        result.set("compressed", "true" if compressed else "false")
    if "pages" in result.attrib:
        result.set("pages", str(len(doc.findall("diagram"))))
    if not compressed:
        result.extend(doc)
        return ET.tostring(result, "utf-8")
    for child in doc:
        if child.tag != "diagram":
            result.append(child)
            continue
        page = ET.SubElement(result, "diagram", child.attrib)
        page.text = pack(ET.tostring(child.find("mxGraphModel"), "utf-8"))
        page.extend(c for c in child if c.tag != "mxGraphModel")
    return ET.tostring(result, "utf-8")


def atomic(path: Path, data: bytes, check: bool = False) -> Path:
    """Only replace the destination after a successful write and flush."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        staged = Path(handle.name)
        try:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        except Exception:
            handle.close()
            staged.unlink(missing_ok=True)
            raise
    try:
        if check:
            candidate = path
            index = 0
            while True:
                try:
                    os.link(staged, candidate)
                    return candidate
                except FileExistsError:
                    index += 1
                    candidate = path.with_stem(f"{path.stem}-{index}")
        staged.replace(path)
        return path
    finally:
        staged.unlink(missing_ok=True)
