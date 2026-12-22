param([Parameter(Mandatory)][string] $Exe)

$ErrorActionPreference = 'Stop'
# Process.MainWindowTitle and CloseMainWindow skip hidden windows. Match only
# the fixture window owned by the child launched for this run.
if (!('NoteSimpleTestWindow' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class NoteSimpleTestWindow {
    private delegate bool Visitor(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Visitor visit, IntPtr data);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int size);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    public static bool Match(int processId, string title, bool close) {
        bool found = false;
        EnumWindows((hwnd, data) => {
            int pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid != processId) return true;
            var text = new StringBuilder(512);
            GetWindowText(hwnd, text, text.Capacity);
            if (!text.ToString().StartsWith(title, StringComparison.Ordinal)) return true;
            found = !close || PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE
            return false;
        }, IntPtr.Zero);
        return found;
    }
}
'@
}
$exe = (Get-Item -LiteralPath $Exe).FullName
$fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) ("NoteSimple-test-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $fixtureRoot | Out-Null
$oldData = $env:NOTESIMPLE_TEST_DATA
$env:NOTESIMPLE_TEST_DATA = Join-Path $fixtureRoot 'profile'

function Assert-PackagedApp {
    param([switch] $RestoreSession)

    $tab = $null
    $notesPath = Join-Path $fixtureRoot 'NoteSimple launch fixture.md'
    $sessionFile = Join-Path $env:NOTESIMPLE_TEST_DATA 'session.json'
    $fixture = "# Installer test note" + [Environment]::NewLine + 'Opened by the installed desktop app.'
    if ($RestoreSession) {
        $process = Start-Process -WindowStyle Hidden -FilePath $exe -PassThru
    } else {
        Set-Content -LiteralPath $notesPath -Value $fixture -NoNewline -Encoding utf8
        $process = Start-Process -WindowStyle Hidden -FilePath $exe -ArgumentList ('"' + $notesPath + '"') -PassThru
    }
    try {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (!$process.HasExited -and $timer.Elapsed.TotalSeconds -lt 45) {
            $process.Refresh()
            if ([NoteSimpleTestWindow]::Match($process.Id, 'NoteSimple launch fixture.md', $false) -and (Test-Path -LiteralPath $sessionFile)) {
                $state = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
                $tab = $state.tabs | Where-Object { $_.path -eq $notesPath -and $_.markdown -eq $fixture }
                if ($tab) { break }
            }
            Start-Sleep -Milliseconds 250
        }
        if (!$tab) { throw 'The installed editor did not display and checkpoint the Markdown fixture.' }
        if (![NoteSimpleTestWindow]::Match($process.Id, 'NoteSimple launch fixture.md', $true) -or
            !$process.WaitForExit(15000) -or $process.ExitCode -ne 0) {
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

try {
    Assert-PackagedApp
    Assert-PackagedApp -RestoreSession
    if (Test-Path -LiteralPath (Join-Path $env:NOTESIMPLE_TEST_DATA 'mcp-enabled')) {
        throw 'MCP was unexpectedly enabled for the new profile.'
    }
} finally {
    $env:NOTESIMPLE_TEST_DATA = $oldData
}
