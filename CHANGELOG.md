# Changelog

## 0.1.0-beta.7 (local candidate)

- Use NoteSimple for the app, Start menu shortcut and Windows Installed apps entry. Help → About NoteSimple shows the full version.
- Retire the separate Preview build and return to the standard NoteSimple profile and autosave folder.

## 0.1.0-beta.6 (local candidate)

- Open Mermaid Editor from Tools or Insert block. Drawing saves an editable image and Flowchart generates Mermaid code. Existing embedded drawings remain editable.
- Use the NoteSimple logo and Python editor for all builds and development.
- Moved the local MCP bridge into an optional repository add-on. The standard installer omits the bridge, server, launcher and separate Node runtime.

## 0.1.0-beta.5 (local candidate)

- Build Flowfly Python 0.2.0-alpha.4 from source and include its Python and Qt runtime in the Windows installer. Verify the packaged editor files against the build inventory before opening a drawing.
- Added a side-by-side NoteSimple Preview installer with a separate Windows registration, shortcut, application profile, autosave folder and default MCP profile.
- The source editor is available through `npm run dev:python`. The native editor remains available for development comparisons.

## 0.1.0-beta.4 (candidate)

- Omit the unused elevation helper from per-user installations. During upgrade, remove the old helper from the backup only when its SHA-256 matches the published beta.1 copy.
- Show the product name and release version in the local MCP launcher's Windows file properties.
- Update DOMPurify and handle empty results when reading SVG from the clipboard. Refresh cross-spawn and tar in the build lockfile.
- Check production dependencies and the installed executable list in Windows CI. Save hashes and signature status for comparison with endpoint alerts.

## 0.1.0-beta.3 (candidate)

- Setup stages and replaces the registered per-user installation directly. It preserves user data and keeps files outside the app payload in a separate backup folder.

## 0.1.0-beta.2 (candidate)

- Setup and Uninstall use Windows Restart Manager to detect files in use. Close the app or its helpers and retry when prompted. Upgrades from older releases still run the previous version’s uninstaller.

## 0.1.0-beta.1

First public Windows x64 beta, created by Liel R.

- Write local Markdown in Rich text or Source and switch to Read to review equations, code and diagrams.
- Create Flowfly drawings, save them into notes and double-click to edit them again.
- Draw Mermaid flowcharts visually and keep their source as plain text.
- Paste formatted text, tables and images. Highlight Python and AutoLISP.
- Export PDF or standalone HTML, or copy formatted content and Markdown.
- Recover open tabs and automatic copies. Connect a local MCP client when needed.
- Align Source line numbers with the corresponding Markdown lines at different zoom levels.

Complex Markdown can change when edited in Rich text. Use Source to preserve exact syntax. This beta is unsigned.
