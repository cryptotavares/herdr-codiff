#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MOD_DEST="$HERDR_HOME/mods/codiff"
BIN_DIR="$HOME/.local/bin"
FORCE_CONFIG=0

for arg in "$@"; do
  case "$arg" in
    --force-config) FORCE_CONFIG=1 ;;
    -h|--help)
      cat <<'EOF'
Install herdr-codiff (Herdr.app mod + codiff-herdr CLI + agent skill).

Usage:
  ./install.sh [--force-config]

Options:
  --force-config   Overwrite existing mods/codiff/config.json with defaults.
EOF
      exit 0
      ;;
  esac
done

echo "Installing Herdr mod into $MOD_DEST..."
mkdir -p "$MOD_DEST/bin/lib" "$MOD_DEST/lib/ui"
rm -rf "$MOD_DEST/lib" "$MOD_DEST/bin/lib"
mkdir -p "$MOD_DEST/bin/lib" "$MOD_DEST/lib/ui"

cp "$SCRIPT_DIR/mods/codiff/mod.json" "$MOD_DEST/mod.json"
cp "$SCRIPT_DIR/mods/codiff/main.js" "$MOD_DEST/main.js"
cp "$SCRIPT_DIR/mods/codiff/lib/"*.js "$MOD_DEST/lib/"
cp "$SCRIPT_DIR/mods/codiff/lib/ui/"*.js "$MOD_DEST/lib/ui/"
cp "$SCRIPT_DIR/mods/codiff/bin/codiff-herdr.mjs" "$MOD_DEST/bin/codiff-herdr.mjs"
cp "$SCRIPT_DIR/mods/codiff/bin/lib/"*.mjs "$MOD_DEST/bin/lib/"
chmod +x "$MOD_DEST/bin/codiff-herdr.mjs"

if [ ! -f "$MOD_DEST/config.json" ] || [ "$FORCE_CONFIG" -eq 1 ]; then
  cp "$SCRIPT_DIR/mods/codiff/config.json" "$MOD_DEST/config.json"
else
  echo "Keeping existing $MOD_DEST/config.json (pass --force-config to reset)."
fi

echo "Linking CLI into $BIN_DIR/codiff-herdr..."
mkdir -p "$BIN_DIR"
ln -sf "$MOD_DEST/bin/codiff-herdr.mjs" "$BIN_DIR/codiff-herdr"

install_skill() {
  local target_dir="$1"
  local label="$2"
  mkdir -p "$target_dir"
  cp "$SCRIPT_DIR/skills/codiff-herdr/SKILL.md" "$target_dir/SKILL.md"
  echo "Installed $label skill -> $target_dir/SKILL.md"
}

# Always install OpenCode skill; install Claude Code & Codex skills when their config dirs exist.
install_skill "$HOME/.config/opencode/skills/codiff-herdr" "OpenCode"
if [ -d "$HOME/.claude" ]; then
  install_skill "$HOME/.claude/skills/codiff-herdr" "Claude Code"
fi
if [ -d "$HOME/.codex" ]; then
  install_skill "$HOME/.codex/skills/codiff-herdr" "Codex"
fi

if command -v herdr-app >/dev/null 2>&1; then
  echo "Checking mod with herdr-app..."
  herdr-app check "$MOD_DEST"
else
  echo "Note: herdr-app not found on PATH; skipped 'herdr-app check'."
fi

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo ""
    echo "Warning: $BIN_DIR is not in your PATH."
    echo "Add this to your shell rc: export PATH=\"\$HOME/.local/bin:\$PATH\""
    ;;
esac

echo ""
echo "Done! Try running 'codiff-herdr --help' or ask your agent for a Codiff walkthrough in Herdr."
