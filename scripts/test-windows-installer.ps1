$ErrorActionPreference = 'Stop'

if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This lifecycle test requires a disposable GitHub-hosted Windows runner.'
}

$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$setup = (Get-Item -LiteralPath "release/NoteSimple-$version-Windows-x64-Setup.exe").FullName
$previousSetup = (Get-Item -LiteralPath $env:NOTESIMPLE_PREVIOUS_SETUP).FullName
$installDir = Join-Path $env:RUNNER_TEMP 'NoteSimple test install'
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
        throw "$Path returned $($process.ExitCode), expected $ExpectedCode."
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

# NSIS treats /D and _?= as unquoted final arguments, even when the path contains spaces.
Invoke-Installer $setup @('/S', "/D=$installDir")
Assert-InstalledVersion $version
Write-Host "Clean install passed ($version)."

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
    $handle = [IO.File]::Open($path, 'Open', 'Read', 'None')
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
Invoke-Installer $uninstaller @('/S', "_?=$installDir")
Assert-Uninstalled
Write-Host 'Clean uninstall and data retention passed.'

Invoke-Installer $previousSetup @('/S', "/D=$installDir")
Assert-InstalledVersion '0.1.0-beta.1'
Invoke-Installer $setup @('/S', "/D=$installDir")
Assert-InstalledVersion $version
if ((Get-Content -LiteralPath $testNote -Raw) -ne $testContent) {
    throw 'The disposable user-data file changed during the beta.1 upgrade.'
}
Invoke-Installer $uninstaller @('/S', "_?=$installDir")
Assert-Uninstalled
Write-Host 'Beta.1 upgrade, uninstall, and data retention passed.'
