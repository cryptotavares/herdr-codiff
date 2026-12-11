import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUILT_IN_THEMES,
  VALID_AGENTS,
  VALID_PLACES,
  formatHelpText,
  parseCliArgs,
} from '../mods/codiff/bin/lib/args.mjs';

describe('parseCliArgs', () => {
  it('parses separated and equals-style value flags while forwarding target args', () => {
    const parsed = parseCliArgs([
      '--file',
      '/tmp/wt.json',
      '--place=tab',
      '--theme',
      'github-dark',
      '--name=PR #42',
      '--pane',
      'p123',
      '--terminal=t456',
      '--agent',
      'claude',
      '--claude-session=cs-1',
      'pr',
      '42',
      '/repo/path',
    ]);

    assert.equal(parsed.walkthroughFile, '/tmp/wt.json');
    assert.equal(parsed.place, 'tab');
    assert.equal(parsed.themeName, 'github-dark');
    assert.equal(parsed.tabName, 'PR #42');
    assert.equal(parsed.pane, 'p123');
    assert.equal(parsed.terminal, 't456');
    assert.equal(parsed.agentKind, 'claude');
    assert.equal(parsed.claudeSession, 'cs-1');
    assert.deepEqual(parsed.forwarded, ['pr', '42', '/repo/path']);
  });

  it('parses boolean flags and aliases', () => {
    assert.equal(parseCliArgs(['-h']).showHelp, true);
    assert.equal(parseCliArgs(['--help']).showHelp, true);
    assert.equal(parseCliArgs(['--themes']).listThemes, true);
    assert.equal(parseCliArgs(['--guide']).showGuide, true);
    assert.equal(parseCliArgs(['--walkthrough-guide']).showGuide, true);
    assert.equal(parseCliArgs(['--snapshot-only']).snapshotOnly, true);
    assert.equal(parseCliArgs(['--dry-run']).snapshotOnly, true);
  });

  it('parses config mutation flags', () => {
    const placeRes = parseCliArgs(['--set-place', 'down']);
    assert.equal(placeRes.setPlace, 'down');

    const themeRes = parseCliArgs(['--set-theme=catppuccin']);
    assert.equal(themeRes.setTheme, 'catppuccin');
  });

  it('exposes expected constants and help text', () => {
    assert.deepEqual([...VALID_PLACES], ['right', 'down', 'tab']);
    assert.deepEqual([...VALID_AGENTS], ['opencode', 'claude', 'codex', 'pi']);
    assert.ok(BUILT_IN_THEMES.includes('tokyo-night'));
    assert.match(formatHelpText(), /codiff-herdr/);
    assert.match(formatHelpText(), /--set-theme/);
  });
});
