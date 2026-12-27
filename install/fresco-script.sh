#!/bin/sh
# Install the standalone Fresco Script CLI (fres) from source.
set -eu

if ! command -v cargo >/dev/null 2>&1; then
  if [ -x "$HOME/.cargo/bin/cargo" ]; then
    PATH="$HOME/.cargo/bin:$PATH"
  else
    echo "Rust not found. Installing Rust with rustup…" >&2
    if ! command -v curl >/dev/null 2>&1; then
      echo "curl is required to install Rust. Install curl and Rust, then run this again." >&2
      exit 1
    fi
    curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable >/dev/null
    PATH="$HOME/.cargo/bin:$PATH"
    export PATH
  fi
fi

echo "Installing Fresco Script (fres)…" >&2
cargo install --git https://github.com/fmzbl-studio/fresco-script.git --locked --bin fres --force
echo "Installed. Run: fres --help" >&2
