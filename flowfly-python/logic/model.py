"""The XML tree is the model, so unrecognized data survives editing."""

import re
import xml.etree.ElementTree as ET
from copy import deepcopy
from html import escape, unescape
from math import isfinite
from uuid import uuid4

from .files import BLANK, parse, serialize, xml


def uid():
    return uuid4().hex[:16]


def num(v, default=0):
    try:
        x = float(v)
        return x if isfinite(x) and abs(x) <= 1000000 else default
    except (TypeError, ValueError):
        return default


def styles(text):
    result = {}
    for item in text.replace(";base64,", ",").strip(";").split(";"):
        if item:
            key, sep, value = item.partition("=")
            result[key if sep else "shape"] = value if sep else key
    return result


def put(node, **values):
    node.attrib.update({k: f"{v:.8g}" if isinstance(v, float) else str(v) for k, v in values.items()})


class Cell:
    """Adapter for both direct mxCells and metadata-wrapped cells."""

    def __init__(self, item):
        self.item = item
        self.node = item if item.tag == "mxCell" else item.find("mxCell")
        self.id = item.get("id") or self.node.get("id")
        self.parent = self.node.get("parent", "")
        self.g = self.node.find("mxGeometry")
        self.edge = self.node.get("edge") == "1"
        self.vertex = self.node.get("vertex") == "1"
        self.s = styles(self.node.get("style", ""))
        self.owner = item if item is not self.node and "label" in item.attrib else self.node
        self.key = "label" if self.owner is not self.node else "value"

    @property
    def label(self):
        text = self.owner.get(self.key, "")
        if self.s.get("html") == "1":
            text = unescape(
                re.sub("<[^>]*>", "", re.sub(r"(?i)<br\s*/?>|</(?:div|p)>", "\n", text))
            ).rstrip("\n")
        return text

    def rename(self, text):
        if self.label != text:
            self.owner.set(
                self.key, escape(text).replace("\n", "<br>") if self.s.get("html") == "1" else text
            )

    def style(self, **values):
        remaining = [
            x for x in self.node.get("style", "").split(";") if x and x.split("=")[0] not in values
        ]
        remaining.extend(f"{k}={v}" for k, v in values.items() if v is not None)
        self.node.set("style", ";".join(remaining) + ";")
        self.s = styles(self.node.get("style"))

    def geo(self):
        if self.g is None:
            self.g = ET.SubElement(self.node, "mxGeometry", {"as": "geometry"})
        return self.g

    def rect(self):
        return tuple(num(self.g.get(k)) if self.g is not None else 0 for k in ("x", "y", "width", "height"))

    def shift(self, x, y):
        g = self.geo()
        if self.edge:
            for pt in g.iter("mxPoint"):
                if pt.get("as") != "offset":
                    put(pt, x=num(pt.get("x")) + x, y=num(pt.get("y")) + y)
        elif g.get("relative") == "1":
            pt = g.find("mxPoint[@as='offset']")
            if pt is None:
                pt = ET.SubElement(g, "mxPoint", {"as": "offset"})
            put(pt, x=num(pt.get("x")) + x, y=num(pt.get("y")) + y)
        else:
            put(g, x=num(g.get("x")) + x, y=num(g.get("y")) + y)


class Drawing:
    """Multi-page document with transaction history and stable object IDs."""

    def __init__(self, data=BLANK):
        self.doc = parse(data)
        self.index = 0
        self.layer = ""
        self.sel = []
        self.past = []
        self.future = []
        # Check every page before handing the model to Qt paint callbacks.
        for i in range(len(self.doc.findall("diagram")) - 1, -1, -1):
            self.index = i
            self.refresh()
            for c in self.cells.values():
                tuple(self.ancestors(c))
        self.layer = ""
        self.refresh()
        self.saved = self.dump()

    def dump(self):
        return serialize(self.doc)

    def refresh(self):
        self.pages = self.doc.findall("diagram")
        self.page = self.pages[self.index]
        self.graph = self.page.find("mxGraphModel")
        self.root = self.graph.find("root")
        self.cells = {}
        for item in self.root:
            if item.tag == "mxCell" or item.find("mxCell") is not None:
                c = Cell(item)
                if c.id:
                    if c.id in self.cells:
                        raise ValueError("Duplicate cell identifier on this page.")
                    self.cells[c.id] = c
        self.layers = [c.id for c in self.cells.values() if c.parent == "0" and not c.vertex and not c.edge]
        if self.layer not in self.layers:
            self.layer = next(iter(self.layers), "1")
        self.sel = [i for i in self.sel if i in self.cells]

    def ancestors(self, c):
        seen = {c.id}
        while c.parent in self.cells:
            if c.parent in seen or len(seen) > 100:
                raise ValueError("Invalid group hierarchy.")
            seen.add(c.parent)
            c = self.cells[c.parent]
            yield c

    def locked(self, c):
        return c.s.get("locked") == "1" or any(a.s.get("locked") == "1" for a in self.ancestors(c))

    def visible(self, c):
        return c.node.get("visible") != "0" and all(
            a.node.get("visible") != "0" and a.node.get("collapsed") != "1" for a in self.ancestors(c)
        )

    def objects(self):
        return [c for c in self.cells.values() if (c.vertex or c.edge) and self.visible(c)]

    def bounds(self, c):
        x, y, w, h = c.rect()
        child = c
        for parent in self.ancestors(c):
            if not parent.vertex:
                break
            a, b, pw, ph = parent.rect()
            if child.g is not None and child.g.get("relative") == "1":
                offset = child.g.find("mxPoint[@as='offset']")
                x += child.rect()[0] * (pw - 1) + (num(offset.get("x")) if offset is not None else 0)
                y += child.rect()[1] * (ph - 1) + (num(offset.get("y")) if offset is not None else 0)
            x += a
            y += b
            child = parent
        return x, y, w, h

    def snapshot(self):
        return (self.dump(), self.index, self.layer, self.sel.copy())

    def restore(self, snap):
        data, self.index, self.layer, self.sel = snap
        self.doc = xml(data)
        self.refresh()

    def commit(self, before):
        self.refresh()
        from .operations import stack_rows

        if self.dump() != before[0]:
            stack_rows(self)
        if self.dump() != before[0]:
            self.past.append(before)
            while (
                len(self.past) > 100 or len(self.past) > 1 and sum(len(t[0]) for t in self.past) > 64000000
            ):
                self.past.pop(0)
            self.future.clear()

    def change(self, fn):
        before = self.snapshot()
        try:
            fn()
            self.commit(before)
        except Exception:
            self.restore(before)
            raise

    def undo(self, redo=False):
        source, dest = (self.future, self.past) if redo else (self.past, self.future)
        if source:
            dest.append(self.snapshot())
            self.restore(source.pop())

    def selected(self, locked=False):
        return [
            self.cells[i]
            for i in self.sel
            if i in self.cells and (locked or not self.locked(self.cells[i]))
        ]

    def top(self):
        return [c for c in self.selected() if not any(a.id in self.sel for a in self.ancestors(c))]

    def add(self, x, y, w, h, style, label="", ends=None):
        if self.layer not in self.cells:
            ET.SubElement(self.root, "mxCell", id=self.layer, parent="0")
        elif self.locked(self.cells[self.layer]) or not self.visible(self.cells[self.layer]):
            raise ValueError("Select an unlocked, visible layer first.")
        attrs = {"id": uid(), "parent": self.layer, "style": style, "value": label}
        attrs["edge" if ends else "vertex"] = "1"
        item = ET.SubElement(self.root, "mxCell", attrs)
        g = ET.SubElement(item, "mxGeometry", {"as": "geometry"})
        if ends:
            g.set("relative", "1")
            for key, end in zip(("source", "target"), ends):
                if isinstance(end, str):
                    item.set(key, end)
                else:
                    put(ET.SubElement(g, "mxPoint", {"as": key + "Point"}), x=end[0], y=end[1])
        else:
            put(g, x=x, y=y, width=w, height=h)
        self.sel = [attrs["id"]]
        self.refresh()
        return self.sel[0]

    def connect(self, a, b, style="edgeStyle=orthogonalEdgeStyle;endArrow=classic;"):
        return self.add(0, 0, 0, 0, style, ends=(a, b))

    def closure(self, include_edges=True):
        ids = {c.id for c in self.selected()}
        for c in self.cells.values():
            if any(a.id in ids for a in self.ancestors(c)):
                ids.add(c.id)
        if include_edges:
            for c in self.cells.values():
                if c.edge and all(c.node.get(k) in ids for k in ("source", "target")):
                    ids.add(c.id)
        return [
            c for c in self.cells.values() if c.id in ids or any(a.id in ids for a in self.ancestors(c))
        ]

    def remove(self, with_edges=True):
        ids = {c.id for c in self.closure()}
        for c in self.cells.values():
            if c.edge and any(c.node.get(k) in ids for k in ("source", "target")):
                if with_edges:
                    ids.add(c.id)
                else:
                    parent = self.cells.get(c.parent)
                    dx, dy = self.bounds(parent)[:2] if parent and parent.vertex else (0, 0)
                    for k in ("source", "target"):
                        if c.node.get(k) not in ids:
                            continue
                        x, y, w, h = self.bounds(self.cells[c.node.attrib.pop(k)])
                        pt = c.geo().find(f"mxPoint[@as='{k}Point']")
                        if pt is None:
                            pt = ET.SubElement(c.geo(), "mxPoint", {"as": k + "Point"})
                        put(pt, x=x + w / 2 - dx, y=y + h / 2 - dy)
        for c in self.cells.values():
            if c.id in ids or any(a.id in ids for a in self.ancestors(c)):
                self.root.remove(c.item)
        self.sel = []

    def copy(self):
        items = []
        for c in self.closure():
            new = Cell(deepcopy(c.item))
            if new.parent not in self.sel and not any(a.id in self.sel for a in self.ancestors(c)):
                ox, oy, _, _ = self.bounds(c)
                x, y, _, _ = c.rect()
                new.shift(ox - x, oy - y)
                new.node.set("parent", "1")
            items.append(new.item)
        return items

    def paste(self, items, dx=10, dy=10):
        if self.layer in self.cells and (
            self.locked(self.cells[self.layer]) or not self.visible(self.cells[self.layer])
        ):
            raise ValueError("Select an unlocked, visible layer first.")
        clones = [Cell(deepcopy(item)) for item in items]
        new = {c.id: uid() for c in clones}
        self.sel = []
        for c in clones:
            (c.item if c.item.get("id") else c.node).set("id", new[c.id])
            for attr in ("source", "target"):
                ref = c.node.get(attr)
                if ref in new:
                    c.node.set(attr, new[ref])
                elif ref and ref not in self.cells:
                    c.node.attrib.pop(attr)
            if c.parent not in new:
                c.shift(dx, dy)
                self.sel.append(new[c.id])
            c.node.set("parent", new.get(c.parent, self.layer))
            self.root.append(c.item)
        self.refresh()

    def group(self):
        cells = self.top()
        boxes = [c.rect() for c in cells if c.vertex]
        if len(boxes) < 2 or len({c.parent for c in cells}) != 1:
            raise ValueError("Select two or more shapes on the same layer.")
        x = min(b[0] for b in boxes)
        y = min(b[1] for b in boxes)
        parent = cells[0].parent
        children = self.closure()
        group = self.add(
            x, y, max(b[0] + b[2] for b in boxes) - x, max(b[1] + b[3] for b in boxes) - y, "group;"
        )
        self.cells[group].node.set("parent", parent)
        for c in children:
            if c.parent == parent:
                c.node.set("parent", group)
                c.shift(-x, -y)

    def ungroup(self):
        ids = []
        for c in self.top():
            if c.s.get("shape") != "group":
                continue
            x, y, _, _ = c.rect()
            for child in self.cells.values():
                if child.parent == c.id:
                    child.shift(x, y)
                    child.node.set("parent", c.parent)
                    ids.append(child.id)
                for k in ("source", "target"):
                    if child.node.get(k) == c.id:
                        child.node.attrib.pop(k)
            self.root.remove(c.item)
        self.sel = ids

    def resize(self, c, w, h):
        _, _, ow, oh = c.rect()
        w, h = max(2, w), max(2, h)
        put(c.geo(), width=w, height=h)
        if c.s.get("shape") == "group" and ow and oh:
            for child in self.cells.values():
                if any(a.id == c.id for a in self.ancestors(child)):
                    g = child.geo()
                    for node in [g, *g.iter("mxPoint")]:
                        for key, factor in [
                            ("x", w / ow),
                            ("y", h / oh),
                            ("width", w / ow),
                            ("height", h / oh),
                        ]:
                            if key in node.attrib and not (
                                key in ("x", "y") and node.get("relative") == "1"
                            ):
                                node.set(key, str(num(node.get(key)) * factor))

    def page_action(self, op, name=""):
        if op == "delete":
            if len(self.pages) == 1:
                raise ValueError("Keep at least one page.")
            self.doc.remove(self.page)
            self.index = max(0, self.index - 1)
        elif op == "rename":
            self.page.set("name", name)
        else:
            page = deepcopy(self.page) if op == "duplicate" else parse(BLANK).find("diagram")
            put(page, id=uid(), name=name)
            self.doc.append(page)
            self.index = len(self.pages)
        self.sel = []
        self.refresh()
