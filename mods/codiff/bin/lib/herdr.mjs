import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import process from 'node:process';

export const MAX_SAVED_SNAPSHOTS = 40;
// Herdr's `readTextFile` caps files at 1 MiB (1,048,576 bytes).
// Keep each written JSON file well below that ceiling so every load stays native.
export const MAX_SNAPSHOT_FILE_BYTES = 700_000;

export const runHerdrApp = (args) => {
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

export const detectHerdrContext = (explicitPane, explicitTerminal) => {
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

const isSnapshotManifestName = (name) =>
  name.startsWith('walkthrough-') &&
  name.endsWith('.json') &&
  !name.endsWith('.raw.json') &&
  !/\.hunks-\d+\.json$/.test(name);

export const writeSnapshotFiles = (
  snapshotPath,
  snapshot,
  maxChunkBytes = MAX_SNAPSHOT_FILE_BYTES,
) => {
  const fullJson = `${JSON.stringify(snapshot)}\n`;
  if (Buffer.byteLength(fullJson, 'utf8') <= maxChunkBytes) {
    writeFileSync(snapshotPath, fullJson, 'utf8');
    return { snapshotPath, chunkFiles: [] };
  }

  const basePrefix = snapshotPath.replace(/\.json$/, '');
  const chunkFiles = [];
  let currentChunk = { hunks: {}, lineAppends: [] };
  let currentBytes = 32;

  const flushChunk = () => {
    if (
      Object.keys(currentChunk.hunks).length === 0 &&
      currentChunk.lineAppends.length === 0
    ) {
      return;
    }
    const chunkPath = `${basePrefix}.hunks-${chunkFiles.length}.json`;
    writeFileSync(chunkPath, `${JSON.stringify(currentChunk)}\n`, 'utf8');
    chunkFiles.push(chunkPath);
    currentChunk = { hunks: {}, lineAppends: [] };
    currentBytes = 32;
  };

  for (const [id, hunk] of Object.entries(snapshot.hunksById || {})) {
    const entryBytes = Buffer.byteLength(JSON.stringify(id) + ':' + JSON.stringify(hunk) + ',', 'utf8');

    if (entryBytes <= maxChunkBytes - 64) {
      if (currentBytes + entryBytes > maxChunkBytes) {
        flushChunk();
      }
      currentChunk.hunks[id] = hunk;
      currentBytes += entryBytes;
      continue;
    }

    // Single hunk exceeds the per-file ceiling: split its `lines` across chunk files.
    flushChunk();
    const { lines = [], ...hunkMeta } = hunk;
    const baseEntryBytes = Buffer.byteLength(
      JSON.stringify(id) + ':' + JSON.stringify({ ...hunkMeta, lines: [] }) + ',',
      'utf8',
    );
    const firstLines = [];
    let batchBytes = baseEntryBytes + 32;
    let cursor = 0;

    while (cursor < lines.length) {
      const lineBytes = Buffer.byteLength(JSON.stringify(lines[cursor]) + ',', 'utf8');
      if (firstLines.length > 0 && batchBytes + lineBytes > maxChunkBytes) break;
      firstLines.push(lines[cursor]);
      batchBytes += lineBytes;
      cursor += 1;
    }

    currentChunk.hunks[id] = { ...hunkMeta, lines: firstLines };
    currentBytes = batchBytes;
    flushChunk();

    while (cursor < lines.length) {
      const slice = [];
      let sliceBytes = Buffer.byteLength(JSON.stringify(id), 'utf8') + 64;
      while (cursor < lines.length) {
        const lineBytes = Buffer.byteLength(JSON.stringify(lines[cursor]) + ',', 'utf8');
        if (slice.length > 0 && sliceBytes + lineBytes > maxChunkBytes) break;
        slice.push(lines[cursor]);
        sliceBytes += lineBytes;
        cursor += 1;
      }
      currentChunk.lineAppends.push({ id, lines: slice });
      currentBytes = sliceBytes;
      flushChunk();
    }
  }

  flushChunk();

  const manifest = {
    ...snapshot,
    hunksById: {},
    hunkChunkFiles: chunkFiles,
  };
  writeFileSync(snapshotPath, `${JSON.stringify(manifest)}\n`, 'utf8');
  return { snapshotPath, chunkFiles };
};

export const pruneOldSnapshots = (dataDir, maxCount = MAX_SAVED_SNAPSHOTS) => {
  try {
    const allNames = readdirSync(dataDir);
    const entries = allNames
      .filter(isSnapshotManifestName)
      .map((name) => {
        const fullPath = join(dataDir, name);
        return { name, fullPath, mtimeMs: statSync(fullPath).mtimeMs };
      })
      .toSorted((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of entries.slice(maxCount)) {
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
      const stem = basename(stale.name, '.json');
      const hunkPrefix = `${stem}.hunks-`;
      for (const candidate of allNames) {
        if (candidate.startsWith(hunkPrefix) && candidate.endsWith('.json')) {
          try {
            unlinkSync(join(dirname(stale.fullPath), candidate));
          } catch {
            // Best-effort cleanup.
          }
        }
      }
    }
  } catch {
    // Ignore cleanup errors.
  }
};

export const openSnapshotInHerdr = ({
  place,
  snapshotPath,
  themeName,
  tabName,
  sourceLabel,
  herdrCtx,
}) => {
  const modProps = {
    snapshot: snapshotPath,
    ...(themeName ? { theme: themeName.trim() } : {}),
  };

  let commandName;
  let commandArgs;
  if (place === 'tab') {
    commandName = 'tab.new';
    const rawName = tabName || `Codiff: ${sourceLabel}`;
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
    throw new Error(`failed to open Herdr ${place} pane: ${detail}`);
  }

  try {
    return JSON.parse(launch.stdout);
  } catch {
    return launch.stdout.trim();
  }
};
