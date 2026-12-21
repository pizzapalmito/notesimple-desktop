# NoteSimple releases

The version field in `package.json` is authoritative. The lockfile mirrors it, About reads it from Electron and the installer filename includes it. Tags add a leading `v`. Windows file properties may use the numeric portion only.

**0.1.0-beta.1** is a prerelease for Windows x64. The core workflow covers editing, reopening, diagrams and export. Rich-text conversion of complex Markdown, additional Windows configurations, upgrades and longer real-world sessions still need broader acceptance. Preserve the original file when evaluating the beta. Keep existing published tags and filenames unchanged.

**0.1.0-beta.2** is an unpublished Windows installer candidate. The hosted Windows tests cover silent installation, locked files, uninstall and upgrades from beta.1. Browser-initiated installation and upgrades on Sophos-managed PCs require separate validation. The published download remains beta.1.

**0.1.0-beta.3** takes over the per-user upgrade from the previous installer. Release acceptance still requires testing on a Sophos-managed machine. The published download remains beta.1.
