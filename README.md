# herdr-codiff

A native [Herdr](https://herdr.dev) mod, CLI resolver, and agent skill for reviewing [Codiff](https://github.com/nkzw-tech/codiff) narrative walkthroughs directly inside a Herdr split pane or tab — with live follow-up questions back to your coding agent and direct GitHub PR approvals and line comments.

> Built on top of **[Codiff](https://github.com/nkzw-tech/codiff)** by [Nakazawa Tech](https://github.com/nkzw-tech). `herdr-codiff` is an unofficial Herdr integration that reuses Codiff's narrative walkthrough v4 format, diff loader, `hunkId` validator, desktop app handoff, and `--share` workflow.

![Codiff walkthrough pane inside Herdr](preview.png)

## Features

- **Native GPUI pane & tab:** Opens beside your agent session as a split pane (default: `right`) or in its own tab, without touching your Herdr layouts.
- **Powered by [Codiff](https://github.com/nkzw-tech/codiff):** Reuses `Codiff.app`'s GitHub PR / branch / commit / working-tree diff loader and `hunkId` validator headlessly via `codiff-herdr`.
- **Narrative review flow:** Chapter filters, collapsible stop outline, per-stop reviewed checkmarks, per-hunk note callouts, and collapsible off-path `Support` hunks.
- **Direct GitHub PR actions (via `gh`):**
  - **Approve PR** with two-step confirmation (`Approve PR` → `Confirm Approve`).
  - **Inline single-line & multi-line diff comments:** click any diff line to open a comment box directly below the selected line, **Shift-click** another line in the same hunk to select a multi-line range, and write multi-line comments in an auto-growing textarea (`Cmd+Enter` to post). Posted comments stay inline beneath the commented lines.
- **Syntax-highlighted diffs:** Zero-dependency Prism-style tokenizer (`lib/syntax.js`) supporting JS/TS/JSX/TSX, JSON, Python, Rust, Go, Shell, CSS/SCSS, HTML/XML/Vue/Svelte, YAML/TOML, SQL, C/C++/Java/Kotlin/Swift/Solidity, and Markdown — tuned to each built-in and Herdr theme.
- **Ask your agent about any stop or hunk:** Docked composer at the bottom routes context-tagged questions (`PR`, `stop`, `file:lines`) straight back to the originating OpenCode, Claude Code, Codex, or Pi terminal via `hc send`.
- **1-click escape hatches:** Open the exact same walkthrough in `Codiff.app` or upload a shareable link via `codiff --share` (copied to clipboard).
- **Configurable vivid themes:** Built-in `tokyo-night` (default), `github-dark`, `catppuccin`, `github-light`, `herdr` (follows Herdr's theme), plus any installed Herdr theme and per-token hex overrides in `config.json` with live hot reload.
- **Axis-locked horizontal diff scrolling:** Side-scrolling wide code diffs won't accidentally scroll the page vertically.

## Prerequisites

- [Herdr.app](https://herdr.dev) (`herdr-app` and `hc` on `PATH`)
- [Codiff](https://github.com/nkzw-tech/codiff) installed (`codiff` on `PATH`, or `CODIFF_APP_ROOT` set)
- Node.js 20+
- [GitHub CLI (`gh`)](https://cli.github.com/) authenticated (`gh auth status`) for PR diffs, approvals, and line comments

## Install

```bash
git clone https://github.com/cryptotavares/herdr-codiff.git
cd herdr-codiff
./install.sh
```

`install.sh` will:
1. Copy `mods/codiff/` into `~/.config/herdr-app/mods/codiff/` (preserving your existing `config.json` on updates).
2. Symlink `~/.local/bin/codiff-herdr`.
3. Install the `codiff-herdr` agent skill for OpenCode (and Claude Code / Codex if present).
4. Run `herdr-app check ~/.config/herdr-app/mods/codiff`.

## Usage

### From an agent session (OpenCode, Claude Code, Codex, Pi)

Ask naturally or invoke the skill:
- `"Walkthrough PR #123 in herdr"`
- `"$codiff-herdr pr 123"`
- `"Open a codiff walkthrough for this branch in a herdr tab"`

Your agent authors the Codiff v4 walkthrough JSON using its live context and runs `codiff-herdr`, opening the pane right next to your session.

### From any terminal inside Herdr

```bash
# Open a PR walkthrough in the default placement (split right)
codiff-herdr pr 123

# Open a branch, commit, range, or local diff
codiff-herdr main
codiff-herdr HEAD
codiff-herdr main...HEAD

# Override placement or theme per run
codiff-herdr --place tab --name "PR #123" pr 123
codiff-herdr --place down --theme github-dark pr 123

# Persist default placement or theme
codiff-herdr --set-place tab          # right | down | tab
codiff-herdr --set-theme github-dark  # updates open panes live
codiff-herdr --themes                 # list available themes
```

## Keyboard Shortcuts (when pane is focused)

| Key | Action |
|---|---|
| `j` / `n` / `↓` / `→` | Next stop |
| `k` / `p` / `↑` / `←` | Previous stop |
| `m` | Toggle current stop as reviewed |
| `t` | Toggle chapter/stop outline |
| `s` | Toggle `Support` (off-path) hunks |
| `c` | Cycle theme preset (persisted to `config.json`) |
| `a` or `/` | Focus the **Ask agent** input |
| `o` | Open current walkthrough in `Codiff.app` |
| `Esc` | Cancel comment / approval confirmation / blur input |

### Diff commenting (GitHub PRs)

- **Click** a diff line → open single-line comment composer.
- **Shift-click** another line in the same hunk → extend into a multi-line diff range.
- **`Enter`** → newline inside comment box; **`Cmd+Enter`** (or **`Ctrl+Enter`**) → post to GitHub.

## Configuration

Edit `~/.config/herdr-app/mods/codiff/config.json` (hot-reloads open panes automatically):

```json
{
  "defaultPlace": "right",
  "theme": "tokyo-night",
  "colors": {
    "accent": "#7aa2f7",
    "addBg": "#1c382c",
    "delBg": "#3d202c"
  }
}
```

Placement precedence: `--place` flag → `CODIFF_HERDR_PLACE` env var → `config.json`'s `defaultPlace`.

Snapshots are stored in `~/.config/herdr-app/data/codiff/` (auto-pruned to the 40 most recent) so panes survive Herdr restarts and appear under **Recent**.

## Development

```bash
npm install           # installs oxlint devDependency
npm run lint          # runs oxlint --deny-warnings
npm test              # runs node:test suite in test/*.test.mjs
npm run check:herdr   # runs herdr-app check mods/codiff
```

### Layout

```text
mods/codiff/
├── mod.json                 # Herdr mod manifest
├── config.json              # Default placement & theme config
├── main.js                  # GPUI View lifecycle, state, keyboard & wheel handlers
├── lib/
│   ├── actions.js           # GitHub PR review/comments, Codiff.app handoff, Share, hc send
│   ├── model.js             # Pure state/range/segment/prompt/command-arg helpers
│   ├── platform.js          # Agent pane discovery, cross-platform clipboard & URL opener
│   ├── syntax.js            # Lightweight Prism-style syntax tokenizer & hunk cache
│   ├── themes.js            # Built-in palettes & Herdr theme resolution
│   └── ui/
│       ├── bodies.js        # Stop, Support, and Recent view renderers
│       ├── chrome.js        # Header, collapsible Outline, and docked Agent Composer
│       └── diff.js          # Hunk cards, syntax-colored diff rows, inline GitHub comments
└── bin/
    ├── codiff-herdr.mjs     # CLI entrypoint & headless Codiff walkthrough resolver
    └── lib/
        ├── args.mjs         # CLI flag parser & help text
        ├── config.mjs       # Codiff.app discovery, config I/O, agent detection
        ├── herdr.mjs        # herdr-app IPC, pane/tab launching, snapshot pruning
        └── patch.mjs        # Unified diff parser, source labels, minimal v4 serializer
skills/codiff-herdr/SKILL.md # Agent skill for OpenCode, Claude Code, and Codex
test/                        # node:test unit tests
```

## Credits

- **[Codiff](https://github.com/nkzw-tech/codiff)** by [Nakazawa Tech](https://github.com/nkzw-tech) — for the narrative code-review walkthrough format, diff engine, desktop app, and sharing workflow that make this integration possible.
- **[Herdr](https://herdr.dev)** — for the native GPUI mod runtime and agent terminal orchestration.

## License

MIT
