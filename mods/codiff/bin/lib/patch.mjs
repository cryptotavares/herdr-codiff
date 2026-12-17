export const untab = (text) =>
  text.replace(/[^\t]*\t/g, (segment) => {
    const len = segment.length - 1;
    return segment.slice(0, -1).padEnd(len - (len % 4) + 4, ' ');
  });

export const parsePatchLines = (patch) => {
  if (typeof patch !== 'string' || !patch.length) {
    return [];
  }
  const rawLines = patch.split('\n');
  const rows = [];
  let oldNum = 0;
  let newNum = 0;

  for (const raw of rawLines) {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (match) {
      oldNum = Number(match[1]);
      newNum = Number(match[2]);
      rows.push({ kind: '@', oldNum: null, newNum: null, text: raw });
      continue;
    }
    if (raw.startsWith('\\ No newline')) {
      rows.push({ kind: 'meta', oldNum: null, newNum: null, text: raw });
      continue;
    }
    const prefix = raw[0];
    if (prefix === '+') {
      rows.push({ kind: '+', oldNum: null, newNum: newNum++, text: untab(raw.slice(1)) });
    } else if (prefix === '-') {
      rows.push({ kind: '-', oldNum: oldNum++, newNum: null, text: untab(raw.slice(1)) });
    } else if (prefix === ' ') {
      rows.push({ kind: ' ', oldNum: oldNum++, newNum: newNum++, text: untab(raw.slice(1)) });
    } else if (raw.length > 0) {
      rows.push({ kind: 'meta', oldNum: null, newNum: null, text: untab(raw) });
    }
  }

  return rows;
};

export const formatSourceLabel = (source, branch) => {
  if (!source || typeof source !== 'object') {
    return branch || 'Working tree';
  }
  if (source.type === 'pull-request') {
    if (source.number != null) {
      return source.provider === 'gitlab' ? `MR !${source.number}` : `PR #${source.number}`;
    }
    return source.title || 'Pull Request';
  }
  if (source.type === 'commit') {
    const shortSha =
      typeof source.sha === 'string' ? source.sha.slice(0, 7) : source.ref || 'commit';
    return `Commit ${shortSha}`;
  }
  if (source.type === 'branch-working-tree') {
    return branch ? `${source.ref}…${branch}` : `vs ${source.ref}`;
  }
  if (source.type === 'range') {
    const sep = source.symmetric ? '…' : '..';
    return `${source.base}${sep}${source.head}`;
  }
  return branch ? `${branch} (local)` : 'Working tree';
};

export const buildResolvedHunksMap = (files, buildAnchorDisplay, getSectionWalkthroughHunks) => {
  const hunksById = {};
  for (const file of files || []) {
    for (const section of file.sections || []) {
      const sectionHunks = getSectionWalkthroughHunks(file, section);
      for (const hunk of sectionHunks) {
        hunksById[hunk.id] = {
          id: hunk.id,
          path: hunk.path,
          oldPath: hunk.oldPath || null,
          status: hunk.status || file.status || 'modified',
          kind: hunk.kind || 'patch',
          sectionKind: hunk.sectionKind || section.kind || 'unstaged',
          summary: hunk.summary || null,
          header: hunk.header || null,
          added: hunk.added || 0,
          deleted: hunk.deleted || 0,
          anchor: buildAnchorDisplay(hunk.path, [hunk]),
          lines: hunk.kind === 'patch' ? parsePatchLines(hunk.patch || '') : [],
        };
      }
    }
  }
  return hunksById;
};

export const buildCliTargetArgs = (source) => {
  const args = [];
  if (source?.type === 'pull-request') {
    if (source.url) {
      args.push(source.url);
    } else if (source.number != null) {
      args.push(source.provider === 'gitlab' ? 'mr' : 'pr', String(source.number));
    }
  } else if (source?.type === 'commit' && (source.sha || source.ref)) {
    args.push('--commit', source.sha || source.ref);
  } else if (source?.type === 'branch-working-tree' && source.ref) {
    args.push('--branch', source.ref);
  } else if (source?.type === 'range' && source.base && source.head) {
    args.push(`${source.base}${source.symmetric ? '...' : '..'}${source.head}`);
  }
  return args;
};

export const buildMinimalWalkthrough = (walkthrough) => ({
  version: 4,
  kind: 'narrative',
  title: walkthrough.title,
  focus: walkthrough.focus,
  chapters: (walkthrough.chapters || []).map((ch) => ({
    id: ch.id,
    title: ch.title,
    icon: ch.icon || 'path',
    blurb: ch.blurb || '',
    stops: (ch.stops || []).map((st) => ({
      id: st.id,
      title: st.title,
      summary: st.summary || '',
      prose: st.prose || '',
      hunkIds: st.hunkIds || [],
      ...(st.changeType ? { changeType: st.changeType } : {}),
      ...(st.commitNote ? { commitNote: st.commitNote } : {}),
      ...(Array.isArray(st.notes) && st.notes.length ? { notes: st.notes } : {}),
    })),
  })),
  ...(Array.isArray(walkthrough.support) && walkthrough.support.length
    ? {
        support: walkthrough.support.map((item) => ({
          id: item.id,
          title: item.title || item.hunks?.[0]?.path || item.id,
          hunkIds: item.hunkIds || [],
          ...(item.note ? { note: item.note } : {}),
        })),
      }
    : {}),
  ...(walkthrough.commit ? { commit: walkthrough.commit } : {}),
});

export const stripEmbeddedWalkthroughHunks = (walkthrough) => {
  if (!walkthrough || typeof walkthrough !== 'object') return walkthrough;
  return {
    ...walkthrough,
    ...(Array.isArray(walkthrough.chapters)
      ? {
          chapters: walkthrough.chapters.map((ch) => ({
            ...ch,
            stops: (ch.stops || []).map(({ hunks: _hunks, ...stop }) => stop),
          })),
        }
      : {}),
    ...(Array.isArray(walkthrough.support)
      ? {
          support: walkthrough.support.map(({ hunks: _hunks, ...item }) => item),
        }
      : {}),
  };
};

