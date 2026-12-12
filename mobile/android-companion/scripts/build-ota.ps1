param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-fA-F]{40}$')]
    [string]$ExpectedCommit,
    [switch]$Publish,
    [ValidatePattern('^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+$')]
    [string]$Server = "omen@192.168.0.101"
)
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot ".."))

function Check-Native([string]$Stage) {
    if ($LASTEXITCODE -ne 0) { throw "$Stage failed ($LASTEXITCODE)." }
}
$head = (git rev-parse HEAD).Trim()
Check-Native "Git commit check"
if ($head -ne $ExpectedCommit) { throw "Unexpected commit: $head" }
$changes = git status --porcelain --untracked-files=no
Check-Native "Git status"
if ($changes) { throw "Tracked files have local changes. Refusing release build." }

$sdk = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk") |
    Where-Object { $_ -and (Test-Path "$_\platforms") } |
    Select-Object -First 1
if (-not $sdk) { throw "Android SDK not found." }
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
"sdk.dir=$($sdk.Replace('\','/'))" | Set-Content local.properties -Encoding ASCII
if (-not (Test-Path "$env:USERPROFILE\.android\debug.keystore")) { throw "Existing debug signing key not found." }
$tools = Get-ChildItem (Join-Path $sdk "build-tools") -Directory |
    Where-Object { (Test-Path (Join-Path $_.FullName "aapt.exe")) -and (Test-Path (Join-Path $_.FullName "apksigner.bat")) } |
    Sort-Object Name -Descending | Select-Object -First 1
if (-not $tools) { throw "Android build tools with aapt and apksigner are required." }
$aapt = Join-Path $tools.FullName "aapt.exe"
$signer = Join-Path $tools.FullName "apksigner.bat"

Write-Host "=== TEST AND BUILD $head ==="
& .\gradlew.bat testDebugUnitTest assembleDebug
Check-Native "Gradle build"
$apk = (Resolve-Path ".\app\build\outputs\apk\debug\app-debug.apk").Path
$badging = & $aapt dump badging $apk
Check-Native "APK metadata"
$packageLine = $badging | Where-Object { $_ -match "^package:" } | Select-Object -First 1
if ($packageLine -notmatch "name='ai\.chernobog\.companion'\s+versionCode='([0-9]+)'\s+versionName='([^']+)'") {
    throw "Unexpected application identity or APK metadata."
}
$code = [long]$Matches[1]
$version = $Matches[2]
if ($version -notmatch '^[0-9A-Za-z.-]+$') { throw "Unexpected version name." }
function Certs([string]$Path) {
    $out = & $signer verify --print-certs $Path
    Check-Native "APK signature verification"
    $certs = @($out | ForEach-Object {
        if ($_ -match '^Signer #[0-9]+ certificate SHA-256 digest: ([0-9a-fA-F]+)$') {
            $Matches[1].ToLowerInvariant()
        }
    } | Sort-Object -Unique)
    if ($certs.Count -eq 0) { throw "No APK signing certificate found." }
    return ($certs -join ",")
}
$newCerts = Certs $apk
$hash = (Get-FileHash $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$filename = "chernobog-$($version.Replace('.','_')).apk"
Write-Host "Build verified: $version ($code), SHA256 $hash"
Write-Host "APK: $apk"
if (-not $Publish) {
    Write-Host "BUILD ONLY. Nitro was not contacted."
    exit 0
}

$remote = "/home/omen/chernobog-mobile-updates/updates"
$temp = Join-Path ([System.IO.Path]::GetTempPath()) ("chernobog-ota-" + [guid]::NewGuid().ToString("N"))
New-Item $temp -ItemType Directory | Out-Null
try {
    $oldManifest = Join-Path $temp "previous.json"
    & scp "${Server}:${remote}/latest.json" $oldManifest
    Check-Native "Fetch currently published manifest"
    $oldManifestHash = (Get-FileHash $oldManifest -Algorithm SHA256).Hash.ToLowerInvariant()
    $previous = Get-Content $oldManifest -Raw | ConvertFrom-Json
    if ($null -eq $previous.versionCode -or $code -le [long]$previous.versionCode) { throw "Release must increase the published version code." }
    if ($previous.file -notmatch '^[A-Za-z0-9_-]+\.apk$' -or $previous.sha256 -notmatch '^[A-Fa-f0-9]{64}$') { throw "Invalid existing manifest." }
    $previousApk = Join-Path $temp "previous.apk"
    & scp "${Server}:${remote}/$($previous.file)" $previousApk
    Check-Native "Fetch currently published APK"
    if ((Get-FileHash $previousApk -Algorithm SHA256).Hash -ne $previous.sha256) { throw "Existing APK hash mismatch." }
    if ((Certs $previousApk) -ne $newCerts) { throw "Signing identity differs from the currently published APK." }

    $manifestPath = Join-Path $temp "latest.json"
    @{versionCode=$code;versionName=$version;sha256=$hash;file=$filename} |
        ConvertTo-Json | Set-Content $manifestPath -Encoding ASCII
    $manifestHash = (Get-FileHash $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $nonce = [guid]::NewGuid().ToString("N")
    $apkStage = "$filename.$nonce.tmp"
    $manifestStage = "latest.$nonce.tmp"
    & scp $apk "${Server}:${remote}/$apkStage"
    Check-Native "Stage APK"
    & scp $manifestPath "${Server}:${remote}/$manifestStage"
    Check-Native "Stage manifest"
    $command = "cd '$remote' && ( flock -x 9 && echo '$oldManifestHash  latest.json' | sha256sum -c - && echo '$hash  $apkStage' | sha256sum -c - && echo '$manifestHash  $manifestStage' | sha256sum -c - && test ! -e '$filename' && mv '$apkStage' '$filename' && mv '$manifestStage' latest.json && cat latest.json ) 9>.publish.lock"
    & ssh $Server $command
    Check-Native "Atomic release publication"
    Write-Host "OTA RELEASE PUBLISHED: $version ($code)"
} finally {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
}
