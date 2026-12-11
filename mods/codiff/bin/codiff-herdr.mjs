#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const modDir = resolve(scriptDir, '..');
const configPath = join(modDir, 'config.json');
const herdrAppHome = process.env.HERDR_APP_HOME || join(homedir(), '.config', 'herdr-app');
const dataDir = join(herdrAppHome, 'data', 'codiff');
const validPlaces = new Set(['right', 'down', 'tab']);
const validAgents = new Set(['opencode', 'claude', 'codex', 'pi']);
const builtInThemes = ['tokyo-night', 'github-dark', 'catppuccin', 'github-light', 'herdr'];
const maxSavedSnapshots = 40;

const require = createRequire(import.meta.url);

const isExecutable = (filePath) => {
  try {
    return statSync(filePath).isFile() && (accessSync(filePath, constants.X_OK), true);
  } catch {
    return false;
  }
};

const findCodiffOnPath = () => {
  const names = process.platform === 'win32' ? ['codiff.cmd', 'codiff.exe', 'codiff'] : ['codiff'];
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return null;
};

const resolveCodiffAppRoot = () => {
  const candidates = [];
  if (process.env.CODIFF_APP_ROOT) {
    candidates.push(resolve(process.env.CODIFF_APP_ROOT));
  }
  const codiffBin = findCodiffOnPath();
  if (codiffBin) {
    try {
      const realBin = realpathSync(codiffBin);
      candidates.push(resolve(dirname(realBin), '..'));
      candidates.push(resolve(dirname(realBin), 'resources', 'app'));
    } catch {
      // Ignore symlink resolution failures.
    }
  }
  candidates.push(
    '/Applications/Codiff.app/Contents/Resources/app',
    join(homedir(), 'Applications', 'Codiff.app', 'Contents', 'Resources', 'app'),
  );

  for (const dir of candidates) {
    if (existsSync(join(dir, 'electron', 'git-state.cjs'))) {
      return dir;
    }
  }
  return candidates[0] || '/Applications/Codiff.app/Contents/Resources/app';
};

const codiffAppRoot = resolveCodiffAppRoot();

const printHelp = () => {
  process.stdout.write(`codiff-herdr — open a Codiff walkthrough inside a Herdr.app split pane or tab

Usage:
  codiff-herdr --file <walkthrough.json> [options] [target...] [repo-path]
  codiff-herdr [options] [target...] [repo-path]
  codiff-herdr --set-place <right|down|tab>
  codiff-herdr --set-theme <name>
  codiff-herdr --themes
  codiff-herdr --guide

Options:
  --file <path>              Pre-authored Codiff v4 narrative walkthrough JSON.
  --place <right|down|tab>   Override placement (default from config.json: "right").
  --set-place <place>        Persist default placement ("right", "down", or "tab").
  --theme <name>             Override pane theme for this walkthrough.
  --set-theme <name>         Persist default pane theme (built-in or any Herdr theme).
  --themes                   List built-in Codiff pane themes.
  --name <title>             Tab title when --place tab is used.
  --pane <pane-id>           Herdr pane to split from (default: current agent pane).
  --terminal <terminal-id>   Agent hc terminal id for "Ask agent" (default: $HC_TERMINAL_ID).
  --agent <kind>             Agent kind: opencode | claude | codex | pi (auto-detected).
  --opencode-session <id>    OpenCode session id (default: $OPENCODE_SESSION_ID).
  --claude-session <id>      Claude Code session id.
  --codex-session <id>       Codex session id.
  --pi-session <id>          Pi session id.
  --snapshot-only            Write resolved snapshot JSON and print its path without opening Herdr.
  --guide                    Print Codiff's walkthrough authoring guide and schema.
  -h, --help                 Show this help message.

Examples:
  codiff-herdr --file /tmp/walkthrough.json pr 123 /path/to/repo
  codiff-herdr --file /tmp/walkthrough.json --place tab --theme github-dark main
  codiff-herdr pr 123
  codiff-herdr --set-place tab
  codiff-herdr --set-theme github-dark
`);
};

const readModConfig = () => {
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      return {
        defaultPlace: validPlaces.has(parsed.defaultPlace) ? parsed.defaultPlace : 'right',
        theme: typeof parsed.theme === 'string' && parsed.theme.trim() ? parsed.theme.trim() : 'tokyo-night',
        colors: parsed.colors && typeof parsed.colors === 'object' ? parsed.colors : {},
      };
    }
  } catch {
    // Fall back to defaults.
  }
  return { defaultPlace: 'right', theme: 'tokyo-night', colors: {} };
};

const writeModConfig = (next) => {
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
};

const untab = (text) =>
  text.replace(/[^\t]*\t/g, (segment) => {
    const len = segment.length - 1;
    return segment.slice(0, -1).padEnd(len - (len % 4) + 4, ' ');
  });

const parsePatchLines = (patch) => {
  if (typeof patch !== 'string' || !patch.length) {
    return [];
  }
  const rawLines = patch.split('\n');
  const rows = [];
  let oldNum = 0;
  let newNum = 0;

  for (const raw of rawLines) {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (match) {
      oldNum = Number(match[1]);
      newNum = Number(match[2]);
      rows.push({ kind: '@', oldNum: null, newNum: null, text: raw });
      continue;
    }
    if (raw.startsWith('\\ No newline')) {
      rows.push({ kind: 'meta', oldNum: null, newNum: null, text: raw });
      continue;
    }
    const prefix = raw[0];
    if (prefix === '+') {
      rows.push({ kind: '+', oldNum: null, newNum: newNum++, text: untab(raw.slice(1)) });
    } else if (prefix === '-') {
      rows.push({ kind: '-', oldNum: oldNum++, newNum: null, text: untab(raw.slice(1)) });
    } else if (prefix === ' ') {
      rows.push({ kind: ' ', oldNum: oldNum++, newNum: newNum++, text: untab(raw.slice(1)) });
    } else if (raw.length > 0) {
      rows.push({ kind: 'meta', oldNum: null, newNum: null, text: untab(raw) });
    }
  }

  return rows;
};

const formatSourceLabel = (source, branch) => {
  if (!source || typeof source !== 'object') {
    return branch || 'Working tree';
  }
  if (source.type === 'pull-request') {
    const num = source.number != null ? `#${source.number}` : '';
    const prefix = source.provider === 'gitlab' ? 'MR !' : 'PR ';
    if (source.number != null) {
      return source.provider === 'gitlab' ? `MR !${source.number}` : `PR #${source.number}`;
    }
    return source.title || `${prefix}${num}`.trim() || 'Pull Request';
  }
  if (source.type === 'commit') {
    const shortSha = typeof source.sha === 'string' ? source.sha.slice(0, 7) : source.ref || 'commit';
    return `Commit ${shortSha}`;
  }
  if (source.type === 'branch-working-tree') {
    return branch ? `${source.ref}…${branch}` : `vs ${source.ref}`;
  }
  if (source.type === 'range') {
    const sep = source.symmetric ? '…' : '..';
    return `${source.base}${sep}${source.head}`;
  }
  return branch ? `${branch} (local)` : 'Working tree';
};

const runHerdrApp = (args) => {
  const candidates = [
    process.env.HERDR_APP_BIN,
    join(homedir(), '.local', 'bin', 'herdr-app'),
    '/Applications/Herdr.app/Contents/MacOS/Herdr',
    'herdr-app',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin !== 'herdr-app' && !existsSync(bin)) {
      continue;
    }
    const result = spawnSync(bin, args, { encoding: 'utf8', timeout: 15000 });
    if (!result.error) {
      return result;
    }
  }
  return { error: new Error('herdr-app binary not found'), status: 1, stdout: '', stderr: '' };
};

const detectHerdrContext = (explicitPane, explicitTerminal) => {
  const terminalId = explicitTerminal || process.env.HC_TERMINAL_ID || null;
  let paneId = explicitPane || null;
  let spaceId = null;
  let tabId = null;

  if (!paneId && terminalId) {
    const lsResult = runHerdrApp(['ls']);
    if (lsResult.status === 0 && lsResult.stdout) {
      try {
        const data = JSON.parse(lsResult.stdout);
        for (const space of data.spaces || []) {
          for (const tab of space.tabs || []) {
            for (const term of tab.terminals || []) {
              if (term.terminal === terminalId && term.pane) {
                paneId = term.pane;
                spaceId = space.id;
                tabId = tab.id;
                break;
              }
            }
            if (paneId) break;
          }
          if (paneId) break;
        }
      } catch {
        // Ignore parse failures and fall back to status.
      }
    }
  }

  if (!paneId || !spaceId) {
    const statusResult = runHerdrApp(['status']);
    if (statusResult.status === 0 && statusResult.stdout) {
      try {
        const status = JSON.parse(statusResult.stdout);
        paneId = paneId || status.focused_pane || null;
        spaceId = spaceId || status.space || null;
        tabId = tabId || status.tab || null;
      } catch {
        // Ignore parse failures.
      }
    }
  }

  return { paneId, spaceId, tabId, terminalId };
};

const pruneOldSnapshots = () => {
  try {
    const entries = readdirSync(dataDir)
      .filter((name) => name.startsWith('walkthrough-') && name.endsWith('.json'))
      .map((name) => {
        const fullPath = join(dataDir, name);
        return { name, fullPath, mtimeMs: statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of entries.slice(maxSavedSnapshots)) {
      try {
        unlinkSync(stale.fullPath);
      } catch {
        // Best-effort cleanup.
      }
      const rawCompanion = stale.fullPath.replace(/\.json$/, '.raw.json');
      if (existsSync(rawCompanion)) {
        try {
          unlinkSync(rawCompanion);
        } catch {
          // Best-effort cleanup.
        }
      }
    }
  } catch {
    // Ignore cleanup errors.
  }
};

const buildResolvedHunksMap = (files, buildAnchorDisplay, getSectionWalkthroughHunks) => {
  const hunksById = {};
  for (const file of files || []) {
    for (const section of file.sections || []) {
      const sectionHunks = getSectionWalkthroughHunks(file, section);
      for (const hunk of sectionHunks) {
        hunksById[hunk.id] = {
          id: hunk.id,
          path: hunk.path,
          oldPath: hunk.oldPath || null,
          status: hunk.status || file.status || 'modified',
          kind: hunk.kind || 'patch',
          sectionKind: hunk.sectionKind || section.kind || 'unstaged',
          summary: hunk.summary || null,
          header: hunk.header || null,
          added: hunk.added || 0,
          deleted: hunk.deleted || 0,
          anchor: buildAnchorDisplay(hunk.path, [hunk]),
          lines: hunk.kind === 'patch' ? parsePatchLines(hunk.patch || '') : [],
        };
      }
    }
  }
  return hunksById;
};

const parseCliArgs = (argv) => {
  const forwarded = [];
  let walkthroughFile = '';
  let place = '';
  let setPlace = '';
  let themeName = '';
  let setTheme = '';
  let listThemes = false;
  let tabName = '';
  let pane = '';
  let terminal = '';
  let agentKind = '';
  let opencodeSession = '';
  let claudeSession = '';
  let codexSession = '';
  let piSession = '';
  let snapshotOnly = false;
  let showGuide = false;
  let showHelp = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      showHelp = true;
      continue;
    }
    if (arg === '--themes') {
      listThemes = true;
      continue;
    }
    if (arg === '--guide' || arg === '--walkthrough-guide') {
      showGuide = true;
      continue;
    }
    if (arg === '--snapshot-only' || arg === '--dry-run') {
      snapshotOnly = true;
      continue;
    }
    if (arg === '--file') {
      walkthroughFile = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--file=')) {
      walkthroughFile = arg.slice('--file='.length);
      continue;
    }
    if (arg === '--place') {
      place = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--place=')) {
      place = arg.slice('--place='.length);
      continue;
    }
    if (arg === '--set-place') {
      setPlace = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--set-place=')) {
      setPlace = arg.slice('--set-place='.length);
      continue;
    }
    if (arg === '--theme') {
      themeName = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--theme=')) {
      themeName = arg.slice('--theme='.length);
      continue;
    }
    if (arg === '--set-theme') {
      setTheme = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--set-theme=')) {
      setTheme = arg.slice('--set-theme='.length);
      continue;
    }
    if (arg === '--name') {
      tabName = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--name=')) {
      tabName = arg.slice('--name='.length);
      continue;
    }
    if (arg === '--pane') {
      pane = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--pane=')) {
      pane = arg.slice('--pane='.length);
      continue;
    }
    if (arg === '--terminal') {
      terminal = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--terminal=')) {
      terminal = arg.slice('--terminal='.length);
      continue;
    }
    if (arg === '--agent') {
      agentKind = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--agent=')) {
      agentKind = arg.slice('--agent='.length);
      continue;
    }
    if (arg === '--opencode-session') {
      opencodeSession = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--opencode-session=')) {
      opencodeSession = arg.slice('--opencode-session='.length);
      continue;
    }
    if (arg === '--claude-session') {
      claudeSession = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--claude-session=')) {
      claudeSession = arg.slice('--claude-session='.length);
      continue;
    }
    if (arg === '--codex-session') {
      codexSession = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--codex-session=')) {
      codexSession = arg.slice('--codex-session='.length);
      continue;
    }
    if (arg === '--pi-session') {
      piSession = argv[++i] || '';
      continue;
    }
    if (arg.startsWith('--pi-session=')) {
      piSession = arg.slice('--pi-session='.length);
      continue;
    }
    forwarded.push(arg);
  }

  return {
    agentKind,
    claudeSession,
    codexSession,
    forwarded,
    listThemes,
    opencodeSession,
    pane,
    piSession,
    place,
    setPlace,
    setTheme,
    showGuide,
    showHelp,
    snapshotOnly,
    tabName,
    terminal,
    themeName,
    walkthroughFile,
  };
};

const main = async () => {
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.showHelp) {
    printHelp();
    process.exit(0);
  }

  if (opts.listThemes) {
    const cfg = readModConfig();
    const herdrThemesDir = join(herdrAppHome, 'themes');
    let customHerdrThemes = [];
    try {
      customHerdrThemes = readdirSync(herdrThemesDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''));
    } catch {
      // Ignore if missing.
    }
    process.stdout.write(`Current theme: ${cfg.theme}\n`);
    process.stdout.write(`Built-in Codiff presets: ${builtInThemes.join(', ')}\n`);
    process.stdout.write(
      `Herdr presets also supported: graphite, ink, moss, paper${customHerdrThemes.length ? `, ${customHerdrThemes.join(', ')}` : ''}\n`,
    );
    process.stdout.write(`Config file (supports custom "colors" overrides): ${configPath}\n`);
    process.exit(0);
  }

  if (opts.setTheme) {
    const cfg = readModConfig();
    cfg.theme = opts.setTheme.trim();
    writeModConfig(cfg);
    process.stdout.write(`Default codiff-herdr theme set to "${cfg.theme}" (${configPath}).\n`);
    process.exit(0);
  }

  if (opts.setPlace) {
    if (!validPlaces.has(opts.setPlace)) {
      process.stderr.write(`codiff-herdr: invalid --set-place "${opts.setPlace}". Use right, down, or tab.\n`);
      process.exit(1);
    }
    const cfg = readModConfig();
    cfg.defaultPlace = opts.setPlace;
    writeModConfig(cfg);
    process.stdout.write(`Default codiff-herdr placement set to "${opts.setPlace}" (${configPath}).\n`);
    process.exit(0);
  }

  if (opts.showGuide) {
    const res = spawnSync('codiff', ['--walkthrough-guide'], { stdio: 'inherit' });
    process.exit(res.status ?? 0);
  }

  if (!existsSync(codiffAppRoot)) {
    process.stderr.write(
      `codiff-herdr: Codiff.app not found at ${codiffAppRoot}. Set CODIFF_APP_ROOT if installed elsewhere.\n`,
    );
    process.exit(1);
  }

  const modConfig = readModConfig();
  const place = (opts.place || process.env.CODIFF_HERDR_PLACE || modConfig.defaultPlace || 'right').toLowerCase();
  if (!validPlaces.has(place)) {
    process.stderr.write(`codiff-herdr: invalid placement "${place}". Use right, down, or tab.\n`);
    process.exit(1);
  }

  const { getReviewSource, parseArguments, resolvePullRequestTargetUrl } = await import(
    pathToFileURL(join(codiffAppRoot, 'bin', 'arguments.js')).href
  );
  const { readConfig, writeConfig } = require(join(codiffAppRoot, 'electron', 'config.cjs'));
  const { readRepositoryState, readWalkthroughRepositoryState } = require(
    join(codiffAppRoot, 'electron', 'git-state.cjs'),
  );
  const {
    assertWalkthroughHunkIdsResolve,
    normalizeNarrativeWalkthrough,
    readNarrativeWalkthrough,
  } = require(join(codiffAppRoot, 'electron', 'narrative-walkthrough.cjs'));
  const { buildAnchorDisplay, getSectionWalkthroughHunks } = require(
    join(codiffAppRoot, 'core', 'lib', 'narrative-walkthrough-diff.cjs'),
  );
  const { getAgent } = require(join(codiffAppRoot, 'electron', 'agent.cjs'));

  const parsed = parseArguments(opts.forwarded);
  let pullRequestUrl = parsed.pullRequestUrl;
  if (!pullRequestUrl && (parsed.pullRequestBranch || parsed.pullRequestNumber != null)) {
    pullRequestUrl = resolvePullRequestTargetUrl({
      branch: parsed.pullRequestBranch,
      number: parsed.pullRequestNumber,
      provider: parsed.pullRequestProvider,
      repositoryPath: parsed.requestedPath,
      url: pullRequestUrl,
    });
  }

  const source = getReviewSource({
    branchRef: parsed.branchRef,
    commitRef: parsed.commitRef,
    pullRequestProvider: parsed.pullRequestProvider,
    pullRequestUrl,
    range: parsed.range,
  });

  const repositoryPath = parsed.requestedPath || process.cwd();
  const codiffConfig = readConfig();
  const opencodeSessionId = opts.opencodeSession || process.env.OPENCODE_SESSION_ID || null;
  const claudeSessionId = opts.claudeSession || process.env.CLAUDE_CODE_SESSION_ID || null;
  const codexSessionId = opts.codexSession || process.env.CODEX_THREAD_ID || null;
  const piSessionId = opts.piSession || process.env.PI_SESSION_ID || null;

  const detectAgentKind = () => {
    const explicit = (opts.agentKind || '').trim().toLowerCase();
    if (validAgents.has(explicit)) return explicit;
    if (opencodeSessionId || process.env.OPENCODE || process.env.AI_AGENT === 'opencode') return 'opencode';
    if (claudeSessionId || process.env.CLAUDECODE || process.env.AI_AGENT === 'claude') return 'claude';
    if (codexSessionId || process.env.CODEX_SANDBOX || process.env.AI_AGENT === 'codex') return 'codex';
    if (piSessionId || process.env.AI_AGENT === 'pi') return 'pi';
    const configured = codiffConfig?.settings?.agentBackend;
    return validAgents.has(configured) ? configured : 'opencode';
  };

  const agentKind = detectAgentKind();
  const activeSessionId =
    agentKind === 'opencode'
      ? opencodeSessionId
      : agentKind === 'claude'
        ? claudeSessionId
        : agentKind === 'codex'
          ? codexSessionId
          : piSessionId;

  let state;
  let walkthrough;
  let rawWalkthroughObject = null;

  if (opts.walkthroughFile) {
    const resolvedFile = resolve(opts.walkthroughFile);
    if (!existsSync(resolvedFile)) {
      process.stderr.write(`codiff-herdr: walkthrough file not found: ${resolvedFile}\n`);
      process.exit(1);
    }
    try {
      rawWalkthroughObject = JSON.parse(readFileSync(resolvedFile, 'utf8'));
    } catch (error) {
      process.stderr.write(
        `codiff-herdr: could not parse walkthrough JSON: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exit(1);
    }

    state = await readRepositoryState(repositoryPath, source || { type: 'working-tree' }, {
      showWhitespace: codiffConfig.settings.showWhitespace,
    });
    assertWalkthroughHunkIdsResolve(rawWalkthroughObject, state.files);
    walkthrough = normalizeNarrativeWalkthrough(rawWalkthroughObject, state.files, {
      agent: agentKind,
      branch: state.branch,
      generatedAt: state.generatedAt,
      root: state.root,
      source: state.source,
    });
  } else {
    state = await readWalkthroughRepositoryState(repositoryPath, source, {
      showWhitespace: codiffConfig.settings.showWhitespace,
    });
    const agent = getAgent(agentKind);
    const sessionContext = activeSessionId
      ? await agent.readSessionContext(activeSessionId).catch(() => null)
      : null;
    const generated = await readNarrativeWalkthrough(
      state,
      agent,
      {
        fallbackModel: agent.fallbackModel,
        model: codiffConfig.settings[agent.modelSettingKey],
        onModelFallback: async (fallbackModel) => {
          codiffConfig.settings[agent.modelSettingKey] = fallbackModel;
          writeConfig(codiffConfig);
        },
      },
      sessionContext,
      codiffConfig.settings.walkthroughPrompt,
    );
    if (!generated || generated.status !== 'ready' || !generated.walkthrough) {
      const reason = generated?.message || generated?.reason || 'Codiff could not generate a walkthrough.';
      process.stderr.write(`codiff-herdr: ${reason}\n`);
      process.exit(1);
    }
    walkthrough = generated.walkthrough;
  }

  const herdrCtx = detectHerdrContext(opts.pane, opts.terminal);

  mkdirSync(dataDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = randomBytes(3).toString('hex');
  const snapshotPath = join(dataDir, `walkthrough-${stamp}-${suffix}.json`);
  const rawCopyPath = join(dataDir, `walkthrough-${stamp}-${suffix}.raw.json`);

  if (opts.walkthroughFile) {
    copyFileSync(resolve(opts.walkthroughFile), rawCopyPath);
  } else {
    // Reconstruct an input-compatible v4 narrative document so Codiff.app and --share can open it too.
    const minimalRaw = {
      version: 4,
      kind: 'narrative',
      title: walkthrough.title,
      focus: walkthrough.focus,
      chapters: (walkthrough.chapters || []).map((ch) => ({
        id: ch.id,
        title: ch.title,
        icon: ch.icon || 'path',
        blurb: ch.blurb || '',
        stops: (ch.stops || []).map((st) => ({
          id: st.id,
          title: st.title,
          summary: st.summary || '',
          prose: st.prose || '',
          hunkIds: st.hunkIds || [],
          ...(st.changeType ? { changeType: st.changeType } : {}),
          ...(st.commitNote ? { commitNote: st.commitNote } : {}),
          ...(Array.isArray(st.notes) && st.notes.length ? { notes: st.notes } : {}),
        })),
      })),
      ...(Array.isArray(walkthrough.support) && walkthrough.support.length
        ? {
            support: walkthrough.support.map((item) => ({
              id: item.id,
              title: item.title || item.hunks?.[0]?.path || item.id,
              hunkIds: item.hunkIds || [],
              ...(item.note ? { note: item.note } : {}),
            })),
          }
        : {}),
      ...(walkthrough.commit ? { commit: walkthrough.commit } : {}),
    };
    writeFileSync(rawCopyPath, `${JSON.stringify(minimalRaw, null, 2)}\n`, 'utf8');
  }

  const hunksById = buildResolvedHunksMap(
    state.files,
    buildAnchorDisplay,
    getSectionWalkthroughHunks,
  );

  // Build clean CLI target args (excluding repository path, which is stored in repoRoot) for Open in Codiff.app / Share.
  const cliTargetArgs = [];
  if (state.source?.type === 'pull-request') {
    if (state.source.url) {
      cliTargetArgs.push(state.source.url);
    } else if (state.source.number != null) {
      cliTargetArgs.push(state.source.provider === 'gitlab' ? 'mr' : 'pr', String(state.source.number));
    }
  } else if (state.source?.type === 'commit' && (state.source.sha || state.source.ref)) {
    cliTargetArgs.push('--commit', state.source.sha || state.source.ref);
  } else if (state.source?.type === 'branch-working-tree' && state.source.ref) {
    cliTargetArgs.push('--branch', state.source.ref);
  } else if (state.source?.type === 'range' && state.source.base && state.source.head) {
    cliTargetArgs.push(`${state.source.base}${state.source.symmetric ? '...' : '..'}${state.source.head}`);
  }

  const sourceLabel = formatSourceLabel(state.source, state.branch);
  const totalAdded = Object.values(hunksById).reduce((sum, h) => sum + (h.added || 0), 0);
  const totalDeleted = Object.values(hunksById).reduce((sum, h) => sum + (h.deleted || 0), 0);

  const snapshot = {
    version: 1,
    createdAt: new Date().toISOString(),
    repoRoot: state.root || resolve(repositoryPath),
    branch: state.branch || null,
    source: state.source || { type: 'working-tree' },
    sourceLabel,
    prMeta: state.pullRequestMetadata || state.commitMetadata || null,
    cliTargetArgs,
    rawWalkthroughPath: rawCopyPath,
    stats: {
      files: (state.files || []).length,
      hunks: Object.keys(hunksById).length,
      added: totalAdded,
      deleted: totalDeleted,
    },
    agent: {
      kind: agentKind,
      terminalId: herdrCtx.terminalId,
      paneId: herdrCtx.paneId,
      sessionId: activeSessionId,
    },
    opencode: {
      terminalId: herdrCtx.terminalId,
      paneId: herdrCtx.paneId,
      sessionId: opencodeSessionId,
    },
    walkthrough,
    hunksById,
  };

  writeFileSync(snapshotPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
  pruneOldSnapshots();

  if (opts.snapshotOnly) {
    process.stdout.write(`${JSON.stringify({ snapshot: snapshotPath, place, sourceLabel })}\n`);
    process.exit(0);
  }

  let commandName;
  let commandArgs;
  const modProps = {
    snapshot: snapshotPath,
    ...(opts.themeName ? { theme: opts.themeName.trim() } : {}),
  };
  if (place === 'tab') {
    commandName = 'tab.new';
    const rawName = opts.tabName || `Codiff: ${sourceLabel}`;
    commandArgs = {
      name: rawName.length > 36 ? `${rawName.slice(0, 35)}…` : rawName,
      mod: 'codiff',
      props: modProps,
      ...(herdrCtx.spaceId ? { space: herdrCtx.spaceId } : {}),
    };
  } else {
    commandName = 'pane.split';
    commandArgs = {
      direction: place,
      mod: 'codiff',
      props: modProps,
      ...(herdrCtx.paneId ? { pane: herdrCtx.paneId } : {}),
    };
  }

  const launch = runHerdrApp(['do', commandName, JSON.stringify(commandArgs)]);
  if (launch.error || launch.status !== 0) {
    const detail = (launch.stderr || launch.stdout || launch.error?.message || '').trim();
    process.stderr.write(`codiff-herdr: failed to open Herdr ${place} pane: ${detail}\n`);
    process.stderr.write(`Snapshot saved at: ${snapshotPath}\n`);
    process.exit(1);
  }

  let herdrResult = null;
  try {
    herdrResult = JSON.parse(launch.stdout);
  } catch {
    herdrResult = launch.stdout.trim();
  }

  process.stdout.write(
    `${JSON.stringify({ ok: true, place, snapshot: snapshotPath, sourceLabel, title: walkthrough.title, herdr: herdrResult })}\n`,
  );
};

main().catch((error) => {
  process.stderr.write(`codiff-herdr: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
