# Optional NoteSimple MCP add-on

The standard build has no bridge listener, toggle, or MCP server. Build this variant only if you need a client to work with open tabs. Installing the MCP variant uses the standard NoteSimple app identity and can replace an existing standard installation.

## Build from the repository root

Prepare the [Windows build environment](../../README.md#build-from-source), including Node.js 22.12 or later and the Python editor dependencies. Run `npm run package:mcp`. This builds a desktop installer in `release/mcp` with local bridge support and creates a separate file at `addons/mcp/dist/notesimple-mcp.cjs`. Keep the server file in a stable location. The desktop installer does not install Node or register a client. Use `npm run build:mcp` to regenerate the server file alone.

## Connect a client

1. In the MCP-capable build, open **Tools → Local MCP bridge**. It starts off for a new profile. An existing enabled setting is remembered.
2. Configure a trusted MCP client for stdio. Set the command to your local Node executable and pass the absolute path to `notesimple-mcp.cjs` as one argument. For Codex, from the repository root in PowerShell, use the following commands.

```powershell
$server = (Resolve-Path 'addons/mcp/dist/notesimple-mcp.cjs').Path
codex mcp add notesimple -- node $server
codex mcp get notesimple
```

3. Keep the app running. The client can list tabs, read unsaved text, create drafts and append Markdown using the current revision. The user saves the files. Only allow clients you trust with the content of open notes.
4. Turn off **Local MCP bridge** to stop connections. To remove the client registration, use `codex mcp remove notesimple`. Registrations pointing to the older bundled launcher require reconfiguration.

## Verify

Run `node addons/mcp/test.mjs` on Windows. It uses a temporary profile and a fixture dispatcher, checks all four tool names and verifies that listing tabs succeeds only while the bridge is enabled. The server uses the standard NoteSimple profile by default. Tests override it with `NOTESIMPLE_PROFILE`.
