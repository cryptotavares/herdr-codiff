import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildAgentPrompt,
  buildCodiffOpenArgs,
  buildCodiffShareArgs,
  buildDiffSegments,
  buildGithubCommentApiArgs,
  computeCommentDraft,
  extractShareUrl,
  flattenStops,
  formatCommentRange,
  isMultiLineRange,
  nextScrollAxisState,
  parseGithubPrTarget,
  splitPath,
} from '../mods/codiff/lib/model.js';

describe('splitPath & flattenStops', () => {
  it('splits directory and filename cleanly', () => {
    assert.deepEqual(splitPath('src/auth/token.ts'), { dir: 'src/auth/', name: 'token.ts' });
    assert.deepEqual(splitPath('README.md'), { dir: '', name: 'README.md' });
  });

  it('flattens chapters and stops in order with global indices', () => {
    const flat = flattenStops({
      chapters: [
        { id: 'c1', title: 'First', stops: [{ id: 's1' }, { id: 's2' }] },
        { id: 'c2', title: 'Second', stops: [{ id: 's3' }] },
      ],
    });
    assert.equal(flat.length, 3);
    assert.deepEqual(
      flat.map((x) => [x.index, x.chapterId, x.stop.id]),
      [
        [0, 'c1', 's1'],
        [1, 'c1', 's2'],
        [2, 'c2', 's3'],
      ],
    );
  });
});

describe('parseGithubPrTarget', () => {
  it('parses owner, repo, number, and host from URL', () => {
    const target = parseGithubPrTarget({
      type: 'pull-request',
      provider: 'github',
      url: 'https://github.enterprise.local/acme/web/pull/99',
    });
    assert.deepEqual(target, {
      target: 'https://github.enterprise.local/acme/web/pull/99',
      isUrl: true,
      label: 'PR #99',
      host: 'github.enterprise.local',
      owner: 'acme',
      repo: 'web',
      number: 99,
      headSha: null,
    });
  });

  it('rejects non-GitHub or non-PR sources', () => {
    assert.equal(parseGithubPrTarget({ type: 'working-tree' }), null);
    assert.equal(
      parseGithubPrTarget({ type: 'pull-request', provider: 'gitlab', number: 5 }),
      null,
    );
  });
});

describe('computeCommentDraft & range formatting', () => {
  const hunk = {
    id: 'src/a.ts:pull-request:42:h1',
    path: 'src/a.ts',
    lines: [
      { kind: '@', oldNum: null, newNum: null, text: '@@ -1,3 +1,4 @@' },
      { kind: ' ', oldNum: 1, newNum: 1, text: 'const x = 1;' },
      { kind: '-', oldNum: 2, newNum: null, text: 'const y = 2;' },
      { kind: '+', oldNum: null, newNum: 2, text: 'const y = 3;' },
      { kind: '+', oldNum: null, newNum: 3, text: 'return x + y;' },
      { kind: '@', oldNum: null, newNum: null, text: '@@ -20,1 +21,2 @@' },
      { kind: '+', oldNum: null, newNum: 21, text: 'const z = 4;' },
    ],
  };

  it('creates a single-line RIGHT or LEFT comment draft and ignores non-code rows', () => {
    assert.equal(computeCommentDraft(null, hunk, hunk.lines[0], 0, false), null);

    const delDraft = computeCommentDraft(null, hunk, hunk.lines[2], 2, false);
    assert.equal(delDraft.side, 'LEFT');
    assert.equal(delDraft.line, 2);
    assert.equal(isMultiLineRange(delDraft), false);
    assert.equal(formatCommentRange(delDraft), 'Line 2 (LEFT)');
  });

  it('extends into a multi-line range on Shift-click in both directions', () => {
    const first = computeCommentDraft(null, hunk, hunk.lines[1], 1, false);
    const forward = computeCommentDraft(first, hunk, hunk.lines[4], 4, true);
    assert.equal(isMultiLineRange(forward), true);
    assert.equal(forward.startLine, 1);
    assert.equal(forward.line, 3);
    assert.equal(formatCommentRange(forward), 'Lines 1–3 (RIGHT)');

    const anchorBottom = computeCommentDraft(null, hunk, hunk.lines[4], 4, false);
    const backward = computeCommentDraft(anchorBottom, hunk, hunk.lines[2], 2, true);
    assert.equal(backward.startSide, 'LEFT');
    assert.equal(backward.startLine, 2);
    assert.equal(backward.side, 'RIGHT');
    assert.equal(backward.line, 3);
    assert.equal(formatCommentRange(backward), 'Lines L2–R3');
  });

  it('starts a fresh single-line draft if Shift-click crosses a @@ hunk header', () => {
    const first = computeCommentDraft(null, hunk, hunk.lines[4], 4, false);
    const across = computeCommentDraft(first, hunk, hunk.lines[6], 6, true);
    assert.equal(isMultiLineRange(across), false);
    assert.equal(across.line, 21);
  });
});

describe('command builders & scroll axis lock', () => {
  it('builds gh api args with raw -f fields for body and -F for integer line numbers', () => {
    const pr = {
      host: 'github.enterprise.local',
      owner: 'acme',
      repo: 'app',
      number: 12,
    };
    const draft = {
      path: 'src/a.ts',
      startRowIdx: 1,
      endRowIdx: 3,
      startLine: 10,
      startSide: 'RIGHT',
      line: 12,
      side: 'RIGHT',
    };
    const args = buildGithubCommentApiArgs(pr, draft, '@alice please check this', 'deadbeef');
    assert.deepEqual(args, [
      'api',
      '--hostname',
      'github.enterprise.local',
      '-X',
      'POST',
      'repos/acme/app/pulls/12/comments',
      '-f',
      'body=@alice please check this',
      '-f',
      'commit_id=deadbeef',
      '-f',
      'path=src/a.ts',
      '-f',
      'side=RIGHT',
      '-F',
      'line=12',
      '-f',
      'start_side=RIGHT',
      '-F',
      'start_line=10',
    ]);
  });

  it('builds Codiff open/share args and extracts the final URL', () => {
    const snap = {
      rawWalkthroughPath: '/tmp/wt.raw.json',
      repoRoot: '/repo',
      cliTargetArgs: ['pr', '42'],
      agent: { kind: 'claude', sessionId: 'cs-99' },
    };
    assert.deepEqual(buildCodiffOpenArgs(snap), [
      '-w',
      '--agent',
      'claude',
      '--walkthrough-file',
      '/tmp/wt.raw.json',
      '--claude-session',
      'cs-99',
      'pr',
      '42',
      '/repo',
    ]);
    assert.deepEqual(buildCodiffShareArgs(snap), [
      '--share',
      '--walkthrough-file',
      '/tmp/wt.raw.json',
      'pr',
      '42',
      '/repo',
    ]);
    assert.equal(extractShareUrl('Uploading...\nhttps://codiff.app/s/abc123\n'), 'https://codiff.app/s/abc123');
    assert.equal(extractShareUrl('no link here'), null);
  });

  it('formats context-tagged agent prompts', () => {
    const prompt = buildAgentPrompt({
      snapshot: {
        sourceLabel: 'PR #42',
        hunksById: { h1: { anchor: 'src/auth.ts:1-20', path: 'src/auth.ts' } },
      },
      entry: {
        index: 0,
        chapterTitle: 'Security',
        stop: { title: 'Validate tokens', hunkIds: ['h1'] },
      },
      totalStops: 2,
      focusedHunkId: 'h1',
      text: 'Why require length >= 12?',
    });
    assert.equal(
      prompt,
      '[Codiff — Reviewing PR #42 · Stop 1/2 "Validate tokens" (Security) · Hunk src/auth.ts:1-20]\nWhy require length >= 12?',
    );
  });

  it('locks horizontal scroll gestures and releases on end or timeout', () => {
    const s1 = nextScrollAxisState(null, 0, { touch_phase: 'started', delta: { x: 14, y: 3 } }, 1000);
    assert.equal(s1.isHorizontal, true);
    assert.equal(s1.lock, 'x');

    const s2 = nextScrollAxisState(s1.lock, s1.at, { delta: { x: 2, y: 18 } }, 1050);
    assert.equal(s2.isHorizontal, true);
    assert.equal(s2.lock, 'x');

    const s3 = nextScrollAxisState(s2.lock, s2.at, { touch_phase: 'ended', delta: { x: 0, y: 0 } }, 1080);
    assert.equal(s3.lock, null);

    const s4 = nextScrollAxisState('x', 1000, { delta: { x: 0, y: 12 } }, 1500);
    assert.equal(s4.isHorizontal, false);
    assert.equal(s4.lock, 'y');
  });
});

describe('buildDiffSegments', () => {
  const rows = [
    { kind: '@', text: '@@ -1,4 +1,4 @@' },
    { kind: ' ', text: 'line 1' },
    { kind: '+', text: 'line 2' },
    { kind: '+', text: 'line 3' },
    { kind: ' ', text: 'line 4' },
  ];

  it('returns a single lines segment when there are no comments or draft', () => {
    const segs = buildDiffSegments(rows, null, []);
    assert.equal(segs.length, 1);
    assert.equal(segs[0].type, 'lines');
    assert.equal(segs[0].startIdx, 0);
    assert.equal(segs[0].rows.length, 5);
  });

  it('inserts the comment composer immediately below the selected endRowIdx', () => {
    const draft = { startRowIdx: 1, endRowIdx: 2 };
    const segs = buildDiffSegments(rows, draft, []);
    assert.deepEqual(
      segs.map((s) => (s.type === 'lines' ? `lines:${s.startIdx}-${s.startIdx + s.rows.length - 1}` : `${s.type}:${s.rowIdx}`)),
      ['lines:0-2', 'draft:2', 'lines:3-4'],
    );
  });

  it('places posted comments before a draft on the same row and preserves later lines', () => {
    const draft = { startRowIdx: 2, endRowIdx: 2 };
    const comments = [
      { endRowIdx: 2, body: 'first' },
      { endRowIdx: 4, body: 'second' },
    ];
    const segs = buildDiffSegments(rows, draft, comments);
    assert.deepEqual(
      segs.map((s) => (s.type === 'lines' ? `lines:${s.startIdx}-${s.startIdx + s.rows.length - 1}` : `${s.type}:${s.rowIdx}`)),
      ['lines:0-2', 'comments:2', 'draft:2', 'lines:3-4', 'comments:4'],
    );
  });
});
