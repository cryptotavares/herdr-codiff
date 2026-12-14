// Lightweight Prism-inspired syntax tokenizer for GPUI diff rows.
// Pure ESM, zero runtime dependencies, coalesces adjacent spans for fast rendering.

const EXT_TO_LANG = {
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'js',
  ts: 'js',
  tsx: 'js',
  mts: 'js',
  cts: 'js',
  json: 'json',
  jsonc: 'json',
  py: 'python',
  pyi: 'python',
  rs: 'rust',
  go: 'go',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  fish: 'shell',
  css: 'css',
  scss: 'css',
  sass: 'css',
  less: 'css',
  html: 'markup',
  htm: 'markup',
  xml: 'markup',
  svg: 'markup',
  vue: 'markup',
  svelte: 'markup',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'yaml',
  sql: 'sql',
  c: 'clike',
  h: 'clike',
  cc: 'clike',
  cpp: 'clike',
  hpp: 'clike',
  java: 'clike',
  kt: 'clike',
  kts: 'clike',
  swift: 'clike',
  cs: 'clike',
  sol: 'clike',
  php: 'clike',
  rb: 'python',
  md: 'markdown',
  mdx: 'markdown',
};

const KEYWORDS = {
  js: new Set([
    'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
    'declare', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally',
    'for', 'from', 'function', 'get', 'if', 'implements', 'import', 'in', 'instanceof', 'interface',
    'keyof', 'let', 'namespace', 'new', 'null', 'of', 'override', 'package', 'private', 'protected',
    'public', 'readonly', 'return', 'satisfies', 'set', 'static', 'super', 'switch', 'this',
    'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif',
    'else', 'end', 'except', 'False', 'false', 'finally', 'for', 'from', 'global', 'if', 'import',
    'in', 'is', 'lambda', 'match', 'module', 'nil', 'None', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'require', 'return', 'self', 'True', 'true', 'try', 'while', 'with', 'yield',
  ]),
  rust: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum', 'extern',
    'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub',
    'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe',
    'use', 'where', 'while',
  ]),
  go: new Set([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough',
    'false', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'iota', 'map', 'nil',
    'package', 'range', 'return', 'select', 'struct', 'switch', 'true', 'type', 'var',
  ]),
  shell: new Set([
    'case', 'do', 'done', 'elif', 'else', 'esac', 'export', 'fi', 'for', 'function', 'if', 'in',
    'local', 'readonly', 'return', 'set', 'then', 'unset', 'until', 'while', 'true', 'false',
  ]),
  sql: new Set([
    'ADD', 'ALL', 'ALTER', 'AND', 'AS', 'ASC', 'BETWEEN', 'BY', 'CASE', 'CREATE', 'DELETE', 'DESC',
    'DISTINCT', 'DROP', 'ELSE', 'END', 'EXISTS', 'FALSE', 'FROM', 'GROUP', 'HAVING', 'IF', 'IN',
    'INDEX', 'INNER', 'INSERT', 'INTO', 'IS', 'JOIN', 'LEFT', 'LIMIT', 'NOT', 'NULL', 'OFFSET',
    'ON', 'OR', 'ORDER', 'OUTER', 'PRIMARY', 'RIGHT', 'SELECT', 'SET', 'TABLE', 'THEN', 'TRUE',
    'UNION', 'UPDATE', 'VALUES', 'VIEW', 'WHEN', 'WHERE', 'WITH',
  ]),
  clike: new Set([
    'abstract', 'async', 'await', 'bool', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'contract', 'default', 'do', 'else', 'enum', 'event', 'export', 'extends', 'external', 'false',
    'final', 'finally', 'for', 'func', 'function', 'if', 'implements', 'import', 'in', 'inline',
    'interface', 'internal', 'let', 'mapping', 'memory', 'modifier', 'namespace', 'new', 'nil',
    'null', 'override', 'package', 'payable', 'pragma', 'private', 'protected', 'public', 'pure',
    'return', 'returns', 'static', 'storage', 'struct', 'super', 'switch', 'template', 'this',
    'throw', 'true', 'try', 'typedef', 'typename', 'using', 'val', 'var', 'view', 'virtual',
    'void', 'while',
  ]),
  json: new Set(['true', 'false', 'null']),
  yaml: new Set(['true', 'false', 'null', 'yes', 'no']),
};

const BUILTIN_TYPES = new Set([
  'any', 'bigint', 'boolean', 'byte', 'char', 'double', 'error', 'f32', 'f64', 'float', 'i8',
  'i16', 'i32', 'i64', 'i128', 'int', 'int8', 'int16', 'int32', 'int64', 'isize', 'never',
  'number', 'object', 'rune', 'short', 'str', 'string', 'symbol', 'u8', 'u16', 'u32', 'u64',
  'u128', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'uint256', 'unknown', 'usize', 'address',
  'bytes', 'bytes32',
]);

export const TOKEN_COLOR_KEY = {
  keyword: 'synKeyword',
  string: 'synString',
  comment: 'synComment',
  number: 'synNumber',
  function: 'synFunction',
  type: 'synType',
  property: 'synProperty',
  tag: 'synTag',
  decorator: 'synDecorator',
  operator: 'synOperator',
  punctuation: 'synPunctuation',
};

export function detectLanguage(filePath) {
  const clean = String(filePath || '').trim();
  if (!clean) return 'plain';
  const base = clean.split('/').pop() || '';
  const lowerBase = base.toLowerCase();
  if (lowerBase === 'dockerfile' || lowerBase.startsWith('dockerfile.')) return 'shell';
  if (lowerBase === 'makefile' || lowerBase === 'gnumakefile') return 'shell';
  const dot = lowerBase.lastIndexOf('.');
  if (dot <= 0) return 'plain';
  return EXT_TO_LANG[lowerBase.slice(dot + 1)] || 'plain';
}

function pushToken(tokens, type, text) {
  if (!text) return;
  const prev = tokens.at(-1);
  if (prev && prev.type === type) {
    prev.text += text;
  } else {
    tokens.push({ type, text });
  }
}

function readQuoted(line, start, quote) {
  let i = start + 1;
  while (i < line.length) {
    if (line[i] === '\\' && quote !== '`') {
      i += 2;
      continue;
    }
    if (line[i] === '\\' && quote === '`') {
      i += 2;
      continue;
    }
    if (line[i] === quote) return i + 1;
    i += 1;
  }
  return line.length;
}

function tokenizeMarkdown(line) {
  const tokens = [];
  if (/^\s*#{1,6}\s/.test(line)) {
    return [{ type: 'keyword', text: line }];
  }
  if (/^\s*```/.test(line)) {
    return [{ type: 'comment', text: line }];
  }
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      const end = line.indexOf('`', i + 1);
      if (end !== -1) {
        pushToken(tokens, 'string', line.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    const linkMatch = /^\[[^\]]+\]\([^)]+\)/.exec(line.slice(i));
    if (linkMatch) {
      pushToken(tokens, 'function', linkMatch[0]);
      i += linkMatch[0].length;
      continue;
    }
    const boldMatch = /^\*\*[^*]+\*\*/.exec(line.slice(i));
    if (boldMatch) {
      pushToken(tokens, 'type', boldMatch[0]);
      i += boldMatch[0].length;
      continue;
    }
    pushToken(tokens, 'plain', line[i]);
    i += 1;
  }
  return tokens;
}

function tokenizeYaml(line) {
  const tokens = [];
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    return [{ type: 'comment', text: line }];
  }
  if (/^\s*\[[^\]]+\]\s*$/.test(line)) {
    return [{ type: 'type', text: line }];
  }
  const keyMatch = /^(\s*(?:-\s+)?)([A-Za-z0-9_.-]+)(\s*[:=])(.*)$/.exec(line);
  if (keyMatch) {
    pushToken(tokens, 'plain', keyMatch[1]);
    pushToken(tokens, 'property', keyMatch[2]);
    pushToken(tokens, 'punctuation', keyMatch[3]);
    const rest = keyMatch[4];
    const restTokens = tokenizeCodeLine(rest, 'yaml', { inBlockComment: false }).tokens;
    for (const tok of restTokens) pushToken(tokens, tok.type, tok.text);
    return tokens;
  }
  return tokenizeCodeLine(line, 'yaml', { inBlockComment: false }).tokens;
}

function tokenizeCodeLine(line, lang, state) {
  const tokens = [];
  let inBlockComment = Boolean(state?.inBlockComment);
  const supportsCBlock =
    lang === 'js' || lang === 'rust' || lang === 'go' || lang === 'clike' || lang === 'css' || lang === 'json';
  const supportsSlashComment =
    lang === 'js' || lang === 'rust' || lang === 'go' || lang === 'clike' || lang === 'json';
  const supportsHashComment = lang === 'python' || lang === 'shell' || lang === 'yaml';
  const supportsDashComment = lang === 'sql';
  const keywordSet = KEYWORDS[lang] || KEYWORDS.js;

  let i = 0;
  while (i < line.length) {
    if (inBlockComment) {
      const end = line.indexOf('*/', i);
      if (end === -1) {
        pushToken(tokens, 'comment', line.slice(i));
        return { tokens, state: { inBlockComment: true } };
      }
      pushToken(tokens, 'comment', line.slice(i, end + 2));
      i = end + 2;
      inBlockComment = false;
      continue;
    }

    const ch = line[i];
    const next = line[i + 1];

    // Whitespace
    if (ch === ' ' || ch === '\t') {
      let j = i + 1;
      while (j < line.length && (line[j] === ' ' || line[j] === '\t')) j += 1;
      pushToken(tokens, 'plain', line.slice(i, j));
      i = j;
      continue;
    }

    // Comments
    if (supportsCBlock && ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) {
        pushToken(tokens, 'comment', line.slice(i));
        return { tokens, state: { inBlockComment: true } };
      }
      pushToken(tokens, 'comment', line.slice(i, end + 2));
      i = end + 2;
      continue;
    }
    if (supportsSlashComment && ch === '/' && next === '/') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (supportsHashComment && ch === '#') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (supportsDashComment && ch === '-' && next === '-') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (lang === 'markup' && line.startsWith('<!--', i)) {
      const end = line.indexOf('-->', i + 4);
      if (end === -1) {
        pushToken(tokens, 'comment', line.slice(i));
        break;
      }
      pushToken(tokens, 'comment', line.slice(i, end + 3));
      i = end + 3;
      continue;
    }

    // Strings (and JSON property keys)
    if (ch === '"' || ch === "'" || (ch === '`' && (lang === 'js' || lang === 'go' || lang === 'shell'))) {
      const end = readQuoted(line, i, ch);
      const raw = line.slice(i, end);
      if (lang === 'json' && ch === '"' && /^\s*:/.test(line.slice(end))) {
        pushToken(tokens, 'property', raw);
      } else {
        pushToken(tokens, 'string', raw);
      }
      i = end;
      continue;
    }

    // CSS hex colors
    if (lang === 'css' && ch === '#') {
      const hex = /^#[0-9a-fA-F]{3,8}\b/.exec(line.slice(i));
      if (hex) {
        pushToken(tokens, 'number', hex[0]);
        i += hex[0].length;
        continue;
      }
    }

    // Decorators / Rust macros / Shell vars
    if (ch === '@' && (lang === 'js' || lang === 'python' || lang === 'clike' || lang === 'css')) {
      const dec = /^@[A-Za-z_][A-Za-z0-9_-]*/.exec(line.slice(i));
      if (dec) {
        pushToken(tokens, 'decorator', dec[0]);
        i += dec[0].length;
        continue;
      }
    }
    if (lang === 'shell' && ch === '$') {
      const envVar = /^\$(?:\{[^}]+\}|[A-Za-z_][A-Za-z0-9_]*|[0-9@#?*!$-])/.exec(line.slice(i));
      if (envVar) {
        pushToken(tokens, 'property', envVar[0]);
        i += envVar[0].length;
        continue;
      }
    }

    // Markup / JSX tags
    if ((lang === 'markup' || lang === 'js') && ch === '<') {
      const tag = /^<\/?[A-Za-z][A-Za-z0-9._-]*/.exec(line.slice(i));
      if (tag) {
        const tagName = tag[0].replace(/^<\/?/, '');
        const isJsxLike = lang === 'markup' || /^[A-Z]/.test(tagName) || /[\s/>]/.test(line[i + tag[0].length] || '');
        if (isJsxLike) {
          pushToken(tokens, 'punctuation', tag[0].startsWith('</') ? '</' : '<');
          pushToken(tokens, 'tag', tagName);
          i += tag[0].length;
          continue;
        }
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(line[i - 1]))) {
      const num = /^(?:0[xXbBoO][0-9a-fA-F_]+|[0-9][0-9_]*(?:\.[0-9_]+)?(?:[eE][+-]?[0-9_]+)?n?)/.exec(
        line.slice(i),
      );
      if (num) {
        pushToken(tokens, 'number', num[0]);
        i += num[0].length;
        continue;
      }
    }

    // Identifiers, keywords, types, functions, properties
    if (/[A-Za-z_$]/.test(ch)) {
      const ident = /^[A-Za-z_$][A-Za-z0-9_$-]*/.exec(line.slice(i));
      const word = ident ? ident[0] : ch;
      const actualWord = lang === 'css' ? word : word.replace(/-.*$/, '');
      const end = i + actualWord.length;
      const lookup = lang === 'sql' ? actualWord.toUpperCase() : actualWord;
      const after = line.slice(end);

      if (lang === 'css' && /^\s*:/.test(after)) {
        pushToken(tokens, 'property', actualWord);
      } else if (keywordSet.has(lookup)) {
        pushToken(tokens, 'keyword', actualWord);
      } else if (BUILTIN_TYPES.has(actualWord)) {
        pushToken(tokens, 'type', actualWord);
      } else if (/^\s*\(/.test(after) || (lang === 'rust' && after.startsWith('!('))) {
        pushToken(tokens, 'function', actualWord);
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(actualWord) && /[a-z]/.test(actualWord)) {
        pushToken(tokens, 'type', actualWord);
      } else if (i > 0 && line[i - 1] === '.') {
        pushToken(tokens, 'property', actualWord);
      } else if (lang === 'markup' && /^\s*=/.test(after)) {
        pushToken(tokens, 'property', actualWord);
      } else {
        pushToken(tokens, 'plain', actualWord);
      }
      i = end;
      continue;
    }

    // Operators & punctuation
    if ('=+-*/%<>!&|^~?:'.includes(ch)) {
      let j = i + 1;
      while (j < line.length && '=+-*/%<>!&|^~?:'.includes(line[j]) && j - i < 3) j += 1;
      pushToken(tokens, 'operator', line.slice(i, j));
      i = j;
      continue;
    }
    if ('{}[](),;.'.includes(ch)) {
      pushToken(tokens, 'punctuation', ch);
      i += 1;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return { tokens, state: { inBlockComment } };
}

export function tokenizeLine(text, lang, state = { inBlockComment: false }) {
  const line = String(text || '');
  if (!line || lang === 'plain') {
    return { tokens: line ? [{ type: 'plain', text: line }] : [], state };
  }
  if (lang === 'markdown') {
    return { tokens: tokenizeMarkdown(line), state: { inBlockComment: false } };
  }
  if (lang === 'yaml') {
    return { tokens: tokenizeYaml(line), state: { inBlockComment: false } };
  }
  return tokenizeCodeLine(line, lang, state);
}

const hunkTokenCache = new WeakMap();

export function getHunkRowTokens(hunk) {
  if (!hunk || !Array.isArray(hunk.lines)) return [];
  const cached = hunkTokenCache.get(hunk);
  if (cached) return cached;

  const lang = detectLanguage(hunk.path);
  let state = { inBlockComment: false };
  const rows = hunk.lines.map((row) => {
    if (row.kind === '@') {
      state = { inBlockComment: false };
      return null;
    }
    if (row.kind === 'meta') {
      return null;
    }
    const res = tokenizeLine(row.text || '', lang, state);
    // Deleted lines shouldn't carry an unclosed block comment onto added lines.
    if (row.kind !== '-') {
      state = res.state;
    }
    return res.tokens;
  });

  hunkTokenCache.set(hunk, rows);
  return rows;
}
