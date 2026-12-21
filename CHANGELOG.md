# Changelog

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
