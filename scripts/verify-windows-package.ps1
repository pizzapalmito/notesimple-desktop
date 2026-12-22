param(
    [Parameter(ParameterSetName='installed', Mandatory)][string] $InstalledDir,
    [Parameter(ParameterSetName='extracted', Mandatory)][string] $ExtractedDir,
    [Parameter(ParameterSetName='unpacked', Mandatory)][switch] $Unpacked
)

$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$manifest = Get-Content -Raw flowfly-python/output/package.json | ConvertFrom-Json
$pin = $manifest.files.'MermaidEditor.exe'
$product = 'NoteSimple'
$release = 'release'
$setup = Get-Item -LiteralPath "$release/$product-$version-Windows-x64-Setup.exe"
$buildDir = (Get-Item -LiteralPath "$release/win-unpacked").FullName
$scope = $PSCmdlet.ParameterSetName
$root = switch ($scope) {
    installed { (Get-Item -LiteralPath $InstalledDir).FullName }
    extracted { (Get-Item -LiteralPath $ExtractedDir).FullName }
    unpacked { $buildDir }
}

function Read-Component([string] $Path, [string] $Name) {
    $status = 'NotApplicable'
    $publisher = $null
    if ($Name -like '*.exe') {
        $signature = Get-AuthenticodeSignature -LiteralPath $Path
        $status = [string]$signature.Status
        $publisher = $signature.SignerCertificate.Subject
        if ($status -notin @('Valid', 'NotSigned')) {
            throw "Unexpected Authenticode status for $Name ($status)."
        }
    }
    [pscustomobject]@{
        file = $Name
        sha256 = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
        signature = $status
        publisher = $publisher
    }
}

$expected = @(
    "$product.exe", 'resources\MermaidEditor.exe'
)
# The NSIS uninstaller is created at install time, outside the application archive.
if ($InstalledDir) { $expected += "Uninstall $product.exe" }
foreach ($file in $manifest.files.PSObject.Properties) {
    $path = Join-Path $root ("resources/" + $file.Name)
    if ((Get-FileHash -LiteralPath $path).Hash -ne $file.Value) { throw "Editor payload mismatch: $path" }
}
Write-Host "Verified Mermaid Editor $($manifest.version) and bundled runtime."
$actual = @(Get-ChildItem -LiteralPath $root -File -Recurse -Force -Filter '*.exe' |
    ForEach-Object { $_.FullName.Substring($root.Length + 1) })
$difference = Compare-Object $expected $actual
if ($difference) { throw "Unexpected or missing executable(s) in package: $($difference.InputObject -join ', ')" }

if (Test-Path -LiteralPath (Join-Path $root 'resources\notesimple-mcp.cjs')) { throw 'Unexpected bundled MCP server.' }
if (!$Unpacked) {
    $payload = @(Get-ChildItem -LiteralPath $buildDir -File -Recurse -Force)
    foreach ($original in $payload) {
        $relative = $original.FullName.Substring($buildDir.Length + 1)
        $copy = Join-Path $root $relative
        if ((Get-FileHash -LiteralPath $original.FullName).Hash -ne (Get-FileHash -LiteralPath $copy).Hash) {
            throw "Component differs from the build output: $relative"
        }
    }
    Write-Host "Matched $($payload.Count) application files against the build output."
}

$installer = Read-Component $setup.FullName $setup.Name
$components = foreach ($name in ($expected + @('resources\app.asar'))) {
    $file = Join-Path $root $name
    $item = Read-Component $file $name
    if ($name -eq 'resources\MermaidEditor.exe' -and $item.sha256 -ne $pin) { throw 'Editor checksum mismatch.' }
    $item
}
$report = [ordered]@{ version = $version; scope = $scope; installer = $installer; components = $components }
$report.editorVersion = $manifest.version
$report | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath "$release/$product-$version-$scope.json" -Encoding utf8
"$($installer.sha256)  $($installer.file)" | Set-Content -LiteralPath "$release/SHA256SUMS.txt" -Encoding ascii
Write-Host "Verified $scope package $version. Setup signature status is $($installer.signature)."
if ($installer.signature -eq 'NotSigned') { Write-Warning 'Unsigned test candidate. Publisher identity is unverified.' }
