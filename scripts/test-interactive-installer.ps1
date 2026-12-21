$ErrorActionPreference = 'Stop'

if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This test requires a disposable GitHub-hosted Windows runner.'
}

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class InstallerButton {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@

$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$setup = (Get-Item -LiteralPath "release/NoteSimple-$version-Windows-x64-Setup.exe").FullName
$installDir = Join-Path $env:RUNNER_TEMP 'NoteSimple interactive test'
$archive = Join-Path $installDir 'resources\app.asar'
$uninstaller = Join-Path $installDir 'Uninstall NoteSimple.exe'

function Get-InstallerWindows {
    param([int] $ProcessId)
    $idCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $ProcessId)
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $root.FindAll([System.Windows.Automation.TreeScope]::Children, $idCondition) |
        Where-Object { !$_.Current.IsOffscreen }
}

function Get-VisibleControl {
    param($Window, $Type, [string] $NamePattern)
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $Type)
    $Window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition) |
        Where-Object {
            !$_.Current.IsOffscreen -and $_.Current.IsEnabled -and
            ($_.Current.Name -replace '&', '') -match $NamePattern
        } | Select-Object -First 1
}

function Click-Control {
    param($Control)
    $handle = [IntPtr]$Control.Current.NativeWindowHandle
    if (!$handle -or ![InstallerButton]::PostMessage($handle, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)) {
        throw "Could not click '$($Control.Current.Name)'."
    }
}

function Wait-InstallerButton {
    param($Process, [string] $Button, [switch] $Advance, [switch] $Busy)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (!$Process.HasExited -and $timer.Elapsed.TotalSeconds -lt 45) {
        try {
            foreach ($window in Get-InstallerWindows $Process.Id) {
                if ($Busy -and !(Get-VisibleControl $window ([System.Windows.Automation.ControlType]::Text) '^NoteSimple files are in use')) {
                    continue
                }
                $buttonControl = Get-VisibleControl $window ([System.Windows.Automation.ControlType]::Button) $Button
                if ($buttonControl) {
                    return $buttonControl, $window
                }
            }

            if ($Advance) {
                foreach ($window in Get-InstallerWindows $Process.Id) {
                    $next = Get-VisibleControl $window ([System.Windows.Automation.ControlType]::Button) '^(Next(\s*>)?|Install|I Agree)$'
                    if ($next) {
                        Click-Control $next
                        break
                    }
                }
            }
        } catch [System.Windows.Automation.ElementNotAvailableException] {
            # A page can disappear while the wizard is switching to the next one.
        }
        Start-Sleep -Milliseconds 300
    }
    $windows = @(Get-InstallerWindows $Process.Id | ForEach-Object { $_.Current.Name })
    throw "Did not find '$Button' in the installer. Visible windows: $($windows -join ', ')."
}

$installed = Start-Process -FilePath $setup -ArgumentList @('/S', "/D=$installDir") -Wait -PassThru
if ($installed.ExitCode -ne 0) { throw 'Could not prepare the disposable interactive installation.' }
$originalArchive = (Get-FileHash -LiteralPath $archive).Hash

foreach ($action in 'Cancel', 'Retry') {
    $handle = [IO.File]::Open($archive, 'Open', 'Read', 'None')
    $process = $null
    try {
        $process = Start-Process -FilePath $setup -ArgumentList @("/D=$installDir") -PassThru
        $button, $dialog = Wait-InstallerButton $process "^$action$" -Advance -Busy
        if ($action -eq 'Retry') {
            Click-Control $button
            Start-Sleep -Seconds 1
            $button, $dialog = Wait-InstallerButton $process '^Retry$' -Busy
            Write-Host 'Interactive Retry returned to the prompt while the file was still locked.'
            $handle.Dispose()
            Click-Control $button
            $finish, $finishWindow = Wait-InstallerButton $process '^Finish$'
            $launch = Get-VisibleControl $finishWindow ([System.Windows.Automation.ControlType]::CheckBox) '^Run NoteSimple'
            if ($launch) {
                $toggle = $launch.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
                if ($toggle.Current.ToggleState -eq [System.Windows.Automation.ToggleState]::On) {
                    $toggle.Toggle()
                }
            }
            Click-Control $finish
            $expectedCode = 0
        } else {
            Click-Control $button
            $expectedCode = 1602
        }

        if (!$process.WaitForExit(15000) -or $process.ExitCode -ne $expectedCode) {
            throw "Unexpected installer result after $action. Expected exit $expectedCode."
        }
        $handle.Dispose()
        if ((Get-FileHash -LiteralPath $archive).Hash -ne $originalArchive) {
            throw "The installed archive changed unexpectedly after $action."
        }
        Write-Host "Interactive $action passed."
    } finally {
        $handle.Dispose()
        if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id }
    }
}

$removed = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($removed.ExitCode -ne 0 -or (Test-Path -LiteralPath $archive)) {
    throw 'Could not clean up the disposable interactive installation.'
}
