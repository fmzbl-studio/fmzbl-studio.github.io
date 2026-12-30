$ErrorActionPreference = "Stop"
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Write-Host "Rust not found. Installing Rust with rustup..."
  $init = Join-Path $env:TEMP "rustup-init.exe"
  Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile $init
  & $init -y --profile minimal --default-toolchain stable
  $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
}
Write-Host "Installing Cedron Lab with the visual app..."
cargo install --git https://github.com/fmzbl-studio/cedron-lab.git --locked --features visual --bin cedron-lab --force
Write-Host "Installing the Cedron CLI (cedr)..."
cargo install --git https://github.com/fmzbl-studio/cedron.git --locked --bin cedr --force
$cargoBin = if ($env:CARGO_INSTALL_ROOT) { Join-Path $env:CARGO_INSTALL_ROOT "bin" } else { Join-Path $env:USERPROFILE ".cargo\bin" }
$cedronLab = Join-Path $cargoBin "cedron-lab.exe"
if (-not (Test-Path $cedronLab)) {
  $command = Get-Command cedron-lab.exe -ErrorAction SilentlyContinue
  if ($command) { $cedronLab = $command.Source }
}
if (-not (Test-Path $cedronLab)) { throw "cedron-lab.exe was not found after installation." }
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$parts = @()
if ($userPath) { $parts = $userPath.Split(';') | Where-Object { $_ -and $_.TrimEnd('\') -ne $cargoBin.TrimEnd('\') } }
$parts += $cargoBin
[Environment]::SetEnvironmentVariable("Path", ($parts -join ';'), "User")
$iconDir = Join-Path $env:LOCALAPPDATA "Cedron Lab"
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null
$icon = Join-Path $iconDir "cedron-lab.ico"
try {
  Invoke-WebRequest -Uri "https://fmzbl.com/assets/app/cedron-lab-icon.ico" -OutFile $icon
} catch {
  $icon = $cedronLab
}
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs"))) {
  if (-not $dir) { continue }
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $link = $shell.CreateShortcut((Join-Path $dir "Cedron Lab.lnk"))
  $link.TargetPath = $cedronLab
  $link.Arguments = "visual"
  $link.WorkingDirectory = $env:USERPROFILE
  $link.IconLocation = "$icon,0"
  $link.Description = "Cedron Lab agent orchestration workspace"
  $link.Save()
}
Write-Host "Installed Cedron Lab and Cedron. Open Cedron Lab from the desktop or Start menu."
