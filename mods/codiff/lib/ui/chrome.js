import { div } from 'gpui-kit';
import { Input, Scrollbar, h_flex, v_flex } from 'gpui-base';
import { run } from 'herdr';
import { CHANGE_TYPE_COLOR } from '../model.js';

export function renderHeader(view, t) {
  const wt = view.snapshot?.walkthrough;
  const stats = view.snapshot?.stats;
  const totalStops = view.flatStops.length;
  const reviewedCount = view.reviewed.size;
  const ghPr = view.githubPrTarget();

  return h_flex()
    .h(42)
    .flex_none()
    .px(12)
    .gap(8)
    .items_center()
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .child(
      div()
        .flex_1()
        .min_w(0)
        .font_semibold()
        .text_size(13)
        .truncate()
        .child(wt?.title || 'Codiff Walkthrough'),
    )
    .when(Boolean(view.snapshot?.sourceLabel), (el) =>
      el.child(
        div()
          .px(6)
          .py(2)
          .rounded(5)
          .border_1()
          .border_color(t.border)
          .bg(t.raised)
          .text_size(10)
          .text_color(t.muted)
          .whitespace_nowrap()
          .child(view.snapshot.sourceLabel),
      ),
    )
    .when(Boolean(stats), (el) =>
      el.child(
        h_flex()
          .gap(4)
          .flex_none()
          .text_size(11)
          .child(div().text_color(t.ansi2).child(`+${stats.added}`))
          .child(div().text_color(t.ansi1).child(`−${stats.deleted}`)),
      ),
    )
    .when(totalStops > 0, (el) =>
      el.child(
        div()
          .id('toggle-outline')
          .px(7)
          .py(3)
          .rounded(6)
          .border_1()
          .border_color(view.showOutline ? t.accent : t.border)
          .bg(view.showOutline ? t.selected : t.raised)
          .text_size(11)
          .text_color(t.foreground)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            view.showOutline = !view.showOutline;
            cx.notify();
          })
          .child(
            reviewedCount > 0
              ? `${view.activeStopIndex + 1}/${totalStops} · ✓${reviewedCount}`
              : `Stops ${view.activeStopIndex + 1}/${totalStops}`,
          ),
      ),
    )
    .child(
      div()
        .id('btn-theme')
        .px(7)
        .py(3)
        .rounded(6)
        .border_1()
        .border_color(t.border)
        .bg(t.raised)
        .text_size(11)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => view.cycleTheme(cx))
        .child(view.activeThemeName()),
    )
    .child(
      div()
        .id('btn-recent')
        .px(7)
        .py(3)
        .rounded(6)
        .border_1()
        .border_color(view.viewMode === 'recent' ? t.accent : t.border)
        .bg(view.viewMode === 'recent' ? t.selected : t.raised)
        .text_size(11)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          if (view.viewMode === 'recent' && view.snapshot) {
            view.viewMode = 'stop';
            cx.notify();
          } else {
            view.viewMode = 'recent';
            view.loadRecent(cx, false);
          }
        })
        .child('Recent'),
    )
    .when(Boolean(view.snapshot), (el) =>
      el
        .when(Boolean(ghPr), (b) =>
          b.child(
            h_flex()
              .gap(4)
              .items_center()
              .child(
                div()
                  .id('btn-approve-pr')
                  .px(8)
                  .py(3)
                  .rounded(6)
                  .border_1()
                  .border_color(t.addText || t.ansi2)
                  .bg(view.confirmApprove ? t.addText || t.ansi2 : t.addBg || `${t.ansi2}2a`)
                  .text_size(11)
                  .font_medium()
                  .text_color(
                    view.confirmApprove
                      ? t.solid_foreground
                      : view.approving
                        ? t.dim
                        : t.addText || t.ansi2,
                  )
                  .whitespace_nowrap()
                  .when(!view.approving && !view.prApproved, (btn) => btn.cursor_pointer())
                  .on_click((_e, cx) => view.approvePullRequest(cx))
                  .child(
                    view.prApproved
                      ? '✓ Approved'
                      : view.approving
                        ? 'Approving…'
                        : view.confirmApprove
                          ? 'Confirm Approve'
                          : 'Approve PR',
                  ),
              )
              .when(view.confirmApprove && !view.approving, (btn) =>
                btn.child(
                  div()
                    .id('btn-cancel-approve')
                    .px(6)
                    .py(3)
                    .rounded(6)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.raised)
                    .text_size(11)
                    .text_color(t.muted)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .on_click((_e, cx) => {
                      view.confirmApprove = false;
                      view.actionStatus = null;
                      cx.notify();
                    })
                    .child('×'),
                ),
              ),
          ),
        )
        .child(
          div()
            .id('btn-open-codiff')
            .px(7)
            .py(3)
            .rounded(6)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .text_size(11)
            .text_color(t.foreground)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => view.openInCodiffApp(cx))
            .child('Codiff.app'),
        )
        .child(
          div()
            .id('btn-share')
            .px(7)
            .py(3)
            .rounded(6)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .text_size(11)
            .text_color(view.sharing ? t.dim : t.foreground)
            .when(!view.sharing, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)))
            .on_click((_e, cx) => view.shareWalkthrough(cx))
            .child(view.sharing ? 'Sharing…' : 'Share'),
        ),
    );
}

export function renderOutline(view, t) {
  const wt = view.snapshot?.walkthrough;
  if (!wt || !view.showOutline || view.viewMode === 'recent') return null;

  const chapters = wt.chapters || [];
  const support = wt.support || [];
  const filteredStops =
    view.activeChapterFilter == null
      ? view.flatStops
      : view.flatStops.filter((item) => item.chapterId === view.activeChapterFilter);

  const listHeight = Math.min(168, Math.max(40, filteredStops.length * 28 + 12));

  return v_flex()
    .w_full()
    .flex_none()
    .border_b(1)
    .border_color(t.border)
    .bg(t.surface)
    .child(
      h_flex()
        .px(10)
        .py(6)
        .gap(6)
        .flex_wrap()
        .items_center()
        .border_b(1)
        .border_color(t.border)
        .when(chapters.length > 1, (el) =>
          el.child(
            div()
              .id('ch-all')
              .px(7)
              .py(2)
              .rounded(5)
              .cursor_pointer()
              .text_size(11)
              .bg(
                view.viewMode === 'stop' && view.activeChapterFilter === null
                  ? t.selected
                  : t.raised,
              )
              .text_color(
                view.viewMode === 'stop' && view.activeChapterFilter === null
                  ? t.foreground
                  : t.muted,
              )
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                view.activeChapterFilter = null;
                view.viewMode = 'stop';
                cx.notify();
              })
              .child(`All (${view.flatStops.length})`),
          ),
        )
        .children(
          chapters.map((ch) => {
            const active = view.viewMode === 'stop' && view.activeChapterFilter === ch.id;
            return div()
              .id(`ch-${ch.id}`)
              .px(7)
              .py(2)
              .rounded(5)
              .cursor_pointer()
              .text_size(11)
              .bg(active ? t.selected : t.raised)
              .text_color(active ? t.foreground : t.muted)
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                view.activeChapterFilter = ch.id;
                view.viewMode = 'stop';
                const first = view.flatStops.find((s) => s.chapterId === ch.id);
                if (first) view.activeStopIndex = first.index;
                cx.notify();
              })
              .child(`${ch.title} (${(ch.stops || []).length})`);
          }),
        )
        .when(support.length > 0, (el) =>
          el.child(
            div()
              .id('ch-support')
              .px(7)
              .py(2)
              .rounded(5)
              .cursor_pointer()
              .text_size(11)
              .bg(view.viewMode === 'support' ? t.selected : t.raised)
              .text_color(view.viewMode === 'support' ? t.foreground : t.dim)
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                view.viewMode = view.viewMode === 'support' ? 'stop' : 'support';
                cx.notify();
              })
              .child(`Support (${support.length})`),
          ),
        ),
    )
    .when(view.viewMode === 'stop', (el) =>
      el.child(
        div()
          .w_full()
          .h(listHeight)
          .relative()
          .child(
            v_flex()
              .id('codiff-stops-list')
              .absolute()
              .inset_0()
              .overflow_y_scroll()
              .p(6)
              .gap(2)
              .children(
                filteredStops.map((item) => {
                  const isSelected = item.index === view.activeStopIndex;
                  const isDone = view.reviewed.has(item.stop.id);
                  const changeColor = CHANGE_TYPE_COLOR[item.stop.changeType] || 'muted';
                  return h_flex()
                    .id(`stop-row-${item.stop.id}`)
                    .h(26)
                    .flex_none()
                    .px(8)
                    .gap(8)
                    .items_center()
                    .rounded(6)
                    .cursor_pointer()
                    .when(isSelected, (r) => r.bg(t.selected))
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => view.selectStop(item.index, cx))
                    .child(
                      div()
                        .id(`chk-${item.stop.id}`)
                        .w(16)
                        .flex_none()
                        .text_size(11)
                        .text_color(isDone ? t.ansi2 : t.dim)
                        .on_click((_e, cx) => {
                          cx.stop_propagation();
                          view.toggleReviewed(item.stop.id, cx);
                        })
                        .child(isDone ? '✓' : `${item.index + 1}.`),
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .text_size(12)
                        .when(isSelected, (e) => e.font_medium())
                        .text_color(isDone && !isSelected ? t.dim : t.foreground)
                        .truncate()
                        .child(item.stop.title || item.stop.id),
                    )
                    .when(Boolean(item.stop.changeType), (r) =>
                      r.child(
                        div()
                          .px(5)
                          .py(1)
                          .rounded(4)
                          .bg(t.raised)
                          .text_size(9)
                          .text_color(t[changeColor] || t.muted)
                          .child(item.stop.changeType),
                      ),
                    )
                    .when((item.stop.added || 0) > 0, (r) =>
                      r.child(div().text_size(10).text_color(t.ansi2).child(`+${item.stop.added}`)),
                    )
                    .when((item.stop.deleted || 0) > 0, (r) =>
                      r.child(
                        div().text_size(10).text_color(t.ansi1).child(`−${item.stop.deleted}`),
                      ),
                    );
                }),
              ),
          )
          .child(Scrollbar.vertical('codiff-stops-list').absolute().inset_0()),
      ),
    );
}

export function renderComposer(view, t) {
  if (!view.snapshot) return null;
  const target = view.findAgentTarget();
  const canSend = Boolean(view.question.trim() && target && !view.sending);
  const focusedHunk = view.focusedHunkId ? view.snapshot.hunksById?.[view.focusedHunkId] : null;
  const dotColor =
    target?.status === 'working'
      ? t.working
      : target?.status === 'blocked'
        ? t.blocked
        : target?.status === 'done'
          ? t.done
          : target
            ? t.idle
            : t.dim;

  return v_flex()
    .w_full()
    .flex_none()
    .px(10)
    .py(8)
    .gap(6)
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(11)
        .child(
          h_flex()
            .id('oc-target-link')
            .gap(5)
            .items_center()
            .when(Boolean(target?.pane), (el) =>
              el
                .cursor_pointer()
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => run('pane.focus', { pane: target.pane })),
            )
            .child(div().w(7).h(7).rounded(4).bg(dotColor))
            .child(
              div()
                .text_color(target ? t.muted : t.dim)
                .child(
                  target ? `→ ${target.name} (${target.terminal})` : 'No live agent pane found',
                ),
            ),
        )
        .when(Boolean(focusedHunk), (el) =>
          el.child(
            h_flex()
              .id('clear-hunk-chip')
              .px(6)
              .py(1)
              .gap(4)
              .rounded(4)
              .bg(t.selected)
              .border_1()
              .border_color(t.accent)
              .text_size(10)
              .text_color(t.foreground)
              .cursor_pointer()
              .on_click((_e, cx) => {
                view.focusedHunkId = null;
                cx.notify();
              })
              .child(div().max_w(220).truncate().child(focusedHunk.anchor || focusedHunk.path))
              .child(div().text_color(t.dim).child('×')),
          ),
        )
        .child(div().flex_1())
        .when(Boolean(view.actionStatus), (el) =>
          el.child(div().max_w(260).truncate().text_color(t.dim).child(view.actionStatus)),
        ),
    )
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          div()
            .id('codiff-ask-input')
            .flex_1()
            .min_w(0)
            .h(32)
            .px(10)
            .flex()
            .items_center()
            .rounded(8)
            .bg(t.background)
            .border_1()
            .border_color(view.typing ? t.accent : t.border)
            .cursor_text()
            .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
            .child(Input.new(view.input).h_full().text_size(12).text_color(t.foreground)),
        )
        .child(
          div()
            .id('codiff-ask-send')
            .h(32)
            .px(14)
            .flex()
            .items_center()
            .rounded(8)
            .bg(canSend ? t.solid : t.raised)
            .text_color(canSend ? t.solid_foreground : t.dim)
            .text_size(12)
            .when(canSend, (el) => el.cursor_pointer())
            .on_click((_e, cx) => view.sendToAgent(cx))
            .child(view.sending ? 'Sending…' : 'Ask'),
        ),
    );
}
