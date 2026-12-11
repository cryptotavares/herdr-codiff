import { div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { CHANGE_TYPE_COLOR } from '../model.js';
import { renderHunkCard } from './diff.js';

export function renderStopBody(view, t, monoFont) {
  const entry = view.currentEntry();
  if (!entry) {
    return div().p(16).text_color(t.dim).child('No stops in this walkthrough.');
  }

  const stop = entry.stop;
  const hunksById = view.snapshot.hunksById || {};
  const notesByHunkId = new Map((stop.notes || []).map((n) => [n.hunkId, n.body]));
  const isDone = view.reviewed.has(stop.id);
  const hasPrev = view.activeStopIndex > 0;
  const hasNext = view.activeStopIndex < view.flatStops.length - 1;
  const wtFocus = view.activeStopIndex === 0 ? view.snapshot?.walkthrough?.focus : null;
  const hunks = (stop.hunkIds || []).map((id) => hunksById[id]).filter(Boolean);

  return v_flex()
    .w_full()
    .p(12)
    .gap(12)
    .when(Boolean(wtFocus), (el) =>
      el.child(
        div()
          .w_full()
          .px(12)
          .py(8)
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(t.border)
          .text_size(12)
          .text_color(t.prose || t.foreground)
          .whitespace_normal()
          .child(wtFocus),
      ),
    )
    .child(
      v_flex()
        .w_full()
        .p(14)
        .gap(8)
        .rounded(8)
        .bg(t.surface)
        .border_1()
        .border_color(t.border)
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(
              div()
                .text_size(11)
                .font_medium()
                .text_color(t.accent)
                .child(
                  `${entry.chapterTitle} · Stop ${entry.index + 1} of ${view.flatStops.length}`,
                ),
            )
            .when(Boolean(stop.changeType), (el) =>
              el.child(
                div()
                  .px(6)
                  .py(1)
                  .rounded(4)
                  .bg(t.raised)
                  .text_size(10)
                  .text_color(t[CHANGE_TYPE_COLOR[stop.changeType]] || t.muted)
                  .child(stop.changeType),
              ),
            )
            .child(div().flex_1())
            .child(
              div()
                .id('btn-mark-done')
                .px(8)
                .py(3)
                .rounded(6)
                .border_1()
                .border_color(isDone ? t.ansi2 : t.border)
                .bg(isDone ? `${t.ansi2}1a` : t.raised)
                .text_size(11)
                .text_color(isDone ? t.ansi2 : t.muted)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => view.toggleReviewed(stop.id, cx))
                .child(isDone ? '✓ Reviewed' : 'Mark reviewed'),
            )
            .child(
              div()
                .id('btn-prev-stop')
                .px(8)
                .py(3)
                .rounded(6)
                .border_1()
                .border_color(t.border)
                .bg(t.raised)
                .text_size(11)
                .text_color(hasPrev ? t.foreground : t.dim)
                .when(hasPrev, (b) => b.cursor_pointer().hover((s) => s.bg(t.hover)))
                .on_click((_e, cx) => hasPrev && view.selectStop(view.activeStopIndex - 1, cx))
                .child('← Prev'),
            )
            .child(
              div()
                .id('btn-next-stop')
                .px(8)
                .py(3)
                .rounded(6)
                .border_1()
                .border_color(t.border)
                .bg(hasNext ? t.solid : t.raised)
                .text_size(11)
                .text_color(hasNext ? t.solid_foreground : t.dim)
                .when(hasNext, (b) => b.cursor_pointer())
                .on_click((_e, cx) => hasNext && view.selectStop(view.activeStopIndex + 1, cx))
                .child('Next →'),
            ),
        )
        .child(
          div()
            .text_size(15)
            .font_semibold()
            .text_color(t.foreground)
            .whitespace_normal()
            .child(stop.title || stop.id),
        )
        .when(Boolean(stop.summary), (el) =>
          el.child(
            div()
              .text_size(13)
              .font_medium()
              .text_color(t.foreground)
              .whitespace_normal()
              .child(stop.summary),
          ),
        )
        .when(Boolean(stop.prose), (el) =>
          el.child(
            div()
              .text_size(12)
              .text_color(t.prose || t.foreground)
              .whitespace_normal()
              .child(stop.prose),
          ),
        ),
    )
    .children(
      hunks.map((hunk, i) =>
        renderHunkCard(view, hunk, notesByHunkId.get(hunk.id) || null, t, monoFont, `${stop.id}-${i}`),
      ),
    )
    .when(hunks.length === 0, (el) =>
      el.child(
        div()
          .p(12)
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .text_color(t.dim)
          .child('No hunks attached to this stop.'),
      ),
    )
    .child(
      h_flex()
        .pt(4)
        .pb(8)
        .justify_between()
        .items_center()
        .child(
          div()
            .text_size(11)
            .text_color(t.dim)
            .child(
              view.githubPrTarget()
                ? 'Click diff line to comment on GitHub · j/k stops · m reviewed · c theme · a ask'
                : 'Keys: j/k stops · m reviewed · t outline · c theme · a ask · o Codiff.app',
            ),
        )
        .child(
          h_flex()
            .gap(8)
            .when(hasNext, (el) =>
              el.child(
                div()
                  .id('btn-bottom-next')
                  .px(10)
                  .py(5)
                  .rounded(6)
                  .bg(t.solid)
                  .text_color(t.solid_foreground)
                  .text_size(12)
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    view.reviewed.add(stop.id);
                    view.selectStop(view.activeStopIndex + 1, cx);
                  })
                  .child(`Reviewed & Next (${view.activeStopIndex + 2}/${view.flatStops.length}) →`),
              ),
            ),
        ),
    );
}

export function renderSupportBody(view, t, monoFont) {
  const support = view.snapshot?.walkthrough?.support || [];
  const hunksById = view.snapshot?.hunksById || {};

  return v_flex()
    .w_full()
    .p(12)
    .gap(10)
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(div().font_semibold().text_size(13).child(`Support / Off-path (${support.length})`))
        .child(
          div()
            .id('btn-back-stops')
            .px(8)
            .py(3)
            .rounded(6)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .text_size(11)
            .cursor_pointer()
            .on_click((_e, cx) => {
              view.viewMode = 'stop';
              cx.notify();
            })
            .child('← Back to stops'),
        ),
    )
    .children(
      support.map((item, idx) => {
        const open = view.expandedSupport.has(item.id);
        const itemHunks = (item.hunkIds || []).map((id) => hunksById[id]).filter(Boolean);
        return v_flex()
          .id(`sup-${item.id}`)
          .w_full()
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.surface)
          .overflow_hidden()
          .child(
            h_flex()
              .id(`sup-head-${item.id}`)
              .px(12)
              .py(8)
              .gap(8)
              .items_center()
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                if (open) view.expandedSupport.delete(item.id);
                else view.expandedSupport.add(item.id);
                cx.notify();
              })
              .child(div().w(12).text_size(11).text_color(t.dim).child(open ? '▾' : '▸'))
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .text_size(12)
                  .font_medium()
                  .truncate()
                  .child(item.title || itemHunks[0]?.path || item.id),
              )
              .when((item.added || 0) > 0, (el) =>
                el.child(div().text_size(11).text_color(t.ansi2).child(`+${item.added}`)),
              )
              .when((item.deleted || 0) > 0, (el) =>
                el.child(div().text_size(11).text_color(t.ansi1).child(`−${item.deleted}`)),
              ),
          )
          .when(Boolean(item.note), (el) =>
            el.child(
              div()
                .px(12)
                .pb(8)
                .text_size(11)
                .text_color(t.muted)
                .whitespace_normal()
                .child(item.note),
            ),
          )
          .when(open, (el) =>
            el.child(
              v_flex()
                .p(8)
                .gap(8)
                .border_t(1)
                .border_color(t.border)
                .children(
                  itemHunks.map((hunk, hi) =>
                    renderHunkCard(view, hunk, null, t, monoFont, `sup-${idx}-${hi}`),
                  ),
                ),
            ),
          );
      }),
    );
}

export function renderRecentBody(view, t) {
  return v_flex()
    .w_full()
    .p(14)
    .gap(10)
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(div().font_semibold().text_size(13).child('Recent Codiff Walkthroughs'))
        .when(Boolean(view.snapshot), (el) =>
          el.child(
            div()
              .id('btn-close-recent')
              .px(8)
              .py(3)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .text_size(11)
              .cursor_pointer()
              .on_click((_e, cx) => {
                view.viewMode = 'stop';
                cx.notify();
              })
              .child('Back'),
          ),
        ),
    )
    .when(view.recentFiles.length === 0, (el) =>
      el.child(
        v_flex()
          .p(14)
          .gap(6)
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.surface)
          .child(div().font_medium().child('No saved walkthroughs yet'))
          .child(
            div()
              .text_size(12)
              .text_color(t.muted)
              .whitespace_normal()
              .child(
                'From an agent session, ask for a Codiff walkthrough in Herdr (e.g. "$codiff-herdr pr 123"), or run `codiff-herdr pr 123` in any terminal.',
              ),
          ),
      ),
    )
    .children(
      view.recentFiles.map((item, i) => {
        const isCurrent = item.path === view.snapshotPath;
        return h_flex()
          .id(`recent-${i}`)
          .px(12)
          .py(10)
          .gap(10)
          .items_center()
          .rounded(8)
          .border_1()
          .border_color(isCurrent ? t.accent : t.border)
          .bg(isCurrent ? t.selected : t.surface)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => view.loadSnapshot(item.path, cx))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(2)
              .child(div().font_medium().text_size(12).truncate().child(item.title))
              .child(
                div()
                  .text_size(11)
                  .text_color(t.dim)
                  .truncate()
                  .child(`${item.sourceLabel} · ${item.stops} stops`),
              ),
          )
          .child(
            h_flex()
              .gap(5)
              .text_size(11)
              .child(div().text_color(t.ansi2).child(`+${item.added}`))
              .child(div().text_color(t.ansi1).child(`−${item.deleted}`)),
          );
      }),
    );
}
