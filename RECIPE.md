# Codiff Walkthrough

A native Herdr mod pane that displays [Codiff](https://github.com/nkzw-tech/codiff) v4 narrative code-review walkthroughs beside your coding agent in a split pane or tab, with chapter/stop navigation, readable unified diffs, direct GitHub PR approvals and single/multi-line review comments, live theme switching, and a docked composer that sends stop- or hunk-scoped questions straight back to your agent terminal.

![Codiff Walkthrough](preview.png)

## What you see

- **Header bar (42px, `chrome`):** walkthrough title (truncated), source pill (`PR #42`, `main (local)`, commit SHA), total `+added / −deleted` line counts, `Stops i/N` outline toggle pill, current theme name button, `Recent` walkthrough picker button, green `Approve PR` button (shown on GitHub PR walkthroughs), `Codiff.app` handoff button, and `Share` button.
- **Collapsible outline (max 168px scrollable, `surface`):** chapter filter pills (`All (N)`, chapter names with stop counts, `Support (N)`) above a stop list showing review state (`✓` or stop number), semantic title, `changeType` pill (`fix`, `feature`, `refactor`, `test`, `docs`), and `+add / −del` counts.
- **Main scrollable review body (`background`):**
  - Optional focus banner on Stop 1 (`raised`).
  - Narrative stop card (`surface`): eyebrow (`Chapter · Stop i of N` + `changeType` pill), `Mark reviewed`, `← Prev`, and `Next →` buttons, 15px semibold title, 13px medium summary, and wrapped 12px prose (`prose` color).
  - Ordered hunk cards (`surface`): 32px file header (`A`/`M`/`D`/`R` badge, dimmed directory + bright filename + line range, `+add / −del`, `Ask` button), optional accented note banner (`3px` `accent` bar + `raised` background), syntax-highlighted monospace unified diff with dual line numbers (`w(78)`), sign (`w(18)`), colored row tints (`addBg`/`delBg`), horizontal scrollbar with axis-locked wheel guard, and a 250-line inline truncation toggle (`Show all N lines`).
  - On GitHub PRs, clicking a diff line opens a full-width multi-line `Textarea` comment composer inline directly below the selected line (or below the bottom line of a Shift-clicked range), and posted GitHub comments stay inline beneath their commented lines with `✓ Posted to GitHub` badges and `Open` links.
- **Docked bottom agent composer (`chrome`):** live agent status dot + clickable `→ <Agent> (<terminal>)` pane-focus link, optional pinned hunk chip (`path:lines ×`), transient action status message, single-line `Input`, and `Ask` submit button.

## How it behaves

- **Navigation:** clicking a stop or pressing `j`/`n`/`↓`/`→` and `k`/`p`/`↑`/`←` moves between stops; `m` toggles the reviewed checkmark; `t` toggles the outline; `s` toggles `Support` hunks; `c` cycles built-in themes (`tokyo-night` → `github-dark` → `catppuccin` → `github-light` → `herdr`) and writes `config.json`; `a` or `/` focuses the bottom composer; `o` launches `Codiff.app` on the same walkthrough.
- **Horizontal diff scrolling:** `on_scroll_wheel` wrapper locks the gesture axis (`x` vs `y` using `touch_phase` + delta ratio and `Shift`+wheel) and calls `cx.stop_propagation()` on horizontal swipes so side-scrolling diffs never scrolls the outer vertical pane.
- **GitHub PR review actions:**
  - `Approve PR` requires a second click on `Confirm Approve` (or `×` / `Esc` to cancel), then runs `gh pr review <url> --approve` and switches to `✓ Approved`.
  - Clicking a diff line opens a GitHub line comment composer; Shift-clicking another line in the same hunk extends into a multi-line range (`start_line`/`start_side` + `line`/`side`); `Enter` inserts newlines, `Cmd+Enter`/`Ctrl+Enter` or `Post to GitHub` posts via `gh api -X POST repos/<owner>/<repo>/pulls/<number>/comments`.
- **Agent feedback:** submitting in the bottom bar targets the originating terminal ID (falling back to a same-tab or any live agent pane) via `hc send <terminal> "[Codiff — ...]\n<question>"`, keeping the user in the walkthrough while the agent responds.
- **Live config reload:** watches `mods/codiff/` via `watchFolder` so edits to `config.json` (theme or custom hex `colors`) apply immediately to all open panes.
- **Agent status indicator:** dot reflects `working`, `blocked`, `done`, or `idle` from `panes()`.

## Built from

- **Mod:** `mods/codiff/` (`mod.json` with `{"place":"none","title":"Codiff","focusable":true}`, `config.json`, `main.js`, `lib/{actions,model,platform,syntax,themes}.js`, `lib/ui/{bodies,chrome,diff}.js`, `bin/codiff-herdr.mjs`, `bin/lib/{args,config,herdr,patch}.mjs`). No layout modifications required; opens via `pane.split {direction, mod: "codiff", props: {snapshot}}` or `tab.new {name, mod: "codiff", props: {snapshot}}`.
- **CLI resolver (`bin/codiff-herdr.mjs` + `bin/lib/`):** Node ESM script symlinked to `~/.local/bin/codiff-herdr`. Locates [Codiff](https://github.com/nkzw-tech/codiff) (`Codiff.app`) via `CODIFF_APP_ROOT` or `codiff` on `PATH`, reuses Codiff's `bin/arguments.js`, `electron/git-state.cjs`, `electron/narrative-walkthrough.cjs`, `electron/config.cjs`, and `core/lib/narrative-walkthrough-diff.cjs` to validate `hunkIds` and write persistent snapshots into `$HERDR_APP_HOME/data/codiff/` (auto-pruned to 40), then opens the pane via `herdr-app do`.
- **Herdr APIs used:** `props`, `panes`, `terminals`, `exec`, `hc`, `readTextFile`, `writeTextFile`, `watchFolder`, `run`, `notify`, `theme`, `themes`, `settings`, `appHome`, `window`, `checking`, `nextCommand`, plus `gpui-base` `InputState`/`Input`, `TextareaState`/`Textarea`, and `Scrollbar`.
- **External programs:** `codiff` (Codiff.app desktop & `--share`), `gh` (GitHub PR approval & review comments), `hc` (sending prompts to agent terminals), `herdr-app` (opening panes/tabs), and platform clipboard/open utilities (`pbcopy`/`wl-copy`/`xclip`/`Set-Clipboard`, `open`/`xdg-open`/`cmd`).
- **Agent skill:** `skills/codiff-herdr/SKILL.md` for OpenCode, Claude Code, and Codex.

## Watch out

- Requires **Codiff.app** installed locally (`codiff-herdr` imports Codiff's internal Node modules from the app bundle; set `CODIFF_APP_ROOT` if installed in a non-standard path).
- Do **not** set bare integer `.line_height(19)` in GPUI text elements (GPUI treats bare numbers as rem multipliers, producing huge vertical gaps).
- Keep diff line-number gutters locked to a fixed width (`.w(78)` with padded `${oldStr} ${newStr}`) and place `.font_family(monoFont)` on the inner `v_flex()` inside `overflow_x_scrollbar()` so `+`/`−`/context columns align cleanly.
- Use `gh api -f` (raw fields) rather than `-F` for comment bodies so `@username` mentions are not interpreted as file paths; use `-F` only for integer `line`/`start_line`.
- When calling `gh pr review <pr-url> --approve` with a full PR URL, omit `cwd` so approvals still succeed even if the walkthrough was built from a deleted temporary checkout.
- `herdr-app check` runs `init()` for real — guard `loadConfig`, `watchConfig`, `loadSnapshot`, `loadRecent`, and `nextCommand` loops with `if (!checking())`.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/codiff` passes with exit code 0.
- `codiff-herdr --file <valid-v4.json> <repo>` writes a snapshot to `~/.config/herdr-app/data/codiff/` and opens the `codiff` mod as a right split pane (or tab with `--place tab`).
- `codiff-herdr --set-theme github-dark` updates open Codiff panes live without restarting Herdr.
- Side-scrolling wide diff lines scrolls horizontally without moving the outer vertical scroll container.
- Clicking a diff line and Shift-clicking another line on a GitHub PR highlights the full range and posts a multi-line review comment via `gh api`.
- Submitting in the bottom bar sends a context-prefixed prompt to the live agent terminal via `hc send`.
