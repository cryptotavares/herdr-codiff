import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { VALID_AGENTS, VALID_PLACES } from './args.mjs';

const isExecutable = (filePath) => {
  try {
    return statSync(filePath).isFile() && (accessSync(filePath, constants.X_OK), true);
  } catch {
    return false;
  }
};

const findCodiffOnPath = (env = process.env, platform = process.platform) => {
  const names = platform === 'win32' ? ['codiff.cmd', 'codiff.exe', 'codiff'] : ['codiff'];
  for (const dir of (env.PATH || '').split(delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return null;
};

export const resolveCodiffAppRoot = (env = process.env, platform = process.platform) => {
  const candidates = [];
  if (env.CODIFF_APP_ROOT) {
    candidates.push(resolve(env.CODIFF_APP_ROOT));
  }
  const codiffBin = findCodiffOnPath(env, platform);
  if (codiffBin) {
    try {
      const realBin = realpathSync(codiffBin);
      candidates.push(resolve(dirname(realBin), '..'));
      candidates.push(resolve(dirname(realBin), 'resources', 'app'));
    } catch {
      // Ignore symlink resolution failures.
    }
  }
  candidates.push(
    '/Applications/Codiff.app/Contents/Resources/app',
    join(homedir(), 'Applications', 'Codiff.app', 'Contents', 'Resources', 'app'),
  );

  for (const dir of candidates) {
    if (existsSync(join(dir, 'electron', 'git-state.cjs'))) {
      return dir;
    }
  }
  return candidates[0] || '/Applications/Codiff.app/Contents/Resources/app';
};

export const readModConfig = (configPath) => {
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      return {
        defaultPlace: VALID_PLACES.has(parsed.defaultPlace) ? parsed.defaultPlace : 'right',
        theme:
          typeof parsed.theme === 'string' && parsed.theme.trim()
            ? parsed.theme.trim()
            : 'tokyo-night',
        colors: parsed.colors && typeof parsed.colors === 'object' ? parsed.colors : {},
      };
    }
  } catch {
    // Fall back to defaults.
  }
  return { defaultPlace: 'right', theme: 'tokyo-night', colors: {} };
};

export const writeModConfig = (configPath, next) => {
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
};

export const detectAgentKind = ({
  explicitKind,
  sessions,
  env = process.env,
  configuredBackend,
}) => {
  const explicit = (explicitKind || '').trim().toLowerCase();
  if (VALID_AGENTS.has(explicit)) return explicit;
  if (sessions.opencode || env.OPENCODE || env.AI_AGENT === 'opencode') return 'opencode';
  if (sessions.claude || env.CLAUDECODE || env.AI_AGENT === 'claude') return 'claude';
  if (sessions.codex || env.CODEX_SANDBOX || env.AI_AGENT === 'codex') return 'codex';
  if (sessions.pi || env.AI_AGENT === 'pi') return 'pi';
  return VALID_AGENTS.has(configuredBackend) ? configuredBackend : 'opencode';
};
