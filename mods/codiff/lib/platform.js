import { exec, panes, readTextFile, terminals, window } from 'herdr';

const KNOWN_AGENT_KEYS = new Set(['opencode', 'claude', 'claude-code', 'codex', 'pi']);
const FALLBACK_CHAR_CHUNK = 250_000;
const NODE_READ_SLICE_SCRIPT = [
  'const fs=require("fs");',
  'const s=fs.readFileSync(process.argv[1],"utf8");',
  'const start=Number(process.argv[2]);',
  'const len=Number(process.argv[3]);',
  'process.stdout.write(JSON.stringify({total:s.length,chunk:s.slice(start,start+len)}));',
].join('');

export function isAgentPane(pane) {
  if (!pane?.terminal) return false;
  if (pane.program?.agent) return true;
  const key = String(pane.program?.key || '').toLowerCase();
  const app = String(pane.app || '').toLowerCase();
  const name = String(pane.program?.name || '').toLowerCase();
  return (
    KNOWN_AGENT_KEYS.has(key) ||
    KNOWN_AGENT_KEYS.has(app) ||
    name.includes('opencode') ||
    name.includes('claude') ||
    name.includes('codex')
  );
}

export function formatAgentName(paneMatch, fallbackKind) {
  const fromPane = paneMatch?.program?.name;
  if (fromPane && !paneMatch?.program?.shell) return fromPane;
  const kind = String(fallbackKind || paneMatch?.app || '').toLowerCase();
  if (kind.includes('claude')) return 'Claude Code';
  if (kind.includes('codex')) return 'Codex';
  if (kind === 'pi') return 'Pi';
  if (kind.includes('opencode')) return 'OpenCode';
  return 'Agent';
}

export function findAgentTarget(snapshot) {
  const allPanes = panes();
  const allTerms = terminals();
  const liveTermIds = new Set(allTerms.map((t) => t.address));
  const snapAgent = snapshot?.agent || snapshot?.opencode;

  const preferredTerm = snapAgent?.terminalId;
  if (preferredTerm && liveTermIds.has(preferredTerm)) {
    const paneMatch = allPanes.find((p) => p.terminal === preferredTerm);
    return {
      terminal: preferredTerm,
      pane: paneMatch?.pane || snapAgent?.paneId || null,
      status: paneMatch?.status || null,
      name: formatAgentName(paneMatch, snapAgent?.kind),
    };
  }

  const myPane =
    allPanes.find((p) => p.mod === 'codiff' && p.focused) ||
    allPanes.find((p) => p.mod === 'codiff');
  if (myPane) {
    const sibling = allPanes.find((p) => p.tab === myPane.tab && isAgentPane(p));
    if (sibling) {
      return {
        terminal: sibling.terminal,
        pane: sibling.pane,
        status: sibling.status,
        name: formatAgentName(sibling),
      };
    }
  }

  const anyAgent = allPanes.find((p) => isAgentPane(p));
  if (anyAgent) {
    return {
      terminal: anyAgent.terminal,
      pane: anyAgent.pane,
      status: anyAgent.status,
      name: formatAgentName(anyAgent),
    };
  }

  return null;
}

export function copyTextToClipboard(text) {
  const platform = window()?.platform || 'macos';
  if (platform === 'windows') {
    return exec('powershell', [
      '-NoProfile',
      '-Command',
      'Set-Clipboard -Value $args[0]',
      text,
    ]).catch(() => {});
  }
  if (platform === 'linux') {
    return exec('sh', [
      '-c',
      'if command -v wl-copy >/dev/null 2>&1; then printf "%s" "$1" | wl-copy; elif command -v xclip >/dev/null 2>&1; then printf "%s" "$1" | xclip -selection clipboard; elif command -v xsel >/dev/null 2>&1; then printf "%s" "$1" | xsel --clipboard --input; fi',
      '_',
      text,
    ]).catch(() => {});
  }
  return exec('sh', ['-c', 'printf "%s" "$1" | pbcopy', '_', text]).catch(() => {});
}

export function openExternalUrl(url) {
  const platform = window()?.platform || 'macos';
  if (platform === 'windows') {
    return exec('cmd', ['/c', 'start', '', url]).catch(() => {});
  }
  if (platform === 'linux') {
    return exec('xdg-open', [url]).catch(() => {});
  }
  return exec('open', [url]).catch(() => {});
}

export async function readTextFileSafe(filePath) {
  try {
    return await readTextFile(filePath);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!/exceeds\s+1\s*mib|too\s+large/i.test(msg)) {
      throw error;
    }
  }

  // Fallback for legacy/monolithic files larger than Herdr's 1 MiB readTextFile limit:
  // read in UTF-8 character slices via Node so each IPC stdout payload stays well under 1 MiB.
  const parts = [];
  let offset = 0;
  for (;;) {
    const res = await exec(
      'node',
      ['-e', NODE_READ_SLICE_SCRIPT, filePath, String(offset), String(FALLBACK_CHAR_CHUNK)],
      { timeout: 15000 },
    );
    if (res.code !== 0) {
      throw new Error((res.stderr || res.stdout || `node exited with ${res.code}`).trim());
    }
    const { total, chunk } = JSON.parse(res.stdout);
    parts.push(chunk);
    offset += chunk.length;
    if (offset >= total || chunk.length === 0) {
      break;
    }
  }
  return parts.join('');
}

