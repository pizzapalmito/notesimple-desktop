"""Page operations in drawing coordinates, independent of the Qt views."""

from collections import defaultdict, deque
from math import ceil, cos, hypot, sin, sqrt, tau

from .model import num, put


def arrange_graph(doc, mode):
    """Place reachable shapes on the active layer. Treat cycles as a new root."""
    objects = doc.objects()
    vertices = {c.id: c for c in objects if c.vertex and c.parent == doc.layer and not doc.locked(c)}
    children = defaultdict(list)
    for e in objects:
        u, v = e.node.get("source"), e.node.get("target")
        if e.edge and u in vertices and v in vertices and u != v:
            children[u].append(v)
    ids = [k for k in doc.sel if k in vertices] if doc.sel else list(vertices)
    seen = set(ids)
    for k in ids:
        for dest in children[k]:
            if dest not in seen:
                ids.append(dest)
                seen.add(dest)
    if not ids:
        return
    boxes = {i: vertices[i].rect() for i in ids}
    x0 = min(r[0] for r in boxes.values())
    y0 = min(r[1] for r in boxes.values())
    w = max(r[2] for r in boxes.values())
    h = max(r[3] for r in boxes.values())

    def place(k, x, y):
        put(vertices[k].geo(), x=x0 + round(x), y=y0 + round(y))

    if mode == "Grid":
        cols = ceil(sqrt(len(ids)))
        for n, k in enumerate(ids):
            place(k, (n % cols) * (w + 40), (n // cols) * (h + 40))
    elif mode == "Circle":
        radius = (hypot(w, h) + 30) / (2 * sin(tau / (2 * len(ids)))) if len(ids) > 1 else 0
        for n, k in enumerate(ids):
            a = tau * n / len(ids)
            place(
                k,
                radius * (1 + sin(a)) + (w - boxes[k][2]) / 2,
                radius * (1 - cos(a)) + (h - boxes[k][3]) / 2,
            )
    else:
        horizontal = mode.startswith("Horizontal")
        gap, space = (60, 20) if mode.endswith("tree") else (80, 40)
        incoming = dict.fromkeys(ids, 0)
        for k in ids:
            for child in children[k]:
                incoming[child] += 1
        queue = deque(k for k in ids if not incoming[k])
        ranks = defaultdict(int)
        rows = defaultdict(list)
        visited = set()
        for root in [None, *ids]:
            if root is None and not queue:
                continue
            if not queue and root not in visited:
                queue.append(root)
            while queue:
                k = queue.popleft()
                if k in visited:
                    continue
                rows[ranks[k]].append(k)
                visited.add(k)
                for dest in children[k]:
                    if dest in visited:
                        continue
                    ranks[dest] = max(ranks[dest], ranks[k] + 1)
                    incoming[dest] -= 1
                    if incoming[dest] == 0:
                        queue.append(dest)
        axis, cross = (2, 3) if horizontal else (3, 2)

        def span(row):
            return sum(boxes[k][cross] + space for k in row) - space

        extent = max(map(span, rows.values()))
        along = 0
        for rank in sorted(rows):
            row = rows[rank]
            across = (extent - span(row)) / 2
            for k in row:
                place(k, along, across) if horizontal else place(k, across, along)
                across += boxes[k][cross] + space
            along += max(boxes[k][axis] for k in row) + gap
    clear_bends(doc, seen, internal=True)


def clear_bends(doc, ids, internal=False):
    for c in doc.cells.values():
        if not c.edge or c.g is None or doc.locked(c):
            continue
        ends = [c.node.get(key) in ids for key in ("source", "target")]
        if c.id in ids or (all(ends) if internal else any(ends)):
            points = c.g.find("Array[@as='points']")
            if points is not None:
                c.g.remove(points)


def stack_rows(doc):
    stacks = {
        c.id: c
        for c in doc.cells.values()
        if c.vertex and c.s.get("childLayout") == "stackLayout" and c.node.get("collapsed") != "1"
    }
    if not stacks:
        return
    by_parent = defaultdict(list)
    for child in doc.cells.values():
        if child.parent in stacks and child.vertex:
            by_parent[child.parent].append(child)
    for key, items in by_parent.items():
        parent = stacks[key]
        if doc.locked(parent) or parent.s.get("horizontalStack") == "1":
            continue
        top = num(parent.s.get("startSize"), 26)
        width = parent.rect()[2]
        for item in items:
            put(item.geo(), x=0, y=top, width=width)
            top += item.rect()[3]
        if parent.s.get("resizeParent") == "1":
            put(parent.geo(), height=top)


def step_order(doc, forward):
    chosen = {c.id for c in doc.top()}
    cells = list(doc.cells.values())
    if forward:
        cells.reverse()
    neighbor = {}
    for c in cells:
        if c.id in chosen:
            other = neighbor.get(c.parent)
            if other is not None:
                doc.root.remove(c.item)
                doc.root.insert(list(doc.root).index(other.item) + int(forward), c.item)
        else:
            neighbor[c.parent] = c


def detach(doc):
    for c in doc.top():
        parent = doc.cells.get(c.parent)
        if not parent or not parent.vertex:
            continue
        x, y, _, _ = parent.rect()
        c.shift(x, y)
        c.node.set("parent", parent.parent)


def move_page(doc, delta):
    i = doc.index
    j = i + delta
    if 0 <= j < len(doc.pages):
        target = list(doc.doc).index(doc.pages[j])
        doc.doc.remove(doc.page)
        doc.doc.insert(target, doc.page)
        doc.index = j
