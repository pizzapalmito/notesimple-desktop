# NoteSimple on managed Windows PCs

## If Sophos blocks a file

Keep protection on and leave any quarantine in place. Ask IT to look up the original event in Sophos and check the associated Threat Graph. Record the exact detection, path, SHA-256, time with time zone, action taken, parent process, source URL and NoteSimple version. State whether this was during download, setup, upgrade, launch, diagram editing, MCP use or uninstall. Do not include note contents or credentials in a report.

Match the hash to the exact file in the corresponding build. A download and an installed helper have different hashes. A matching checksum establishes file identity only. If the event is for a different hash, investigate that file separately. For a suspected misclassification, have IT request a Sophos review under the organization's sample-sharing policy. Wait for review before using a blocked file.

[Sophos PUA investigation guidance](https://docs.sophos.com/central/customer/help/en-us/index.html?contextId=PUA-alert-resolve) · [Sophos sample review information](https://support.sophos.com/support/s/article/KBA-000048894?language=en_US)

## What the Windows builds showed

The [published beta.1](https://github.com/pizzapalmito/notesimple-desktop/releases/tag/v0.1.0-beta.1) started PowerShell and Command Prompt when checking for a running application. [Beta.2 upgrade tests](https://github.com/pizzapalmito/notesimple-desktop/actions/runs/50862434323) still saw those processes from the old uninstaller. [Beta.3](https://github.com/pizzapalmito/notesimple-desktop/actions/runs/50883843089) used Restart Manager and staged the replacement directly. Its hosted tests observed neither shell during candidate setup, reinstall, upgrade or uninstall. These process traces do not identify what Sophos detected.

The local beta.4 candidate removes the unused elevation helper. The Node runtime and Flowfly remain part of the product. The local bridge is opt-in. The setup file, uninstaller, editor, Flowfly and MCP launcher are unsigned. The Node runtime had a valid OpenJS Foundation signature. The production npm audit reported zero findings on 2026-12-21. The full audit retained five high and seven moderate development dependency findings, including transitive packages in the pinned installer toolchain. Review those separately before distribution.

## Repeating the checks

After `npm ci` and `npm run package` on Windows x64, run these commands from the repository root in PowerShell.

```powershell
npm audit --omit=dev --audit-level=high
.\scripts\verify-windows-package.ps1 -Unpacked
.\scripts\test-packaged-app.ps1 -Exe .\release\win-unpacked\NoteSimple.exe
```

The verifier writes `release/SHA256SUMS.txt` and a versioned JSON report for the setup file and key components. The session test uses a temporary profile and a synthetic Markdown file. For an independent archive check, extract the setup file's embedded app-64.7z into a fresh directory and put its uninstaller beside NoteSimple.exe. Use `-ExtractedDir` with that directory instead of `-Unpacked`.

The GitHub workflow reserves installation, relocation, file locks, interactive retry, cancellation, uninstall and upgrade testing for disposable hosted Windows runners. It compares installed components with build output using `-InstalledDir`. The local beta.4 check compared all 81 archived application files to the unpacked build and tested open, close and session restore on the extracted editor. The beta.4 lifecycle checks have not run on GitHub.

Before distributing a build, review the executable inventory, arrange trusted publisher signing for first-party binaries, and repeat the checks on the final signed files. Keep a hash report with each candidate. Verify the exact download, upgrade and uninstall with IT on a managed test system. A passing GitHub run does not establish Sophos acceptance.
