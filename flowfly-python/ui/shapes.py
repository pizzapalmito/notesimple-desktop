"""Parametric vector primitives shared by palette, screen and export."""

from math import cos, pi, sin

from PyQt6.QtCore import QPointF as P
from PyQt6.QtCore import QRectF as R
from PyQt6.QtCore import Qt
from PyQt6.QtGui import (
    QBrush,
    QColor,
    QLinearGradient,
    QPainterPath,
    QPen,
    QPolygonF,
    QTransform,
)

from logic.model import num

from .images import embedded

# Display name, mxGraph style, nominal width and height.
PALETTES = {
    "General": [
        ("Rectangle", "rounded=0", 120, 60),
        ("Rounded rectangle", "rounded=1", 120, 60),
        ("Text", "text;strokeColor=none;fillColor=none", 90, 30),
        ("Note", "shape=note", 90, 100),
        ("Ellipse", "ellipse", 120, 80),
        ("Square", "rounded=0", 80, 80),
        ("Circle", "ellipse;aspect=fixed", 80, 80),
        ("Process", "shape=process", 120, 60),
        ("Decision", "rhombus", 100, 100),
        ("Parallelogram", "shape=parallelogram", 120, 60),
        ("Hexagon", "shape=hexagon", 120, 80),
        ("Triangle", "triangle", 80, 80),
        ("Database", "shape=cylinder3", 70, 90),
        ("Cloud", "cloud", 130, 80),
        ("Document", "shape=document", 120, 80),
        ("Container", "swimlane;startSize=28", 280, 170),
        ("Cube", "shape=cube", 80, 80),
        ("Chevron", "shape=chevron", 110, 60),
        ("Trapezoid", "shape=trapezoid", 120, 60),
        ("Tape", "shape=tape", 100, 70),
        ("Card", "shape=card", 90, 100),
        ("Callout", "shape=callout", 120, 80),
        ("Actor", "shape=umlActor", 40, 80),
        ("Delay", "shape=delay", 110, 60),
        ("Start / end", "rounded=1;arcSize=50", 120, 50),
        ("Line", "edgeStyle=none;endArrow=none", 110, 60),
        ("Dashed line", "edgeStyle=none;dashed=1;endArrow=none", 100, 60),
        ("Arrow", "edgeStyle=none;endArrow=classic", 110, 60),
        ("Two-way", "edgeStyle=none;startArrow=classic;endArrow=classic", 110, 60),
        ("Elbow", "edgeStyle=orthogonalEdgeStyle;endArrow=classic", 110, 60),
        ("Text box", "text;align=left;verticalAlign=top", 180, 110),
        ("Internal storage", "shape=internalStorage", 80, 80),
        ("Step", "shape=step", 120, 70),
        ("Wedge callout", "shape=wedgeCallout", 120, 80),
        ("Or gate", "shape=or", 70, 60),
        ("And gate", "shape=and", 70, 60),
        ("Data storage", "shape=dataStorage", 120, 70),
        ("Horizontal container", "swimlane;horizontal=0;startSize=30", 260, 150),
        ("Rounded container", "swimlane;rounded=1;startSize=28", 220, 140),
        ("Dotted line", "edgeStyle=none;dashed=1;dashPattern=1 2;endArrow=none", 110, 60),
        (
            "Bidirectional connector",
            "edgeStyle=orthogonalEdgeStyle;startArrow=classic;endArrow=classic",
            110,
            60,
        ),
        ("Directional connector", "edgeStyle=orthogonalEdgeStyle;endArrow=open", 110, 60),
        ("Link", "edgeStyle=none;strokeWidth=4;endArrow=none", 110, 60),
        ("Dashed arrow", "edgeStyle=none;dashed=1;endArrow=classic", 110, 60),
        ("Rounded elbow", "edgeStyle=orthogonalEdgeStyle;rounded=1;endArrow=classic", 110, 60),
    ],
    "Basic": [
        (name, "shape=" + shape, 90, 90)
        for name, shape in [
            ("Pentagon", "pentagon"),
            ("Octagon", "octagon"),
            ("Cross", "cross"),
            ("Star", "star"),
            ("Heart", "heart"),
            ("Ring", "ring"),
            ("Cylinder", "cylinder"),
            ("Diamond", "rhombus"),
            ("Moon", "moon"),
            ("Plus", "cross"),
            ("Arrow", "singleArrow"),
            ("Lightning", "lightning"),
            ("Folder", "folder"),
            ("Frame", "frame"),
            ("Double circle", "doubleEllipse"),
        ]
    ]
    + [(f"{k} point star", f"shape=star;points={k}", 90, 90) for k in (4, 6, 7, 8, 9, 10, 12, 16)]
    + [
        (name, "shape=" + shape, 90, 90)
        for name, shape in [
            ("Cone", "cone"),
            ("Half circle", "halfCircle"),
            ("No symbol", "noSymbol"),
            ("Smiley", "smiley"),
            ("Sun", "sun"),
            ("Tick", "tick"),
            ("X", "x"),
            ("Wave", "wave"),
            ("Banner", "banner"),
            ("Right triangle", "orthogonalTriangle"),
            ("Oval callout", "ovalCallout"),
            ("Parallelepiped", "cube"),
            ("Pointed oval", "pointedOval"),
            ("Cloud", "cloud"),
            ("Document", "document"),
            ("Trapezoid", "trapezoid"),
            ("Rectangular callout", "callout"),
        ]
    ]
    + [
        (f"Open {side}", f"shape=partialRectangle;{side}=0", 120, 75)
        for side in ["left", "right", "top", "bottom"]
    ],
    "Flowchart": [
        (n, "shape=mxgraph.flowchart." + s, w, h)
        for n, s, w, h in [
            ("Start", "terminator", 120, 60),
            ("Start event", "start_1", 80, 80),
            ("Process", "process", 100, 80),
            ("Decision", "decision", 100, 100),
            ("Data", "data", 120, 70),
            ("Document", "document", 120, 80),
            ("Predefined process", "predefined_process", 120, 70),
            ("Manual input", "manual_input", 120, 80),
            ("Preparation", "preparation", 120, 70),
            ("Delay", "delay", 100, 60),
            ("Manual operation", "manual_operation", 120, 80),
            ("Stored data", "stored_data", 120, 80),
            ("Database", "database", 80, 100),
            ("Display", "display", 120, 80),
            ("Off-page", "off_page_connector", 80, 90),
            ("Connector", "on_page_connector", 60, 60),
            ("Merge", "merge", 90, 80),
            ("Extract", "extract", 90, 80),
            ("Or", "or", 70, 70),
            ("Summing Junction", "summing_junction", 70, 70),
            ("Internal storage", "internal_storage", 100, 90),
            ("Sort", "sort", 80, 100),
            ("Punched card", "card", 120, 80),
            ("Paper tape", "tape", 120, 80),
            ("Collate", "collate", 100, 90),
            ("Annotation", "annotation", 90, 80),
            ("Direct data", "direct_data", 100, 80),
            ("Multiple documents", "multi_document", 120, 80),
            ("Magnetic disk", "magnetic_disk", 90, 90),
            ("Loop limit", "loop_limit", 120, 80),
            ("End event", "end_1", 80, 80),
            ("Alternate", "alternate_process", 120, 60),
            ("Input / output", "input_output", 120, 80),
            ("Sequential data", "sequential_data", 80, 80),
        ]
    ],
    "Arrows": [
        (s, "shape=singleArrow;direction=" + s.lower(), 110, 70) for s in ["East", "West", "North", "South"]
    ]
    + [("Double arrow", "shape=doubleArrow", 130, 60), ("Chevron", "shape=chevron", 110, 60)],
    "Advanced": [
        ("Vertical lane", "swimlane;horizontal=0;startSize=30", 300, 160),
        ("Lane", "swimlane;startSize=30", 220, 280),
        ("List", "swimlane;startSize=26;childLayout=stackLayout;resizeParent=1", 140, 104),
        ("Table", "shape=table", 240, 150),
        ("Panel", "shape=frame", 240, 180),
    ],
    "Entity Relation": [
        ("Entity", "rectangle", 120, 60),
        ("Weak entity", "shape=doubleRectangle", 120, 60),
        ("Attribute", "ellipse", 90, 50),
        ("Multivalue", "shape=doubleEllipse", 110, 60),
        ("Relationship", "rhombus", 100, 80),
        ("Database", "shape=cylinder3", 80, 100),
    ],
    "UML": [
        ("Actor", "shape=umlActor", 40, 80),
        ("Use case", "ellipse", 120, 70),
        ("Class", "swimlane;startSize=26;childLayout=stackLayout;resizeParent=1", 160, 78),
        ("Package", "shape=folder", 130, 100),
        ("State", "rounded=1;arcSize=25", 110, 65),
        ("Initial", "ellipse;fillColor=#30353e", 25, 25),
        ("Final", "shape=doubleEllipse", 36, 36),
        ("Inheritance", "edgeStyle=none;endArrow=block;endFill=0", 100, 60),
        ("Composition", "edgeStyle=none;startArrow=diamond;endArrow=none", 100, 60),
    ],
    "Misc": [
        ("Object", "shape=partialRectangle;left=0;right=0", 130, 60),
        ("Dashed box", "dashed=1", 120, 80),
        ("Badge", "shape=hexagon", 100, 80),
        ("Vertical text", "text;horizontal=0;strokeColor=none;fillColor=none", 30, 90),
        ("Information", "shape=note", 90, 80),
    ],
}


PALETTES["Misc"] += [
    (
        title + " box",
        "rounded=1;fillColor=" + fill + ";strokeColor=" + stroke + ";fontColor=#182231",
        120,
        60,
    )
    for title, fill, stroke in [
        ("Blue", "#dae8fc", "#6c8ebf"),
        ("Green", "#d5e8d4", "#82b366"),
        ("Orange", "#ffe6cc", "#d79b00"),
        ("Yellow", "#fff2cc", "#d6b656"),
        ("Red", "#f8cecc", "#b85450"),
        ("Purple", "#e1d5e7", "#9673a6"),
        ("Gray", "#f5f5f5", "#666666"),
    ]
]
PALETTES["Misc"] += [
    ("Autosize text", "text;autosize=1", 100, 30),
    ("Title", "text;fontSize=22;fontStyle=1;autosize=1", 180, 40),
    ("Gradient box", "rounded=1;fillColor=#ffffff;gradientColor=#91bcef", 120, 60),
    ("Shadow box", "shadow=1", 120, 60),
    ("Horizontal line", "edgeStyle=none;endArrow=none", 120, 0),
    ("Vertical line", "edgeStyle=none;endArrow=none", 0, 100),
    ("List item", "rounded=0;align=left", 140, 26),
    ("Link", "text;fontStyle=4;fontColor=#428fe0", 90, 30),
]
PALETTES["Basic"] += [
    (n, "shape=" + k, 110, 76)
    for n, k in [
        ("Cloud callout", "cloudCallout"),
        ("Cloud rect", "cloudRect"),
        ("Loud callout", "loudCallout"),
        ("Rounded rectangular callout", "roundedRectangularCallout"),
        ("Rectangular callout", "callout"),
    ]
]
PALETTES["Flowchart"] += [
    (n, "shape=mxgraph.flowchart." + k, 120, 70)
    for n, k in [
        ("Parallel mode", "parallel_mode"),
        ("Transfer", "transfer"),
        ("Terminator", "terminator"),
        ("Annotation right", "annotation_2"),
    ]
]
PALETTES["Arrows"] += [
    ("Vertical double arrow", "shape=doubleArrow;direction=south", 60, 130),
    ("Thick", "edgeStyle=none;strokeWidth=5;endArrow=classic", 110, 60),
    ("Orthogonal", "edgeStyle=orthogonalEdgeStyle;endArrow=block", 100, 60),
    ("Curved", "edgeStyle=orthogonalEdgeStyle;curved=1;endArrow=classic", 110, 60),
    ("Bidirectional arrow", "edgeStyle=none;startArrow=classic;endArrow=classic", 110, 60),
] + [
    (n, "edgeStyle=none;endArrow=" + k, 100, 60)
    for n, k in [
        ("Block", "block"),
        ("Open", "open"),
        ("Hollow", "block;endFill=0"),
        ("Diamond", "diamond"),
        ("Oval", "oval"),
    ]
]
PALETTES["Advanced"] += [
    (title, "shape=" + k, 110, 74)
    for title, k in [
        ("Manual input", "manualInput"),
        ("Loop limit", "loopLimit"),
        ("Off page connector", "offPageConnector"),
        ("Delay", "delay"),
        ("Display", "display"),
        ("Data storage", "dataStorage"),
        ("Or", "mxgraph.flowchart.or"),
        ("Sum", "summingJunction"),
        ("Sort", "sort"),
        ("Collate", "collate"),
        ("Line ellipse", "lineEllipse"),
        ("Double ellipse", "doubleEllipse"),
        ("Cross", "cross"),
        ("Plus", "cross"),
        ("Double rectangle", "doubleRectangle"),
        ("Folder", "folder"),
        ("Corner", "corner"),
        ("Tee", "tee"),
        ("Module", "component"),
        ("Arrow", "singleArrow"),
        ("Double arrow", "doubleArrow"),
    ]
]
PALETTES["Entity Relation"] += [
    ("Table", "swimlane;startSize=26;childLayout=stackLayout;resizeParent=1", 160, 104),
    ("Entity list", "swimlane;startSize=26;childLayout=stackLayout;resizeParent=1", 160, 104),
] + [
    (title, "edgeStyle=entityRelationEdgeStyle;startArrow=" + start + ";endArrow=" + end, 120, 70)
    for title, start, end in [
        ("1 to many", "ERone", "ERmany"),
        ("1 mandatory to 1 mandatory", "ERmandOne", "ERmandOne"),
        ("Many to many", "ERmany", "ERmany"),
        ("0..1 to 0..many", "ERzeroToOne", "ERzeroToMany"),
        ("Zero to many", "none", "ERzeroToMany"),
    ]
]
PALETTES["UML"] += [
    ("Interface", "ellipse", 60, 60),
    ("Component", "shape=component", 120, 65),
    ("Note", "shape=note", 100, 75),
    ("Lifeline", "shape=umlLifeline", 120, 230),
    ("Boundary", "shape=umlBoundary", 90, 70),
    ("Entity", "shape=umlEntity", 70, 75),
    ("Control", "shape=umlControl", 70, 75),
    ("Dependency", "edgeStyle=none;dashed=1;endArrow=open", 110, 70),
    ("Generalization", "edgeStyle=none;endArrow=block;endFill=0", 110, 70),
    ("Implementation", "edgeStyle=none;endArrow=block;endFill=0;dashed=1", 110, 70),
    ("Association", "edgeStyle=none;endArrow=none", 110, 70),
    ("Aggregation", "edgeStyle=none;startArrow=diamond;startFill=0;endArrow=none", 110, 70),
]


def kind(s):
    shape = s.get("shape", "rectangle").lower()
    if shape == "or":
        return "orgate"
    name = shape.split(".")[-1].replace("_", "").replace("-", "")
    return {
        "document2": "document",
        "onpagereference": "onpageconnector",
        "offpagereference": "offpageconnector",
        "annotation1": "annotation",
        "annotation2": "annotationright",
        "module": "component",
        "umlboundary": "boundary",
        "umlentity": "entity",
        "umlcontrol": "control",
        "ext": "doublerectangle" if s.get("double") == "1" else "rectangle",
        "start2": "start1",
        "or2": "or",
        "extractormeasurement": "extract",
        "mergeorstorage": "merge",
        "step": "chevron",
        "datastorage": "storeddata",
        "flash": "lightning",
        "rectangularcallout": "callout",
        "roundedrectangularcallout": "callout",
        "cross2": "cross",
        "parallelepiped": "cube",
        "checkmark": "tick",
        "prohibition": "nosymbol",
        "cloudcallout": "cloud",
        "cloudrect": "cloud",
    }.get(name, name)


def outline(r, s):
    """Return a closed silhouette and separate detail strokes."""
    p = QPainterPath()
    d = QPainterPath()
    k = kind(s)

    def poly(*pairs):
        p.addPolygon(QPolygonF([P(x, y) for x, y in pairs]))
        p.closeSubpath()

    def line(x, y, a, b):
        d.moveTo(x, y)
        d.lineTo(a, b)

    if k in (
        "ellipse",
        "doubleellipse",
        "start1",
        "end1",
        "onpageconnector",
        "or",
        "summingjunction",
        "sequentialdata",
        "ring",
    ):
        p.addEllipse(R(0, 0, 100, 100))
        if k in ("doubleellipse", "end1", "ring"):
            pad = 18 if k == "ring" else 6
            d.addEllipse(R(pad, pad, 100 - 2 * pad, 100 - 2 * pad))
        if k == "or":
            line(50, 0, 50, 100)
            line(0, 50, 100, 50)
        if k == "summingjunction":
            line(15, 15, 85, 85)
            line(85, 15, 15, 85)
        if k == "sequentialdata":
            line(50, 100, 100, 100)
    elif k in ("rhombus", "diamond", "decision", "sort"):
        poly((50, 0), (100, 50), (50, 100), (0, 50))
        if k == "sort":
            line(0, 50, 100, 50)
    elif k in ("triangle", "merge", "extract"):
        poly(
            *{
                "merge": [(0, 0), (100, 0), (50, 100)],
                "extract": [(50, 0), (100, 100), (0, 100)],
                "triangle": [(0, 0), (100, 50), (0, 100)],
            }[k]
        )
    elif k in ("data", "parallelogram", "inputoutput"):
        poly((18, 0), (100, 0), (82, 100), (0, 100))
    elif k in ("preparation", "hexagon"):
        poly((22, 0), (78, 0), (100, 50), (78, 100), (22, 100), (0, 50))
    elif k == "offpageconnector":
        poly((0, 0), (100, 0), (100, 72), (50, 100), (0, 72))
    elif k == "manualinput":
        poly((0, 22), (100, 0), (100, 100), (0, 100))
    elif k == "manualoperation":
        poly((0, 0), (100, 0), (82, 100), (18, 100))
    elif k == "trapezoid":
        poly((16, 0), (84, 0), (100, 100), (0, 100))
    elif k == "looplimit":
        poly((15, 0), (85, 0), (100, 25), (100, 100), (0, 100), (0, 25))
    elif k == "collate":
        poly((0, 0), (100, 0), (0, 100), (100, 100))
    elif k == "chevron":
        poly((0, 0), (74, 0), (100, 50), (74, 100), (0, 100), (25, 50))
    elif k in ("singlearrow", "arrow", "doublearrow"):
        tail = [(0, 50), (28, 0), (28, 30)] if k == "doublearrow" else [(0, 30)]
        poly(
            *tail,
            (70, 30),
            (70, 0),
            (100, 50),
            (70, 100),
            (70, 70),
            *([(28, 70), (28, 100)] if k == "doublearrow" else [(0, 70)]),
        )
    elif k == "and":
        p.moveTo(0, 0)
        p.lineTo(50, 0)
        p.arcTo(R(0, 0, 100, 100), 90, -180)
        p.lineTo(0, 100)
        p.closeSubpath()
    elif k == "orgate":
        p.moveTo(0, 0)
        p.quadTo(70, 0, 100, 50)
        p.quadTo(70, 100, 0, 100)
        p.quadTo(38, 50, 0, 0)
    elif k == "cone":
        p.moveTo(50, 0)
        p.lineTo(100, 85)
        p.cubicTo(100, 105, 0, 105, 0, 85)
        p.closeSubpath()
        d.moveTo(0, 85)
        d.cubicTo(0, 65, 100, 65, 100, 85)
    elif k == "halfcircle":
        p.arcMoveTo(R(0, 0, 100, 200), 0)
        p.arcTo(R(0, 0, 100, 200), 0, 180)
        p.closeSubpath()
    elif k in ("smiley", "nosymbol"):
        p.addEllipse(R(0, 0, 100, 100))
        if k == "nosymbol":
            line(15, 15, 85, 85)
        else:
            for x in (32, 62):
                d.addEllipse(R(x, 28, 6, 11))
            d.moveTo(22, 59)
            d.quadTo(50, 94, 78, 59)
    elif k == "sun":
        p.addEllipse(R(22, 22, 56, 56))
        for i in range(12):
            a = i * pi / 6
            line(50 + 34 * cos(a), 50 + 34 * sin(a), 50 + 50 * cos(a), 50 + 50 * sin(a))
    elif k == "tick":
        poly((0, 54), (16, 39), (38, 65), (86, 0), (100, 13), (39, 100))
    elif k == "x":
        poly(
            (0, 16),
            (16, 0),
            (50, 34),
            (84, 0),
            (100, 16),
            (66, 50),
            (100, 84),
            (84, 100),
            (50, 66),
            (16, 100),
            (0, 84),
            (34, 50),
        )
    elif k == "banner":
        poly((0, 0), (100, 0), (82, 50), (100, 100), (0, 100), (18, 50))
    elif k == "orthogonaltriangle":
        poly((0, 0), (100, 100), (0, 100))
    elif k == "pointedoval":
        p.moveTo(0, 50)
        p.cubicTo(32, -16, 68, -16, 100, 50)
        p.cubicTo(68, 116, 32, 116, 0, 50)
    elif k == "ovalcallout":
        p.arcMoveTo(R(0, 0, 100, 80), 245)
        p.arcTo(R(0, 0, 100, 80), 245, -340)
        p.lineTo(16, 100)
        p.closeSubpath()
    elif k == "wedgecallout":
        poly((0, 0), (100, 0), (100, 72), (62, 72), (0, 100), (29, 72), (0, 72))
    elif k == "wave":
        p.moveTo(0, 20)
        p.cubicTo(40, -35, 60, 75, 100, 20)
        p.lineTo(100, 80)
        p.cubicTo(60, 135, 40, 25, 0, 80)
        p.closeSubpath()
    elif k == "cross":
        poly(
            (35, 0),
            (65, 0),
            (65, 35),
            (100, 35),
            (100, 65),
            (65, 65),
            (65, 100),
            (35, 100),
            (35, 65),
            (0, 65),
            (0, 35),
            (35, 35),
        )
    elif k == "lightning":
        poly((46, 0), (94, 0), (62, 40), (86, 40), (13, 100), (37, 53), (10, 53))
    elif k in ("pentagon", "octagon", "star") or "star" in k:
        points = int(k[0]) if k[0] in "468" else num(s.get("points"), 5)
        n = {"pentagon": 5, "octagon": 8}.get(k, 2 * int(max(3, min(32, points))))
        coords = []
        for j in range(n):
            a = 2 * pi * j / n - pi / 2 + (pi / 8 if n == 8 and k == "octagon" else 0)
            radius = 24 if "star" in k and j % 2 else 50
            coords.append((50 + radius * cos(a), 50 + radius * sin(a)))
        poly(*coords)
    elif k == "folder":
        poly((0, 0), (40, 0), (48, 14), (100, 14), (100, 100), (0, 100))
        line(0, 14, 48, 14)
    elif k in ("note", "cube"):
        poly((0, 0), (76, 0), (100, 24), (100, 100), (0, 100)) if k == "note" else poly(
            (0, 20), (20, 0), (100, 0), (100, 80), (80, 100), (0, 100)
        )
        if k == "note":
            line(76, 0, 76, 24)
            line(76, 24, 100, 24)
        else:
            line(0, 20, 80, 20)
            line(80, 20, 100, 0)
            line(80, 20, 80, 100)
    elif k == "card":
        poly((0, 20), (20, 0), (100, 0), (100, 100), (0, 100))
    elif k == "callout":
        poly((0, 0), (100, 0), (100, 73), (42, 73), (22, 100), (26, 73), (0, 73))
    elif k in ("document", "multidocument", "tape"):
        p.moveTo(0, 12 if k == "tape" else 0)
        if k == "tape":
            p.cubicTo(38, 43, 62, -18, 100, 12)
        else:
            p.lineTo(100, 0)
        p.lineTo(100, 87)
        p.cubicTo(62, 54, 38, 119, 0, 87)
        p.closeSubpath()
        if k == "multidocument":
            line(7, 7, 93, 7)
            line(93, 7, 93, 74)
    elif k in ("cylinder", "cylinder3", "database", "magneticdisk"):
        p.moveTo(0, 13)
        p.cubicTo(0, -4, 100, -4, 100, 13)
        p.lineTo(100, 87)
        p.cubicTo(100, 104, 0, 104, 0, 87)
        p.closeSubpath()
        d.moveTo(0, 13)
        d.cubicTo(0, 30, 100, 30, 100, 13)
        if k == "magneticdisk":
            for y in (21, 29):
                d.moveTo(0, y)
                d.cubicTo(0, y + 18, 100, y + 18, 100, y)
    elif k in ("delay", "display", "storeddata", "directdata"):
        p.moveTo(20, 0)
        p.lineTo(72, 0)
        p.cubicTo(109, 0, 109, 100, 72, 100)
        p.lineTo(20, 100)
        if k == "delay":
            p.lineTo(0, 100)
            p.lineTo(0, 0)
        elif k == "display":
            p.lineTo(0, 50)
        elif k == "storeddata":
            p.cubicTo(44, 100, 44, 0, 20, 0)
        else:
            p.cubicTo(-7, 100, -7, 0, 20, 0)
            d.addEllipse(R(51, 0, 49, 100))
        p.closeSubpath()
    elif k == "heart":
        p.moveTo(50, 100)
        p.cubicTo(-60, 25, 35, -25, 50, 20)
        p.cubicTo(65, -25, 160, 25, 50, 100)
    elif k == "moon":
        p.moveTo(55, 0)
        p.cubicTo(-10, 0, -10, 100, 55, 100)
        p.cubicTo(18, 80, 18, 20, 55, 0)
    elif k == "cloud":
        p.moveTo(16, 71)
        p.cubicTo(-11, 65, 0, 29, 21, 31)
        p.cubicTo(20, 3, 55, -5, 65, 18)
        p.cubicTo(90, 1, 106, 42, 90, 51)
        p.cubicTo(110, 85, 76, 100, 65, 84)
        p.cubicTo(48, 105, 15, 96, 16, 71)
    elif k == "parallelmode":
        line(0, 8, 100, 8)
        line(0, 92, 100, 92)
    elif k == "transfer":
        poly((0, 20), (66, 20), (66, 0), (100, 50), (66, 100), (66, 80), (0, 80))
    elif k == "corner":
        poly((0, 0), (25, 0), (25, 75), (100, 75), (100, 100), (0, 100))
    elif k == "tee":
        poly((0, 0), (100, 0), (100, 22), (61, 22), (61, 100), (39, 100), (39, 22), (0, 22))
    elif k == "loudcallout":
        poly(
            (0, 10),
            (24, 20),
            (42, 0),
            (52, 22),
            (85, 5),
            (81, 32),
            (100, 50),
            (79, 61),
            (92, 88),
            (56, 75),
            (17, 100),
            (26, 72),
            (0, 78),
            (14, 49),
        )
    elif k == "component":
        p.addRect(R(10, 0, 90, 100))
        d.addRect(R(0, 20, 22, 17))
        d.addRect(R(0, 63, 22, 17))
    elif k == "umllifeline":
        p.addRect(R(0, 0, 100, 20))
        for y in range(20, 100, 6):
            line(50, y, 50, y + 3)
    elif k == "boundary":
        p.addEllipse(R(26, 3, 74, 94))
        line(0, 0, 0, 100)
        line(0, 50, 26, 50)
    elif k == "entity":
        p.addEllipse(R(0, 0, 100, 94))
        line(0, 94, 100, 94)
    elif k == "control":
        p.addEllipse(R(0, 10, 100, 90))
        line(50, 10, 64, 0)
        line(50, 10, 64, 20)
    elif k == "lineellipse":
        p.addEllipse(R(0, 0, 100, 100))
        line(0, 50, 100, 50)
    elif k == "annotationright":
        line(60, 0, 100, 0)
        line(100, 0, 100, 100)
        line(100, 100, 60, 100)
        line(0, 50, 100, 50)
    elif k in ("umlactor", "actor"):
        p.addEllipse(R(25, 0, 50, 25))
        line(50, 25, 50, 65)
        line(5, 37, 95, 37)
        line(50, 65, 5, 100)
        line(50, 65, 95, 100)
    elif k == "annotation":
        line(40, 0, 0, 0)
        line(0, 0, 0, 100)
        line(0, 100, 40, 100)
        line(0, 50, 100, 50)
    elif k in ("partialrectangle", "horizontallines"):
        if s.get("top") != "0":
            line(0, 0, 100, 0)
        if s.get("bottom") != "0":
            line(0, 100, 100, 100)
        if k == "partialrectangle":
            if s.get("left") != "0":
                line(0, 0, 0, 100)
            if s.get("right") != "0":
                line(100, 0, 100, 100)
    elif k not in ("text", "group", "edgelabel"):
        rounded = s.get("rounded") == "1" or k in ("terminator", "alternateprocess")
        radius = (
            min(r.width(), r.height())
            * min(50, max(0, num(s.get("arcSize"), 50 if k == "terminator" else 15)))
            / 100
            if rounded
            else 0
        )
        p.addRoundedRect(
            R(0, 0, 100, 100), 100 * radius / max(1, r.width()), 100 * radius / max(1, r.height())
        )
        if k in ("process", "predefinedprocess") and s.get("shape") != "mxgraph.flowchart.process":
            line(10, 0, 10, 100)
            line(90, 0, 90, 100)
        if k == "internalstorage":
            line(16, 0, 16, 100)
            line(0, 16, 100, 16)
        if k in ("doublerectangle", "frame"):
            d.addRect(R(6, 6, 88, 88))
        if k == "table":
            for a in (33, 66):
                line(a, 0, a, 100)
                line(0, a, 100, a)
        if k == "swimlane":
            size = num(s.get("startSize"), 30)
            if s.get("horizontal") == "0":
                t = min(100, size * 100 / max(1, r.width()))
                line(t, 0, t, 100)
            else:
                t = min(100, size * 100 / max(1, r.height()))
                line(0, t, 100, t)
    tr = QTransform()
    tr.translate(r.center().x(), r.center().y())
    tr.scale(r.width() / 100, r.height() / 100)
    tr.rotate({"north": -90, "south": 90, "west": 180}.get(s.get("direction"), 0))
    tr.scale(-1 if s.get("flipH") == "1" else 1, -1 if s.get("flipV") == "1" else 1)
    tr.translate(-50, -50)
    return tr.map(p), tr.map(d)


def ink(value, default):
    if value == "none":
        return QColor("transparent")
    color = QColor(value or default)
    return color if color.isValid() else QColor(default)


def stroke(s, dark):
    pen = QPen(ink(s.get("strokeColor"), "#dce2ee" if dark else "#1b2430"))
    pen.setWidthF(max(0.1, min(100, num(s.get("strokeWidth"), 1))))
    if s.get("dashed") == "1":
        pattern = [num(t) for t in s.get("dashPattern", "").split()[:32]]
        if pattern and len(pattern) % 2 == 0 and min(pattern) > 0:
            pen.setDashPattern(pattern)
        else:
            pen.setStyle(Qt.PenStyle.DashLine)
    pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
    return pen


def symbol(q, r, s, dark=False):
    k = kind(s)
    if k in ("group", "text", "edgelabel"):
        return
    if k == "image":
        image = embedded(s.get("image", ""))
        q.save()
        if image is not None:
            q.setRenderHint(q.RenderHint.SmoothPixmapTransform)
            q.drawImage(r, image)
        else:
            q.setPen(ink(s.get("strokeColor"), "#8294a8"))
            q.drawRect(r)
            q.drawLine(r.topLeft(), r.bottomRight())
            q.drawLine(r.topRight(), r.bottomLeft())
        q.restore()
        return
    q.save()
    fill = ink(s.get("fillColor"), "#181b20" if dark else "#ffffff")
    brush = QBrush(fill)
    if s.get("gradientColor") not in (None, "none"):
        start, end = {
            "north": (r.bottomLeft(), r.topLeft()),
            "east": (r.topLeft(), r.topRight()),
            "west": (r.topRight(), r.topLeft()),
        }.get(s.get("gradientDirection"), (r.topLeft(), r.bottomLeft()))
        grad = QLinearGradient(start, end)
        grad.setColorAt(0, fill)
        grad.setColorAt(1, ink(s["gradientColor"], "#ffffff"))
        brush = QBrush(grad)
    path, details = outline(r, s)
    opacity = q.opacity()
    q.setOpacity(opacity * num(s.get("fillOpacity"), 100) / 100)
    if k in ("partialrectangle", "horizontallines"):
        q.fillRect(r, brush)
    if s.get("shadow") == "1":
        q.fillPath(path.translated(4, 5), QColor(0, 0, 0, 75))
    q.fillPath(path, brush)
    q.setOpacity(opacity * num(s.get("strokeOpacity"), 100) / 100)
    pen = stroke(s, dark)
    q.strokePath(path, pen)
    q.strokePath(details, pen)
    q.restore()
