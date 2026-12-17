import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCliTargetArgs,
  buildMinimalWalkthrough,
  buildResolvedHunksMap,
  formatSourceLabel,
  parsePatchLines,
  stripEmbeddedWalkthroughHunks,
  untab,
} from '../mods/codiff/bin/lib/patch.mjs';

describe('untab', () => {
  it('expands tabs to 4-column stops', () => {
    assert.equal(untab('\tfoo'), '    foo');
    assert.equal(untab('ab\tcd'), 'ab  cd');
    assert.equal(untab('abcd\tef'), 'abcd    ef');
  });
});

describe('parsePatchLines', () => {
  it('parses hunk headers, line numbers, additions, deletions, context, and no-newline markers', () => {
    const patch = [
      '@@ -10,3 +10,4 @@ export function demo() {',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 3;',
      '+\treturn a + b;',
      '\\ No newline at end of file',
    ].join('\n');

    const rows = parsePatchLines(patch);
    assert.equal(rows.length, 6);
    assert.deepEqual(rows[0], {
      kind: '@',
      oldNum: null,
      newNum: null,
      text: '@@ -10,3 +10,4 @@ export function demo() {',
    });
    assert.deepEqual(rows[1], { kind: ' ', oldNum: 10, newNum: 10, text: 'const a = 1;' });
    assert.deepEqual(rows[2], { kind: '-', oldNum: 11, newNum: null, text: 'const b = 2;' });
    assert.deepEqual(rows[3], { kind: '+', oldNum: null, newNum: 11, text: 'const b = 3;' });
    assert.deepEqual(rows[4], { kind: '+', oldNum: null, newNum: 12, text: '    return a + b;' });
    assert.deepEqual(rows[5], {
      kind: 'meta',
      oldNum: null,
      newNum: null,
      text: '\\ No newline at end of file',
    });
  });

  it('returns an empty array for empty or non-string patches', () => {
    assert.deepEqual(parsePatchLines(''), []);
    assert.deepEqual(parsePatchLines(null), []);
  });
});

describe('formatSourceLabel & buildCliTargetArgs', () => {
  it('formats GitHub PR, GitLab MR, commit, branch, range, and working tree labels', () => {
    assert.equal(
      formatSourceLabel({ type: 'pull-request', provider: 'github', number: 42 }, 'main'),
      'PR #42',
    );
    assert.equal(
      formatSourceLabel({ type: 'pull-request', provider: 'gitlab', number: 7 }, 'main'),
      'MR !7',
    );
    assert.equal(formatSourceLabel({ type: 'commit', sha: '1234567890abcdef' }, 'main'), 'Commit 1234567');
    assert.equal(formatSourceLabel({ type: 'branch-working-tree', ref: 'main' }, 'feat'), 'main…feat');
    assert.equal(
      formatSourceLabel({ type: 'range', base: 'main', head: 'HEAD', symmetric: true }, 'feat'),
      'main…HEAD',
    );
    assert.equal(formatSourceLabel({ type: 'working-tree' }, 'feat'), 'feat (local)');
    assert.equal(formatSourceLabel(null, null), 'Working tree');
  });

  it('builds CLI target args for Codiff handoff', () => {
    assert.deepEqual(
      buildCliTargetArgs({ type: 'pull-request', url: 'https://github.com/a/b/pull/9' }),
      ['https://github.com/a/b/pull/9'],
    );
    assert.deepEqual(
      buildCliTargetArgs({ type: 'pull-request', provider: 'gitlab', number: 12 }),
      ['mr', '12'],
    );
    assert.deepEqual(buildCliTargetArgs({ type: 'commit', sha: 'abc1234' }), ['--commit', 'abc1234']);
    assert.deepEqual(buildCliTargetArgs({ type: 'branch-working-tree', ref: 'main' }), [
      '--branch',
      'main',
    ]);
    assert.deepEqual(
      buildCliTargetArgs({ type: 'range', base: 'main', head: 'HEAD', symmetric: true }),
      ['main...HEAD'],
    );
  });
});

const sampleGetHunks = () => [
  {
    id: 'src/a.js:unstaged:h1',
    path: 'src/a.js',
    status: 'modified',
    kind: 'patch',
    added: 1,
    deleted: 0,
    patch: '@@ -1,1 +1,2 @@\n a\n+b',
  },
];

describe('buildResolvedHunksMap & buildMinimalWalkthrough', () => {
  it('indexes hunks by ID with parsed lines and anchors', () => {
    const files = [{ status: 'modified', sections: [{ kind: 'unstaged' }] }];
    const map = buildResolvedHunksMap(files, (p) => `${p}:1-2`, sampleGetHunks);
    assert.equal(map['src/a.js:unstaged:h1'].anchor, 'src/a.js:1-2');
    assert.equal(map['src/a.js:unstaged:h1'].lines.length, 3);
  });

  it('serializes a minimal v4 walkthrough object', () => {
    const wt = buildMinimalWalkthrough({
      title: 'Test',
      focus: 'Focus',
      chapters: [
        {
          id: 'c1',
          title: 'Core',
          stops: [
            {
              id: 's1',
              title: 'Stop 1',
              summary: 'Summary',
              prose: 'Prose',
              changeType: 'fix',
              hunkIds: ['a:unstaged:h1'],
            },
          ],
        },
      ],
      support: [{ id: 'sup1', title: 'Lockfile', hunkIds: ['yarn.lock:unstaged:h1'], note: 'Bump' }],
    });

    assert.equal(wt.version, 4);
    assert.equal(wt.kind, 'narrative');
    assert.equal(wt.chapters[0].stops[0].changeType, 'fix');
    assert.equal(wt.support[0].note, 'Bump');
  });

  it('strips redundant embedded hunks arrays from walkthrough stops and support', () => {
    const cleaned = stripEmbeddedWalkthroughHunks({
      title: 'Test',
      chapters: [
        {
          id: 'c1',
          stops: [{ id: 's1', title: 'Stop', hunkIds: ['h1'], hunks: [{ id: 'h1', patch: 'huge' }] }],
        },
      ],
      support: [{ id: 'sup1', hunkIds: ['h2'], hunks: [{ id: 'h2', patch: 'huge' }] }],
    });
    assert.equal('hunks' in cleaned.chapters[0].stops[0], false);
    assert.deepEqual(cleaned.chapters[0].stops[0].hunkIds, ['h1']);
    assert.equal('hunks' in cleaned.support[0], false);
    assert.deepEqual(cleaned.support[0].hunkIds, ['h2']);
  });
});
