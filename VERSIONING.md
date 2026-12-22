# NoteSimple releases

**0.1.0-beta.7** uses the single NoteSimple product name and standard Windows app ID. The full version appears in Help → About NoteSimple and in release filenames. Earlier side-by-side installs have a separate profile and registration.

**0.1.0-beta.6** is a local candidate. Mermaid Editor is a NoteSimple tool. Its [internal Python version](flowfly-python/VERSIONING.md) tracks the drawing runtime only. The optional MCP server takes its version from NoteSimple.

The version field in `package.json` is authoritative. The lockfile mirrors it, About reads it from Electron and the installer filename includes it. Tags add a leading `v`. Windows file properties may use the numeric portion only.

**0.1.0-beta.5** is a local Windows candidate for Flowfly Python. The Preview build uses a separate app ID, registry GUID and product name for evaluation alongside existing installations. Rebuilds of an unpublished candidate can have different hashes. See the corresponding SHA256SUMS.txt. The public release is unchanged.

**0.1.0-beta.1** is a prerelease for Windows x64. The core workflow covers editing, reopening, diagrams and export. Rich-text conversion of complex Markdown, additional Windows configurations, upgrades and longer real-world sessions still need broader acceptance. Preserve the original file when evaluating the beta. Keep existing published tags and filenames unchanged.

**0.1.0-beta.2** is an unpublished Windows installer candidate. The hosted Windows tests cover silent installation, locked files, uninstall and upgrades from beta.1. Browser-initiated installation and upgrades on Sophos-managed PCs require separate validation. The published download remains beta.1.

**0.1.0-beta.3** takes over the per-user upgrade from the previous installer. Release acceptance still requires testing on a Sophos-managed machine. The published download remains beta.1.

**0.1.0-beta.4** is an unsigned local candidate. The installer built and the extracted app passed the session test. Hosted lifecycle tests on this revision, publisher signing and a managed Windows evaluation remain open. See the [Windows verification notes](docs/windows-verification.md). The published download remains beta.1.
