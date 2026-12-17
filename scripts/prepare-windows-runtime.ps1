# Build dependencies for Windows x64. No credentials or installer required.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ('saovivo-build-' + [guid]::NewGuid())
$codex = Join-Path $root 'build/codex'
$youtube = Join-Path $root 'build/youtube-tools'
New-Item -Path $stage,$codex,$youtube -ItemType Directory -Force | Out-Null

function Copy-VerifiedRuntime([string]$SourceFile,[string]$Digest,[string]$OutputFile) {
    if ((Get-FileHash -LiteralPath $SourceFile -Algorithm SHA256).Hash -ne $Digest) { throw "Unexpected hash for $OutputFile" }
    Copy-Item -LiteralPath $SourceFile -Destination $OutputFile
}
function Get-RuntimeArchive([string]$Url,[string]$Name) {
    curl.exe --fail --location --retry 2 --silent --show-error --output (Join-Path $stage $Name) $Url
    if ($LASTEXITCODE -ne 0) { throw "Download failed for $Name" }
}
Get-RuntimeArchive 'https://registry.npmjs.org/@openai/codex/-/codex-0.144.6-win32-x64.tgz' 'codex.tgz'
$archive = Join-Path $stage 'codex.tgz'
$digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA512).Hash
$expected = [BitConverter]::ToString([Convert]::FromBase64String('dN39VnjEthKz5io1RNWwZDtErdSn07nW3pGUgvlA6DMxgm/nuGaIAZO/sG/Hgxq/x5j9HteAENfrFgVkpZ0lFg==')).Replace('-','')
if ($digest -ne $expected) { throw 'Codex package failed verification' }
tar.exe -xzf $archive -C $stage
if ($LASTEXITCODE -ne 0) { throw 'Codex extraction failed' }
$bin = @(Get-ChildItem -Path "$stage/package" -Filter 'codex.exe' -Recurse -File)
if ($bin.Count -ne 1) { throw 'Expected one codex.exe' }
Copy-VerifiedRuntime $bin[0].FullName '4b76ded066d0239115ca97473d010c92072bc5c5550a45dd7cbebe1e9eb956a7' "$codex/codex.exe"
Copy-Item -LiteralPath "$stage/package/package.json" -Destination $codex
Get-RuntimeArchive 'https://github.com/denoland/deno/releases/download/v2.9.9/deno-x86_64-pc-windows-msvc.zip' 'deno.zip'
Expand-Archive -LiteralPath "$stage/deno.zip" -DestinationPath "$stage/deno"
Copy-VerifiedRuntime "$stage/deno/deno.exe" '0c4af03c7512cd49fb3133539a75d4df13359ea4dc60fbf0029c8303ec061b88' "$youtube/deno.exe"
$yt = Get-Content -LiteralPath "$root/src/runtime/yt-dlp-approved.json" -Raw | ConvertFrom-Json
Get-RuntimeArchive $yt.url 'yt-dlp.exe'
Copy-VerifiedRuntime "$stage/yt-dlp.exe" $yt.sha256 "$youtube/yt-dlp.exe"
Copy-Item -Path "$root/licenses/codex/*" -Destination $codex
Copy-Item -Path "$root/licenses/youtube-tools/*" -Destination $youtube
Copy-Item -LiteralPath "$root/THIRD_PARTY_NOTICES.md" -Destination $youtube
node "$root/scripts/check-windows-runtime.js"
if ($LASTEXITCODE -ne 0) { throw 'Runtime verification failed' }
if ((Resolve-Path -LiteralPath $stage).Path -eq $stage -and (Split-Path -Leaf $stage) -match '^saovivo-build-[0-9a-f-]{36}$') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
