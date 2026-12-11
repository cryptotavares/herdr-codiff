import { exec, hc, notify } from 'herdr';
import {
  buildAgentPrompt,
  buildCodiffOpenArgs,
  buildCodiffShareArgs,
  buildGithubCommentApiArgs,
  extractShareUrl,
  formatCommentRange,
} from './model.js';
import { copyTextToClipboard } from './platform.js';

export function postLineComment(view, cx) {
  const draft = view.commentDraft;
  const body = view.commentText.trim();
  const pr = view.githubPrTarget();
  if (!draft || !body || !pr || !pr.owner || !pr.repo || pr.number == null || view.commentPosting) {
    return;
  }

  const rangeLabel = formatCommentRange(draft);
  view.commentPosting = true;
  view.actionStatus = `Posting comment to ${pr.label} (${draft.path} · ${rangeLabel})…`;
  cx.notify();

  const hostArgs = pr.host && pr.host !== 'github.com' ? ['--hostname', pr.host] : [];

  cx.spawn(async (asyncCx) => {
    try {
      let headSha = pr.headSha;
      if (!headSha) {
        const shaRes = await exec(
          'gh',
          ['api', ...hostArgs, `repos/${pr.owner}/${pr.repo}/pulls/${pr.number}`, '--jq', '.head.sha'],
          { timeout: 20000 },
        );
        if (shaRes.code !== 0 || !shaRes.stdout.trim()) {
          throw new Error((shaRes.stderr || 'Could not resolve PR head SHA').trim());
        }
        headSha = shaRes.stdout.trim();
      }

      const apiArgs = buildGithubCommentApiArgs(pr, draft, body, headSha);
      const res = await exec('gh', apiArgs, { timeout: 30000 });
      if (res.code !== 0) {
        throw new Error((res.stderr || res.stdout || `gh exited with ${res.code}`).trim());
      }

      let htmlUrl = null;
      try {
        htmlUrl = JSON.parse(res.stdout || '{}').html_url || null;
      } catch {
        // Ignore parse errors on response body.
      }

      view.postedComments = [
        ...view.postedComments,
        {
          hunkId: draft.hunkId,
          path: draft.path,
          startRowIdx: draft.startRowIdx,
          endRowIdx: draft.endRowIdx,
          startLine: draft.startLine,
          startSide: draft.startSide,
          line: draft.line,
          side: draft.side,
          body,
          htmlUrl,
        },
      ];
      view.commentDraft = null;
      view.commentText = '';
      view.commentInput.set_value('');
      view.commentTyping = false;
      view.handle.focus();
      view.actionStatus = `Posted comment on ${draft.path} (${rangeLabel})`;
      notify({
        title: `Comment posted on ${pr.label}`,
        body: `${draft.path} · ${rangeLabel} — ${body.length > 72 ? `${body.slice(0, 71)}…` : body}`,
        level: 'success',
        timeout: 5000,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      view.actionStatus = `Comment failed: ${msg}`;
      notify({ title: 'GitHub comment failed', body: msg, level: 'error', timeout: 6000 });
    } finally {
      view.commentPosting = false;
      asyncCx.notify();
    }
  });
}

export function approvePullRequest(view, cx) {
  const pr = view.githubPrTarget();
  if (!pr || view.approving || view.prApproved) return;

  if (!view.confirmApprove) {
    view.confirmApprove = true;
    view.actionStatus = `Confirm to approve ${pr.label} on GitHub (Esc to cancel)`;
    cx.notify();
    return;
  }

  view.confirmApprove = false;
  view.approving = true;
  view.actionStatus = `Approving ${pr.label}…`;
  cx.notify();

  const execOpts = pr.isUrl
    ? { timeout: 30000 }
    : { cwd: view.snapshot?.repoRoot || undefined, timeout: 30000 };

  cx.spawn(async (asyncCx) => {
    try {
      const res = await exec('gh', ['pr', 'review', pr.target, '--approve'], execOpts);
      if (res.code !== 0) {
        throw new Error((res.stderr || res.stdout || `gh exited with ${res.code}`).trim());
      }
      view.prApproved = true;
      view.actionStatus = `Approved ${pr.label} on GitHub`;
      notify({
        title: `${pr.label} approved`,
        body: view.snapshot?.source?.title || pr.target,
        level: 'success',
        timeout: 5000,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      view.actionStatus = `Approve failed: ${msg}`;
      notify({
        title: `Failed to approve ${pr.label}`,
        body: msg,
        level: 'error',
        timeout: 6000,
      });
    } finally {
      view.approving = false;
      asyncCx.notify();
    }
  });
}

export function openInCodiffApp(view, cx) {
  if (!view.snapshot) return;
  const args = buildCodiffOpenArgs(view.snapshot);
  const repoRoot = view.snapshot.repoRoot;

  view.actionStatus = 'Opening Codiff.app…';
  cx.notify();
  cx.spawn(async (asyncCx) => {
    try {
      const res = await exec('codiff', args, { cwd: repoRoot || undefined });
      if (res.code !== 0) {
        throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
      }
      view.actionStatus = 'Opened in Codiff.app';
    } catch (e) {
      view.actionStatus = `Open failed: ${e instanceof Error ? e.message : String(e)}`;
    }
    asyncCx.notify();
  });
}

export function shareWalkthrough(view, cx) {
  if (!view.snapshot || view.sharing) return;
  const args = buildCodiffShareArgs(view.snapshot);
  const repoRoot = view.snapshot.repoRoot;

  view.sharing = true;
  view.actionStatus = 'Sharing walkthrough…';
  cx.notify();

  cx.spawn(async (asyncCx) => {
    try {
      const res = await exec('codiff', args, { cwd: repoRoot || undefined, timeout: 60000 });
      if (res.code !== 0) {
        throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
      }
      const url = extractShareUrl(res.stdout);
      if (url) {
        await copyTextToClipboard(url);
        notify({ title: 'Codiff link copied', body: url, level: 'success', timeout: 6000 });
        view.actionStatus = `Copied: ${url}`;
      } else {
        view.actionStatus = 'Shared (no URL returned)';
      }
    } catch (e) {
      view.actionStatus = `Share failed: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      view.sharing = false;
      asyncCx.notify();
    }
  });
}

export function sendToAgent(view, cx) {
  const text = view.question.trim();
  if (!text || view.sending || !view.snapshot) return;
  const target = view.findAgentTarget();
  if (!target) {
    view.actionStatus = 'No live agent terminal found in Herdr.';
    cx.notify();
    return;
  }

  const formatted = buildAgentPrompt({
    snapshot: view.snapshot,
    entry: view.currentEntry(),
    totalStops: view.flatStops.length,
    focusedHunkId: view.focusedHunkId,
    text,
  });

  view.sending = true;
  view.actionStatus = `Sending to ${target.name} (${target.terminal})…`;
  cx.notify();

  cx.spawn(async (asyncCx) => {
    try {
      const res = await hc(['send', target.terminal, formatted]);
      if (res.code !== 0) {
        throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
      }
      view.question = '';
      view.input.set_value('');
      view.focusedHunkId = null;
      view.typing = false;
      view.handle.focus();
      view.actionStatus = `Sent to ${target.name} (${target.terminal})`;
      notify({
        title: `Sent to ${target.name}`,
        body: text.length > 80 ? `${text.slice(0, 79)}…` : text,
        level: 'info',
        timeout: 3000,
      });
    } catch (e) {
      view.actionStatus = `Send failed: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      view.sending = false;
      asyncCx.notify();
    }
  });
}
