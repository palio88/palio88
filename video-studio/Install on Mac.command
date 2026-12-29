#!/bin/bash
# Installs Rough Cut for this user. No password needed.
set -e
cd "$(dirname "$0")"
export UV_DIR="$HOME/Library/Application Support/Rough Cut Engine/uv"
UV="$(command -v uv || true)"
if [ -z "$UV" ]; then
  UV="$UV_DIR/uv"
  if [ ! -x "$UV" ]; then
    curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR="$UV_DIR" UV_NO_MODIFY_PATH=1 sh
  fi
fi
export UV
"$UV" run --no-project --python 3.12 install.py "$@"
