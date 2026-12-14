import { div } from 'gpui-kit';
import { Textarea, h_flex, v_flex } from 'gpui-base';
import {
  MAX_INLINE_HUNK_LINES,
  STATUS_BADGE,
  buildDiffSegments,
  formatCommentRange,
  isMultiLineRange,
  splitPath,
} from '../model.js';
import { openExternalUrl } from '../platform.js';
import { TOKEN_COLOR_KEY, getHunkRowTokens } from '../syntax.js';

function renderCodeContent(tokens, fallbackText, t) {
  if (!tokens || tokens.length === 0) {
    return div()
      .flex_1()
      .pr(12)
      .whitespace_nowrap()
      .text_color(t.foreground)
      .child(fallbackText || ' ');
  }
  if (tokens.length === 1 && tokens[0].type === 'plain') {
    return div()
      .flex_1()
      .pr(12)
      .whitespace_nowrap()
      .text_color(t.foreground)
      .child(tokens[0].text || ' ');
  }

  return h_flex()
    .flex_1()
    .pr(12)
    .items_center()
    .children(
      tokens.map((tok) => {
        const colorKey = TOKEN_COLOR_KEY[tok.type];
        const color = (colorKey && t[colorKey]) || t.foreground;
        return div().whitespace_nowrap().text_color(color).child(tok.text);
      }),
    );
}

export function renderDiffRow(
  view,
  row,
  tokens,
  t,
  idx,
  rowIdx,
  hunk,
  canComment,
  commentedRowSet,
) {
  if (row.kind === '@') {
    return div()
      .id(`drow-${idx}`)
      .w_full()
      .h(20)
      .px(10)
      .flex()
      .items_center()
      .flex_none()
      .bg(t.hunkBg || t.raised)
      .text_color(t.hunkText || t.muted)
      .whitespace_nowrap()
      .child(row.text);
  }
  if (row.kind === 'meta') {
    return div()
      .id(`drow-${idx}`)
      .w_full()
      .h(20)
      .px(10)
      .flex()
      .items_center()
      .flex_none()
      .text_color(t.dim)
      .whitespace_nowrap()
      .child(row.text);
  }

  const isAdd = row.kind === '+';
  const isDel = row.kind === '-';
  const lineNum = isDel ? row.oldNum : row.newNum;
  const isCommentable = Boolean(canComment && lineNum != null);
  const isDraftTarget =
    Boolean(view.commentDraft) &&
    view.commentDraft.hunkId === hunk.id &&
    rowIdx >= view.commentDraft.startRowIdx &&
    rowIdx <= view.commentDraft.endRowIdx;
  const hasPostedComment = commentedRowSet.has(rowIdx);

  const signColor = isAdd ? t.addText || t.ansi2 : isDel ? t.delText || t.ansi1 : t.dim;
  const sign = isAdd ? '+' : isDel ? '−' : ' ';
  const oldStr = row.oldNum != null ? String(row.oldNum).padStart(4, ' ') : '    ';
  const newStr = row.newNum != null ? String(row.newNum).padStart(4, ' ') : '    ';

  return h_flex()
    .id(`drow-${idx}`)
    .w_full()
    .h(20)
    .flex_none()
    .items_center()
    .when(isDraftTarget, (el) => el.bg(t.selected))
    .when(!isDraftTarget && isAdd, (el) => el.bg(t.addBg || `${t.ansi2}2a`))
    .when(!isDraftTarget && isDel, (el) => el.bg(t.delBg || `${t.ansi1}2a`))
    .when(isCommentable, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((e, cx) =>
          view.openLineComment(hunk, row, rowIdx, Boolean(e.modifiers?.shift), cx),
        ),
    )
    .child(
      div()
        .w(3)
        .h_full()
        .flex_none()
        .when(isDraftTarget, (el) => el.bg(t.accent))
        .when(!isDraftTarget && hasPostedComment, (el) => el.bg(t.addText || t.ansi2)),
    )
    .child(
      div()
        .w(78)
        .px(8)
        .flex_none()
        .whitespace_nowrap()
        .text_color(
          isDraftTarget
            ? t.accent
            : isAdd
              ? t.addText || t.dim
              : isDel
                ? t.delText || t.dim
                : t.dim,
        )
        .child(`${oldStr} ${newStr}`),
    )
    .child(
      div()
        .w(18)
        .flex_none()
        .whitespace_nowrap()
        .text_color(signColor)
        .child(sign),
    )
    .child(renderCodeContent(tokens, row.text, t));
}

function renderHunkCommentComposer(view, draft, t, monoFont, cardKey) {
  const canPost = Boolean(view.commentText.trim() && !view.commentPosting);
  const multi = isMultiLineRange(draft);
  const rangeLabel = formatCommentRange(draft);

  return v_flex()
    .id(`gh-comment-box-${cardKey}`)
    .w_full()
    .p(10)
    .gap(8)
    .bg(t.chrome)
    .border_t(1)
    .border_b(1)
    .border_color(t.accent)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(11)
        .child(
          div()
            .px(6)
            .py(1)
            .rounded(4)
            .bg(t.selected)
            .text_color(t.accent)
            .font_medium()
            .whitespace_nowrap()
            .child(`GitHub Comment · ${rangeLabel}`),
        )
        .when(!multi, (el) =>
          el.child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(10)
              .text_color(t.dim)
              .truncate()
              .child('Shift-click another line to select a range'),
          ),
        )
        .when(multi && Boolean(draft.lineText), (el) =>
          el.child(
            div()
              .flex_1()
              .min_w(0)
              .font_family(monoFont)
              .text_size(10)
              .text_color(t.dim)
              .truncate()
              .child(`${draft.endRowIdx - draft.startRowIdx + 1} lines selected`),
          ),
        )
        .child(
          div()
            .id(`gh-comment-close-${cardKey}`)
            .px(5)
            .py(1)
            .rounded(4)
            .text_color(t.dim)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => view.cancelLineComment(cx))
            .child('×'),
        ),
    )
    .child(
      div()
        .id(`gh-comment-input-${cardKey}`)
        .w_full()
        .px(10)
        .py(6)
        .rounded(7)
        .bg(t.background)
        .border_1()
        .border_color(view.commentTyping ? t.accent : t.border)
        .cursor_text()
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
        .child(Textarea.new(view.commentInput).w_full().text_size(12).text_color(t.foreground)),
    )
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_size(10)
            .text_color(t.dim)
            .truncate()
            .child('Enter for newline · Cmd+Enter to post · Esc to cancel'),
        )
        .child(
          div()
            .id(`gh-comment-cancel-${cardKey}`)
            .h(28)
            .px(10)
            .flex()
            .items_center()
            .rounded(7)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .text_size(11)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => view.cancelLineComment(cx))
            .child('Cancel'),
        )
        .child(
          div()
            .id(`gh-comment-post-${cardKey}`)
            .h(28)
            .px(12)
            .flex()
            .items_center()
            .rounded(7)
            .bg(canPost ? t.addText || t.solid : t.raised)
            .text_color(canPost ? t.solid_foreground : t.dim)
            .text_size(11)
            .font_medium()
            .whitespace_nowrap()
            .when(canPost, (el) => el.cursor_pointer())
            .on_click((_e, cx) => view.postLineComment(cx))
            .child(view.commentPosting ? 'Posting…' : 'Post to GitHub'),
        ),
    );
}

function renderPostedCommentsForHunk(comments, t, cardKey, segKey) {
  return v_flex()
    .w_full()
    .border_t(1)
    .border_b(1)
    .border_color(t.border)
    .bg(t.surface)
    .children(
      comments.map((c, idx) =>
        v_flex()
          .id(`gh-posted-${cardKey}-${segKey}-${idx}`)
          .w_full()
          .px(12)
          .py(8)
          .gap(4)
          .when(idx > 0, (el) => el.border_t(1).border_color(t.border))
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .text_size(10)
              .child(
                div()
                  .px(5)
                  .py(1)
                  .rounded(4)
                  .bg(t.addBg || `${t.ansi2}2a`)
                  .text_color(t.addText || t.ansi2)
                  .font_medium()
                  .child('✓ Posted to GitHub'),
              )
              .child(div().text_color(t.muted).child(formatCommentRange(c)))
              .child(div().flex_1())
              .when(Boolean(c.htmlUrl), (el) =>
                el.child(
                  div()
                    .id(`gh-posted-open-${cardKey}-${segKey}-${idx}`)
                    .px(6)
                    .py(1)
                    .rounded(4)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.raised)
                    .text_color(t.muted)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .on_click(() => {
                      openExternalUrl(c.htmlUrl);
                    })
                    .child('Open'),
                ),
              ),
          )
          .child(
            div()
              .text_size(12)
              .text_color(t.prose || t.foreground)
              .whitespace_normal()
              .child(c.body),
          ),
      ),
    );
}

function renderLinesSegment({
  view,
  segment,
  rowTokens,
  t,
  monoFont,
  cardKey,
  segIdx,
  isFirst,
  isLast,
  hunk,
  canComment,
  commentedRowSet,
}) {
  const maxChars = segment.rows.reduce((m, r) => Math.max(m, (r.text || '').length), 40);
  const minDiffWidth = Math.max(360, maxChars * 7.2 + 110);

  return div()
    .id(`diff-x-guard-${cardKey}-${segIdx}`)
    .w_full()
    .on_scroll_wheel((e, cx) => view.handleDiffWheel(e, cx))
    .child(
      div()
        .id(`diff-x-${cardKey}-${segIdx}`)
        .w_full()
        .overflow_x_scrollbar()
        .bg(t.background)
        .child(
          v_flex()
            .w_full()
            .min_w(minDiffWidth)
            .when(isFirst, (el) => el.pt(4))
            .when(isLast, (el) => el.pb(4))
            .font_family(monoFont)
            .text_size(11)
            .children(
              segment.rows.map((row, offset) => {
                const rowIdx = segment.startIdx + offset;
                return renderDiffRow(
                  view,
                  row,
                  rowTokens[rowIdx] || null,
                  t,
                  `${cardKey}-${rowIdx}`,
                  rowIdx,
                  hunk,
                  canComment,
                  commentedRowSet,
                );
              }),
            ),
        ),
    );
}

export function renderHunkCard(view, hunk, noteBody, t, monoFont, cardKey) {
  const { dir, name } = splitPath(hunk.path);
  const badge = STATUS_BADGE[hunk.status] || STATUS_BADGE.modified;
  const isFocused = view.focusedHunkId === hunk.id;
  const ghPr = view.githubPrTarget();
  const canComment = Boolean(ghPr && ghPr.owner && ghPr.repo && ghPr.number != null);

  const hunkComments = view.postedComments.filter((c) => c.hunkId === hunk.id);
  const commentedRowSet = new Set();
  for (const c of hunkComments) {
    if (c.startRowIdx != null && c.endRowIdx != null) {
      for (let r = c.startRowIdx; r <= c.endRowIdx; r += 1) commentedRowSet.add(r);
    }
  }
  const draftForHunk = view.commentDraft?.hunkId === hunk.id ? view.commentDraft : null;

  const lines = hunk.lines || [];
  const isExpanded = view.expandedHunks.has(hunk.id);
  const truncated = lines.length > MAX_INLINE_HUNK_LINES && !isExpanded;
  const shownLines = truncated ? lines.slice(0, MAX_INLINE_HUNK_LINES) : lines;
  const rowTokens = hunk.kind !== 'synthetic' && shownLines.length > 0 ? getHunkRowTokens(hunk) : [];
  const segments =
    hunk.kind !== 'synthetic' && shownLines.length > 0
      ? buildDiffSegments(shownLines, draftForHunk, hunkComments)
      : [];
  const lineRange =
    hunk.anchor && hunk.anchor.startsWith(`${hunk.path}:`)
      ? hunk.anchor.slice(hunk.path.length)
      : '';

  return v_flex()
    .id(`hunk-${cardKey}`)
    .w_full()
    .flex_none()
    .rounded(8)
    .overflow_hidden()
    .border_1()
    .border_color(isFocused ? t.accent : t.border)
    .bg(t.surface)
    .child(
      h_flex()
        .h(32)
        .px(10)
        .gap(8)
        .items_center()
        .bg(t.chrome)
        .border_b(1)
        .border_color(t.border)
        .child(
          div()
            .w(16)
            .h(16)
            .rounded(4)
            .flex()
            .items_center()
            .justify_center()
            .bg(t.raised)
            .text_size(10)
            .font_semibold()
            .text_color(t[badge.colorKey] || t.muted)
            .child(badge.letter),
        )
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .items_center()
            .text_size(12)
            .child(div().text_color(t.dim).truncate().child(dir))
            .child(div().font_medium().text_color(t.foreground).truncate().child(name))
            .when(Boolean(lineRange), (el) =>
              el.child(div().text_color(t.dim).whitespace_nowrap().child(lineRange)),
            ),
        )
        .when(hunk.added > 0, (el) =>
          el.child(div().text_size(11).text_color(t.ansi2).child(`+${hunk.added}`)),
        )
        .when(hunk.deleted > 0, (el) =>
          el.child(div().text_size(11).text_color(t.ansi1).child(`−${hunk.deleted}`)),
        )
        .child(
          div()
            .id(`ask-${cardKey}`)
            .px(7)
            .py(2)
            .rounded(5)
            .border_1()
            .border_color(isFocused ? t.accent : t.border)
            .bg(isFocused ? t.selected : t.raised)
            .text_size(10)
            .text_color(isFocused ? t.foreground : t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => view.askAboutHunk(hunk.id, cx))
            .child('Ask'),
        ),
    )
    .when(Boolean(noteBody), (el) =>
      el.child(
        h_flex()
          .w_full()
          .bg(t.raised)
          .border_b(1)
          .border_color(t.border)
          .child(div().w(3).flex_none().bg(t.accent))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .px(10)
              .py(7)
              .text_size(12)
              .text_color(t.foreground)
              .whitespace_normal()
              .child(noteBody),
          ),
      ),
    )
    .when(hunk.kind === 'synthetic' || shownLines.length === 0, (el) =>
      el.child(
        div()
          .px(12)
          .py(10)
          .text_size(12)
          .text_color(t.muted)
          .whitespace_normal()
          .child(
            hunk.summary ||
              (hunk.oldPath && hunk.oldPath !== hunk.path
                ? `Renamed from ${hunk.oldPath}`
                : 'Non-textual or metadata-only change.'),
          ),
      ),
    )
    .when(segments.length > 0, (el) =>
      el.children(
        segments.map((segment, segIdx) => {
          if (segment.type === 'draft') {
            return renderHunkCommentComposer(view, segment.draft, t, monoFont, cardKey);
          }
          if (segment.type === 'comments') {
            return renderPostedCommentsForHunk(segment.comments, t, cardKey, segment.rowIdx);
          }
          return renderLinesSegment({
            view,
            segment,
            rowTokens,
            t,
            monoFont,
            cardKey,
            segIdx,
            isFirst: segIdx === 0,
            isLast: segIdx === segments.length - 1,
            hunk,
            canComment,
            commentedRowSet,
          });
        }),
      ),
    )
    .when(truncated, (el) =>
      el.child(
        div()
          .id(`expand-${cardKey}`)
          .px(12)
          .py(6)
          .border_t(1)
          .border_color(t.border)
          .bg(t.chrome)
          .text_size(11)
          .text_color(t.accent)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            view.expandedHunks.add(hunk.id);
            cx.notify();
          })
          .child(`Show all ${lines.length} lines (${lines.length - MAX_INLINE_HUNK_LINES} more)`),
      ),
    );
}
