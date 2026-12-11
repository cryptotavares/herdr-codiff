import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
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
import { pruneOldSnapshots } from '../mods/codiff/bin/lib/herdr.mjs';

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

describe('pruneOldSnapshots', () => {
  it('retains the N newest snapshots and removes older ones with their raw companions', () => {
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
        writeFileSync(snap, '{}', 'utf8');
        writeFileSync(raw, '{}', 'utf8');
        const ts = new Date(1_700_000_000_000 + idx * 10_000);
        utimesSync(snap, ts, ts);
        utimesSync(raw, ts, ts);
      });
      writeFileSync(join(dir, 'unrelated.json'), '{}', 'utf8');

      pruneOldSnapshots(dir, 2);

      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-04-ddd.json')), true);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-03-ccc.json')), true);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-02-bbb.raw.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-01-aaa.json')), false);
      assert.equal(existsSync(join(dir, 'walkthrough-2026-01-01-aaa.raw.json')), false);
      assert.equal(existsSync(join(dir, 'unrelated.json')), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
