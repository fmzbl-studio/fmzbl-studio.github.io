#!/bin/sh
# Install Cedron Lab with the visual app, install the Cedron CLI, and add a desktop entry.
set -eu

if ! command -v cargo >/dev/null 2>&1; then
  if [ -x "$HOME/.cargo/bin/cargo" ]; then
    PATH="$HOME/.cargo/bin:$PATH"
  else
    echo "Rust not found. Installing Rust with rustup…" >&2
    curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable >/dev/null
    PATH="$HOME/.cargo/bin:$PATH"
    export PATH
  fi
fi
BIN_DIR="${CARGO_INSTALL_ROOT:-$HOME/.cargo}/bin"

echo "Installing Cedron Lab with the visual app…" >&2
cargo install --git https://github.com/fmzbl-studio/cedron-lab.git --locked --features visual --bin cedron-lab --force
echo "Installing the Cedron CLI (cedr)…" >&2
cargo install --git https://github.com/fmzbl-studio/cedron.git --locked --bin cedr --force

# Leave the commands on PATH for new shells where possible.
mkdir -p "$HOME/.local/bin"
[ -x "$BIN_DIR/cedron-lab" ] && ln -sf "$BIN_DIR/cedron-lab" "$HOME/.local/bin/cedron-lab"
[ -x "$BIN_DIR/cedr" ] && ln -sf "$BIN_DIR/cedr" "$HOME/.local/bin/cedr"
CEDRON_BIN="$BIN_DIR/cedron-lab"
[ -x "$CEDRON_BIN" ] || CEDRON_BIN="$HOME/.local/bin/cedron-lab"

fetch_icon() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL https://fmzbl.com/assets/app/cedron-lab-icon.png -o "$1" 2>/dev/null \
      || curl -fsSL https://raw.githubusercontent.com/fmzbl/fmzbl-lab/main/assets/app/cedron-lab-icon.png -o "$1" 2>/dev/null \
      || true
  fi
  if [ ! -s "$1" ] && command -v wget >/dev/null 2>&1; then
    wget -qO "$1" https://fmzbl.com/assets/app/cedron-lab-icon.png 2>/dev/null \
      || wget -qO "$1" https://raw.githubusercontent.com/fmzbl/fmzbl-lab/main/assets/app/cedron-lab-icon.png 2>/dev/null \
      || true
  fi
}

case "$(uname -s)" in
  Linux)
    DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
    ICON_DIR="$DATA/icons/hicolor/512x512/apps"
    mkdir -p "$ICON_DIR" "$DATA/applications"
    fetch_icon "$ICON_DIR/cedron-lab.png"
    DESKTOP="$DATA/applications/cedron-lab.desktop"
    cat > "$DESKTOP" <<DESKTOP_EOF
[Desktop Entry]
Type=Application
Name=Cedron Lab
Comment=Agent orchestration workspace
Exec="$CEDRON_BIN" visual
Icon=$ICON_DIR/cedron-lab.png
Terminal=false
Categories=Development;
StartupWMClass=cedron-lab
DESKTOP_EOF
    chmod +x "$DESKTOP"
    desktop_candidates=""
    command -v xdg-user-dir >/dev/null 2>&1 && desktop_candidates="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
    for desktop_dir in $desktop_candidates "$HOME/Desktop" "$HOME/Área de trabajo" "$HOME/Escritorio"; do
      [ -n "$desktop_dir" ] || continue
      if [ -d "$desktop_dir" ]; then
        cp "$DESKTOP" "$desktop_dir/Cedron Lab.desktop"
        chmod +x "$desktop_dir/Cedron Lab.desktop"
        command -v gio >/dev/null 2>&1 && gio set "$desktop_dir/Cedron Lab.desktop" metadata::trusted true 2>/dev/null || true
        break
      fi
    done
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DATA/applications" >/dev/null 2>&1 || true
    command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "$DATA/icons/hicolor" >/dev/null 2>&1 || true
    ;;
  Darwin)
    APP="$HOME/Applications/Cedron Lab.app"
    mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
    ICON="$APP/Contents/Resources/cedron-lab.png"
    fetch_icon "$ICON"
    if [ -f "$ICON" ] && command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
      ICONSET="$(mktemp -d)/AppIcon.iconset"
      mkdir -p "$ICONSET"
      for size in 16 32 128 256 512; do
        sips -z "$size" "$size" "$ICON" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null 2>&1 || true
        sips -z "$((size*2))" "$((size*2))" "$ICON" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null 2>&1 || true
      done
      iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns" >/dev/null 2>&1 || true
    fi
    cat > "$APP/Contents/MacOS/cedron-lab" <<LAUNCH_EOF
#!/bin/sh
exec "$CEDRON_BIN" visual "\$@"
LAUNCH_EOF
    chmod +x "$APP/Contents/MacOS/cedron-lab"
    cat > "$APP/Contents/Info.plist" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Cedron Lab</string>
<key>CFBundleDisplayName</key><string>Cedron Lab</string>
<key>CFBundleIdentifier</key><string>com.fmzbl.cedron-lab</string>
<key>CFBundleVersion</key><string>0.1.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>cedron-lab</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST_EOF
    touch "$APP"
    if [ -d "$HOME/Desktop" ]; then ln -sfn "$APP" "$HOME/Desktop/Cedron Lab.app"; fi
    ;;
  *)
    echo "Desktop integration is available on Linux, macOS and Windows. Run: cedron-lab visual" >&2
    ;;
esac

echo "Installed Cedron Lab and Cedron. Open Cedron Lab from the desktop or run: cedron-lab visual" >&2
