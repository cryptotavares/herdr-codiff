import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TOKEN_COLOR_KEY,
  detectLanguage,
  getHunkRowTokens,
  tokenizeLine,
} from '../mods/codiff/lib/syntax.js';

describe('detectLanguage', () => {
  it('maps common extensions and special filenames to language families', () => {
    assert.equal(detectLanguage('src/auth.ts'), 'js');
    assert.equal(detectLanguage('components/App.tsx'), 'js');
    assert.equal(detectLanguage('package.json'), 'json');
    assert.equal(detectLanguage('scripts/deploy.py'), 'python');
    assert.equal(detectLanguage('src/lib.rs'), 'rust');
    assert.equal(detectLanguage('cmd/main.go'), 'go');
    assert.equal(detectLanguage('styles/theme.scss'), 'css');
    assert.equal(detectLanguage('index.html'), 'markup');
    assert.equal(detectLanguage('.github/workflows/ci.yml'), 'yaml');
    assert.equal(detectLanguage('migrations/001.sql'), 'sql');
    assert.equal(detectLanguage('contracts/Vault.sol'), 'clike');
    assert.equal(detectLanguage('README.md'), 'markdown');
    assert.equal(detectLanguage('Dockerfile'), 'shell');
    assert.equal(detectLanguage('LICENSE'), 'plain');
  });
});

describe('tokenizeLine', () => {
  it('highlights TypeScript keywords, types, functions, strings, numbers, and comments', () => {
    const { tokens } = tokenizeLine(
      'export function verifyToken(token: string, nowMs = 60_000): VerifyResult { // check',
      'js',
    );
    const byText = (txt) => tokens.find((t) => t.text === txt)?.type;
    assert.equal(byText('export'), 'keyword');
    assert.equal(byText('function'), 'keyword');
    assert.equal(byText('verifyToken'), 'function');
    assert.equal(byText('string'), 'type');
    assert.equal(byText('60_000'), 'number');
    assert.equal(byText('VerifyResult'), 'type');
    assert.equal(tokens.at(-1).type, 'comment');
    assert.equal(tokens.map((t) => t.text).join(''), 'export function verifyToken(token: string, nowMs = 60_000): VerifyResult { // check');
  });

  it('highlights JSON keys separately from string values', () => {
    const { tokens } = tokenizeLine('  "theme": "tokyo-night",', 'json');
    assert.equal(tokens.find((t) => t.text === '"theme"')?.type, 'property');
    assert.equal(tokens.find((t) => t.text === '"tokyo-night"')?.type, 'string');
  });

  it('highlights JSX tags, YAML keys, SQL keywords, and Python decorators', () => {
    const jsx = tokenizeLine('return <Button onClick={fn}>Go</Button>;', 'js').tokens;
    assert.equal(jsx.find((t) => t.text === 'Button')?.type, 'tag');

    const yaml = tokenizeLine('  node-version: 22 # lts', 'yaml').tokens;
    assert.equal(yaml.find((t) => t.text === 'node-version')?.type, 'property');
    assert.equal(yaml.find((t) => t.text === '22')?.type, 'number');
    assert.equal(yaml.at(-1).type, 'comment');

    const sql = tokenizeLine('SELECT id FROM users WHERE active = true;', 'sql').tokens;
    assert.equal(sql.find((t) => t.text === 'SELECT')?.type, 'keyword');
    assert.equal(sql.find((t) => t.text === 'FROM')?.type, 'keyword');

    const py = tokenizeLine('@dataclass', 'python').tokens;
    assert.deepEqual(py, [{ type: 'decorator', text: '@dataclass' }]);
  });

  it('tracks multi-line block comments across lines and resets on hunk headers', () => {
    const hunk = {
      path: 'src/demo.ts',
      lines: [
        { kind: '@', text: '@@ -1,3 +1,3 @@' },
        { kind: ' ', text: '/* start comment' },
        { kind: '+', text: 'still inside comment */ const x = 1;' },
        { kind: '@', text: '@@ -20,1 +20,1 @@' },
        { kind: '+', text: 'const y = 2;' },
      ],
    };

    const rows = getHunkRowTokens(hunk);
    assert.equal(rows[0], null);
    assert.deepEqual(rows[1], [{ type: 'comment', text: '/* start comment' }]);
    assert.equal(rows[2][0].type, 'comment');
    assert.equal(rows[2].find((t) => t.text === 'const')?.type, 'keyword');
    assert.equal(rows[4].find((t) => t.text === 'const')?.type, 'keyword');
    // Cached WeakMap hit returns identical array reference.
    assert.equal(getHunkRowTokens(hunk), rows);
  });

  it('maps every syntax token type to a theme palette key', () => {
    for (const type of [
      'keyword',
      'string',
      'comment',
      'number',
      'function',
      'type',
      'property',
      'tag',
      'decorator',
      'operator',
      'punctuation',
    ]) {
      assert.ok(TOKEN_COLOR_KEY[type]);
    }
  });
});
