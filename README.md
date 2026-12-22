<div align="center">
  <img src="assets/app.svg" width="84" alt="">
  <h1>NoteSimple</h1>
  <p><strong>Markdown notes for engineers</strong></p>
  <p>Keep the drawing, the calculation and the code in one local file.</p>
  <p>
    <a href="https://github.com/pizzapalmito/notesimple-desktop/releases/download/v0.1.0-beta.1/NoteSimple-0.1.0-beta.1-Windows-x64-Setup.exe"><strong>Download the Windows x64 beta ↓</strong></a>
    &nbsp; · &nbsp; <a href="#install-on-windows">Install</a>
    &nbsp; · &nbsp; <a href="#try-a-calculation">Try an example</a>
    &nbsp; · &nbsp; <a href="#build-from-source">Build from source</a>
  </p>
  <p>0.1.0-beta.1 &nbsp; · &nbsp; Apache 2.0 &nbsp; · &nbsp; Created by <a href="https://github.com/pizzapalmito">Liel R.</a></p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/rotor-dark.png">
  <img src="docs/rotor-light.png" width="100%" alt="NoteSimple shows a rotor vibration review with an editable four-step signal diagram, a 360 Hz blade pass equation and highlighted Python.">
</picture>

A vibration sensor picks up a peak at **360 Hz**. Your colleague wants to know why. Open the note and they can see the signal path, check the shaft speed and follow the calculation. Double-click the drawing to revise it, then export the updated note as a PDF.

## Install on Windows

If an endpoint product blocks NoteSimple, leave the file quarantined and record the exact detection and affected path for IT. See [Windows verification and reporting](docs/windows-verification.md).

1. Download [NoteSimple 0.1.0-beta.1 for Windows x64](https://github.com/pizzapalmito/notesimple-desktop/releases/download/v0.1.0-beta.1/NoteSimple-0.1.0-beta.1-Windows-x64-Setup.exe) from [Releases](https://github.com/pizzapalmito/notesimple-desktop/releases/tag/v0.1.0-beta.1). Choose the **Setup.exe** asset. The ZIP and tar archives contain source code.
2. Open the installer, choose a folder and finish setup. This is a per-user installation.
3. Launch **NoteSimple** from Start. Press <kbd>Ctrl</kbd> + <kbd>N</kbd> for a blank note, or <kbd>Ctrl</kbd> + <kbd>O</kbd> to open a Markdown file.

No account, server or development tools are required to use the app. The editor works offline. Remote images and initial spelling dictionary downloads may need internet access.

<details>
<summary><strong>Verify the download or uninstall the beta</strong></summary>

This beta is unsigned. Windows may show an unknown-publisher warning. Check the release address and compare the SHA-256 in the [release notes](https://github.com/pizzapalmito/notesimple-desktop/releases/tag/v0.1.0-beta.1) with the result of this PowerShell command from the download folder.

```powershell
Get-FileHash .\NoteSimple-0.1.0-beta.1-Windows-x64-Setup.exe -Algorithm SHA256
```

If the hashes differ, discard the file. To uninstall, open **Settings → Apps → Installed apps → NoteSimple → Uninstall**. Your notes, automatic copies and recovery data remain on disk.

</details>

## Try a calculation

Create a note, switch to **Source** and paste the block below. Choose **Read** to see the formatted table, equation and Python. Save with <kbd>Ctrl</kbd> + <kbd>S</kbd>. Use **Export → Export PDF…** for a report or **Export standalone HTML…** for a browser.

````markdown
# Blade pass frequency

The sensor picks up one pulse for each blade that passes it.

| Parameter | Value |
| :--- | ---: |
| Blade count | 12 |
| Shaft speed | 1,800 rpm |

$$
f_{\mathrm{pass}} = \frac{12 \times 1800}{60} = 360\,\mathrm{Hz}
$$

```python
blades = 12
rpm = 1800
frequency_hz = blades * rpm / 60
```
````

![The same note switches from editable Markdown to the formatted calculation, then opens the Export menu.](docs/markdown-to-pdf.gif)

At 1,800 rpm the shaft turns 30 times per second. Twelve blades give 360 passes per second. The equation and code document this reasoning. NoteSimple displays the code without running it.

## Diagrams you can revise

Choose **Tools → Mermaid Editor** or **Insert block → Mermaid Editor** in NoteSimple. The public beta.1 has the older two-item menu.

### Drawing · Double-click to edit

1. In **Rich text**, place the cursor where you want the diagram. Choose **Drawing**.
2. Draw in the native editor. Press <kbd>Ctrl</kbd> + <kbd>S</kbd> in the editor to insert the preview. Save again to update that same drawing.
3. Close the drawing, then save the note. Reopen the note in **Rich text** or **Read** and **double-click the preview**. Keyboard users can focus the preview and press <kbd>Enter</kbd>.

The editable drawing travels inside the SVG in the Markdown file. Its preview shows the first page. Keep the complete image URL when moving it. **Save As** in the editor creates a separate drawing. Some other Markdown viewers hide embedded data URLs.

### Flowchart · Keep the Mermaid code

In an editable tab, choose **Flowchart**. Drag shapes, connect them, and label the branches. **Insert into note** creates a Mermaid code block. You can also copy the source or export a `.mmd` file.

![NoteSimple’s Mermaid editor with a vibration decision tree, editable node label and generated Mermaid source.](docs/mermaid.png)

## Working with real notes

| Task | Where to start |
| --- | --- |
| Edit and review | Use **Rich text** for formatting, **Source** for exact syntax and **Read** for presentation. Switch tabs, zoom or change theme as you work. |
| Paste from a browser or ChatGPT | Paste formatted text, tables and equations. Use <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd> for plain text. |
| Work with scripts | Toggle Python and AutoLISP highlighting independently under **Tools → Syntax coloring**. Use <kbd>Ctrl</kbd> + <kbd>F</kbd> for Find and Replace in Source. |
| Share a note | **Export** offers PDF, standalone HTML and formatted copy. <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> copies Markdown. |
| Move local images | Save the note before adding images. Keep its companion `.assets` folder beside the Markdown file. |
| Recover a draft | **Tools → Open automatic saves** opens the recovery copies under `Documents\NoteSimple`. Copies are separate from the original and retained for 30 days after the last edit. |

**Beta note** — Rich text can normalize complex Markdown. Use Source when exact formatting matters and keep a backup of important files. [What's in this beta](CHANGELOG.md) · [Report a problem](https://github.com/pizzapalmito/notesimple-desktop/issues/new)

The [optional MCP add-on](addons/mcp/README.md) connects a trusted client to open notes. The standard installer omits the bridge, server and separate Node runtime.

## Build from source

This checkout packages [Mermaid Editor](flowfly-python/README.md) with its runtime. The published beta.1 release still uses the original editor. Local development requires the checkout containing the Python sources.

Use Windows x64, Node.js 22.12 or newer and npm. Use Python 3.12 x64 for the editor.

```powershell
npm ci
python -m venv flowfly-python/output/build-env
flowfly-python\output\build-env\Scripts\python.exe -m pip install --only-binary=:all: -r flowfly-python/build-requirements.txt
npm run package
```

Use `npm run dev` for an isolated development profile and `npm run build` to test and bundle the Python editor and desktop app. The NoteSimple installer is written to `release`. Use `npm run package:dir` for an unpacked build. Find the installed version in **Help → About NoteSimple**. See [Windows verification](docs/windows-verification.md) and [versioning](VERSIONING.md).

## License and credit

Created by **[Liel R.](https://github.com/pizzapalmito)**. NoteSimple is released under the [Apache License 2.0](LICENSE). Commercial use is permitted. When redistributing the work or derivatives, include the license, preserve applicable [attribution](NOTICE) and identify modified files as the license requires.

This candidate includes the Python drawing component and a bundled runtime. The installed PyQt6 wheel declares GPL-3.0-only. Keep this build for local evaluation pending redistribution and license review. Component notices are included in the application resources.
