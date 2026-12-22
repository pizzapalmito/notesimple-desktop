# Mermaid Editor · Drawing

A local diagram editor written in Python with PyQt6. The editor reads and writes mxGraph documents directly. NoteSimple handles Mermaid source separately in Flowchart mode. Python and Qt use native runtime libraries.

## Open the editor

On a Windows PC with Python and PyQt6 installed, double-click **Mermaid Editor.pyw**, or use a terminal in this folder. The tested configuration is Windows x64, Python 3.12.4 and PyQt6 6.10.2.

```powershell
python main.py "examples/Plan review.drawio"
```

For a separate Python environment on another PC, extract the source archive and open a terminal in the folder containing this file.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py "examples/Plan review.drawio"
```

The source archive contains no installer or Python runtime. On first use, work with a copy of an existing drawing. Use **File → Save as** to keep the original.

## Editing

- Click or drag a shape from the library. Press / to search. Double-click a shape to edit its label, or double-click empty space to insert text. Shift+F2 opens a multiline label editor.
- Drag handles to change size or rotation. Shift preserves proportions. Use the arrow keys to nudge, Shift+arrow for a grid step and Ctrl+arrow to resize. Drag with the middle mouse button to pan.
- Choose **Connect** and drag between shapes. Use **Select** to adjust an endpoint. Right-click a connector to add or clear waypoints. Drag the bend handles to route it.
- Ctrl+G groups selected shapes and Ctrl+Shift+U ungroups them. Ctrl+L locks or unlocks a selection. Undo and redo use Ctrl+Z and Ctrl+Y.
- Use the bottom tabs for pages and the Diagram panel for layers and paper settings. Autosave is optional for local XML and drawio files. The editor uses a temporary file in the destination directory before replacing an existing drawing.
- **File → Insert image** embeds PNG and JPEG pictures up to six megapixels and 6 MB. Remote image links are never fetched. **File → Open library** imports editable XML entries from mxlibrary files.

## Open, save and export

The reader accepts plain or compressed mxfile pages, bare mxGraphModel XML and supported editable SVG, PNG or PDF containers. Save writes uncompressed drawio or XML. Export to SVG, PNG or PDF can include the complete drawing, including other pages and custom data. Omit the embedded drawing when sharing only a picture. JPEG is always flat. Input and expanded document limits are 20 MB each.

```powershell
python main.py --version
python main.py -x examples/review.drawio -o preview.svg -e -b 12
python main.py -x preview.svg -o reopened.drawio -u
python main.py -x examples/review.drawio -o review.pdf --all-pages -e
python main.py -x examples/review.drawio -o notes.png --page-index 2 -s 2
python main.py --help
```

Page indices start at 1. The output extension selects the format when a filename is given. Without an output name the default format is PDF. Use --check for a numbered filename if the destination exists.

## Implementation

| File | Responsibility |
| --- | --- |
| main.py and Mermaid Editor.pyw | CLI, graphical startup and file arguments |
| logic/files.py | XML, compression, container extraction and atomic save |
| logic/model.py | Pages, cells, groups, geometry, references and undo history |
| ui/main_window.py and ui/panels.py | Document commands, inspectors and shape libraries |
| ui/canvas.py | Pointer, keyboard, selection and snapping |
| ui/shapes.py, ui/images.py and ui/render.py | Geometry, embedded pictures, connector paths and labels |
| ui/exporter.py | Vector and raster export, editable metadata and print output |

The original XML tree is retained while editing. Unknown metadata can survive even if a shape has no exact visual equivalent. Text editing simplifies HTML formatting. Advanced routing, nested containers, specialized stencils, font metrics and label placement can differ from earlier versions. External images and unsupported formats may show placeholders. The full template catalog, third-party PDF interoperability, physical printing and workplace Sophos behavior remain unverified.

## NoteSimple development integration

In the NoteSimple checkout, install the Node dependencies, make sure the active Python has the listed dependencies, and run `npm run dev` from the **parent** folder. On Windows the launcher prefers pythonw.exe next to that interpreter. Development notes use flowfly-python/output/notesimple-profile by default. Keep any work you want to retain outside the disposable output folder.

NoteSimple creates a temporary drawing, launches the editor, then converts each save into an editable SVG. The preview displays page one and includes all pages. Use Ctrl+S on the original exchange file to update the note. Closing without saving leaves the note unchanged. The bridge keeps the working file if the note rejects a save.

## Windows application

NoteSimple bundles the Python application in its resources folder. Its MermaidEditor.exe and editor-runtime directory belong together. No separate installation of Python is needed to use this build. To build the editor alone, install build-requirements.txt in a Python 3.12 x64 environment and run `python build_windows.py`. The new output path and SHA-256 inventory are in output/package.json.

Use **Arrange → Layout** to position shapes reachable from the selection, or all top-level shapes on the active layer when the selection is empty. The scratchpad holds copied selections for this window. Use the Style inspector for gradients, shadows, text and connector settings. Delete keeps external connectors. Ctrl+Delete removes attached connectors too.

When autosave detects an external change it stops. Use Save As to keep both versions. Check the status bar before closing.

## Verification

Run `python -m unittest discover -s tests -v` from this folder. The standalone tests use Qt offscreen and exercise file round trips, historical fixtures and pointer and keyboard input. The review fixture comes from the existing Flowfly project. Signal path and the older embedded SVG come from NoteSimple test material. Plan review is a new example.

In the NoteSimple checkout, `node tests/bridge.mjs` also bundles the real TypeScript bridge, opens an offscreen Qt window through a test driver, edits and saves a label, converts and reopens the drawing, and checks cancellation, input rejection, the native pin guard and recovery. This test needs the parent project and its Node dependencies. It does not drive the Electron renderer or an installed application.

See [versioning](VERSIONING.md) and [changes](CHANGELOG.md).

For the installed editor test, run `python tests/installed.py "C:\path\to\NoteSimple"` from this folder. It creates a temporary fixture and validates actual packaged exports without touching the user's notes.
