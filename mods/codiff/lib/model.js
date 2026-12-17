export const MAX_INLINE_HUNK_LINES = 250;

export const STATUS_BADGE = {
  added: { letter: 'A', colorKey: 'ansi2' },
  deleted: { letter: 'D', colorKey: 'ansi1' },
  removed: { letter: 'D', colorKey: 'ansi1' },
  renamed: { letter: 'R', colorKey: 'ansi4' },
  modified: { letter: 'M', colorKey: 'blocked' },
};

export const CHANGE_TYPE_COLOR = {
  fix: 'ansi1',
  feature: 'ansi2',
  refactor: 'ansi4',
  test: 'ansi5',
  docs: 'ansi6',
  generated: 'dim',
  lockfile: 'dim',
  snapshot: 'dim',
  i18n: 'ansi3',
};

export function splitPath(filePath) {
  const parts = String(filePath || '').split('/');
  const name = parts.pop() || '';
  return { dir: parts.length ? `${parts.join('/')}/` : '', name };
}

export function flattenStops(walkthrough) {
  const flat = [];
  const chapters = walkthrough?.chapters || [];
  for (let cIdx = 0; cIdx < chapters.length; cIdx += 1) {
    const chapter = chapters[cIdx];
    const stops = chapter.stops || [];
    for (let sIdx = 0; sIdx < stops.length; sIdx += 1) {
      flat.push({
        index: flat.length,
        chapterIndex: cIdx,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        chapterBlurb: chapter.blurb || '',
        stopIndexInChapter: sIdx,
        stop: stops[sIdx],
      });
    }
  }
  return flat;
}

export function isMultiLineRange(item) {
  return Boolean(
    item &&
      item.startLine != null &&
      item.startSide != null &&
      item.startRowIdx !== item.endRowIdx &&
      !(item.startSide === item.side && item.startLine === item.line),
  );
}

export function formatCommentRange(item) {
  if (!item) return '';
  if (isMultiLineRange(item)) {
    if (item.startSide === item.side) {
      return `Lines ${item.startLine}–${item.line} (${item.side})`;
    }
    const startPrefix = item.startSide === 'LEFT' ? 'L' : 'R';
    const endPrefix = item.side === 'LEFT' ? 'L' : 'R';
    return `Lines ${startPrefix}${item.startLine}–${endPrefix}${item.line}`;
  }
  return `Line ${item.line} (${item.side})`;
}

export function parseGithubPrTarget(source) {
  if (!source || source.type !== 'pull-request') return null;
  if (source.provider && source.provider !== 'github') return null;

  let host = source.host || 'github.com';
  let owner = source.owner || null;
  let repo = source.repo || null;
  let number = source.number ?? null;

  if ((!owner || !repo || number == null) && typeof source.url === 'string') {
    const match = /^https?:\/\/([^/]+)\/([^/]+)\/([^/]+)\/pull\/(\d+)/i.exec(source.url);
    if (match) {
      host = source.host || match[1];
      owner = owner || match[2];
      repo = repo || match[3];
      number = number ?? Number(match[4]);
    }
  }

  const url =
    source.url ||
    (owner && repo && number != null ? `https://${host}/${owner}/${repo}/pull/${number}` : null);
  const label = number != null ? `PR #${number}` : 'PR';

  if (url) {
    return {
      target: url,
      isUrl: true,
      label,
      host,
      owner,
      repo,
      number,
      headSha: source.headSha || null,
    };
  }
  if (number != null) {
    return {
      target: String(number),
      isUrl: false,
      label,
      host,
      owner,
      repo,
      number,
      headSha: source.headSha || null,
    };
  }
  return null;
}

export function computeCommentDraft(existingDraft, hunk, row, rowIdx, extendRange) {
  if (!hunk || !row) return null;
  if (row.kind !== '+' && row.kind !== '-' && row.kind !== ' ') return null;

  const side = row.kind === '-' ? 'LEFT' : 'RIGHT';
  const line = row.kind === '-' ? row.oldNum : row.newNum;
  if (line == null) return null;

  const canExtend =
    Boolean(extendRange) &&
    existingDraft &&
    existingDraft.hunkId === hunk.id &&
    existingDraft.anchorRowIdx != null;

  if (canExtend) {
    const minIdx = Math.min(existingDraft.anchorRowIdx, rowIdx);
    const maxIdx = Math.max(existingDraft.anchorRowIdx, rowIdx);
    const rows = hunk.lines || [];
    const crossesHeader = rows.slice(minIdx, maxIdx + 1).some((r) => r.kind === '@');
    if (!crossesHeader) {
      const anchorIsFirst = existingDraft.anchorRowIdx <= rowIdx;
      return {
        hunkId: hunk.id,
        path: hunk.path,
        anchorRowIdx: existingDraft.anchorRowIdx,
        anchorLine: existingDraft.anchorLine,
        anchorSide: existingDraft.anchorSide,
        anchorText: existingDraft.anchorText,
        startRowIdx: minIdx,
        endRowIdx: maxIdx,
        startLine: anchorIsFirst ? existingDraft.anchorLine : line,
        startSide: anchorIsFirst ? existingDraft.anchorSide : side,
        line: anchorIsFirst ? line : existingDraft.anchorLine,
        side: anchorIsFirst ? side : existingDraft.anchorSide,
        lineText: anchorIsFirst ? (row.text || '').trim() : existingDraft.anchorText,
      };
    }
  }

  const lineText = (row.text || '').trim();
  return {
    hunkId: hunk.id,
    path: hunk.path,
    anchorRowIdx: rowIdx,
    anchorLine: line,
    anchorSide: side,
    anchorText: lineText,
    startRowIdx: rowIdx,
    endRowIdx: rowIdx,
    startLine: line,
    startSide: side,
    line,
    side,
    lineText,
  };
}

export function buildAgentPrompt({ snapshot, entry, totalStops, focusedHunkId, text }) {
  const hunksById = snapshot?.hunksById || {};
  const contextParts = [];
  if (snapshot?.sourceLabel) {
    contextParts.push(`Reviewing ${snapshot.sourceLabel}`);
  }
  if (entry) {
    contextParts.push(
      `Stop ${entry.index + 1}/${totalStops} "${entry.stop.title}" (${entry.chapterTitle})`,
    );
  }
  if (focusedHunkId && hunksById[focusedHunkId]) {
    const hunk = hunksById[focusedHunkId];
    contextParts.push(`Hunk ${hunk.anchor || hunk.path}`);
  } else if (entry?.stop?.hunkIds?.length) {
    const anchors = entry.stop.hunkIds
      .map((id) => hunksById[id]?.anchor || hunksById[id]?.path)
      .filter(Boolean);
    const unique = [...new Set(anchors)].slice(0, 4);
    if (unique.length) contextParts.push(`Files: ${unique.join(', ')}`);
  }

  return `[Codiff — ${contextParts.join(' · ')}]\n${text}`;
}

export function nextScrollAxisState(prevLock, prevAt, event, now) {
  const dx = Math.abs(event.delta?.x || 0);
  const dy = Math.abs(event.delta?.y || 0);

  let lock = event.touch_phase === 'started' || now - prevAt > 250 ? null : prevLock;
  if (lock === null && (dx > 0 || dy > 0)) {
    lock = event.modifiers?.shift || dx >= dy ? 'x' : 'y';
  }

  const isHorizontal = lock === 'x' || Boolean(event.modifiers?.shift) || (dx > 0 && dx >= dy);
  const nextLock = event.touch_phase === 'ended' || event.touch_phase === 'cancelled' ? null : lock;

  return { isHorizontal, lock: nextLock, at: now };
}

export function buildGithubCommentApiArgs(pr, draft, body, headSha) {
  const hostArgs = pr.host && pr.host !== 'github.com' ? ['--hostname', pr.host] : [];
  const args = [
    'api',
    ...hostArgs,
    '-X',
    'POST',
    `repos/${pr.owner}/${pr.repo}/pulls/${pr.number}/comments`,
    '-f',
    `body=${body}`,
    '-f',
    `commit_id=${headSha}`,
    '-f',
    `path=${draft.path}`,
    '-f',
    `side=${draft.side}`,
    '-F',
    `line=${draft.line}`,
  ];
  if (isMultiLineRange(draft)) {
    args.push('-f', `start_side=${draft.startSide}`, '-F', `start_line=${draft.startLine}`);
  }
  return args;
}

const SESSION_FLAG_BY_AGENT = {
  opencode: '--opencode-session',
  claude: '--claude-session',
  codex: '--codex-session',
  pi: '--pi-session',
};

export function buildCodiffOpenArgs(snapshot) {
  const rawFile = snapshot?.rawWalkthroughPath;
  const repoRoot = snapshot?.repoRoot;
  const targetArgs = snapshot?.cliTargetArgs || [];
  const snapAgent = snapshot?.agent || snapshot?.opencode;
  const agentKind = snapAgent?.kind || 'opencode';
  const sessionId = snapAgent?.sessionId;

  const args = ['-w', '--agent', agentKind];
  if (rawFile) args.push('--walkthrough-file', rawFile);
  if (sessionId && SESSION_FLAG_BY_AGENT[agentKind]) {
    args.push(SESSION_FLAG_BY_AGENT[agentKind], sessionId);
  }
  args.push(...targetArgs);
  if (repoRoot) args.push(repoRoot);
  return args;
}

export function buildCodiffShareArgs(snapshot) {
  const args = ['--share'];
  if (snapshot?.rawWalkthroughPath) {
    args.push('--walkthrough-file', snapshot.rawWalkthroughPath);
  }
  args.push(...(snapshot?.cliTargetArgs || []));
  if (snapshot?.repoRoot) args.push(snapshot.repoRoot);
  return args;
}

export function extractShareUrl(stdout) {
  return (
    String(stdout || '')
      .split('\n')
      .map((line) => line.trim())
      .toReversed()
      .find((line) => /^https?:\/\//.test(line)) || null
  );
}

export function buildDiffSegments(shownLines, draftForHunk, hunkComments = []) {
  const rows = shownLines || [];
  if (!rows.length) return [];

  const lastIdx = rows.length - 1;
  const commentsByRow = new Map();
  for (const comment of hunkComments || []) {
    const rawIdx = comment?.endRowIdx ?? lastIdx;
    const attachIdx = Math.max(0, Math.min(lastIdx, rawIdx));
    const list = commentsByRow.get(attachIdx);
    if (list) list.push(comment);
    else commentsByRow.set(attachIdx, [comment]);
  }

  const draftAttachIdx = draftForHunk
    ? Math.max(0, Math.min(lastIdx, draftForHunk.endRowIdx ?? lastIdx))
    : null;

  if (commentsByRow.size === 0 && draftAttachIdx === null) {
    return [{ type: 'lines', startIdx: 0, rows }];
  }

  const breakIndices = [...new Set([
    ...commentsByRow.keys(),
    ...(draftAttachIdx !== null ? [draftAttachIdx] : []),
  ])].toSorted((a, b) => a - b);

  const segments = [];
  let cursor = 0;
  for (const breakIdx of breakIndices) {
    if (cursor <= breakIdx) {
      segments.push({
        type: 'lines',
        startIdx: cursor,
        rows: rows.slice(cursor, breakIdx + 1),
      });
      cursor = breakIdx + 1;
    }
    const attachedComments = commentsByRow.get(breakIdx);
    if (attachedComments?.length) {
      segments.push({ type: 'comments', rowIdx: breakIdx, comments: attachedComments });
    }
    if (draftAttachIdx === breakIdx) {
      segments.push({ type: 'draft', rowIdx: breakIdx, draft: draftForHunk });
    }
  }

  if (cursor <= lastIdx) {
    segments.push({
      type: 'lines',
      startIdx: cursor,
      rows: rows.slice(cursor),
    });
  }

  return segments;
}

export function mergeHunkChunks(baseHunksById, chunks) {
  const merged = { ...baseHunksById };
  for (const chunk of chunks || []) {
    if (!chunk || typeof chunk !== 'object') continue;
    if (chunk.hunks && typeof chunk.hunks === 'object') {
      for (const [id, hunk] of Object.entries(chunk.hunks)) {
        merged[id] = {
          ...hunk,
          ...(Array.isArray(hunk?.lines) ? { lines: [...hunk.lines] } : {}),
        };
      }
    }
    if (Array.isArray(chunk.lineAppends)) {
      for (const item of chunk.lineAppends) {
        if (!item?.id || !Array.isArray(item.lines) || !merged[item.id]) continue;
        const existing = merged[item.id];
        existing.lines = [...(existing.lines || []), ...item.lines];
      }
    }
  }
  return merged;
}



