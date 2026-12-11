export const VALID_PLACES = new Set(['right', 'down', 'tab']);
export const VALID_AGENTS = new Set(['opencode', 'claude', 'codex', 'pi']);
export const BUILT_IN_THEMES = [
  'tokyo-night',
  'github-dark',
  'catppuccin',
  'github-light',
  'herdr',
];

export const formatHelpText = () => `codiff-herdr — open a Codiff walkthrough inside a Herdr.app split pane or tab

Usage:
  codiff-herdr --file <walkthrough.json> [options] [target...] [repo-path]
  codiff-herdr [options] [target...] [repo-path]
  codiff-herdr --set-place <right|down|tab>
  codiff-herdr --set-theme <name>
  codiff-herdr --themes
  codiff-herdr --guide

Options:
  --file <path>              Pre-authored Codiff v4 narrative walkthrough JSON.
  --place <right|down|tab>   Override placement (default from config.json: "right").
  --set-place <place>        Persist default placement ("right", "down", or "tab").
  --theme <name>             Override pane theme for this walkthrough.
  --set-theme <name>         Persist default pane theme (built-in or any Herdr theme).
  --themes                   List built-in Codiff pane themes.
  --name <title>             Tab title when --place tab is used.
  --pane <pane-id>           Herdr pane to split from (default: current agent pane).
  --terminal <terminal-id>   Agent hc terminal id for "Ask agent" (default: $HC_TERMINAL_ID).
  --agent <kind>             Agent kind: opencode | claude | codex | pi (auto-detected).
  --opencode-session <id>    OpenCode session id (default: $OPENCODE_SESSION_ID).
  --claude-session <id>      Claude Code session id.
  --codex-session <id>       Codex session id.
  --pi-session <id>          Pi session id.
  --snapshot-only            Write resolved snapshot JSON and print its path without opening Herdr.
  --guide                    Print Codiff's walkthrough authoring guide and schema.
  -h, --help                 Show this help message.

Examples:
  codiff-herdr --file /tmp/walkthrough.json pr 123 /path/to/repo
  codiff-herdr --file /tmp/walkthrough.json --place tab --theme github-dark main
  codiff-herdr pr 123
  codiff-herdr --set-place tab
  codiff-herdr --set-theme github-dark
`;

const VALUE_FLAGS = {
  '--file': 'walkthroughFile',
  '--place': 'place',
  '--set-place': 'setPlace',
  '--theme': 'themeName',
  '--set-theme': 'setTheme',
  '--name': 'tabName',
  '--pane': 'pane',
  '--terminal': 'terminal',
  '--agent': 'agentKind',
  '--opencode-session': 'opencodeSession',
  '--claude-session': 'claudeSession',
  '--codex-session': 'codexSession',
  '--pi-session': 'piSession',
};

export const parseCliArgs = (argv) => {
  const result = {
    agentKind: '',
    claudeSession: '',
    codexSession: '',
    forwarded: [],
    listThemes: false,
    opencodeSession: '',
    pane: '',
    piSession: '',
    place: '',
    setPlace: '',
    setTheme: '',
    showGuide: false,
    showHelp: false,
    snapshotOnly: false,
    tabName: '',
    terminal: '',
    themeName: '',
    walkthroughFile: '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      result.showHelp = true;
      continue;
    }
    if (arg === '--themes') {
      result.listThemes = true;
      continue;
    }
    if (arg === '--guide' || arg === '--walkthrough-guide') {
      result.showGuide = true;
      continue;
    }
    if (arg === '--snapshot-only' || arg === '--dry-run') {
      result.snapshotOnly = true;
      continue;
    }

    if (VALUE_FLAGS[arg]) {
      result[VALUE_FLAGS[arg]] = argv[i + 1] || '';
      i += 1;
      continue;
    }

    const eqIndex = arg.indexOf('=');
    if (eqIndex > 0) {
      const flag = arg.slice(0, eqIndex);
      if (VALUE_FLAGS[flag]) {
        result[VALUE_FLAGS[flag]] = arg.slice(eqIndex + 1);
        continue;
      }
    }

    result.forwarded.push(arg);
  }

  return result;
};
