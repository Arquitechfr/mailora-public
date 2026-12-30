# Installs the Mailora command line for the current Windows user, without administrator rights.
#
#   irm https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.ps1 | iex
#
# It reads the latest version and its fingerprint from Mailora, downloads the
# archive from GitHub, checks it, and writes in %LOCALAPPDATA%\Mailora:
#   cli   the program
#   bin   the "mailora" command, added to your PATH
# To remove it: delete both folders, and run "mailora logout" first to forget the key.

function Install-Mailora {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $manifest = if ($env:MAILORA_UPDATE_URL) { $env:MAILORA_UPDATE_URL } else { 'https://api.mailora.me/api/desktop/public-repo' }
  $data = if ($env:MAILORA_DATA_DIR) { $env:MAILORA_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'Mailora' }
  $bin = Join-Path $data 'bin'

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20.12 or later is needed: https://nodejs.org' }
  $node = [version](node -p 'process.versions.node')
  if ($node -lt [version]'20.12.0') { throw "Node.js $node is too old, 20.12 or later is needed: https://nodejs.org" }

  $cli = (Invoke-RestMethod $manifest).cli
  if (-not $cli -or $cli.version -notmatch '^\d+\.\d+\.\d+$' -or $cli.sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw 'No version is available for now. Try again later.' }

  New-Item -ItemType Directory -Force $bin | Out-Null
  $work = Join-Path $data "install-$([guid]::NewGuid().ToString('n'))"
  New-Item -ItemType Directory $work | Out-Null
  try {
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
