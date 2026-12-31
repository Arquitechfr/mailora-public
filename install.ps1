# Installs the Mailora command line for the current Windows user, without administrator rights.
#
#   irm https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.ps1 | iex
#
# It reads the latest version and its signature from Mailora, downloads the
# archive from GitHub, checks both with the keys below, and writes in %LOCALAPPDATA%\Mailora:
#   cli   the program
#   bin   the "mailora" command, added to your PATH
# To remove it: delete both folders, and run "mailora logout" first to forget the key.

function Install-Mailora {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $manifest = if ($env:MAILORA_UPDATE_URL) { $env:MAILORA_UPDATE_URL } else { 'https://api.mailora.me/api/desktop/public-repo' }
  $data = if ($env:MAILORA_DATA_DIR) { $env:MAILORA_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'Mailora' }
  $bin = Join-Path $data 'bin'
  # Keys that may sign a version. Their private halves are not on the servers of Mailora.
  $keys = 'MCowBQYDK2VwAyEAcIGseA3Dt9D+bhkA8f2YitLpwtXGb8YtACgaT0cT+PA=', 'MCowBQYDK2VwAyEAgH5WcJhETJQICQZwEZ9rtU+Lr9C/Q0/0asu+Q9xBFik='

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20.12 or later is needed: https://nodejs.org' }
  $node = [version](node -p 'process.versions.node')
  if ($node -lt [version]'20.12.0') { throw "Node.js $node is too old, 20.12 or later is needed: https://nodejs.org" }

  $cli = (Invoke-RestMethod $manifest).cli
  if (-not $cli -or $cli.version -notmatch '^\d+\.\d+\.\d+$' -or $cli.sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw 'No version is available for now. Try again later.' }

  New-Item -ItemType Directory -Force $bin | Out-Null
  $work = Join-Path $data "install-$([guid]::NewGuid().ToString('n'))"
  New-Item -ItemType Directory $work | Out-Null
  try {
    # The version and the fingerprint must be signed: a stolen server alone cannot change what you install.
    $verify = Join-Path $work 'verify.cjs'
    Set-Content $verify -Encoding ascii @'
const { createPublicKey, verify } = require('crypto');
const [version, sha256, signature, ...keys] = process.argv.slice(2);
const signed = (key) => verify(null, Buffer.from(`mailora-cli ${version} ${sha256}`), createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(signature, 'base64'));
process.exit(keys.some(signed) ? 0 : 1);
'@
    $signature = if ($cli.signature -match '^[A-Za-z0-9+/]{86}==$') { $cli.signature } else { 'none' }
    node $verify $cli.version $cli.sha256.ToLowerInvariant() $signature $keys
    if ($LASTEXITCODE -ne 0) { throw "Version $($cli.version) is not signed by Mailora. Nothing was installed." }

    Write-Host "Downloading Mailora $($cli.version)..."
    $archive = Join-Path $work 'mailora.tgz'
    Invoke-WebRequest $cli.url -OutFile $archive -UseBasicParsing
    if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $cli.sha256) { throw 'The file received is not the one Mailora published. Nothing was installed.' }
    # "tar" comes with Windows 10 and later.
    tar -xzf $archive -C $work
    if ($LASTEXITCODE -ne 0) { throw 'The archive could not be opened. Nothing was installed.' }
    $entry = Join-Path $work 'package\dist\mailora.mjs'
    $env:MAILORA_NO_UPDATE, $before = '1', $env:MAILORA_NO_UPDATE
    try { node $entry --version | Out-Null } finally { $env:MAILORA_NO_UPDATE = $before }
    if ($LASTEXITCODE -ne 0) { throw "Version $($cli.version) does not start on this computer. Nothing was changed." }

    $target = Join-Path $data 'cli'
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Move-Item (Join-Path $work 'package') $target
    Set-Content (Join-Path $bin 'mailora.cmd') "@node `"%~dp0..\cli\dist\mailora.mjs`" %*" -Encoding ascii
  } finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  }

  $path = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (($path -split ';') -notcontains $bin) { [Environment]::SetEnvironmentVariable('Path', (@($path, $bin) | Where-Object { $_ }) -join ';', 'User') }
  if (($env:Path -split ';') -notcontains $bin) { $env:Path = "$env:Path;$bin" }
  Write-Host "Mailora $($cli.version) is installed. Type `"mailora`" to open it."
}

Install-Mailora
