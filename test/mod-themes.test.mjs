import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CODIFF_THEMES,
  THEME_PRESET_ORDER,
  resolvePalette,
} from '../mods/codiff/lib/themes.js';

describe('resolvePalette', () => {
  const baseHerdrTheme = {
    background: '#111111',
    surface: '#191919',
    raised: '#222222',
    foreground: '#eeeeee',
    muted: '#999999',
    ansi1: '#ff5555',
    ansi2: '#55ff55',
  };

  it('resolves built-in presets and applies valid hex overrides only', () => {
    const palette = resolvePalette(
      'github-dark',
      { accent: '#ff00aa', addBg: 'not-a-hex' },
      baseHerdrTheme,
    );
    assert.equal(palette.background, CODIFF_THEMES['github-dark'].background);
    assert.equal(palette.accent, '#ff00aa');
    assert.equal(palette.addBg, CODIFF_THEMES['github-dark'].addBg);
  });

  it('derives diff and syntax colors from base Herdr theme when set to "herdr"', () => {
    const palette = resolvePalette('herdr', {}, baseHerdrTheme);
    assert.equal(palette.background, '#111111');
    assert.equal(palette.addText, '#55ff55');
    assert.equal(palette.addBg, '#55ff552a');
    assert.equal(palette.delText, '#ff5555');
    assert.equal(palette.delBg, '#ff55552a');
    assert.equal(palette.synString, '#55ff55');
    assert.equal(palette.synTag, '#ff5555');
  });

  it('resolves named Herdr themes and falls back to tokyo-night for unknown names', () => {
    const named = resolvePalette('custom-moss', {}, baseHerdrTheme, [
      { name: 'custom-moss', colors: { background: '#102010', ansi2: '#88dd88' } },
    ]);
    assert.equal(named.background, '#102010');
    assert.equal(named.addText, '#88dd88');

    const fallback = resolvePalette('does-not-exist', {}, baseHerdrTheme, []);
    assert.equal(fallback.background, CODIFF_THEMES['tokyo-night'].background);
  });

  it('includes every built-in theme plus herdr in preset cycling order', () => {
    for (const key of Object.keys(CODIFF_THEMES)) {
      assert.ok(THEME_PRESET_ORDER.includes(key));
    }
    assert.ok(THEME_PRESET_ORDER.includes('herdr'));
  });
});
