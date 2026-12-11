---
name: codiff-herdr
description: "Author a Codiff narrative walkthrough for a PR, branch, commit, or local diff and display it directly inside a Herdr.app split pane (default: right) or tab, with live feedback back to the current agent session and direct GitHub PR approve/comment actions. Use when the user asks for a codiff walkthrough in herdr, wants to review a PR or diff inside a herdr split pane or tab, or mentions '$codiff-herdr'."
---

# Codiff in Herdr

Use this skill to create a **Codiff narrative walkthrough** and display it natively inside a **Herdr.app** split pane or tab (`~/.config/herdr-app/mods/codiff/`), keeping the user inside Herdr while letting them ask follow-up questions straight back to the current coding agent session (OpenCode, Claude Code, Codex, or Pi).

## Workflow

1. **Get Codiff's walkthrough schema & rules** (if not already in context):

   ```bash
   codiff-herdr --guide
   ```

2. **Inspect the target diff.**
   - Default to staged changes (`git diff --staged`); if nothing is staged, fall back to working tree (`git diff`) and note that.
   - If the user specified a PR (`pr 123`, `#123`, or GitHub PR URL), branch (`main`), commit (`HEAD` / SHA), or range (`main...HEAD`), inspect that exact diff (e.g. `gh pr diff <num>` or `git diff <range>`) so every `hunkId` matches the target scope:
     - `staged` → `<path>:staged:h<ordinal>`
     - `unstaged` → `<path>:unstaged:h<ordinal>`
     - GitHub PR → `<path>:pull-request:<number>:h<ordinal>`
     - Commit / branch / range → `<path>:<full-40-char-head-sha>:h<ordinal>`

3. **Author the Codiff v4 narrative walkthrough JSON** to a temporary file outside the repository (e.g. `/tmp/codiff-walkthrough-<id>.json`), following the guide rules (conceptual chapters, 1–9 semantic stops ordered by review leverage, concise `summary` + `prose`, optional per-hunk `notes`, and `support` for generated/lockfile/mechanical hunks).

4. **Resolve and open it inside Herdr.app:**

   ```bash
   # Default placement (from ~/.config/herdr-app/mods/codiff/config.json, default: "right"):
   codiff-herdr --file /tmp/codiff-walkthrough-<id>.json [target...] /path/to/repo

   # Explicit placement overrides:
   codiff-herdr --file /tmp/codiff-walkthrough-<id>.json --place right pr 123 /path/to/repo
   codiff-herdr --file /tmp/codiff-walkthrough-<id>.json --place down pr 123 /path/to/repo
   codiff-herdr --file /tmp/codiff-walkthrough-<id>.json --place tab --name "PR #123" pr 123 /path/to/repo
   ```

   - If a `hunkId` does not resolve, `codiff-herdr` exits non-zero and prints the diff's exact valid `hunkIds`. Fix the JSON and rerun.
   - `codiff-herdr` automatically captures `$HC_TERMINAL_ID`, the current Herdr pane, and the active agent session so the Herdr pane's **Ask** bar routes follow-up questions directly back to this session.
   - To change default placement or theme permanently:

     ```bash
     codiff-herdr --set-place <right|down|tab>
     codiff-herdr --set-theme <tokyo-night|github-dark|catppuccin|github-light|herdr|herdr-theme-name>
     codiff-herdr --themes
     ```

   - You can also override the theme per pane with `--theme <name>`. Custom hex overrides live under `"colors"` in `~/.config/herdr-app/mods/codiff/config.json` and hot-reload in open panes.

5. **Keep the response brief.** Once the pane/tab opens, reply concisely (e.g. confirm where it opened — split pane or tab — and the stop count) without repeating the entire walkthrough in chat.
