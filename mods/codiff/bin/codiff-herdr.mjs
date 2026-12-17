#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILT_IN_THEMES, VALID_PLACES, formatHelpText, parseCliArgs } from './lib/args.mjs';
import {
  detectAgentKind,
  readModConfig,
  resolveCodiffAppRoot,
  writeModConfig,
} from './lib/config.mjs';
import {
  detectHerdrContext,
  openSnapshotInHerdr,
  pruneOldSnapshots,
  writeSnapshotFiles,
} from './lib/herdr.mjs';
import {
  buildCliTargetArgs,
  buildMinimalWalkthrough,
  buildResolvedHunksMap,
  formatSourceLabel,
  stripEmbeddedWalkthroughHunks,
} from './lib/patch.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const modDir = resolve(scriptDir, '..');
const configPath = join(modDir, 'config.json');
const herdrAppHome = process.env.HERDR_APP_HOME || join(homedir(), '.config', 'herdr-app');
const dataDir = join(herdrAppHome, 'data', 'codiff');
const codiffAppRoot = resolveCodiffAppRoot();

const require = createRequire(import.meta.url);

const handleConfigCommands = (opts) => {
  if (opts.showHelp) {
    process.stdout.write(formatHelpText());
    return true;
  }

  if (opts.listThemes) {
    const cfg = readModConfig(configPath);
    const herdrThemesDir = join(herdrAppHome, 'themes');
    let customHerdrThemes = [];
    try {
      customHerdrThemes = readdirSync(herdrThemesDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''));
    } catch {
      // Ignore if missing.
    }
    const extra = customHerdrThemes.length ? `, ${customHerdrThemes.join(', ')}` : '';
    process.stdout.write(`Current theme: ${cfg.theme}\n`);
    process.stdout.write(`Built-in Codiff presets: ${BUILT_IN_THEMES.join(', ')}\n`);
    process.stdout.write(`Herdr presets also supported: graphite, ink, moss, paper${extra}\n`);
    process.stdout.write(`Config file (supports custom "colors" overrides): ${configPath}\n`);
    return true;
  }

  if (opts.setTheme) {
    const cfg = readModConfig(configPath);
    cfg.theme = opts.setTheme.trim();
    writeModConfig(configPath, cfg);
    process.stdout.write(`Default codiff-herdr theme set to "${cfg.theme}" (${configPath}).\n`);
    return true;
  }

  if (opts.setPlace) {
    if (!VALID_PLACES.has(opts.setPlace)) {
      process.stderr.write(
        `codiff-herdr: invalid --set-place "${opts.setPlace}". Use right, down, or tab.\n`,
      );
      process.exit(1);
    }
    const cfg = readModConfig(configPath);
    cfg.defaultPlace = opts.setPlace;
    writeModConfig(configPath, cfg);
    process.stdout.write(
      `Default codiff-herdr placement set to "${opts.setPlace}" (${configPath}).\n`,
    );
    return true;
  }

  if (opts.showGuide) {
    const res = spawnSync('codiff', ['--walkthrough-guide'], { stdio: 'inherit' });
    process.exit(res.status ?? 0);
  }

  return false;
};

const loadCodiffModules = async () => {
  if (!existsSync(codiffAppRoot)) {
    throw new Error(
      `Codiff.app not found at ${codiffAppRoot}. Install Codiff or set CODIFF_APP_ROOT.`,
    );
  }
  const argumentsMod = await import(pathToFileURL(join(codiffAppRoot, 'bin', 'arguments.js')).href);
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

  return {
    assertWalkthroughHunkIdsResolve,
    buildAnchorDisplay,
    getAgent,
    getReviewSource: argumentsMod.getReviewSource,
    getSectionWalkthroughHunks,
    normalizeNarrativeWalkthrough,
    parseArguments: argumentsMod.parseArguments,
    readConfig,
    readNarrativeWalkthrough,
    readRepositoryState,
    readWalkthroughRepositoryState,
    resolvePullRequestTargetUrl: argumentsMod.resolvePullRequestTargetUrl,
    writeConfig,
  };
};

const resolveWalkthrough = async (opts, codiff, source, repositoryPath, codiffConfig, agentKind, activeSessionId) => {
  if (opts.walkthroughFile) {
    const resolvedFile = resolve(opts.walkthroughFile);
    if (!existsSync(resolvedFile)) {
      throw new Error(`walkthrough file not found: ${resolvedFile}`);
    }
    let rawWalkthroughObject;
    try {
      rawWalkthroughObject = JSON.parse(readFileSync(resolvedFile, 'utf8'));
    } catch (error) {
      throw new Error(
        `could not parse walkthrough JSON: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }

    const state = await codiff.readRepositoryState(
      repositoryPath,
      source || { type: 'working-tree' },
      { showWhitespace: codiffConfig.settings.showWhitespace },
    );
    codiff.assertWalkthroughHunkIdsResolve(rawWalkthroughObject, state.files);
    const walkthrough = codiff.normalizeNarrativeWalkthrough(rawWalkthroughObject, state.files, {
      agent: agentKind,
      branch: state.branch,
      generatedAt: state.generatedAt,
      root: state.root,
      source: state.source,
    });
    return { state, walkthrough };
  }

  const state = await codiff.readWalkthroughRepositoryState(repositoryPath, source, {
    showWhitespace: codiffConfig.settings.showWhitespace,
  });
  const agent = codiff.getAgent(agentKind);
  const sessionContext = activeSessionId
    ? await agent.readSessionContext(activeSessionId).catch(() => null)
    : null;
  const generated = await codiff.readNarrativeWalkthrough(
    state,
    agent,
    {
      fallbackModel: agent.fallbackModel,
      model: codiffConfig.settings[agent.modelSettingKey],
      onModelFallback: async (fallbackModel) => {
        codiffConfig.settings[agent.modelSettingKey] = fallbackModel;
        codiff.writeConfig(codiffConfig);
      },
    },
    sessionContext,
    codiffConfig.settings.walkthroughPrompt,
  );
  if (!generated || generated.status !== 'ready' || !generated.walkthrough) {
    throw new Error(
      generated?.message || generated?.reason || 'Codiff could not generate a walkthrough.',
    );
  }
  return { state, walkthrough: generated.walkthrough };
};

const main = async () => {
  const opts = parseCliArgs(process.argv.slice(2));
  if (handleConfigCommands(opts)) {
    process.exit(0);
  }

  const modConfig = readModConfig(configPath);
  const place = (
    opts.place ||
    process.env.CODIFF_HERDR_PLACE ||
    modConfig.defaultPlace ||
    'right'
  ).toLowerCase();
  if (!VALID_PLACES.has(place)) {
    throw new Error(`invalid placement "${place}". Use right, down, or tab.`);
  }

  const codiff = await loadCodiffModules();
  const parsed = codiff.parseArguments(opts.forwarded);
  let pullRequestUrl = parsed.pullRequestUrl;
  if (!pullRequestUrl && (parsed.pullRequestBranch || parsed.pullRequestNumber != null)) {
    pullRequestUrl = codiff.resolvePullRequestTargetUrl({
      branch: parsed.pullRequestBranch,
      number: parsed.pullRequestNumber,
      provider: parsed.pullRequestProvider,
      repositoryPath: parsed.requestedPath,
      url: pullRequestUrl,
    });
  }

  const source = codiff.getReviewSource({
    branchRef: parsed.branchRef,
    commitRef: parsed.commitRef,
    pullRequestProvider: parsed.pullRequestProvider,
    pullRequestUrl,
    range: parsed.range,
  });

  const repositoryPath = parsed.requestedPath || process.cwd();
  const codiffConfig = codiff.readConfig();
  const sessions = {
    opencode: opts.opencodeSession || process.env.OPENCODE_SESSION_ID || null,
    claude: opts.claudeSession || process.env.CLAUDE_CODE_SESSION_ID || null,
    codex: opts.codexSession || process.env.CODEX_THREAD_ID || null,
    pi: opts.piSession || process.env.PI_SESSION_ID || null,
  };
  const agentKind = detectAgentKind({
    explicitKind: opts.agentKind,
    sessions,
    configuredBackend: codiffConfig?.settings?.agentBackend,
  });
  const activeSessionId = sessions[agentKind] || null;

  const { state, walkthrough } = await resolveWalkthrough(
    opts,
    codiff,
    source,
    repositoryPath,
    codiffConfig,
    agentKind,
    activeSessionId,
  );

  const herdrCtx = detectHerdrContext(opts.pane, opts.terminal);
  mkdirSync(dataDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = randomBytes(3).toString('hex');
  const snapshotPath = join(dataDir, `walkthrough-${stamp}-${suffix}.json`);
  const rawCopyPath = join(dataDir, `walkthrough-${stamp}-${suffix}.raw.json`);

  if (opts.walkthroughFile) {
    copyFileSync(resolve(opts.walkthroughFile), rawCopyPath);
  } else {
    writeFileSync(rawCopyPath, `${JSON.stringify(buildMinimalWalkthrough(walkthrough), null, 2)}\n`, 'utf8');
  }

  const hunksById = buildResolvedHunksMap(
    state.files,
    codiff.buildAnchorDisplay,
    codiff.getSectionWalkthroughHunks,
  );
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
    cliTargetArgs: buildCliTargetArgs(state.source),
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
      sessionId: sessions.opencode,
    },
    walkthrough: stripEmbeddedWalkthroughHunks(walkthrough),
    hunksById,
  };

  writeSnapshotFiles(snapshotPath, snapshot);
  pruneOldSnapshots(dataDir);

  if (opts.snapshotOnly) {
    process.stdout.write(`${JSON.stringify({ snapshot: snapshotPath, place, sourceLabel })}\n`);
    process.exit(0);
  }

  const herdrResult = openSnapshotInHerdr({
    place,
    snapshotPath,
    themeName: opts.themeName,
    tabName: opts.tabName,
    sourceLabel,
    herdrCtx,
  });

  process.stdout.write(
    `${JSON.stringify({ ok: true, place, snapshot: snapshotPath, sourceLabel, title: walkthrough.title, herdr: herdrResult })}\n`,
  );
};

main().catch((error) => {
  process.stderr.write(`codiff-herdr: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
