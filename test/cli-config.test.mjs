import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  detectAgentKind,
  readModConfig,
  resolveCodiffAppRoot,
  writeModConfig,
} from '../mods/codiff/bin/lib/config.mjs';
import { pruneOldSnapshots, writeSnapshotFiles } from '../mods/codiff/bin/lib/herdr.mjs';
import { mergeHunkChunks } from '../mods/codiff/lib/model.js';

describe('readModConfig & writeModConfig', () => {
  it('returns defaults when file is missing or malformed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-cfg-'));
    try {
      const missing = join(dir, 'missing.json');
      assert.deepEqual(readModConfig(missing), {
        defaultPlace: 'right',
        theme: 'tokyo-night',
        colors: {},
      });

      const invalid = join(dir, 'invalid.json');
      writeFileSync(invalid, '{not-json', 'utf8');
      assert.deepEqual(readModConfig(invalid), {
        defaultPlace: 'right',
        theme: 'tokyo-night',
        colors: {},
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists and sanitizes valid config values', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-cfg-'));
    try {
      const cfgPath = join(dir, 'nested', 'config.json');
      writeModConfig(cfgPath, {
        defaultPlace: 'tab',
        theme: 'github-dark',
        colors: { accent: '#58a6ff' },
      });
      assert.deepEqual(readModConfig(cfgPath), {
        defaultPlace: 'tab',
        theme: 'github-dark',
        colors: { accent: '#58a6ff' },
      });

      writeModConfig(cfgPath, { defaultPlace: 'invalid', theme: '   ', colors: null });
      assert.deepEqual(readModConfig(cfgPath), {
        defaultPlace: 'right',
        theme: 'tokyo-night',
        colors: {},
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('detectAgentKind', () => {
  it('prefers explicit kind, then session/env signals, then configured backend', () => {
    assert.equal(
      detectAgentKind({ explicitKind: 'claude', sessions: { opencode: 'oc-1' }, env: {} }),
      'claude',
    );
    assert.equal(
      detectAgentKind({ explicitKind: '', sessions: { opencode: 'oc-1' }, env: {} }),
      'opencode',
    );
    assert.equal(
      detectAgentKind({ explicitKind: '', sessions: {}, env: { CLAUDECODE: '1' } }),
      'claude',
    );
    assert.equal(
      detectAgentKind({ explicitKind: '', sessions: {}, env: { CODEX_SANDBOX: '1' } }),
      'codex',
    );
    assert.equal(
      detectAgentKind({ explicitKind: '', sessions: {}, env: {}, configuredBackend: 'pi' }),
      'pi',
    );
    assert.equal(
      detectAgentKind({ explicitKind: '', sessions: {}, env: {}, configuredBackend: 'unknown' }),
      'opencode',
    );
  });
});

describe('resolveCodiffAppRoot', () => {
  it('resolves CODIFF_APP_ROOT when electron/git-state.cjs exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-root-'));
    try {
      mkdirSync(join(dir, 'electron'), { recursive: true });
      writeFileSync(join(dir, 'electron', 'git-state.cjs'), '', 'utf8');
      const resolved = resolveCodiffAppRoot({ CODIFF_APP_ROOT: dir, PATH: '' });
      assert.equal(resolved, dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('discovers app root by following a symlinked codiff binary on PATH', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-path-'));
    try {
      const appRoot = join(dir, 'Codiff.app', 'Contents', 'Resources', 'app');
      const binDir = join(dir, 'bin');
      mkdirSync(join(appRoot, 'bin'), { recursive: true });
      mkdirSync(join(appRoot, 'electron'), { recursive: true });
      mkdirSync(binDir, { recursive: true });

      const realBin = join(appRoot, 'bin', 'codiff');
      writeFileSync(realBin, '#!/bin/sh\n', 'utf8');
      chmodSync(realBin, 0o755);
      writeFileSync(join(appRoot, 'electron', 'git-state.cjs'), '', 'utf8');
      symlinkSync(realBin, join(binDir, 'codiff'));

      const resolved = resolveCodiffAppRoot({ PATH: binDir }, 'darwin');
      assert.ok(resolved.endsWith('Codiff.app/Contents/Resources/app'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('writeSnapshotFiles', () => {
  it('writes a single file when under maxChunkBytes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-snap-small-'));
    try {
      const snapPath = join(dir, 'walkthrough-2026-01-01-aaa.json');
      const snapshot = {
        version: 1,
        walkthrough: { title: 'Small' },
        hunksById: { h1: { id: 'h1', path: 'a.ts', lines: [{ kind: '+', text: 'x' }] } },
      };
      const res = writeSnapshotFiles(snapPath, snapshot, 10_000);
      assert.deepEqual(res.chunkFiles, []);
      const parsed = JSON.parse(readFileSync(snapPath, 'utf8'));
      assert.equal(parsed.hunksById.h1.path, 'a.ts');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('splits large snapshots and giant single hunks across chunks under maxChunkBytes and round-trips cleanly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-snap-big-'));
    try {
      const snapPath = join(dir, 'walkthrough-2026-01-01-big.json');
      const giantLines = Array.from({ length: 40 }, (_, i) => ({
        kind: '+',
        oldNum: null,
        newNum: i + 1,
        text: `const line_${i} = "${'x'.repeat(60)}";`,
      }));
      const snapshot = {
        version: 1,
        walkthrough: { title: 'Huge PR' },
        hunksById: {
          h1: { id: 'h1', path: 'a.ts', lines: giantLines.slice(0, 6) },
          h2: { id: 'h2', path: 'b.ts', lines: giantLines },
          h3: { id: 'h3', path: 'c.ts', lines: giantLines.slice(0, 4) },
        },
      };

      const maxBytes = 1200;
      const res = writeSnapshotFiles(snapPath, snapshot, maxBytes);
      assert.ok(res.chunkFiles.length >= 3);
      for (const file of [snapPath, ...res.chunkFiles]) {
        const raw = readFileSync(file, 'utf8');
        assert.ok(Buffer.byteLength(raw, 'utf8') <= maxBytes + 128, `file too big: ${file}`);
      }

      const manifest = JSON.parse(readFileSync(snapPath, 'utf8'));
      assert.deepEqual(manifest.hunksById, {});
      assert.deepEqual(manifest.hunkChunkFiles, res.chunkFiles);

      const chunks = manifest.hunkChunkFiles.map((f) => JSON.parse(readFileSync(f, 'utf8')));
      const reassembled = mergeHunkChunks(manifest.hunksById, chunks);
      assert.deepEqual(reassembled, snapshot.hunksById);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('pruneOldSnapshots', () => {
  it('retains the N newest snapshots and removes older ones with raw and hunk chunk companions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herdr-codiff-prune-'));
    try {
      const names = [
        'walkthrough-2026-01-01-aaa.json',
        'walkthrough-2026-01-02-bbb.json',
        'walkthrough-2026-01-03-ccc.json',
        'walkthrough-2026-01-04-ddd.json',
      ];
      names.forEach((name, idx) => {
        const snap = join(dir, name);
        const raw = snap.replace(/\.json$/, '.raw.json');
        const chunk0 = snap.replace(/\.json$/, '.hunks-0.json');
        const chunk1 = snap.replace(/\.json$/, '.hunks-1.json');
        writeFileSync(snap, '{}', 'utf8');
        writeFileSync(raw, '{}', 'utf8');
        writeFileSync(chunk0, '{}', 'utf8');
        writeFileSync(chunk1, '{}', 'utf8');
        const ts = new Date(1_700_000_000_000 + idx * 10_000);
        utimesSync(snap, ts, ts);
        utimesSync(raw, ts, ts);
        utimesSync(chunk0, ts, ts);
        utimesSync(chunk1, ts, ts);
      });
      writeFileSync(join(dir, 'unrelated.json'), '{}', 'utf8');

      pruneOldSnapshots(dir, 2);

      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-04-ddd.json')), true);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-04-ddd.hunks-0.json')), true);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-03-ccc.json')), true);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.raw.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.hunks-0.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.hunks-1.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-01-aaa.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-01-aaa.raw.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-01-aaa.hunks-0.json')), false);
      assert.equal(existsSync(join(dir, 'unrelated.json')), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
