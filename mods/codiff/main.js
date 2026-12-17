// Native Herdr.app mod for Codiff narrative walkthroughs.
// Opens as a split pane or tab via `codiff-herdr`:
//   herdr-app do pane.split '{"direction":"right","mod":"codiff","props":{"snapshot":"/path/to/snapshot.json"}}'
//   herdr-app do tab.new    '{"name":"Codiff: PR #123","mod":"codiff","props":{"snapshot":"/path/to/snapshot.json"}}'

import { View, div } from 'gpui-kit';
import { InputState, Scrollbar, TextareaState, v_flex } from 'gpui-base';
import {
  appHome,
  checking,
  exec,
  nextCommand,
  props,
  readTextFile,
  settings,
  theme,
  themes,
  watchFolder,
  writeTextFile,
} from 'herdr';
import {
  approvePullRequest,
  openInCodiffApp,
  postLineComment,
  sendToAgent,
  shareWalkthrough,
} from './lib/actions.js';
import {
  computeCommentDraft,
  flattenStops,
  formatCommentRange,
  isMultiLineRange,
  mergeHunkChunks,
  nextScrollAxisState,
  parseGithubPrTarget,
} from './lib/model.js';
import { findAgentTarget, readTextFileSafe } from './lib/platform.js';
import { THEME_PRESET_ORDER, resolvePalette } from './lib/themes.js';
import { renderRecentBody, renderStopBody, renderSupportBody } from './lib/ui/bodies.js';
import { renderComposer, renderHeader, renderOutline } from './lib/ui/chrome.js';

export default class CodiffWalkthrough extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.snapshotPath = props()?.snapshot || null;
    this.propTheme = typeof props()?.theme === 'string' ? props().theme.trim() : null;
    this.configTheme = 'tokyo-night';
    this.configColors = {};
    this.configWatch = null;
    this.scrollAxisLock = null;
    this.scrollAxisAt = 0;

    this.snapshot = null;
    this.flatStops = [];
    this.loading = false;
    this.error = null;

    this.viewMode = 'stop';
    this.activeStopIndex = 0;
    this.activeChapterFilter = null;
    this.showOutline = true;
    this.reviewed = new Set();
    this.expandedHunks = new Set();
    this.expandedSupport = new Set();
    this.recentFiles = [];

    this.question = '';
    this.typing = false;
    this.sending = false;
    this.focusedHunkId = null;
    this.actionStatus = null;
    this.sharing = false;
    this.confirmApprove = false;
    this.approving = false;
    this.prApproved = false;

    this.commentDraft = null;
    this.commentText = '';
    this.commentTyping = false;
    this.commentPosting = false;
    this.postedComments = [];

    this.input = InputState.new({ placeholder: 'Ask agent about this stop…' });
    this.input.on('change', (_e, evCx) => {
      const had = Boolean(this.question.trim());
      this.question = this.input.value();
      if (had !== Boolean(this.question.trim())) evCx.notify();
    });
    this.input.on('submit', (_e, evCx) => this.sendToAgent(evCx));
    this.input.on('focus', (_e, evCx) => {
      this.typing = true;
      this.commentTyping = false;
      evCx.notify();
    });
    this.input.on('blur', (_e, evCx) => {
      this.typing = false;
      evCx.notify();
    });

    this.commentInput = TextareaState.new({
      placeholder: 'Write a GitHub review comment… (Cmd+Enter to post, Esc to cancel)',
      rows: 3,
    });
    this.commentInput.set_auto_grow(3, 8);
    this.commentInput.set_soft_wrap(true);
    this.commentInput.on('change', (_e, evCx) => {
      const had = Boolean(this.commentText.trim());
      this.commentText = this.commentInput.value();
      if (had !== Boolean(this.commentText.trim())) evCx.notify();
    });
    this.commentInput.on('submit', (_e, evCx) => this.postLineComment(evCx));
    this.commentInput.on('focus', (_e, evCx) => {
      this.commentTyping = true;
      this.typing = false;
      evCx.notify();
    });
    this.commentInput.on('blur', (_e, evCx) => {
      this.commentTyping = false;
      evCx.notify();
    });

    if (!checking()) {
      this.loadConfig(cx);
      this.watchConfig(cx);

      cx.spawn(async (asyncCx) => {
        for (;;) {
          const cmd = await nextCommand();
          if (cmd === 'focus') {
            this.handle.focus();
            asyncCx.notify();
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
    return this.propTheme || this.configTheme || 'tokyo-night';
  }

  findAgentTarget() {
    return findAgentTarget(this.snapshot);
  }

  githubPrTarget() {
    return parseGithubPrTarget(this.snapshot?.source);
  }

  currentEntry() {
    return this.flatStops[this.activeStopIndex] || null;
  }

  loadConfig(cx) {
    const path = this.configPath();
    cx.spawn(async (asyncCx) => {
      try {
        const raw = await readTextFile(path);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.theme === 'string' && parsed.theme.trim()) {
            this.configTheme = parsed.theme.trim();
          }
          this.configColors =
            parsed?.colors && typeof parsed.colors === 'object' ? parsed.colors : {};
          asyncCx.notify();
        }
      } catch {
        // Keep current/default theme on invalid config.
      }
    });
  }

  watchConfig(cx) {
    const modDir = `${appHome()}/mods/codiff`;
    cx.spawn(async (asyncCx) => {
      try {
        for (;;) {
          this.configWatch = watchFolder(modDir);
          const changed = await this.configWatch;
          if (!changed || changed.length === 0) break;
          if (changed.some((p) => p.endsWith('config.json') || p === modDir)) {
            this.loadConfig(asyncCx);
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
    cx.spawn(async (asyncCx) => {
      try {
        const latest = await readTextFile(path);
        const parsed = latest ? JSON.parse(latest) : { defaultPlace: 'right' };
        parsed.theme = next;
        if (!parsed.colors || typeof parsed.colors !== 'object') parsed.colors = {};
        await writeTextFile(path, `${JSON.stringify(parsed, null, 2)}\n`, latest);
      } catch {
        // Keep in-memory theme if concurrent write collided.
      }
      asyncCx.notify();
    });
  }

  loadSnapshot(path, cx) {
    if (!path) return;
    this.snapshotPath = path;
    this.loading = true;
    this.error = null;
    this.actionStatus = null;
    cx.notify();

    cx.spawn(async (asyncCx) => {
      try {
        const raw = await readTextFileSafe(path);
        if (!raw) throw new Error(`Snapshot file not found: ${path}`);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.hunkChunkFiles) && parsed.hunkChunkFiles.length > 0) {
          const chunkTexts = await Promise.all(
            parsed.hunkChunkFiles.map((chunkPath) => readTextFileSafe(chunkPath)),
          );
          const chunks = chunkTexts.filter(Boolean).map((text) => JSON.parse(text));
          parsed.hunksById = mergeHunkChunks(parsed.hunksById, chunks);
        }
        this.snapshot = parsed;
        this.flatStops = flattenStops(parsed.walkthrough);
        this.activeStopIndex = 0;
        this.activeChapterFilter = null;
        this.viewMode = this.flatStops.length > 0 ? 'stop' : 'support';
        this.reviewed = new Set();
        this.expandedHunks = new Set();
        this.expandedSupport = new Set();
        this.focusedHunkId = null;
        this.confirmApprove = false;
        this.approving = false;
        this.prApproved = false;
        this.commentDraft = null;
        this.commentText = '';
        this.commentTyping = false;
        this.commentPosting = false;
        this.postedComments = [];
        this.commentInput.set_value('');
        this.error = null;
      } catch (e) {
        this.error = `Could not load walkthrough: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        this.loading = false;
        asyncCx.notify();
      }
    });
  }

  loadRecent(cx, autoOpenLatest = false) {
    const dir = `${appHome()}/data/codiff`;
    this.loading = true;
    cx.notify();

    cx.spawn(async (asyncCx) => {
      try {
        const res = await exec('sh', [
          '-c',
          'ls -1t "$1"/walkthrough-*.json 2>/dev/null | grep -Ev "\\.(raw|hunks-[0-9]+)\\.json$" | head -n 15',
          '_',
          dir,
        ]);
        const paths = (res.stdout || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

        const entries = [];
        for (const p of paths) {
          try {
            const text = await readTextFileSafe(p);
            if (!text) continue;
            const parsed = JSON.parse(text);
            entries.push({
              path: p,
              title: parsed.walkthrough?.title || 'Untitled walkthrough',
              sourceLabel: parsed.sourceLabel || '',
              createdAt: parsed.createdAt || '',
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
          this.loadSnapshot(entries[0].path, asyncCx);
          return;
        }
      } catch {
        this.recentFiles = [];
      } finally {
        this.loading = false;
        asyncCx.notify();
      }
    });
  }

  selectStop(index, cx) {
    if (!this.flatStops.length) return;
    this.activeStopIndex = Math.max(0, Math.min(this.flatStops.length - 1, index));
    this.viewMode = 'stop';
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
    this.commentTyping = false;
    this.input.focus();
    cx.notify();
  }

  openLineComment(hunk, row, rowIdx, extendRange, cx) {
    const pr = this.githubPrTarget();
    if (!pr || !pr.owner || !pr.repo || pr.number == null) return;

    const draft = computeCommentDraft(this.commentDraft, hunk, row, rowIdx, extendRange);
    if (!draft) return;

    this.commentDraft = draft;
    this.typing = false;
    this.commentTyping = true;
    this.actionStatus = isMultiLineRange(draft)
      ? `Commenting on ${hunk.path} (${formatCommentRange(draft)})`
      : `Commenting on ${hunk.path}:${draft.line} (${draft.side}) — Shift-click another line for a range`;
    this.commentInput.focus();
    cx.notify();
  }

  cancelLineComment(cx) {
    this.commentDraft = null;
    this.commentText = '';
    this.commentInput.set_value('');
    this.commentTyping = false;
    this.handle.focus();
    cx.notify();
  }

  postLineComment(cx) {
    postLineComment(this, cx);
  }

  approvePullRequest(cx) {
    approvePullRequest(this, cx);
  }

  openInCodiffApp(cx) {
    openInCodiffApp(this, cx);
  }

  shareWalkthrough(cx) {
    shareWalkthrough(this, cx);
  }

  sendToAgent(cx) {
    sendToAgent(this, cx);
  }

  onKeyDown(e, cx) {
    if (this.commentTyping) {
      if (e.keystroke === 'cmd-enter' || e.keystroke === 'ctrl-enter') {
        this.postLineComment(cx);
        cx.stop_propagation();
        return;
      }
      if (e.key === 'escape') {
        this.cancelLineComment(cx);
        cx.stop_propagation();
      }
      return;
    }

    if (this.typing) {
      if (e.key === 'escape') {
        this.typing = false;
        this.handle.focus();
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }

    const key = e.keystroke || e.key;
    if (key === 'j' || key === 'n' || key === 'down' || key === 'right') {
      this.selectStop(this.activeStopIndex + 1, cx);
      cx.stop_propagation();
    } else if (key === 'k' || key === 'p' || key === 'up' || key === 'left') {
      this.selectStop(this.activeStopIndex - 1, cx);
      cx.stop_propagation();
    } else if (key === 'm') {
      const entry = this.currentEntry();
      if (entry) this.toggleReviewed(entry.stop.id, cx);
      cx.stop_propagation();
    } else if (key === 't') {
      this.showOutline = !this.showOutline;
      cx.stop_propagation();
      cx.notify();
    } else if (key === 's') {
      if ((this.snapshot?.walkthrough?.support || []).length > 0) {
        this.viewMode = this.viewMode === 'support' ? 'stop' : 'support';
        cx.stop_propagation();
        cx.notify();
      }
    } else if (key === 'a' || key === '/') {
      this.typing = true;
      this.input.focus();
      cx.stop_propagation();
      cx.notify();
    } else if (key === 'o') {
      this.openInCodiffApp(cx);
      cx.stop_propagation();
    } else if (key === 'c') {
      this.cycleTheme(cx);
      cx.stop_propagation();
    } else if (key === 'escape' && this.confirmApprove) {
      this.confirmApprove = false;
      this.actionStatus = null;
      cx.stop_propagation();
      cx.notify();
    } else if (key === 'escape' && this.focusedHunkId) {
      this.focusedHunkId = null;
      cx.stop_propagation();
      cx.notify();
    }
  }

  handleDiffWheel(e, cx) {
    const next = nextScrollAxisState(this.scrollAxisLock, this.scrollAxisAt, e, Date.now());
    this.scrollAxisLock = next.lock;
    this.scrollAxisAt = next.at;
    if (next.isHorizontal) {
      cx.stop_propagation();
    }
  }

  render() {
    const t = resolvePalette(this.activeThemeName(), this.configColors, theme(), themes());
    const s = settings();
    const monoFont = s.font || s.font_family || 'JetBrains Mono';
    const outline = renderOutline(this, t);
    const composer = renderComposer(this, t);

    let mainContent;
    if (this.loading && !this.snapshot) {
      mainContent = div().p(16).text_color(t.dim).child('Loading walkthrough…');
    } else if (this.error) {
      mainContent = v_flex()
        .p(16)
        .gap(8)
        .child(div().font_semibold().text_color(t.ansi1).child('Failed to load walkthrough'))
        .child(div().text_size(12).text_color(t.muted).whitespace_normal().child(this.error));
    } else if (this.viewMode === 'recent' || !this.snapshot) {
      mainContent = renderRecentBody(this, t);
    } else if (this.viewMode === 'support') {
      mainContent = renderSupportBody(this, t, monoFont);
    } else {
      mainContent = renderStopBody(this, t, monoFont);
    }

    return v_flex()
      .id('codiff-walkthrough-root')
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKeyDown(e, cx))
      .child(renderHeader(this, t))
      .when(Boolean(outline), (el) => el.child(outline))
      .child(
        div()
          .flex_1()
          .min_h(0)
          .relative()
          .child(
            v_flex()
              .id('codiff-main-scroll')
              .absolute()
              .inset_0()
              .overflow_y_scroll()
              .child(mainContent),
          )
          .child(Scrollbar.vertical('codiff-main-scroll').absolute().inset_0()),
      )
      .when(Boolean(composer), (el) => el.child(composer));
  }
}
