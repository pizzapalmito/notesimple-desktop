export const welcomeMarkdown = `# A little space for big ideas.

Your Markdown, beautifully readable. Paste a ChatGPT answer, open a file, or start writing right here.

## Everything in its place

Edit **formatted text** directly, switch to **Source** for the Markdown, or settle into **Read** mode. Your files stay on your computer.

| What you write | What you see | Ready |
| :--- | :--- | :---: |
| Markdown | Headings, lists & tables | ✓ |
| LaTeX | Beautiful equations | ✓ |
| Mermaid | Clear diagrams | ✓ |

## AutoLISP

Syntax coloring makes your code easier to read. Turn it on or off in **Tools → Syntax coloring**.

\`\`\`autolisp
; Count selected lighting blocks
(defun c:LIGHTCOUNT (/ lights)
  (setq lights (ssget '((0 . "INSERT"))))
  (if lights
    (princ (sslength lights)))
  (princ)
)
\`\`\`

## Python

\`\`\`python
from pathlib import Path

for file in Path(".").glob("*.md"):
    print(f"Found: {file.name}")
\`\`\`

## A formula, without the fuss

For a DC circuit, power is voltage multiplied by current:

$$
P = V \\times I
$$

## From an idea to a diagram

\`\`\`mermaid
flowchart LR
  A[Paste an answer] --> B[Make it yours]
  B --> C[Save Markdown]
  B --> D[Export PDF or HTML]
\`\`\`

- [x] Rich Markdown editing
- [x] Code, equations and diagrams
- [ ] Your next great note

> A simple file. A clearer thought.
`;
export const guideMarkdown = `# A quick guide to NoteSimple

## Your everyday shortcuts

| Action | Shortcut |
| --- | --- |
| New note | Ctrl+N |
| Open files | Ctrl+O |
| Save / Save As | Ctrl+S / Ctrl+Shift+S |
| Close tab | Ctrl+W |
| Find and replace in source | Ctrl+F |
| Copy as Markdown | Ctrl+Shift+C |
| Paste plain text | Ctrl+Shift+V |
| Zoom | Ctrl+Plus / Ctrl+Minus / Ctrl+0 |

## Write naturally

The formatting toolbar changes selected text. Place the cursor in a list item and use **Increase list indent** or **Decrease list indent**. In Rich text, **Tab** nests the item under the one above it, and **Shift+Tab** moves it back out.

Type **/** at the beginning of a block to insert headings, tables, code, equations, or images. In a code block, click its language label to change the language. Use **autolisp** or **lisp** for LISP and **python** or **py** for Python.

## Reading and sharing

**Read** renders the whole document, including Mermaid diagrams. In rich editing, a Mermaid block has a preview switch and editable source. Use **Export** for PDF, standalone HTML, formatted document copy, or Markdown copy. Select text and copy normally for a formatted selection.

Open **Tools → Mermaid flowchart…** to build a diagram with shapes and arrows. Choose **Insert into note** from an editable note to keep it as a Mermaid block.

For a freeform drawing, choose **Tools → Flowfly…**. Press **Ctrl+S** in Flowfly to insert or update the drawing, then close the Flowfly window. Save the note as usual. Double-click the diagram in Rich text or Read to edit it again.

## Equations

Use dollar delimiters for inline math and double dollars for display math. Pasted ChatGPT math with backslash-parenthesis or backslash-bracket delimiters is recognized outside code.

## Images

Save a document before inserting or pasting an image. NoteSimple creates a companion assets folder. Keep that folder beside the Markdown file when moving it. Local image references must stay inside the document folder. Remote HTTPS images need a network connection; exports report images that cannot be embedded.

## Keeping your work

NoteSimple creates an automatic copy of every open note in **Documents/NoteSimple** every two seconds, even if you never press Save. Use **Tools → Open automatic saves** to find them. Copies are retained for 30 days after their last edit; open notes are protected. Cleanup never removes your manually created files, and an automatic copy you edit outside NoteSimple is preserved as your file.

Save updates the original file you choose. Automatic copies stay separate and do not overwrite it. Discard closes a tab without saving its original; its automatic copy remains for the retention period. Automatic copies contain document text; keep original image asset folders too.

Recovery snapshots also restore open tabs and drafts after restart. Closing the app keeps the session for next time. The status bar shows automatic saving or any destination errors. External file changes are checked when the app regains focus and before saving.

## Markdown compatibility

GitHub-style Markdown, LaTeX, and Mermaid are supported. Files with raw HTML, front matter, footnotes, wiki links, or directives stay in source mode to preserve those constructs. Opening and saving without editing preserves the original UTF-8 text. Rich edits may normalize Markdown syntax. Files using legacy text encodings should be converted to UTF-8 first.

Code is displayed and edited; it is never executed. ChatGPT cards and attachments are not part of a Markdown file.
`;
