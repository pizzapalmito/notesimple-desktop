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

1. Download [NoteSimple 0.1.0-beta.1 for Windows x64](https://github.com/pizzapalmito/notesimple-desktop/releases/download/v0.1.0-beta.1/NoteSimple-0.1.0-beta.1-Windows-x64-Setup.exe) from [Releases](https://github.com/pizzapalmito/notesimple-desktop/releases/tag/v0.1.0-beta.1). Choose the **Setup.exe** asset. The ZIP and tar archives contain source code.
2. Open the installer, choose a folder and finish setup. This is a per-user installation. Flowfly and the local bridge runtime are included.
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

### Flowfly · Double-click to edit

1. In **Rich text**, place the cursor where you want the diagram. Choose **Tools → Flowfly…**.
2. Draw in the native editor. Press <kbd>Ctrl</kbd> + <kbd>S</kbd> in Flowfly to insert the preview. Save again to update that same drawing.
3. Close Flowfly, then save the note. Reopen the note in **Rich text** or **Read** and **double-click the preview**. Keyboard users can focus the preview and press <kbd>Enter</kbd>.

The editable drawing travels inside the SVG in the Markdown file. Its preview shows the first page. Keep the complete image URL when moving it. **Save As** in Flowfly creates a separate drawing. Some other Markdown viewers hide embedded data URLs.

### Mermaid · Draw a flowchart and keep the text

In an editable tab, choose **Tools → Mermaid flowchart…**. Drag shapes, connect them, and label the branches. **Insert into note** creates a Mermaid code block. You can also copy the source or export a `.mmd` file.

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

<details>
<summary><strong>Optional · Connect Codex through the local MCP bridge</strong></summary>

Enable **Tools → Local MCP bridge**. With the default install location, run these commands in PowerShell.

```powershell
$launcher = Join-Path $env:LOCALAPPDATA 'Programs\NoteSimple\resources\NoteSimpleMcp.exe'
codex mcp add notesimple -- $launcher
codex mcp get notesimple
```

Restart Codex and keep NoteSimple open. The connected client can read open notes, including unsaved content, create drafts and append Markdown. Only connect clients you trust with that content. Turn the bridge off in Tools to disconnect it. Use `codex mcp remove notesimple` to remove the registration.

</details>

## Build from source

Use Windows x64, Node.js 22.12 or newer and npm. The Windows installer build also uses the .NET Framework 4.x C# compiler.

```powershell
git clone https://github.com/pizzapalmito/notesimple-desktop.git
cd notesimple-desktop
npm ci
npm run dev
```

Run `npm run build` to type-check and bundle the app. The editor and Mermaid build without Flowfly. To enable native drawing edits or package the Windows installer, install the beta above or set `FLOWFLY_EXE` to its `resources\Flowfly.exe`. The build checks the executable against the [pinned SHA-256](src/flowfly-version.json).

```powershell
$env:FLOWFLY_EXE = Join-Path $env:LOCALAPPDATA 'Programs\NoteSimple\resources\Flowfly.exe'
npm run package
```

The installer is written to `release\`. Use `npm run package:dir` for an unpacked build. [Versioning](VERSIONING.md)

## License and credit

Created by **[Liel R.](https://github.com/pizzapalmito)**. NoteSimple is released under the [Apache License 2.0](LICENSE). Commercial use is permitted. When redistributing the work or derivatives, include the license, preserve applicable [attribution](NOTICE) and identify modified files as the license requires.

The Windows installer includes the separate Flowfly 0.2.0-alpha.2 executable. This repository contains the NoteSimple integration. Flowfly and other bundled components retain their own terms.
