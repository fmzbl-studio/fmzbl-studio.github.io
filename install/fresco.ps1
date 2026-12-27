$ErrorActionPreference = "Stop"
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Write-Host "Rust not found. Installing Rust with rustup..."
  $init = Join-Path $env:TEMP "rustup-init.exe"
  Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile $init
  & $init -y --profile minimal --default-toolchain stable
  $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
}
Write-Host "Installing Fresco with the visual app..."
cargo install --git https://github.com/fmzbl-studio/fresco.git --locked --features visual --bin fresco --force
Write-Host "Installing the Fresco Script CLI (fres)..."
cargo install --git https://github.com/fmzbl-studio/fresco-script.git --locked --bin fres --force
$cargoBin = if ($env:CARGO_INSTALL_ROOT) { Join-Path $env:CARGO_INSTALL_ROOT "bin" } else { Join-Path $env:USERPROFILE ".cargo\bin" }
$fresco = Join-Path $cargoBin "fresco.exe"
if (-not (Test-Path $fresco)) {
  $command = Get-Command fresco.exe -ErrorAction SilentlyContinue
  if ($command) { $fresco = $command.Source }
}
if (-not (Test-Path $fresco)) { throw "fresco.exe was not found after installation." }
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$parts = @()
if ($userPath) { $parts = $userPath.Split(';') | Where-Object { $_ -and $_.TrimEnd('\') -ne $cargoBin.TrimEnd('\') } }
$parts += $cargoBin
[Environment]::SetEnvironmentVariable("Path", ($parts -join ';'), "User")
$iconDir = Join-Path $env:LOCALAPPDATA "Fresco"
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null
$icon = Join-Path $iconDir "fresco.ico"
try {
  Invoke-WebRequest -Uri "https://fmzbl.com/assets/app/fresco-icon.ico" -OutFile $icon
} catch {
  $icon = $fresco
}
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs"))) {
  if (-not $dir) { continue }
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $link = $shell.CreateShortcut((Join-Path $dir "Fresco.lnk"))
  $link.TargetPath = $fresco
  $link.Arguments = "visual"
  $link.WorkingDirectory = $env:USERPROFILE
  $link.IconLocation = "$icon,0"
  $link.Description = "Fresco agent orchestration workspace"
  $link.Save()
}
Write-Host "Installed Fresco and Fresco Script. Open Fresco from the desktop or Start menu."
