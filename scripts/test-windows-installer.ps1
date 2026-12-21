param([switch] $SmokeOnly)

$ErrorActionPreference = 'Stop'

if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This lifecycle test requires a disposable GitHub-hosted Windows runner.'
}

$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$setup = (Get-Item -LiteralPath "release/NoteSimple-$version-Windows-x64-Setup.exe").FullName
$previousSetup = (Get-Item -LiteralPath $env:NOTESIMPLE_PREVIOUS_SETUP).FullName
$installDir = Join-Path $env:RUNNER_TEMP 'NoteSimple test install'
$alternateDir = Join-Path $env:RUNNER_TEMP 'NoteSimple alternate tést install'
$env:NOTESIMPLE_TEST_DATA = Join-Path $env:RUNNER_TEMP 'NoteSimple test profile'
$exe = Join-Path $installDir 'NoteSimple.exe'
$asar = Join-Path $installDir 'resources\app.asar'
$uninstaller = Join-Path $installDir 'Uninstall NoteSimple.exe'
$dataDir = Join-Path $env:APPDATA 'NoteSimple'
$testNote = Join-Path $dataDir 'installer-test.md'
$testContent = 'Disposable NoteSimple upgrade test'
New-Item -Path $dataDir -ItemType Directory -Force | Out-Null
Set-Content -LiteralPath $testNote -Value $testContent -NoNewline

function Invoke-Installer {
    param(
        [Parameter(Mandatory)][string] $Path,
        [Parameter(Mandatory)][string[]] $Arguments,
        [int] $ExpectedCode = 0
    )

    $process = Start-Process -FilePath $Path -ArgumentList $Arguments -Wait -PassThru
    if ($process.ExitCode -ne $ExpectedCode) {
        $details = Get-Content -LiteralPath (Join-Path $env:TEMP 'NoteSimple-setup-error.log') -Raw -ErrorAction SilentlyContinue
        throw "$Path returned $($process.ExitCode), expected $ExpectedCode. $details"
    }
}

function Invoke-TracedInstaller {
    param(
        [Parameter(Mandatory)][string] $Path,
        [Parameter(Mandatory)][string[]] $Arguments,
        [Parameter(Mandatory)][string] $Label
    )

    $sourceId = 'NoteSimpleInstallerProcessStart'
    Register-CimIndicationEvent -ClassName Win32_ProcessStartTrace -SourceIdentifier $sourceId | Out-Null
    try {
        $process = Start-Process -FilePath $Path -ArgumentList $Arguments -Wait -PassThru
        if ($process.ExitCode -ne 0) {
            $details = Get-Content -LiteralPath (Join-Path $env:TEMP 'NoteSimple-setup-error.log') -Raw -ErrorAction SilentlyContinue
            throw "$Label returned $($process.ExitCode). $details"
        }
        # Process notifications can still be delivered after the last process exits.
        Start-Sleep -Seconds 2
        $events = @(Get-Event -SourceIdentifier $sourceId -ErrorAction SilentlyContinue |
            ForEach-Object { $_.SourceEventArgs.NewEvent } | Sort-Object TIME_CREATED)
        if (!($events | Where-Object { $_.ProcessID -eq $process.Id })) {
            throw "Process tracing did not capture the root process for $Label."
        }

        $tree = @{ ([uint32]$process.Id) = [IO.Path]::GetFileName($Path) }
        foreach ($event in $events) {
            $parent = [uint32]$event.ParentProcessID
            if ($tree.ContainsKey($parent)) {
                $tree[[uint32]$event.ProcessID] = [string]$event.ProcessName
                [pscustomobject]@{ Parent = $tree[$parent]; Child = [string]$event.ProcessName }
            }
        }
    } finally {
        Unregister-Event -SourceIdentifier $sourceId
        Get-Event -SourceIdentifier $sourceId -ErrorAction SilentlyContinue | Remove-Event
    }
}

function Assert-ShellProcesses {
    param(
        [Parameter(Mandatory)][string] $Label,
        [AllowEmptyCollection()][object[]] $Children,
        [string] $ExpectedShellParent
    )

    $shells = @($Children | Where-Object { $_.Child -in @('powershell.exe', 'pwsh.exe', 'cmd.exe') })
    $relationships = @($shells | ForEach-Object { "$($_.Parent) -> $($_.Child)" })
    if ($ExpectedShellParent) {
        if (!$shells -or @($shells | Where-Object { $_.Parent -ne $ExpectedShellParent }).Count) {
            throw "$Label expected a shell only from $ExpectedShellParent. Observed $($relationships -join ', ')."
        }
        Write-Host "$Label shell activity: $($relationships -join ', ')."
    } else {
        if ($shells) { throw "$Label unexpectedly started $($relationships -join ', ')." }
        Write-Host "$Label started no PowerShell or Command Prompt descendants."
    }
}

function Assert-NoOldUninstaller {
    param(
        [Parameter(Mandatory)][string] $Label,
        [AllowEmptyCollection()][object[]] $Children
    )

    if ($Children | Where-Object { $_.Child -in @('old-uninstaller.exe', 'Uninstall NoteSimple.exe') }) {
        throw "$Label unexpectedly launched an existing NoteSimple uninstaller."
    }
    Assert-ShellProcesses $Label $Children
}

function Assert-PackagedApp {
    param([switch] $RestoreSession)

    $notesPath = Join-Path $env:RUNNER_TEMP 'NoteSimple launch fixture.md'
    $sessionFile = Join-Path $env:NOTESIMPLE_TEST_DATA 'session.json'
    $fixture = "# Installer test note" + [Environment]::NewLine + 'Opened by the installed desktop app.'
    if ($RestoreSession) {
        $process = Start-Process -FilePath $exe -PassThru
    } else {
        Set-Content -LiteralPath $notesPath -Value $fixture -NoNewline -Encoding utf8
        $process = Start-Process -FilePath $exe -ArgumentList ('"' + $notesPath + '"') -PassThru
    }
    try {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (!$process.HasExited -and $timer.Elapsed.TotalSeconds -lt 45) {
            $process.Refresh()
            if ($process.MainWindowTitle -like '*NoteSimple launch fixture.md*' -and (Test-Path -LiteralPath $sessionFile)) {
                $state = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
                $tab = $state.tabs | Where-Object { $_.path -eq $notesPath -and $_.markdown -eq $fixture }
                if ($tab) { break }
            }
            Start-Sleep -Milliseconds 250
        }
        if (!$tab) { throw 'The installed editor did not display and checkpoint the Markdown fixture.' }
        if (!$process.CloseMainWindow() -or !$process.WaitForExit(15000) -or $process.ExitCode -ne 0) {
            throw 'The installed editor did not close cleanly.'
        }
        $action = if ($RestoreSession) { 'restored' } else { 'opened and checkpointed' }
        Write-Host "Packaged NoteSimple $action the Markdown fixture and closed cleanly."
    } finally {
        if (!$process.HasExited) {
            Stop-Process -Id $process.Id
            $process.WaitForExit()
        }
    }
}

function Lock-InstallerFixture {
    param([Parameter(Mandatory)][string] $Path)

    for ($attempt = 0; $attempt -lt 80; $attempt++) {
        try {
            return [IO.File]::Open($Path, 'Open', 'Read', 'Read')
        } catch [IO.IOException] {
            # Electron subprocesses or the OS scan can briefly hold the file
            # after the application's main process has already closed.
            $code = $_.Exception.GetBaseException().HResult -band 0xffff
            if ($code -notin @(32, 33) -or $attempt -eq 79) { throw }
            Start-Sleep -Milliseconds 250
        }
    }
}

function Assert-InstalledVersion {
    param([Parameter(Mandatory)][string] $ExpectedVersion)

    if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {
        throw 'NoteSimple.exe is missing.'
    }
    node --input-type=module -e '
      import { extractFile } from "@electron/asar";
      const [archive, expected] = process.argv.slice(1);
      const manifest = JSON.parse(extractFile(archive, "package.json"));
      if (manifest.version !== expected) {
        throw new Error("Expected version " + expected + ", found " + manifest.version);
      }
    ' -- $asar $ExpectedVersion
    if ($LASTEXITCODE -ne 0) { throw 'Package version check failed.' }
}

function Assert-Uninstalled {
    if ((Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $asar)) {
        throw 'Uninstall left application files behind.'
    }
    if ((Get-Content -LiteralPath $testNote -Raw) -ne $testContent) {
        throw 'The disposable user-data file changed during installation or uninstall.'
    }
}

if ($SmokeOnly) {
    Invoke-Installer $setup @('/S', "/D=$installDir")
    Assert-InstalledVersion $version
    Assert-PackagedApp
    Assert-PackagedApp -RestoreSession
    return
}

# NSIS treats /D and _?= as unquoted final arguments, even when the path contains spaces.
$children = @(Invoke-TracedInstaller $setup @('/S', "/D=$installDir") 'Candidate clean setup')
Assert-ShellProcesses 'Candidate clean setup' $children
Assert-InstalledVersion $version
Write-Host "Clean install passed ($version)."

$shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\NoteSimple.lnk'
if (!(Test-Path -LiteralPath $shortcut)) { throw 'The per-user Start menu shortcut is missing.' }
$shortcutTarget = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
if ($shortcutTarget -ne $exe) { throw 'The Start menu shortcut points to the wrong executable.' }
$resources = @(
    'NoteSimple.exe',
    'resources\app.asar',
    'resources\Flowfly.exe',
    'resources\NoteSimpleMcp.exe',
    'resources\mcp-runtime\node.exe',
    'resources\notesimple-mcp.cjs'
)
foreach ($resource in $resources) {
    $path = Join-Path $installDir $resource
    $handle = Lock-InstallerFixture $path
    try {
        Invoke-Installer $setup @('/S', "/D=$installDir") 32
        Invoke-Installer $uninstaller @('/S', "_?=$installDir") 32
        if (!(Test-Path -LiteralPath $path -PathType Leaf)) {
            throw "The blocked install or uninstall removed $resource."
        }
    } finally {
        $handle.Dispose()
    }
    Write-Host "Setup and Uninstall stopped before changing locked $resource."
}

Assert-InstalledVersion $version
$children = @(Invoke-TracedInstaller $setup @('/S', "/D=$installDir") 'Candidate reinstall')
Assert-NoOldUninstaller 'Candidate reinstall' $children
Assert-InstalledVersion $version

$children = @(Invoke-TracedInstaller $uninstaller @('/S') 'Candidate uninstall')
Assert-ShellProcesses 'Candidate uninstall' $children
Assert-Uninstalled
if (Test-Path -LiteralPath $shortcut) { throw 'Uninstall left the Start menu shortcut behind.' }
Write-Host 'Clean uninstall and data retention passed.'

$children = @(Invoke-TracedInstaller $previousSetup @('/S', "/D=$installDir") 'Published beta.1 clean setup')
Assert-ShellProcesses 'Published beta.1 clean setup' $children ([IO.Path]::GetFileName($previousSetup))
Assert-InstalledVersion '0.1.0-beta.1'

$handle = Lock-InstallerFixture $asar
try {
    Invoke-Installer $setup @('/S', "/D=$alternateDir") 32
    if (Test-Path -LiteralPath (Join-Path $alternateDir 'NoteSimple.exe')) {
        throw 'Setup wrote to a new destination before checking the existing installation.'
    }
} finally {
    $handle.Dispose()
}
Assert-InstalledVersion '0.1.0-beta.1'
Write-Host 'Setup caught a locked file in the registered install when the destination changed.'

$nonempty = Join-Path $env:RUNNER_TEMP 'NoteSimple occupied destination'
New-Item -Path $nonempty -ItemType Directory | Out-Null
$sentinel = Join-Path $nonempty 'keep-me.md'
Set-Content -LiteralPath $sentinel -Value 'Keep this file.' -NoNewline
Invoke-Installer $setup @('/S', "/D=$nonempty") 1603
Assert-InstalledVersion '0.1.0-beta.1'
if ((Get-Content -LiteralPath $sentinel -Raw) -ne 'Keep this file.') {
    throw 'Setup modified an unrelated file in the requested destination.'
}
Write-Host 'A nonempty destination was rejected with the previous install intact.'

$children = @(Invoke-TracedInstaller $setup @('/S', "/D=$installDir") 'Beta.1 in-place upgrade')
Assert-NoOldUninstaller 'Beta.1 in-place upgrade' $children
Assert-InstalledVersion $version
if ((Get-Content -LiteralPath $testNote -Raw) -ne $testContent) {
    throw 'The disposable user-data file changed during the beta.1 upgrade.'
}
Invoke-Installer $uninstaller @('/S', "_?=$installDir")
Assert-Uninstalled
Write-Host 'Beta.1 upgrade, uninstall, and data retention passed.'

Invoke-Installer $previousSetup @('/S', "/D=$installDir")
Assert-InstalledVersion '0.1.0-beta.1'
Remove-Item -LiteralPath $uninstaller
$oldUpdaterConfig = Join-Path $installDir 'resources\app-update.yml'
$customNote = Join-Path $installDir 'user note.md'
Set-Content -LiteralPath $oldUpdaterConfig -Value 'Legacy updater metadata fixture'
Set-Content -LiteralPath $customNote -Value 'Preserve this note.' -NoNewline
$children = @(Invoke-TracedInstaller $setup @('/S', "/D=$alternateDir") 'Beta.1 relocation with missing uninstaller')
Assert-NoOldUninstaller 'Beta.1 relocation with missing uninstaller' $children
if (Test-Path -LiteralPath $installDir) {
    throw 'The old installation folder remained active after relocation.'
}
$oldFolder = Split-Path -Parent $installDir
$backupPattern = (Split-Path -Leaf $installDir) + '.previous-*'
$backups = @(Get-ChildItem -LiteralPath $oldFolder -Directory -Filter $backupPattern)
if ($backups.Count -ne 1) { throw 'Expected exactly one backup for the supplemental file.' }
$preservedNote = Join-Path $backups[0].FullName 'user note.md'
if ((Get-Content -LiteralPath $preservedNote -Raw) -ne 'Preserve this note.') {
    throw 'The supplemental note was not preserved.'
}
if ((Test-Path -LiteralPath (Join-Path $backups[0].FullName 'NoteSimple.exe')) -or
    (Test-Path -LiteralPath (Join-Path $backups[0].FullName 'resources\app-update.yml'))) {
    throw 'The backup retained stale app binaries or updater configuration.'
}

$installDir = $alternateDir
$exe = Join-Path $installDir 'NoteSimple.exe'
$asar = Join-Path $installDir 'resources\app.asar'
$uninstaller = Join-Path $installDir 'Uninstall NoteSimple.exe'
Assert-InstalledVersion $version
$shortcutTarget = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
if ($shortcutTarget -ne $exe) { throw 'The shortcut was not updated after relocation.' }
Invoke-Installer $uninstaller @('/S')
Assert-Uninstalled
Write-Host 'Relocation passed with the old uninstaller missing, and preserved the supplemental note.'

