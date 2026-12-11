// Native Herdr.app mod for Codiff narrative walkthroughs.
// Opens as a split pane or tab via `codiff-herdr`:
//   herdr-app do pane.split '{"direction":"right","mod":"codiff","props":{"snapshot":"/path/to/snapshot.json"}}'
//   herdr-app do tab.new    '{"name":"Codiff: PR #123","mod":"codiff","props":{"snapshot":"/path/to/snapshot.json"}}'

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, Scrollbar } from "gpui-base";
import {
  props,
  panes,
  terminals,
  exec,
  hc,
  readTextFile,
  writeTextFile,
  watchFolder,
  run,
  notify,
  theme,
  themes,
  settings,
  appHome,
  window,
  checking,
  nextCommand,
} from "herdr";

const MAX_INLINE_HUNK_LINES = 250;

const THEME_PRESET_ORDER = ["tokyo-night", "github-dark", "catppuccin", "github-light", "herdr"];

const CODIFF_THEMES = {
  "tokyo-night": {
    background: "#161822",
    surface: "#1d2030",
    chrome: "#1a1d2b",
    raised: "#252a3f",
    hover: "#2e344e",
    selected: "#343d61",
    border: "#323854",
    foreground: "#e6ecff",
    prose: "#cdd6f4",
    muted: "#a6b2d4",
    dim: "#7c88ad",
    accent: "#7aa2f7",
    solid: "#7aa2f7",
    solid_foreground: "#11131c",
    addText: "#73e09b",
    addBg: "#1c382c",
    delText: "#ff7a93",
    delBg: "#3d202c",
    hunkBg: "#222742",
    hunkText: "#8fa6e0",
    ansi1: "#f7768e",
    ansi2: "#73e09b",
    ansi3: "#e0af68",
    ansi4: "#7aa2f7",
    ansi5: "#bb9af7",
    ansi6: "#7dcfff",
    blocked: "#e0af68",
    working: "#7aa2f7",
    done: "#73e09b",
    idle: "#7c88ad",
  },
  "github-dark": {
    background: "#0d1117",
    surface: "#161b22",
    chrome: "#131820",
    raised: "#21262d",
    hover: "#2b313a",
    selected: "#1f3a5f",
    border: "#30363d",
    foreground: "#f0f6fc",
    prose: "#d0d7de",
    muted: "#9da7b3",
    dim: "#7d8590",
    accent: "#58a6ff",
    solid: "#2f81f7",
    solid_foreground: "#ffffff",
    addText: "#56d364",
    addBg: "#193826",
    delText: "#ff7b72",
    delBg: "#3d1e23",
    hunkBg: "#1c2b41",
    hunkText: "#79c0ff",
    ansi1: "#ff7b72",
    ansi2: "#56d364",
    ansi3: "#e3b341",
    ansi4: "#58a6ff",
    ansi5: "#d2a8ff",
    ansi6: "#76e3ea",
    blocked: "#e3b341",
    working: "#58a6ff",
    done: "#56d364",
    idle: "#7d8590",
  },
  catppuccin: {
    background: "#1e1e2e",
    surface: "#242437",
    chrome: "#181825",
    raised: "#313244",
    hover: "#3b3d52",
    selected: "#45475a",
    border: "#45475a",
    foreground: "#cdd6f4",
    prose: "#bac2de",
    muted: "#a6adc8",
    dim: "#7f849c",
    accent: "#89b4fa",
    solid: "#89b4fa",
    solid_foreground: "#11111b",
    addText: "#a6e3a1",
    addBg: "#243b30",
    delText: "#f38ba8",
    delBg: "#3e2431",
    hunkBg: "#2a2d47",
    hunkText: "#89b4fa",
    ansi1: "#f38ba8",
    ansi2: "#a6e3a1",
    ansi3: "#f9e2af",
    ansi4: "#89b4fa",
    ansi5: "#cba6f7",
    ansi6: "#94e2d5",
    blocked: "#f9e2af",
    working: "#89b4fa",
    done: "#a6e3a1",
    idle: "#7f849c",
  },
  "github-light": {
    background: "#ffffff",
    surface: "#f6f8fa",
    chrome: "#f0f3f6",
    raised: "#e6ebf1",
    hover: "#dce3eb",
    selected: "#ddf4ff",
    border: "#d0d7de",
    foreground: "#1f2328",
    prose: "#24292f",
    muted: "#57606a",
    dim: "#6e7781",
    accent: "#0969da",
    solid: "#0969da",
    solid_foreground: "#ffffff",
    addText: "#1a7f37",
    addBg: "#dafbe1",
    delText: "#cf222e",
    delBg: "#ffebe9",
    hunkBg: "#ddf4ff",
    hunkText: "#0969da",
    ansi1: "#cf222e",
    ansi2: "#1a7f37",
    ansi3: "#9a6700",
    ansi4: "#0969da",
    ansi5: "#8250df",
    ansi6: "#1b7c83",
    blocked: "#9a6700",
    working: "#0969da",
    done: "#1a7f37",
    idle: "#6e7781",
  },
};

function resolvePalette(themeName, colorOverrides) {
  const base = theme();
  const name = (themeName || "tokyo-night").trim();
  let palette;

  if (name === "herdr") {
    palette = {
      ...base,
      prose: base.foreground,
      addText: base.ansi2,
      addBg: `${base.ansi2}2a`,
      delText: base.ansi1,
      delBg: `${base.ansi1}2a`,
      hunkBg: base.raised,
      hunkText: base.muted,
    };
  } else if (CODIFF_THEMES[name]) {
    palette = { ...base, ...CODIFF_THEMES[name] };
  } else {
    const herdrTheme = (themes() || []).find((item) => item.name === name);
    if (herdrTheme?.colors) {
      const c = herdrTheme.colors;
      palette = {
        ...base,
        ...c,
        prose: c.foreground || base.foreground,
        addText: c.ansi2 || base.ansi2,
        addBg: `${c.ansi2 || base.ansi2}2a`,
        delText: c.ansi1 || base.ansi1,
        delBg: `${c.ansi1 || base.ansi1}2a`,
        hunkBg: c.raised || base.raised,
        hunkText: c.muted || base.muted,
      };
    } else {
      palette = { ...base, ...CODIFF_THEMES["tokyo-night"] };
    }
  }

  if (colorOverrides && typeof colorOverrides === "object") {
    for (const [k, v] of Object.entries(colorOverrides)) {
      if (typeof v === "string" && v.startsWith("#")) {
        palette[k] = v;
      }
    }
  }
  return palette;
}

const STATUS_BADGE = {
  added: { letter: "A", colorKey: "ansi2" },
  deleted: { letter: "D", colorKey: "ansi1" },
  removed: { letter: "D", colorKey: "ansi1" },
  renamed: { letter: "R", colorKey: "ansi4" },
  modified: { letter: "M", colorKey: "blocked" },
};

const CHANGE_TYPE_COLOR = {
  fix: "ansi1",
  feature: "ansi2",
  refactor: "ansi4",
  test: "ansi5",
  docs: "ansi6",
  generated: "dim",
  lockfile: "dim",
  snapshot: "dim",
  i18n: "ansi3",
};

function splitPath(filePath) {
  const parts = String(filePath || "").split("/");
  const name = parts.pop() || "";
  return { dir: parts.length ? `${parts.join("/")}/` : "", name };
}

function flattenStops(walkthrough) {
  const flat = [];
  const chapters = walkthrough?.chapters || [];
  for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
    const chapter = chapters[cIdx];
    const stops = chapter.stops || [];
    for (let sIdx = 0; sIdx < stops.length; sIdx += 1) {
      flat.push({
        index: flat.length,
        chapterIndex: cIdx,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        chapterBlurb: chapter.blurb || "",
        stopIndexInChapter: sIdx,
        stop: stops[sIdx],
      });
    }
  }
  return flat;
}

function isMultiLineRange(item) {
  return Boolean(
    item &&
      item.startLine != null &&
      item.startSide != null &&
      item.startRowIdx !== item.endRowIdx &&
      !(item.startSide === item.side && item.startLine === item.line),
  );
}

function formatCommentRange(item) {
  if (!item) return "";
  if (isMultiLineRange(item)) {
    if (item.startSide === item.side) {
      return `Lines ${item.startLine}–${item.line} (${item.side})`;
    }
    const sPrefix = item.startSide === "LEFT" ? "L" : "R";
    const ePrefix = item.side === "LEFT" ? "L" : "R";
    return `Lines ${sPrefix}${item.startLine}–${ePrefix}${item.line}`;
  }
  return `Line ${item.line} (${item.side})`;
}

function isAgentPane(p) {
  if (!p?.terminal) return false;
  if (p.program?.agent) return true;
  const key = String(p.program?.key || "").toLowerCase();
  const app = String(p.app || "").toLowerCase();
  const name = String(p.program?.name || "").toLowerCase();
  return (
    ["opencode", "claude", "claude-code", "codex", "pi"].includes(key) ||
    ["opencode", "claude", "claude-code", "codex", "pi"].includes(app) ||
    name.includes("opencode") ||
    name.includes("claude") ||
    name.includes("codex")
  );
}

function formatAgentName(paneMatch, fallbackKind) {
  const fromPane = paneMatch?.program?.name;
  if (fromPane && !paneMatch?.program?.shell) return fromPane;
  const kind = String(fallbackKind || paneMatch?.app || "").toLowerCase();
  if (kind.includes("claude")) return "Claude Code";
  if (kind.includes("codex")) return "Codex";
  if (kind === "pi") return "Pi";
  if (kind.includes("opencode")) return "OpenCode";
  return "Agent";
}

function copyTextToClipboard(text) {
  const platform = window()?.platform || "macos";
  if (platform === "windows") {
    return exec("powershell", ["-NoProfile", "-Command", "Set-Clipboard -Value $args[0]", text]).catch(() => {});
  }
  if (platform === "linux") {
    return exec("sh", [
      "-c",
      'if command -v wl-copy >/dev/null 2>&1; then printf "%s" "$1" | wl-copy; elif command -v xclip >/dev/null 2>&1; then printf "%s" "$1" | xclip -selection clipboard; elif command -v xsel >/dev/null 2>&1; then printf "%s" "$1" | xsel --clipboard --input; fi',
      "_",
      text,
    ]).catch(() => {});
  }
  return exec("sh", ["-c", 'printf "%s" "$1" | pbcopy', "_", text]).catch(() => {});
}

function openExternalUrl(url) {
  const platform = window()?.platform || "macos";
  if (platform === "windows") {
    return exec("cmd", ["/c", "start", "", url]).catch(() => {});
  }
  if (platform === "linux") {
    return exec("xdg-open", [url]).catch(() => {});
  }
  return exec("open", [url]).catch(() => {});
}

export default class CodiffWalkthrough extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.snapshotPath = props()?.snapshot || null;
    this.propTheme = typeof props()?.theme === "string" ? props().theme.trim() : null;
    this.configTheme = "tokyo-night";
    this.configColors = {};
    this.configRaw = null;
    this.configWatch = null;
    this.scrollAxisLock = null;
    this.scrollAxisAt = 0;
    this.snapshot = null;
    this.flatStops = [];
    this.loading = false;
    this.error = null;

    this.viewMode = "stop"; // "stop" | "support" | "recent"
    this.activeStopIndex = 0;
    this.activeChapterFilter = null; // null = all chapters
    this.showOutline = true;
    this.reviewed = new Set();
    this.expandedHunks = new Set();
    this.expandedSupport = new Set();
    this.recentFiles = [];

    // Ask OpenCode state
    this.question = "";
    this.typing = false;
    this.sending = false;
    this.focusedHunkId = null;
    this.actionStatus = null;
    this.sharing = false;
    this.confirmApprove = false;
    this.approving = false;
    this.prApproved = false;

    // Inline GitHub PR line-comment state
    this.commentDraft = null; // { hunkId, path, line, side, lineText }
    this.commentText = "";
    this.commentTyping = false;
    this.commentPosting = false;
    this.postedComments = []; // [{ hunkId, path, line, side, body, htmlUrl }]

    this.input = InputState.new({ placeholder: "Ask agent about this stop…" });
    this.input.on("change", (_e, cx) => {
      const had = Boolean(this.question.trim());
      this.question = this.input.value();
      if (had !== Boolean(this.question.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.sendToOpenCode(cx));
    this.input.on("focus", (_e, cx) => {
      this.typing = true;
      this.commentTyping = false;
      cx.notify();
    });
    this.input.on("blur", (_e, cx) => {
      this.typing = false;
      cx.notify();
    });

    this.commentInput = TextareaState.new({
      placeholder: "Write a GitHub review comment… (Cmd+Enter to post, Esc to cancel)",
      rows: 3,
    });
    this.commentInput.set_auto_grow(3, 8);
    this.commentInput.set_soft_wrap(true);
    this.commentInput.on("change", (_e, cx) => {
      const had = Boolean(this.commentText.trim());
      this.commentText = this.commentInput.value();
      if (had !== Boolean(this.commentText.trim())) cx.notify();
    });
    this.commentInput.on("submit", (_e, cx) => this.postLineComment(cx));
    this.commentInput.on("focus", (_e, cx) => {
      this.commentTyping = true;
      this.typing = false;
      cx.notify();
    });
    this.commentInput.on("blur", (_e, cx) => {
      this.commentTyping = false;
      cx.notify();
    });

    if (!checking()) {
      this.loadConfig(cx);
      this.watchConfig(cx);

      cx.spawn(async (cx) => {
        for (;;) {
          const cmd = await nextCommand();
          if (cmd === "focus") {
            this.handle.focus();
            cx.notify();
          }
        }
      });

      if (this.snapshotPath) {
        this.loadSnapshot(this.snapshotPath, cx);
      } else {
        this.loadRecent(cx, true);
      }
    }
  }

  configPath() {
    return `${appHome()}/mods/codiff/config.json`;
  }

  activeThemeName() {
    return this.propTheme || this.configTheme || "tokyo-night";
  }

  loadConfig(cx) {
    const path = this.configPath();
    cx.spawn(async (cx) => {
      try {
        const raw = await readTextFile(path);
        this.configRaw = raw;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.theme === "string" && parsed.theme.trim()) {
            this.configTheme = parsed.theme.trim();
          }
          this.configColors =
            parsed?.colors && typeof parsed.colors === "object" ? parsed.colors : {};
          cx.notify();
        }
      } catch {
        // Keep current/default theme on invalid config.
      }
    });
  }

  watchConfig(cx) {
    const modDir = `${appHome()}/mods/codiff`;
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          this.configWatch = watchFolder(modDir);
          const changed = await this.configWatch;
          if (!changed || changed.length === 0) break;
          if (changed.some((p) => p.endsWith("config.json") || p === modDir)) {
            this.loadConfig(cx);
          }
        }
      } catch {
        // Ignore watch cancellation/errors.
      }
    });
  }

  cycleTheme(cx) {
    const current = this.activeThemeName();
    const idx = THEME_PRESET_ORDER.indexOf(current);
    const next = THEME_PRESET_ORDER[(idx + 1) % THEME_PRESET_ORDER.length];
    this.propTheme = null;
    this.configTheme = next;
    this.actionStatus = `Theme: ${next}`;
    cx.notify();

    const path = this.configPath();
    cx.spawn(async (cx) => {
      try {
        const latest = await readTextFile(path);
        const parsed = latest ? JSON.parse(latest) : { defaultPlace: "right" };
        parsed.theme = next;
        if (!parsed.colors || typeof parsed.colors !== "object") parsed.colors = {};
        const serialized = `${JSON.stringify(parsed, null, 2)}\n`;
        await writeTextFile(path, serialized, latest);
        this.configRaw = serialized;
      } catch {
        // Fallback: keep in-memory theme even if concurrent write collided.
      }
      cx.notify();
    });
  }

  loadSnapshot(path, cx) {
    if (!path) return;
    this.snapshotPath = path;
    this.loading = true;
    this.error = null;
    this.actionStatus = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const raw = await readTextFile(path);
        if (!raw) {
          throw new Error(`Snapshot file not found: ${path}`);
        }
        const parsed = JSON.parse(raw);
        this.snapshot = parsed;
        this.flatStops = flattenStops(parsed.walkthrough);
        this.activeStopIndex = 0;
        this.activeChapterFilter = null;
        this.viewMode = this.flatStops.length > 0 ? "stop" : "support";
        this.reviewed = new Set();
        this.expandedHunks = new Set();
        this.expandedSupport = new Set();
        this.focusedHunkId = null;
        this.confirmApprove = false;
        this.approving = false;
        this.prApproved = false;
        this.commentDraft = null;
        this.commentText = "";
        this.commentTyping = false;
        this.commentPosting = false;
        this.postedComments = [];
        this.commentInput.set_value("");
        this.error = null;
      } catch (e) {
        this.error = `Could not load walkthrough: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  loadRecent(cx, autoOpenLatest = false) {
    const dir = `${appHome()}/data/codiff`;
    this.loading = true;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const res = await exec("sh", [
          "-c",
          'ls -1t "$1"/walkthrough-*.json 2>/dev/null | grep -v "\\.raw\\.json$" | head -n 15',
          "_",
          dir,
        ]);
        const paths = (res.stdout || "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);

        const entries = [];
        for (const p of paths) {
          try {
            const text = await readTextFile(p);
            if (!text) continue;
            const parsed = JSON.parse(text);
            entries.push({
              path: p,
              title: parsed.walkthrough?.title || "Untitled walkthrough",
              sourceLabel: parsed.sourceLabel || "",
              createdAt: parsed.createdAt || "",
              stops: flattenStops(parsed.walkthrough).length,
              added: parsed.stats?.added || 0,
              deleted: parsed.stats?.deleted || 0,
            });
          } catch {
            // Skip unreadable snapshots.
          }
        }
        this.recentFiles = entries;
        if (autoOpenLatest && entries.length > 0 && !this.snapshot) {
          this.loading = false;
          this.loadSnapshot(entries[0].path, cx);
          return;
        }
      } catch {
        this.recentFiles = [];
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  findAgentTarget() {
    const allPanes = panes();
    const allTerms = terminals();
    const liveTermIds = new Set(allTerms.map((t) => t.address));
    const snapAgent = this.snapshot?.agent || this.snapshot?.opencode;

    // 1. Exact terminal that launched this walkthrough (if still alive).
    const preferredTerm = snapAgent?.terminalId;
    if (preferredTerm && liveTermIds.has(preferredTerm)) {
      const paneMatch = allPanes.find((p) => p.terminal === preferredTerm);
      return {
        terminal: preferredTerm,
        pane: paneMatch?.pane || snapAgent?.paneId || null,
        status: paneMatch?.status || null,
        name: formatAgentName(paneMatch, snapAgent?.kind),
      };
    }

    // 2. Any live agent pane in the same tab as this mod pane (or focused tab).
    const myPane = allPanes.find((p) => p.mod === "codiff" && p.focused) ||
      allPanes.find((p) => p.mod === "codiff");
    if (myPane) {
      const sibling = allPanes.find((p) => p.tab === myPane.tab && isAgentPane(p));
      if (sibling) {
        return {
          terminal: sibling.terminal,
          pane: sibling.pane,
          status: sibling.status,
          name: formatAgentName(sibling),
        };
      }
    }

    // 3. Any live agent pane anywhere in Herdr.
    const anyAgent = allPanes.find((p) => isAgentPane(p));
    if (anyAgent) {
      return {
        terminal: anyAgent.terminal,
        pane: anyAgent.pane,
        status: anyAgent.status,
        name: formatAgentName(anyAgent),
      };
    }

    return null;
  }

  currentEntry() {
    return this.flatStops[this.activeStopIndex] || null;
  }

  selectStop(index, cx) {
    if (!this.flatStops.length) return;
    const clamped = Math.max(0, Math.min(this.flatStops.length - 1, index));
    this.activeStopIndex = clamped;
    this.viewMode = "stop";
    this.focusedHunkId = null;
    this.commentDraft = null;
    this.commentTyping = false;
    this.actionStatus = null;
    cx.notify();
  }

  toggleReviewed(stopId, cx) {
    if (!stopId) return;
    if (this.reviewed.has(stopId)) this.reviewed.delete(stopId);
    else this.reviewed.add(stopId);
    cx.notify();
  }

  askAboutHunk(hunkId, cx) {
    this.focusedHunkId = hunkId;
    this.typing = true;
    this.input.focus();
    cx.notify();
  }

  openInCodiffApp(cx) {
    if (!this.snapshot) return;
    const rawFile = this.snapshot.rawWalkthroughPath;
    const repoRoot = this.snapshot.repoRoot;
    const targetArgs = this.snapshot.cliTargetArgs || [];
    const snapAgent = this.snapshot.agent || this.snapshot.opencode;
    const agentKind = snapAgent?.kind || "opencode";
    const sessionId = snapAgent?.sessionId;

    const args = ["-w", "--agent", agentKind];
    if (rawFile) args.push("--walkthrough-file", rawFile);
    if (sessionId) {
      const flagByAgent = {
        opencode: "--opencode-session",
        claude: "--claude-session",
        codex: "--codex-session",
        pi: "--pi-session",
      };
      if (flagByAgent[agentKind]) args.push(flagByAgent[agentKind], sessionId);
    }
    args.push(...targetArgs);
    if (repoRoot) args.push(repoRoot);

    this.actionStatus = "Opening Codiff.app…";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const res = await exec("codiff", args, { cwd: repoRoot || undefined });
        if (res.code !== 0) {
          throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
        }
        this.actionStatus = "Opened in Codiff.app";
      } catch (e) {
        this.actionStatus = `Open failed: ${e instanceof Error ? e.message : String(e)}`;
      }
      cx.notify();
    });
  }

  githubPrTarget() {
    const src = this.snapshot?.source;
    if (!src || src.type !== "pull-request") return null;
    if (src.provider && src.provider !== "github") return null;

    let host = src.host || "github.com";
    let owner = src.owner || null;
    let repo = src.repo || null;
    let number = src.number ?? null;

    if ((!owner || !repo || number == null) && typeof src.url === "string") {
      const m = /^https?:\/\/([^/]+)\/([^/]+)\/([^/]+)\/pull\/(\d+)/i.exec(src.url);
      if (m) {
        host = host || m[1];
        owner = owner || m[2];
        repo = repo || m[3];
        number = number ?? Number(m[4]);
      }
    }

    const url =
      src.url || (owner && repo && number != null ? `https://${host}/${owner}/${repo}/pull/${number}` : null);
    const label = number != null ? `PR #${number}` : "PR";
    if (url) {
      return {
        target: url,
        isUrl: true,
        label,
        host,
        owner,
        repo,
        number,
        headSha: src.headSha || null,
      };
    }
    if (number != null) {
      return {
        target: String(number),
        isUrl: false,
        label,
        host,
        owner,
        repo,
        number,
        headSha: src.headSha || null,
      };
    }
    return null;
  }

  openLineComment(hunk, row, rowIdx, extendRange, cx) {
    const pr = this.githubPrTarget();
    if (!pr || !pr.owner || !pr.repo || pr.number == null) return;
    if (row.kind !== "+" && row.kind !== "-" && row.kind !== " ") return;

    const side = row.kind === "-" ? "LEFT" : "RIGHT";
    const line = row.kind === "-" ? row.oldNum : row.newNum;
    if (line == null) return;

    const existing = this.commentDraft;
    const canExtend =
      Boolean(extendRange) &&
      existing &&
      existing.hunkId === hunk.id &&
      existing.anchorRowIdx != null;

    if (canExtend) {
      const minIdx = Math.min(existing.anchorRowIdx, rowIdx);
      const maxIdx = Math.max(existing.anchorRowIdx, rowIdx);
      const rows = hunk.lines || [];
      const crossesHeader = rows.slice(minIdx, maxIdx + 1).some((r) => r.kind === "@");
      if (!crossesHeader) {
        const anchorIsFirst = existing.anchorRowIdx <= rowIdx;
        const startLine = anchorIsFirst ? existing.anchorLine : line;
        const startSide = anchorIsFirst ? existing.anchorSide : side;
        const endLine = anchorIsFirst ? line : existing.anchorLine;
        const endSide = anchorIsFirst ? side : existing.anchorSide;
        const endText = anchorIsFirst ? (row.text || "").trim() : existing.anchorText;

        this.commentDraft = {
          hunkId: hunk.id,
          path: hunk.path,
          anchorRowIdx: existing.anchorRowIdx,
          anchorLine: existing.anchorLine,
          anchorSide: existing.anchorSide,
          anchorText: existing.anchorText,
          startRowIdx: minIdx,
          endRowIdx: maxIdx,
          startLine,
          startSide,
          line: endLine,
          side: endSide,
          lineText: endText,
        };
        this.typing = false;
        this.commentTyping = true;
        this.actionStatus = `Commenting on ${hunk.path} (${formatCommentRange(this.commentDraft)})`;
        this.commentInput.focus();
        cx.notify();
        return;
      }
    }

    const lineText = (row.text || "").trim();
    this.commentDraft = {
      hunkId: hunk.id,
      path: hunk.path,
      anchorRowIdx: rowIdx,
      anchorLine: line,
      anchorSide: side,
      anchorText: lineText,
      startRowIdx: rowIdx,
      endRowIdx: rowIdx,
      startLine: line,
      startSide: side,
      line,
      side,
      lineText,
    };
    this.typing = false;
    this.commentTyping = true;
    this.actionStatus = `Commenting on ${hunk.path}:${line} (${side}) — Shift-click another line for a range`;
    this.commentInput.focus();
    cx.notify();
  }

  cancelLineComment(cx) {
    this.commentDraft = null;
    this.commentText = "";
    this.commentInput.set_value("");
    this.commentTyping = false;
    this.handle.focus();
    cx.notify();
  }

  postLineComment(cx) {
    const draft = this.commentDraft;
    const body = this.commentText.trim();
    const pr = this.githubPrTarget();
    if (!draft || !body || !pr || !pr.owner || !pr.repo || pr.number == null || this.commentPosting) {
      return;
    }

    const multi = isMultiLineRange(draft);
    const rangeLabel = formatCommentRange(draft);
    this.commentPosting = true;
    this.actionStatus = `Posting comment to ${pr.label} (${draft.path} · ${rangeLabel})…`;
    cx.notify();

    const hostArgs = pr.host && pr.host !== "github.com" ? ["--hostname", pr.host] : [];

    cx.spawn(async (cx) => {
      try {
        let headSha = pr.headSha;
        if (!headSha) {
          const shaRes = await exec(
            "gh",
            ["api", ...hostArgs, `repos/${pr.owner}/${pr.repo}/pulls/${pr.number}`, "--jq", ".head.sha"],
            { timeout: 20000 },
          );
          if (shaRes.code !== 0 || !shaRes.stdout.trim()) {
            throw new Error((shaRes.stderr || "Could not resolve PR head SHA").trim());
          }
          headSha = shaRes.stdout.trim();
        }

        const apiArgs = [
          "api",
          ...hostArgs,
          "-X",
          "POST",
          `repos/${pr.owner}/${pr.repo}/pulls/${pr.number}/comments`,
          "-f",
          `body=${body}`,
          "-f",
          `commit_id=${headSha}`,
          "-f",
          `path=${draft.path}`,
          "-f",
          `side=${draft.side}`,
          "-F",
          `line=${draft.line}`,
        ];
        if (multi) {
          apiArgs.push("-f", `start_side=${draft.startSide}`, "-F", `start_line=${draft.startLine}`);
        }

        const res = await exec("gh", apiArgs, { timeout: 30000 });
        if (res.code !== 0) {
          throw new Error((res.stderr || res.stdout || `gh exited with ${res.code}`).trim());
        }

        let htmlUrl = null;
        try {
          const parsed = JSON.parse(res.stdout || "{}");
          htmlUrl = parsed.html_url || null;
        } catch {
          // Ignore parse errors on response body.
        }

        this.postedComments = [
          ...this.postedComments,
          {
            hunkId: draft.hunkId,
            path: draft.path,
            startRowIdx: draft.startRowIdx,
            endRowIdx: draft.endRowIdx,
            startLine: draft.startLine,
            startSide: draft.startSide,
            line: draft.line,
            side: draft.side,
            body,
            htmlUrl,
          },
        ];
        this.commentDraft = null;
        this.commentText = "";
        this.commentInput.set_value("");
        this.commentTyping = false;
        this.handle.focus();
        this.actionStatus = `Posted comment on ${draft.path} (${rangeLabel})`;
        notify({
          title: `Comment posted on ${pr.label}`,
          body: `${draft.path} · ${rangeLabel} — ${body.length > 72 ? `${body.slice(0, 71)}…` : body}`,
          level: "success",
          timeout: 5000,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.actionStatus = `Comment failed: ${msg}`;
        notify({
          title: "GitHub comment failed",
          body: msg,
          level: "error",
          timeout: 6000,
        });
      } finally {
        this.commentPosting = false;
        cx.notify();
      }
    });
  }

  approvePullRequest(cx) {
    const pr = this.githubPrTarget();
    if (!pr || this.approving || this.prApproved) return;

    if (!this.confirmApprove) {
      this.confirmApprove = true;
      this.actionStatus = `Confirm to approve ${pr.label} on GitHub (Esc to cancel)`;
      cx.notify();
      return;
    }

    this.confirmApprove = false;
    this.approving = true;
    this.actionStatus = `Approving ${pr.label}…`;
    cx.notify();

    const execOpts = pr.isUrl
      ? { timeout: 30000 }
      : { cwd: this.snapshot?.repoRoot || undefined, timeout: 30000 };

    cx.spawn(async (cx) => {
      try {
        const res = await exec("gh", ["pr", "review", pr.target, "--approve"], execOpts);
        if (res.code !== 0) {
          throw new Error((res.stderr || res.stdout || `gh exited with ${res.code}`).trim());
        }
        this.prApproved = true;
        this.actionStatus = `Approved ${pr.label} on GitHub`;
        notify({
          title: `${pr.label} approved`,
          body: this.snapshot?.source?.title || pr.target,
          level: "success",
          timeout: 5000,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.actionStatus = `Approve failed: ${msg}`;
        notify({
          title: `Failed to approve ${pr.label}`,
          body: msg,
          level: "error",
          timeout: 6000,
        });
      } finally {
        this.approving = false;
        cx.notify();
      }
    });
  }

  shareWalkthrough(cx) {
    if (!this.snapshot || this.sharing) return;
    const rawFile = this.snapshot.rawWalkthroughPath;
    const repoRoot = this.snapshot.repoRoot;
    const targetArgs = this.snapshot.cliTargetArgs || [];
    const args = ["--share"];
    if (rawFile) args.push("--walkthrough-file", rawFile);
    args.push(...targetArgs);
    if (repoRoot) args.push(repoRoot);

    this.sharing = true;
    this.actionStatus = "Sharing walkthrough…";
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const res = await exec("codiff", args, { cwd: repoRoot || undefined, timeout: 60000 });
        if (res.code !== 0) {
          throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
        }
        const url = (res.stdout || "")
          .split("\n")
          .map((l) => l.trim())
          .reverse()
          .find((l) => /^https?:\/\//.test(l));
        if (url) {
          await copyTextToClipboard(url);
          notify({
            title: "Codiff link copied",
            body: url,
            level: "success",
            timeout: 6000,
          });
          this.actionStatus = `Copied: ${url}`;
        } else {
          this.actionStatus = "Shared (no URL returned)";
        }
      } catch (e) {
        this.actionStatus = `Share failed: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        this.sharing = false;
        cx.notify();
      }
    });
  }

  sendToOpenCode(cx) {
    const text = this.question.trim();
    if (!text || this.sending || !this.snapshot) return;
    const target = this.findAgentTarget();
    if (!target) {
      this.actionStatus = "No live agent terminal found in Herdr.";
      cx.notify();
      return;
    }

    const entry = this.currentEntry();
    const hunksById = this.snapshot.hunksById || {};
    const contextParts = [];
    if (this.snapshot.sourceLabel) {
      contextParts.push(`Reviewing ${this.snapshot.sourceLabel}`);
    }
    if (entry) {
      contextParts.push(`Stop ${entry.index + 1}/${this.flatStops.length} "${entry.stop.title}" (${entry.chapterTitle})`);
    }
    if (this.focusedHunkId && hunksById[this.focusedHunkId]) {
      const h = hunksById[this.focusedHunkId];
      contextParts.push(`Hunk ${h.anchor || h.path}`);
    } else if (entry?.stop?.hunkIds?.length) {
      const anchors = entry.stop.hunkIds
        .map((id) => hunksById[id]?.anchor || hunksById[id]?.path)
        .filter(Boolean);
      const unique = [...new Set(anchors)].slice(0, 4);
      if (unique.length) contextParts.push(`Files: ${unique.join(", ")}`);
    }

    const formatted = `[Codiff — ${contextParts.join(" · ")}]\n${text}`;

    this.sending = true;
    this.actionStatus = `Sending to ${target.name} (${target.terminal})…`;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const res = await hc(["send", target.terminal, formatted]);
        if (res.code !== 0) {
          throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
        }
        this.question = "";
        this.input.set_value("");
        this.focusedHunkId = null;
        this.typing = false;
        this.handle.focus();
        this.actionStatus = `Sent to ${target.name} (${target.terminal})`;
        notify({
          title: `Sent to ${target.name}`,
          body: text.length > 80 ? `${text.slice(0, 79)}…` : text,
          level: "info",
          timeout: 3000,
        });
      } catch (e) {
        this.actionStatus = `Send failed: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        this.sending = false;
        cx.notify();
      }
    });
  }

  onKeyDown(e, cx) {
    if (this.commentTyping) {
      if (e.keystroke === "cmd-enter" || e.keystroke === "ctrl-enter") {
        this.postLineComment(cx);
        cx.stop_propagation();
        return;
      }
      if (e.key === "escape") {
        this.cancelLineComment(cx);
        cx.stop_propagation();
      }
      return;
    }

    if (this.typing) {
      if (e.key === "escape") {
        this.typing = false;
        this.handle.focus();
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }

    const key = e.keystroke || e.key;
    if (key === "j" || key === "n" || key === "down" || key === "right") {
      this.selectStop(this.activeStopIndex + 1, cx);
      cx.stop_propagation();
    } else if (key === "k" || key === "p" || key === "up" || key === "left") {
      this.selectStop(this.activeStopIndex - 1, cx);
      cx.stop_propagation();
    } else if (key === "m") {
      const entry = this.currentEntry();
      if (entry) this.toggleReviewed(entry.stop.id, cx);
      cx.stop_propagation();
    } else if (key === "t") {
      this.showOutline = !this.showOutline;
      cx.stop_propagation();
      cx.notify();
    } else if (key === "s") {
      const hasSupport = (this.snapshot?.walkthrough?.support || []).length > 0;
      if (hasSupport) {
        this.viewMode = this.viewMode === "support" ? "stop" : "support";
        cx.stop_propagation();
        cx.notify();
      }
    } else if (key === "a" || key === "/") {
      this.typing = true;
      this.input.focus();
      cx.stop_propagation();
      cx.notify();
    } else if (key === "o") {
      this.openInCodiffApp(cx);
      cx.stop_propagation();
    } else if (key === "c") {
      this.cycleTheme(cx);
      cx.stop_propagation();
    } else if (key === "escape" && this.confirmApprove) {
      this.confirmApprove = false;
      this.actionStatus = null;
      cx.stop_propagation();
      cx.notify();
    } else if (key === "escape" && this.focusedHunkId) {
      this.focusedHunkId = null;
      cx.stop_propagation();
      cx.notify();
    }
  }

  handleDiffWheel(e, cx) {
    const now = Date.now();
    const dx = Math.abs(e.delta?.x || 0);
    const dy = Math.abs(e.delta?.y || 0);

    if (e.touch_phase === "started" || now - this.scrollAxisAt > 250) {
      this.scrollAxisLock = null;
    }

    if (this.scrollAxisLock === null && (dx > 0 || dy > 0)) {
      this.scrollAxisLock = e.modifiers?.shift || dx >= dy ? "x" : "y";
    }
    this.scrollAxisAt = now;

    const isHorizontal =
      this.scrollAxisLock === "x" || Boolean(e.modifiers?.shift) || (dx > 0 && dx >= dy);

    if (e.touch_phase === "ended" || e.touch_phase === "cancelled") {
      this.scrollAxisLock = null;
    }

    if (isHorizontal) {
      cx.stop_propagation();
    }
  }

  renderDiffRow(row, t, idx, rowIdx, hunk, canComment, commentedRowSet, cx) {
    if (row.kind === "@") {
      return div()
        .id(`drow-${idx}`)
        .w_full()
        .h(20)
        .px(10)
        .flex()
        .items_center()
        .flex_none()
        .bg(t.hunkBg || t.raised)
        .text_color(t.hunkText || t.muted)
        .whitespace_nowrap()
        .child(row.text);
    }
    if (row.kind === "meta") {
      return div()
        .id(`drow-${idx}`)
        .w_full()
        .h(20)
        .px(10)
        .flex()
        .items_center()
        .flex_none()
        .text_color(t.dim)
        .whitespace_nowrap()
        .child(row.text);
    }

    const isAdd = row.kind === "+";
    const isDel = row.kind === "-";
    const lineNum = isDel ? row.oldNum : row.newNum;
    const isCommentable = Boolean(canComment && lineNum != null);
    const isDraftTarget =
      Boolean(this.commentDraft) &&
      this.commentDraft.hunkId === hunk.id &&
      rowIdx >= this.commentDraft.startRowIdx &&
      rowIdx <= this.commentDraft.endRowIdx;
    const hasPostedComment = commentedRowSet.has(rowIdx);

    const signColor = isAdd ? (t.addText || t.ansi2) : isDel ? (t.delText || t.ansi1) : t.dim;
    const sign = isAdd ? "+" : isDel ? "−" : " ";
    const oldStr = row.oldNum != null ? String(row.oldNum).padStart(4, " ") : "    ";
    const newStr = row.newNum != null ? String(row.newNum).padStart(4, " ") : "    ";

    return h_flex()
      .id(`drow-${idx}`)
      .w_full()
      .h(20)
      .flex_none()
      .items_center()
      .when(isDraftTarget, (el) => el.bg(t.selected))
      .when(!isDraftTarget && isAdd, (el) => el.bg(t.addBg || `${t.ansi2}2a`))
      .when(!isDraftTarget && isDel, (el) => el.bg(t.delBg || `${t.ansi1}2a`))
      .when(isCommentable, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((e, cx) => this.openLineComment(hunk, row, rowIdx, Boolean(e.modifiers?.shift), cx)),
      )
      .child(
        div()
          .w(3)
          .h_full()
          .flex_none()
          .when(isDraftTarget, (el) => el.bg(t.accent))
          .when(!isDraftTarget && hasPostedComment, (el) => el.bg(t.addText || t.ansi2)),
      )
      .child(
        div()
          .w(78)
          .px(8)
          .flex_none()
          .whitespace_nowrap()
          .text_color(
            isDraftTarget
              ? t.accent
              : isAdd
                ? (t.addText || t.dim)
                : isDel
                  ? (t.delText || t.dim)
                  : t.dim,
          )
          .child(`${oldStr} ${newStr}`),
      )
      .child(
        div()
          .w(18)
          .flex_none()
          .whitespace_nowrap()
          .text_color(signColor)
          .child(sign),
      )
      .child(
        div()
          .flex_1()
          .pr(12)
          .whitespace_nowrap()
          .text_color(t.foreground)
          .child(row.text || " "),
      );
  }

  renderHunkCommentComposer(draft, t, monoFont, cx, cardKey) {
    const canPost = Boolean(this.commentText.trim() && !this.commentPosting);
    const multi = isMultiLineRange(draft);
    const rangeLabel = formatCommentRange(draft);
    return v_flex()
      .id(`gh-comment-box-${cardKey}`)
      .w_full()
      .p(10)
      .gap(8)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.accent)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .text_size(11)
          .child(
            div()
              .px(6)
              .py(1)
              .rounded(4)
              .bg(t.selected)
              .text_color(t.accent)
              .font_medium()
              .whitespace_nowrap()
              .child(`GitHub Comment · ${rangeLabel}`),
          )
          .when(!multi, (el) =>
            el.child(
              div()
                .flex_1()
                .min_w(0)
                .text_size(10)
                .text_color(t.dim)
                .truncate()
                .child("Shift-click another line to select a range"),
            ),
          )
          .when(multi && Boolean(draft.lineText), (el) =>
            el.child(
              div()
                .flex_1()
                .min_w(0)
                .font_family(monoFont)
                .text_size(10)
                .text_color(t.dim)
                .truncate()
                .child(`${draft.endRowIdx - draft.startRowIdx + 1} lines selected`),
            ),
          )
          .child(
            div()
              .id(`gh-comment-close-${cardKey}`)
              .px(5)
              .py(1)
              .rounded(4)
              .text_color(t.dim)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => this.cancelLineComment(cx))
              .child("×"),
          ),
      )
      .child(
        div()
          .id(`gh-comment-input-${cardKey}`)
          .w_full()
          .px(10)
          .py(6)
          .rounded(7)
          .bg(t.background)
          .border_1()
          .border_color(this.commentTyping ? t.accent : t.border)
          .cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Textarea.new(this.commentInput).w_full().text_size(12).text_color(t.foreground)),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(10)
              .text_color(t.dim)
              .truncate()
              .child("Enter for newline · Cmd+Enter to post · Esc to cancel"),
          )
          .child(
            div()
              .id(`gh-comment-cancel-${cardKey}`)
              .h(28)
              .px(10)
              .flex()
              .items_center()
              .rounded(7)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .text_size(11)
              .text_color(t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => this.cancelLineComment(cx))
              .child("Cancel"),
          )
          .child(
            div()
              .id(`gh-comment-post-${cardKey}`)
              .h(28)
              .px(12)
              .flex()
              .items_center()
              .rounded(7)
              .bg(canPost ? (t.addText || t.solid) : t.raised)
              .text_color(canPost ? t.solid_foreground : t.dim)
              .text_size(11)
              .font_medium()
              .whitespace_nowrap()
              .when(canPost, (el) => el.cursor_pointer())
              .on_click((_e, cx) => this.postLineComment(cx))
              .child(this.commentPosting ? "Posting…" : "Post to GitHub"),
          ),
      );
  }

  renderPostedCommentsForHunk(comments, t, cardKey) {
    return v_flex()
      .w_full()
      .border_t(1)
      .border_color(t.border)
      .bg(t.surface)
      .children(
        comments.map((c, idx) =>
          v_flex()
            .id(`gh-posted-${cardKey}-${idx}`)
            .w_full()
            .px(12)
            .py(8)
            .gap(4)
            .when(idx > 0, (el) => el.border_t(1).border_color(t.border))
            .child(
              h_flex()
                .gap(8)
                .items_center()
                .text_size(10)
                .child(
                  div()
                    .px(5)
                    .py(1)
                    .rounded(4)
                    .bg(t.addBg || `${t.ansi2}2a`)
                    .text_color(t.addText || t.ansi2)
                    .font_medium()
                    .child("✓ Posted to GitHub"),
                )
                .child(div().text_color(t.muted).child(formatCommentRange(c)))
                .child(div().flex_1())
                .when(Boolean(c.htmlUrl), (el) =>
                  el.child(
                    div()
                      .id(`gh-posted-open-${cardKey}-${idx}`)
                      .px(6)
                      .py(1)
                      .rounded(4)
                      .border_1()
                      .border_color(t.border)
                      .bg(t.raised)
                      .text_color(t.muted)
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hover).text_color(t.foreground))
                      .on_click(() => {
                        openExternalUrl(c.htmlUrl);
                      })
                      .child("Open"),
                  ),
                ),
            )
            .child(
              div()
                .text_size(12)
                .text_color(t.prose || t.foreground)
                .whitespace_normal()
                .child(c.body),
            ),
        ),
      );
  }

  renderHunkCard(hunk, noteBody, t, monoFont, cx, cardKey) {
    const { dir, name } = splitPath(hunk.path);
    const badge = STATUS_BADGE[hunk.status] || STATUS_BADGE.modified;
    const isFocused = this.focusedHunkId === hunk.id;
    const ghPr = this.githubPrTarget();
    const canComment = Boolean(ghPr && ghPr.owner && ghPr.repo && ghPr.number != null);
    const hunkComments = this.postedComments.filter((c) => c.hunkId === hunk.id);
    const commentedRowSet = new Set();
    for (const c of hunkComments) {
      if (c.startRowIdx != null && c.endRowIdx != null) {
        for (let r = c.startRowIdx; r <= c.endRowIdx; r += 1) commentedRowSet.add(r);
      }
    }
    const draftForHunk = this.commentDraft?.hunkId === hunk.id ? this.commentDraft : null;

    const lines = hunk.lines || [];
    const isExpanded = this.expandedHunks.has(hunk.id);
    const truncated = lines.length > MAX_INLINE_HUNK_LINES && !isExpanded;
    const shownLines = truncated ? lines.slice(0, MAX_INLINE_HUNK_LINES) : lines;
    const maxChars = shownLines.reduce((m, r) => Math.max(m, (r.text || "").length), 40);
    const minDiffWidth = Math.max(360, maxChars * 7.2 + 110);

    const lineRange =
      hunk.anchor && hunk.anchor.startsWith(`${hunk.path}:`)
        ? hunk.anchor.slice(hunk.path.length)
        : "";

    return v_flex()
      .id(`hunk-${cardKey}`)
      .w_full()
      .flex_none()
      .rounded(8)
      .overflow_hidden()
      .border_1()
      .border_color(isFocused ? t.accent : t.border)
      .bg(t.surface)
      // Hunk header
      .child(
        h_flex()
          .h(32)
          .px(10)
          .gap(8)
          .items_center()
          .bg(t.chrome)
          .border_b(1)
          .border_color(t.border)
          .child(
            div()
              .w(16)
              .h(16)
              .rounded(4)
              .flex()
              .items_center()
              .justify_center()
              .bg(t.raised)
              .text_size(10)
              .font_semibold()
              .text_color(t[badge.colorKey] || t.muted)
              .child(badge.letter),
          )
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .items_center()
              .text_size(12)
              .child(div().text_color(t.dim).truncate().child(dir))
              .child(div().font_medium().text_color(t.foreground).truncate().child(name))
              .when(Boolean(lineRange), (el) =>
                el.child(div().text_color(t.dim).whitespace_nowrap().child(lineRange)),
              ),
          )
          .when(hunk.added > 0, (el) =>
            el.child(div().text_size(11).text_color(t.ansi2).child(`+${hunk.added}`)),
          )
          .when(hunk.deleted > 0, (el) =>
            el.child(div().text_size(11).text_color(t.ansi1).child(`−${hunk.deleted}`)),
          )
          .child(
            div()
              .id(`ask-${cardKey}`)
              .px(7)
              .py(2)
              .rounded(5)
              .border_1()
              .border_color(isFocused ? t.accent : t.border)
              .bg(isFocused ? t.selected : t.raised)
              .text_size(10)
              .text_color(isFocused ? t.foreground : t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => this.askAboutHunk(hunk.id, cx))
              .child("Ask"),
          ),
      )
      // Optional hunk note
      .when(Boolean(noteBody), (el) =>
        el.child(
          h_flex()
            .w_full()
            .bg(t.raised)
            .border_b(1)
            .border_color(t.border)
            .child(div().w(3).flex_none().bg(t.accent))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .px(10)
                .py(7)
                .text_size(12)
                .text_color(t.foreground)
                .whitespace_normal()
                .child(noteBody),
            ),
        ),
      )
      // Diff body or synthetic summary
      .when(hunk.kind === "synthetic" || shownLines.length === 0, (el) =>
        el.child(
          div()
            .px(12)
            .py(10)
            .text_size(12)
            .text_color(t.muted)
            .whitespace_normal()
            .child(
              hunk.summary ||
                (hunk.oldPath && hunk.oldPath !== hunk.path
                  ? `Renamed from ${hunk.oldPath}`
                  : "Non-textual or metadata-only change."),
            ),
        ),
      )
      .when(hunk.kind !== "synthetic" && shownLines.length > 0, (el) =>
        el.child(
          div()
            .id(`diff-x-guard-${cardKey}`)
            .w_full()
            .on_scroll_wheel((e, cx) => this.handleDiffWheel(e, cx))
            .child(
              div()
                .id(`diff-x-${cardKey}`)
                .w_full()
                .overflow_x_scrollbar()
                .bg(t.background)
                .child(
                  v_flex()
                    .w_full()
                    .min_w(minDiffWidth)
                    .py(4)
                    .font_family(monoFont)
                    .text_size(11)
                    .children(
                      shownLines.map((row, idx) =>
                        this.renderDiffRow(
                          row,
                          t,
                          `${cardKey}-${idx}`,
                          idx,
                          hunk,
                          canComment,
                          commentedRowSet,
                          cx,
                        ),
                      ),
                    ),
                ),
            ),
        ),
      )
      .when(Boolean(draftForHunk), (el) =>
        el.child(this.renderHunkCommentComposer(draftForHunk, t, monoFont, cx, cardKey)),
      )
      .when(hunkComments.length > 0, (el) =>
        el.child(this.renderPostedCommentsForHunk(hunkComments, t, cardKey)),
      )
      .when(truncated, (el) =>
        el.child(
          div()
            .id(`expand-${cardKey}`)
            .px(12)
            .py(6)
            .border_t(1)
            .border_color(t.border)
            .bg(t.chrome)
            .text_size(11)
            .text_color(t.accent)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              this.expandedHunks.add(hunk.id);
              cx.notify();
            })
            .child(`Show all ${lines.length} lines (${lines.length - MAX_INLINE_HUNK_LINES} more)`),
        ),
      );
  }

  renderHeader(t, cx) {
    const wt = this.snapshot?.walkthrough;
    const stats = this.snapshot?.stats;
    const totalStops = this.flatStops.length;
    const reviewedCount = this.reviewed.size;
    const ghPr = this.githubPrTarget();

    return h_flex()
      .h(42)
      .flex_none()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.chrome)
      .border_b(1)
      .border_color(t.border)
      .child(
        div()
          .flex_1()
          .min_w(0)
          .font_semibold()
          .text_size(13)
          .truncate()
          .child(wt?.title || "Codiff Walkthrough"),
      )
      .when(Boolean(this.snapshot?.sourceLabel), (el) =>
        el.child(
          div()
            .px(6)
            .py(2)
            .rounded(5)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .text_size(10)
            .text_color(t.muted)
            .whitespace_nowrap()
            .child(this.snapshot.sourceLabel),
        ),
      )
      .when(Boolean(stats), (el) =>
        el.child(
          h_flex()
            .gap(4)
            .flex_none()
            .text_size(11)
            .child(div().text_color(t.ansi2).child(`+${stats.added}`))
            .child(div().text_color(t.ansi1).child(`−${stats.deleted}`)),
        ),
      )
      .when(totalStops > 0, (el) =>
        el.child(
          div()
            .id("toggle-outline")
            .px(7)
            .py(3)
            .rounded(6)
            .border_1()
            .border_color(this.showOutline ? t.accent : t.border)
            .bg(this.showOutline ? t.selected : t.raised)
            .text_size(11)
            .text_color(t.foreground)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              this.showOutline = !this.showOutline;
              cx.notify();
            })
            .child(
              reviewedCount > 0
                ? `${this.activeStopIndex + 1}/${totalStops} · ✓${reviewedCount}`
                : `Stops ${this.activeStopIndex + 1}/${totalStops}`,
            ),
        ),
      )
      .child(
        div()
          .id("btn-theme")
          .px(7)
          .py(3)
          .rounded(6)
          .border_1()
          .border_color(t.border)
          .bg(t.raised)
          .text_size(11)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.cycleTheme(cx))
          .child(this.activeThemeName()),
      )
      .child(
        div()
          .id("btn-recent")
          .px(7)
          .py(3)
          .rounded(6)
          .border_1()
          .border_color(this.viewMode === "recent" ? t.accent : t.border)
          .bg(this.viewMode === "recent" ? t.selected : t.raised)
          .text_size(11)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            if (this.viewMode === "recent" && this.snapshot) {
              this.viewMode = "stop";
              cx.notify();
            } else {
              this.viewMode = "recent";
              this.loadRecent(cx, false);
            }
          })
          .child("Recent"),
      )
      .when(Boolean(this.snapshot), (el) =>
        el
          .when(Boolean(ghPr), (b) =>
            b.child(
              h_flex()
                .gap(4)
                .items_center()
                .child(
                  div()
                    .id("btn-approve-pr")
                    .px(8)
                    .py(3)
                    .rounded(6)
                    .border_1()
                    .border_color(t.addText || t.ansi2)
                    .bg(
                      this.confirmApprove
                        ? t.addText || t.ansi2
                        : this.prApproved
                          ? t.addBg || `${t.ansi2}2a`
                          : t.addBg || `${t.ansi2}2a`,
                    )
                    .text_size(11)
                    .font_medium()
                    .text_color(
                      this.confirmApprove
                        ? t.solid_foreground
                        : this.approving
                          ? t.dim
                          : t.addText || t.ansi2,
                    )
                    .whitespace_nowrap()
                    .when(!this.approving && !this.prApproved, (el) => el.cursor_pointer())
                    .on_click((_e, cx) => this.approvePullRequest(cx))
                    .child(
                      this.prApproved
                        ? "✓ Approved"
                        : this.approving
                          ? "Approving…"
                          : this.confirmApprove
                            ? "Confirm Approve"
                            : "Approve PR",
                    ),
                )
                .when(this.confirmApprove && !this.approving, (el) =>
                  el.child(
                    div()
                      .id("btn-cancel-approve")
                      .px(6)
                      .py(3)
                      .rounded(6)
                      .border_1()
                      .border_color(t.border)
                      .bg(t.raised)
                      .text_size(11)
                      .text_color(t.muted)
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hover).text_color(t.foreground))
                      .on_click((_e, cx) => {
                        this.confirmApprove = false;
                        this.actionStatus = null;
                        cx.notify();
                      })
                      .child("×"),
                  ),
                ),
            ),
          )
          .child(
            div()
              .id("btn-open-codiff")
              .px(7)
              .py(3)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .text_size(11)
              .text_color(t.foreground)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => this.openInCodiffApp(cx))
              .child("Codiff.app"),
          )
          .child(
            div()
              .id("btn-share")
              .px(7)
              .py(3)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .text_size(11)
              .text_color(this.sharing ? t.dim : t.foreground)
              .when(!this.sharing, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)))
              .on_click((_e, cx) => this.shareWalkthrough(cx))
              .child(this.sharing ? "Sharing…" : "Share"),
          ),
      );
  }

  renderOutline(t, cx) {
    const wt = this.snapshot?.walkthrough;
    if (!wt || !this.showOutline || this.viewMode === "recent") return null;

    const chapters = wt.chapters || [];
    const support = wt.support || [];
    const filteredStops =
      this.activeChapterFilter == null
        ? this.flatStops
        : this.flatStops.filter((item) => item.chapterId === this.activeChapterFilter);

    const listHeight = Math.min(168, Math.max(40, filteredStops.length * 28 + 12));

    return v_flex()
      .w_full()
      .flex_none()
      .border_b(1)
      .border_color(t.border)
      .bg(t.surface)
      // Chapter filter pills + Support pill
      .child(
        h_flex()
          .px(10)
          .py(6)
          .gap(6)
          .flex_wrap()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .when(chapters.length > 1, (el) =>
            el.child(
              div()
                .id("ch-all")
                .px(7)
                .py(2)
                .rounded(5)
                .cursor_pointer()
                .text_size(11)
                .bg(this.viewMode === "stop" && this.activeChapterFilter === null ? t.selected : t.raised)
                .text_color(
                  this.viewMode === "stop" && this.activeChapterFilter === null ? t.foreground : t.muted,
                )
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  this.activeChapterFilter = null;
                  this.viewMode = "stop";
                  cx.notify();
                })
                .child(`All (${this.flatStops.length})`),
            ),
          )
          .children(
            chapters.map((ch) => {
              const active = this.viewMode === "stop" && this.activeChapterFilter === ch.id;
              return div()
                .id(`ch-${ch.id}`)
                .px(7)
                .py(2)
                .rounded(5)
                .cursor_pointer()
                .text_size(11)
                .bg(active ? t.selected : t.raised)
                .text_color(active ? t.foreground : t.muted)
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  this.activeChapterFilter = ch.id;
                  this.viewMode = "stop";
                  const first = this.flatStops.find((s) => s.chapterId === ch.id);
                  if (first) this.activeStopIndex = first.index;
                  cx.notify();
                })
                .child(`${ch.title} (${(ch.stops || []).length})`);
            }),
          )
          .when(support.length > 0, (el) =>
            el.child(
              div()
                .id("ch-support")
                .px(7)
                .py(2)
                .rounded(5)
                .cursor_pointer()
                .text_size(11)
                .bg(this.viewMode === "support" ? t.selected : t.raised)
                .text_color(this.viewMode === "support" ? t.foreground : t.dim)
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  this.viewMode = this.viewMode === "support" ? "stop" : "support";
                  cx.notify();
                })
                .child(`Support (${support.length})`),
            ),
          ),
      )
      // Stops list
      .when(this.viewMode === "stop", (el) =>
        el.child(
          div()
            .w_full()
            .h(listHeight)
            .relative()
            .child(
              v_flex()
                .id("codiff-stops-list")
                .absolute()
                .inset_0()
                .overflow_y_scroll()
                .p(6)
                .gap(2)
                .children(
                  filteredStops.map((item) => {
                    const isSelected = item.index === this.activeStopIndex;
                    const isDone = this.reviewed.has(item.stop.id);
                    const changeColor = CHANGE_TYPE_COLOR[item.stop.changeType] || "muted";
                    return h_flex()
                      .id(`stop-row-${item.stop.id}`)
                      .h(26)
                      .flex_none()
                      .px(8)
                      .gap(8)
                      .items_center()
                      .rounded(6)
                      .cursor_pointer()
                      .when(isSelected, (r) => r.bg(t.selected))
                      .hover((s) => s.bg(t.hover))
                      .on_click((_e, cx) => this.selectStop(item.index, cx))
                      .child(
                        div()
                          .id(`chk-${item.stop.id}`)
                          .w(16)
                          .flex_none()
                          .text_size(11)
                          .text_color(isDone ? t.ansi2 : t.dim)
                          .on_click((_e, cx) => {
                            cx.stop_propagation();
                            this.toggleReviewed(item.stop.id, cx);
                          })
                          .child(isDone ? "✓" : `${item.index + 1}.`),
                      )
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .text_size(12)
                          .when(isSelected, (e) => e.font_medium())
                          .text_color(isDone && !isSelected ? t.dim : t.foreground)
                          .truncate()
                          .child(item.stop.title || item.stop.id),
                      )
                      .when(Boolean(item.stop.changeType), (r) =>
                        r.child(
                          div()
                            .px(5)
                            .py(1)
                            .rounded(4)
                            .bg(t.raised)
                            .text_size(9)
                            .text_color(t[changeColor] || t.muted)
                            .child(item.stop.changeType),
                        ),
                      )
                      .when((item.stop.added || 0) > 0, (r) =>
                        r.child(div().text_size(10).text_color(t.ansi2).child(`+${item.stop.added}`)),
                      )
                      .when((item.stop.deleted || 0) > 0, (r) =>
                        r.child(div().text_size(10).text_color(t.ansi1).child(`−${item.stop.deleted}`)),
                      );
                  }),
                ),
            )
            .child(Scrollbar.vertical("codiff-stops-list").absolute().inset_0()),
        ),
      );
  }

  renderStopBody(t, monoFont, cx) {
    const entry = this.currentEntry();
    if (!entry) {
      return div().p(16).text_color(t.dim).child("No stops in this walkthrough.");
    }

    const stop = entry.stop;
    const hunksById = this.snapshot.hunksById || {};
    const notesByHunkId = new Map((stop.notes || []).map((n) => [n.hunkId, n.body]));
    const isDone = this.reviewed.has(stop.id);
    const hasPrev = this.activeStopIndex > 0;
    const hasNext = this.activeStopIndex < this.flatStops.length - 1;
    const wtFocus = this.activeStopIndex === 0 ? this.snapshot?.walkthrough?.focus : null;

    const hunkIds = stop.hunkIds || [];
    const hunks = hunkIds.map((id) => hunksById[id]).filter(Boolean);

    return v_flex()
      .w_full()
      .p(12)
      .gap(12)
      // Optional overall focus banner on Stop 1
      .when(Boolean(wtFocus), (el) =>
        el.child(
          div()
            .w_full()
            .px(12)
            .py(8)
            .rounded(8)
            .bg(t.raised)
            .border_1()
            .border_color(t.border)
            .text_size(12)
            .text_color(t.prose || t.foreground)
            .whitespace_normal()
            .child(wtFocus),
        ),
      )
      // Narrative stop card
      .child(
        v_flex()
          .w_full()
          .p(14)
          .gap(8)
          .rounded(8)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .text_size(11)
                  .font_medium()
                  .text_color(t.accent)
                  .child(`${entry.chapterTitle} · Stop ${entry.index + 1} of ${this.flatStops.length}`),
              )
              .when(Boolean(stop.changeType), (el) =>
                el.child(
                  div()
                    .px(6)
                    .py(1)
                    .rounded(4)
                    .bg(t.raised)
                    .text_size(10)
                    .text_color(t[CHANGE_TYPE_COLOR[stop.changeType]] || t.muted)
                    .child(stop.changeType),
                ),
              )
              .child(div().flex_1())
              .child(
                div()
                  .id("btn-mark-done")
                  .px(8)
                  .py(3)
                  .rounded(6)
                  .border_1()
                  .border_color(isDone ? t.ansi2 : t.border)
                  .bg(isDone ? `${t.ansi2}1a` : t.raised)
                  .text_size(11)
                  .text_color(isDone ? t.ansi2 : t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover))
                  .on_click((_e, cx) => this.toggleReviewed(stop.id, cx))
                  .child(isDone ? "✓ Reviewed" : "Mark reviewed"),
              )
              .child(
                div()
                  .id("btn-prev-stop")
                  .px(8)
                  .py(3)
                  .rounded(6)
                  .border_1()
                  .border_color(t.border)
                  .bg(t.raised)
                  .text_size(11)
                  .text_color(hasPrev ? t.foreground : t.dim)
                  .when(hasPrev, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)))
                  .on_click((_e, cx) => hasPrev && this.selectStop(this.activeStopIndex - 1, cx))
                  .child("← Prev"),
              )
              .child(
                div()
                  .id("btn-next-stop")
                  .px(8)
                  .py(3)
                  .rounded(6)
                  .border_1()
                  .border_color(t.border)
                  .bg(hasNext ? t.solid : t.raised)
                  .text_size(11)
                  .text_color(hasNext ? t.solid_foreground : t.dim)
                  .when(hasNext, (b) => b.cursor_pointer())
                  .on_click((_e, cx) => hasNext && this.selectStop(this.activeStopIndex + 1, cx))
                  .child("Next →"),
              ),
          )
          .child(
            div()
              .text_size(15)
              .font_semibold()
              .text_color(t.foreground)
              .whitespace_normal()
              .child(stop.title || stop.id),
          )
          .when(Boolean(stop.summary), (el) =>
            el.child(
              div()
                .text_size(13)
                .font_medium()
                .text_color(t.foreground)
                .whitespace_normal()
                .child(stop.summary),
            ),
          )
          .when(Boolean(stop.prose), (el) =>
            el.child(
              div()
                .text_size(12)
                .text_color(t.prose || t.foreground)
                .whitespace_normal()
                .child(stop.prose),
            ),
          ),
      )
      // Hunk cards in narrative order
      .children(
        hunks.map((hunk, i) =>
          this.renderHunkCard(
            hunk,
            notesByHunkId.get(hunk.id) || null,
            t,
            monoFont,
            cx,
            `${stop.id}-${i}`,
          ),
        ),
      )
      .when(hunks.length === 0, (el) =>
        el.child(
          div()
            .p(12)
            .rounded(8)
            .border_1()
            .border_color(t.border)
            .text_color(t.dim)
            .child("No hunks attached to this stop."),
        ),
      )
      // Bottom next/prev convenience bar
      .child(
        h_flex()
          .pt(4)
          .pb(8)
          .justify_between()
          .items_center()
          .child(
            div()
              .text_size(11)
              .text_color(t.dim)
              .child(
                this.githubPrTarget()
                  ? "Click diff line to comment on GitHub · j/k stops · m reviewed · c theme · a ask"
                  : "Keys: j/k stops · m reviewed · t outline · c theme · a ask · o Codiff.app",
              ),
          )
          .child(
            h_flex()
              .gap(8)
              .when(hasNext, (el) =>
                el.child(
                  div()
                    .id("btn-bottom-next")
                    .px(10)
                    .py(5)
                    .rounded(6)
                    .bg(t.solid)
                    .text_color(t.solid_foreground)
                    .text_size(12)
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      this.reviewed.add(stop.id);
                      this.selectStop(this.activeStopIndex + 1, cx);
                    })
                    .child(`Reviewed & Next (${this.activeStopIndex + 2}/${this.flatStops.length}) →`),
                ),
              ),
          ),
      );
  }

  renderSupportBody(t, monoFont, cx) {
    const support = this.snapshot?.walkthrough?.support || [];
    const hunksById = this.snapshot?.hunksById || {};

    return v_flex()
      .w_full()
      .p(12)
      .gap(10)
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .child(div().font_semibold().text_size(13).child(`Support / Off-path (${support.length})`))
          .child(
            div()
              .id("btn-back-stops")
              .px(8)
              .py(3)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .text_size(11)
              .cursor_pointer()
              .on_click((_e, cx) => {
                this.viewMode = "stop";
                cx.notify();
              })
              .child("← Back to stops"),
          ),
      )
      .children(
        support.map((item, idx) => {
          const open = this.expandedSupport.has(item.id);
          const itemHunks = (item.hunkIds || []).map((id) => hunksById[id]).filter(Boolean);
          return v_flex()
            .id(`sup-${item.id}`)
            .w_full()
            .rounded(8)
            .border_1()
            .border_color(t.border)
            .bg(t.surface)
            .overflow_hidden()
            .child(
              h_flex()
                .id(`sup-head-${item.id}`)
                .px(12)
                .py(8)
                .gap(8)
                .items_center()
                .cursor_pointer()
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  if (open) this.expandedSupport.delete(item.id);
                  else this.expandedSupport.add(item.id);
                  cx.notify();
                })
                .child(div().w(12).text_size(11).text_color(t.dim).child(open ? "▾" : "▸"))
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .text_size(12)
                    .font_medium()
                    .truncate()
                    .child(item.title || itemHunks[0]?.path || item.id),
                )
                .when((item.added || 0) > 0, (el) =>
                  el.child(div().text_size(11).text_color(t.ansi2).child(`+${item.added}`)),
                )
                .when((item.deleted || 0) > 0, (el) =>
                  el.child(div().text_size(11).text_color(t.ansi1).child(`−${item.deleted}`)),
                ),
            )
            .when(Boolean(item.note), (el) =>
              el.child(
                div()
                  .px(12)
                  .pb(8)
                  .text_size(11)
                  .text_color(t.muted)
                  .whitespace_normal()
                  .child(item.note),
              ),
            )
            .when(open, (el) =>
              el.child(
                v_flex()
                  .p(8)
                  .gap(8)
                  .border_t(1)
                  .border_color(t.border)
                  .children(
                    itemHunks.map((hunk, hi) =>
                      this.renderHunkCard(hunk, null, t, monoFont, cx, `sup-${idx}-${hi}`),
                    ),
                  ),
              ),
            );
        }),
      );
  }

  renderRecentBody(t, cx) {
    return v_flex()
      .w_full()
      .p(14)
      .gap(10)
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .child(div().font_semibold().text_size(13).child("Recent Codiff Walkthroughs"))
          .when(Boolean(this.snapshot), (el) =>
            el.child(
              div()
                .id("btn-close-recent")
                .px(8)
                .py(3)
                .rounded(6)
                .border_1()
                .border_color(t.border)
                .bg(t.raised)
                .text_size(11)
                .cursor_pointer()
                .on_click((_e, cx) => {
                  this.viewMode = "stop";
                  cx.notify();
                })
                .child("Back"),
            ),
          ),
      )
      .when(this.recentFiles.length === 0, (el) =>
        el.child(
          v_flex()
            .p(14)
            .gap(6)
            .rounded(8)
            .border_1()
            .border_color(t.border)
            .bg(t.surface)
            .child(div().font_medium().child("No saved walkthroughs yet"))
            .child(
              div()
                .text_size(12)
                .text_color(t.muted)
                .whitespace_normal()
                .child(
                  "From an agent session, ask for a Codiff walkthrough in Herdr (e.g. \"$codiff-herdr pr 123\"), or run `codiff-herdr pr 123` in any terminal.",
                ),
            ),
        ),
      )
      .children(
        this.recentFiles.map((item, i) => {
          const isCurrent = item.path === this.snapshotPath;
          return h_flex()
            .id(`recent-${i}`)
            .px(12)
            .py(10)
            .gap(10)
            .items_center()
            .rounded(8)
            .border_1()
            .border_color(isCurrent ? t.accent : t.border)
            .bg(isCurrent ? t.selected : t.surface)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.loadSnapshot(item.path, cx))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .child(div().font_medium().text_size(12).truncate().child(item.title))
                .child(
                  div()
                    .text_size(11)
                    .text_color(t.dim)
                    .truncate()
                    .child(`${item.sourceLabel} · ${item.stops} stops`),
                ),
            )
            .child(
              h_flex()
                .gap(5)
                .text_size(11)
                .child(div().text_color(t.ansi2).child(`+${item.added}`))
                .child(div().text_color(t.ansi1).child(`−${item.deleted}`)),
            );
        }),
      );
  }

  renderComposer(t, cx) {
    if (!this.snapshot) return null;
    const target = this.findAgentTarget();
    const canSend = Boolean(this.question.trim() && target && !this.sending);
    const focusedHunk = this.focusedHunkId ? this.snapshot.hunksById?.[this.focusedHunkId] : null;
    const dotColor =
      target?.status === "working"
        ? t.working
        : target?.status === "blocked"
          ? t.blocked
          : target?.status === "done"
            ? t.done
            : target
              ? t.idle
              : t.dim;

    return v_flex()
      .w_full()
      .flex_none()
      .px(10)
      .py(8)
      .gap(6)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      // Status + target row
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .text_size(11)
          .child(
            h_flex()
              .id("oc-target-link")
              .gap(5)
              .items_center()
              .when(Boolean(target?.pane), (el) =>
                el
                  .cursor_pointer()
                  .hover((s) => s.text_color(t.foreground))
                  .on_click(() => run("pane.focus", { pane: target.pane })),
              )
              .child(div().w(7).h(7).rounded(4).bg(dotColor))
              .child(
                div()
                  .text_color(target ? t.muted : t.dim)
                  .child(target ? `→ ${target.name} (${target.terminal})` : "No live agent pane found"),
              ),
          )
          .when(Boolean(focusedHunk), (el) =>
            el.child(
              h_flex()
                .id("clear-hunk-chip")
                .px(6)
                .py(1)
                .gap(4)
                .rounded(4)
                .bg(t.selected)
                .border_1()
                .border_color(t.accent)
                .text_size(10)
                .text_color(t.foreground)
                .cursor_pointer()
                .on_click((_e, cx) => {
                  this.focusedHunkId = null;
                  cx.notify();
                })
                .child(div().max_w(220).truncate().child(focusedHunk.anchor || focusedHunk.path))
                .child(div().text_color(t.dim).child("×")),
            ),
          )
          .child(div().flex_1())
          .when(Boolean(this.actionStatus), (el) =>
            el.child(div().max_w(260).truncate().text_color(t.dim).child(this.actionStatus)),
          ),
      )
      // Input + Send button
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            div()
              .id("codiff-ask-input")
              .flex_1()
              .min_w(0)
              .h(32)
              .px(10)
              .flex()
              .items_center()
              .rounded(8)
              .bg(t.background)
              .border_1()
              .border_color(this.typing ? t.accent : t.border)
              .cursor_text()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)),
          )
          .child(
            div()
              .id("codiff-ask-send")
              .h(32)
              .px(14)
              .flex()
              .items_center()
              .rounded(8)
              .bg(canSend ? t.solid : t.raised)
              .text_color(canSend ? t.solid_foreground : t.dim)
              .text_size(12)
              .when(canSend, (el) => el.cursor_pointer())
              .on_click((_e, cx) => this.sendToOpenCode(cx))
              .child(this.sending ? "Sending…" : "Ask"),
          ),
      );
  }

  render(cx) {
    const t = resolvePalette(this.activeThemeName(), this.configColors);
    const s = settings();
    const monoFont = s.font || s.font_family || "JetBrains Mono";
    const outline = this.renderOutline(t, cx);
    const composer = this.renderComposer(t, cx);

    let mainContent;
    if (this.loading && !this.snapshot) {
      mainContent = div().p(16).text_color(t.dim).child("Loading walkthrough…");
    } else if (this.error) {
      mainContent = v_flex()
        .p(16)
        .gap(8)
        .child(div().font_semibold().text_color(t.ansi1).child("Failed to load walkthrough"))
        .child(div().text_size(12).text_color(t.muted).whitespace_normal().child(this.error));
    } else if (this.viewMode === "recent" || !this.snapshot) {
      mainContent = this.renderRecentBody(t, cx);
    } else if (this.viewMode === "support") {
      mainContent = this.renderSupportBody(t, monoFont, cx);
    } else {
      mainContent = this.renderStopBody(t, monoFont, cx);
    }

    return v_flex()
      .id("codiff-walkthrough-root")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKeyDown(e, cx))
      .child(this.renderHeader(t, cx))
      .when(Boolean(outline), (el) => el.child(outline))
      .child(
        div()
          .flex_1()
          .min_h(0)
          .relative()
          .child(
            v_flex()
              .id("codiff-main-scroll")
              .absolute()
              .inset_0()
              .overflow_y_scroll()
              .child(mainContent),
          )
          .child(Scrollbar.vertical("codiff-main-scroll").absolute().inset_0()),
      )
      .when(Boolean(composer), (el) => el.child(composer));
  }
}
