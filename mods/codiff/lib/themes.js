export const THEME_PRESET_ORDER = [
  'tokyo-night',
  'github-dark',
  'catppuccin',
  'github-light',
  'herdr',
];

export const CODIFF_THEMES = {
  'tokyo-night': {
    background: '#161822',
    surface: '#1d2030',
    chrome: '#1a1d2b',
    raised: '#252a3f',
    hover: '#2e344e',
    selected: '#343d61',
    border: '#323854',
    foreground: '#e6ecff',
    prose: '#cdd6f4',
    muted: '#a6b2d4',
    dim: '#7c88ad',
    accent: '#7aa2f7',
    solid: '#7aa2f7',
    solid_foreground: '#11131c',
    addText: '#73e09b',
    addBg: '#1c382c',
    delText: '#ff7a93',
    delBg: '#3d202c',
    hunkBg: '#222742',
    hunkText: '#8fa6e0',
    ansi1: '#f7768e',
    ansi2: '#73e09b',
    ansi3: '#e0af68',
    ansi4: '#7aa2f7',
    ansi5: '#bb9af7',
    ansi6: '#7dcfff',
    blocked: '#e0af68',
    working: '#7aa2f7',
    done: '#73e09b',
    idle: '#7c88ad',
  },
  'github-dark': {
    background: '#0d1117',
    surface: '#161b22',
    chrome: '#131820',
    raised: '#21262d',
    hover: '#2b313a',
    selected: '#1f3a5f',
    border: '#30363d',
    foreground: '#f0f6fc',
    prose: '#d0d7de',
    muted: '#9da7b3',
    dim: '#7d8590',
    accent: '#58a6ff',
    solid: '#2f81f7',
    solid_foreground: '#ffffff',
    addText: '#56d364',
    addBg: '#193826',
    delText: '#ff7b72',
    delBg: '#3d1e23',
    hunkBg: '#1c2b41',
    hunkText: '#79c0ff',
    ansi1: '#ff7b72',
    ansi2: '#56d364',
    ansi3: '#e3b341',
    ansi4: '#58a6ff',
    ansi5: '#d2a8ff',
    ansi6: '#76e3ea',
    blocked: '#e3b341',
    working: '#58a6ff',
    done: '#56d364',
    idle: '#7d8590',
  },
  catppuccin: {
    background: '#1e1e2e',
    surface: '#242437',
    chrome: '#181825',
    raised: '#313244',
    hover: '#3b3d52',
    selected: '#45475a',
    border: '#45475a',
    foreground: '#cdd6f4',
    prose: '#bac2de',
    muted: '#a6adc8',
    dim: '#7f849c',
    accent: '#89b4fa',
    solid: '#89b4fa',
    solid_foreground: '#11111b',
    addText: '#a6e3a1',
    addBg: '#243b30',
    delText: '#f38ba8',
    delBg: '#3e2431',
    hunkBg: '#2a2d47',
    hunkText: '#89b4fa',
    ansi1: '#f38ba8',
    ansi2: '#a6e3a1',
    ansi3: '#f9e2af',
    ansi4: '#89b4fa',
    ansi5: '#cba6f7',
    ansi6: '#94e2d5',
    blocked: '#f9e2af',
    working: '#89b4fa',
    done: '#a6e3a1',
    idle: '#7f849c',
  },
  'github-light': {
    background: '#ffffff',
    surface: '#f6f8fa',
    chrome: '#f0f3f6',
    raised: '#e6ebf1',
    hover: '#dce3eb',
    selected: '#ddf4ff',
    border: '#d0d7de',
    foreground: '#1f2328',
    prose: '#24292f',
    muted: '#57606a',
    dim: '#6e7781',
    accent: '#0969da',
    solid: '#0969da',
    solid_foreground: '#ffffff',
    addText: '#1a7f37',
    addBg: '#dafbe1',
    delText: '#cf222e',
    delBg: '#ffebe9',
    hunkBg: '#ddf4ff',
    hunkText: '#0969da',
    ansi1: '#cf222e',
    ansi2: '#1a7f37',
    ansi3: '#9a6700',
    ansi4: '#0969da',
    ansi5: '#8250df',
    ansi6: '#1b7c83',
    blocked: '#9a6700',
    working: '#0969da',
    done: '#1a7f37',
    idle: '#6e7781',
  },
};

export function resolvePalette(themeName, colorOverrides, baseTheme = {}, allHerdrThemes = []) {
  const name = (themeName || 'tokyo-night').trim();
  let palette;

  if (name === 'herdr') {
    palette = {
      ...baseTheme,
      prose: baseTheme.foreground,
      addText: baseTheme.ansi2,
      addBg: baseTheme.ansi2 ? `${baseTheme.ansi2}2a` : undefined,
      delText: baseTheme.ansi1,
      delBg: baseTheme.ansi1 ? `${baseTheme.ansi1}2a` : undefined,
      hunkBg: baseTheme.raised,
      hunkText: baseTheme.muted,
    };
  } else if (CODIFF_THEMES[name]) {
    palette = { ...baseTheme, ...CODIFF_THEMES[name] };
  } else {
    const herdrTheme = (allHerdrThemes || []).find((item) => item.name === name);
    if (herdrTheme?.colors) {
      const c = herdrTheme.colors;
      const green = c.ansi2 || baseTheme.ansi2;
      const red = c.ansi1 || baseTheme.ansi1;
      palette = {
        ...baseTheme,
        ...c,
        prose: c.foreground || baseTheme.foreground,
        addText: green,
        addBg: green ? `${green}2a` : undefined,
        delText: red,
        delBg: red ? `${red}2a` : undefined,
        hunkBg: c.raised || baseTheme.raised,
        hunkText: c.muted || baseTheme.muted,
      };
    } else {
      palette = { ...baseTheme, ...CODIFF_THEMES['tokyo-night'] };
    }
  }

  if (colorOverrides && typeof colorOverrides === 'object') {
    for (const [key, value] of Object.entries(colorOverrides)) {
      if (typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value)) {
        palette[key] = value;
      }
    }
  }

  return palette;
}
