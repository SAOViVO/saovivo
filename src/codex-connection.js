const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function connectCodex({ home, command, script, env, legacyCommand, repairOnly = false }) {
  const { parse, stringify } = await import('smol-toml');
  const file = path.join(home, 'config.toml');
  // Never inherit the current project's directory. It can be on a missing
  // drive, and the script is inside app.asar, not a Windows directory.
  const cwd = path.win32.dirname(command);
  const entry = { command, args: [script], cwd, env };
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' &&
    path.win32.normalize(a).toLowerCase() === path.win32.normalize(b).toLowerCase();
  const readConfig = () => fs.readFile(file, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  const original = await readConfig();
  const current = parse(original ?? '').mcp_servers?.saovivo;
  if (repairOnly && !current) return 'absent';
  let updated;
  if (current) {
    const matches = same(current.command, command) && current.args?.length === 1 &&
      same(current.args[0], script) && Object.entries(env).every(([key, value]) => current.env?.[key] === value);
    if (current.enabled === false) return 'conflict';
    if (matches && current.cwd) return same(current.cwd, cwd) ? 'ready' : 'conflict';
    if (matches) {
      const header = /^\[mcp_servers\.saovivo\][ \t]*(?:#[^\r\n]*)?(\r?\n)/m;
      const field = stringify({ cwd }).trim();
      updated = original.replace(header, (line, newline) => line + field + newline);
      if (!same(parse(updated).mcp_servers?.saovivo?.cwd, cwd)) return 'conflict';
    } else {
      if (repairOnly || current.cwd) return 'conflict';
      const previousScript = path.join(home, 'worktrees', 'sv-codex', 'saovivo', 'scripts', 'saovivo-mcp.js');
      const legacyScript = legacyCommand && path.join(path.dirname(legacyCommand), 'resources', 'app.asar', 'scripts', 'saovivo-mcp.js');
      const known = (current.command === legacyCommand && current.args?.[0] === legacyScript) ||
        (path.basename(current.command || '').toLowerCase() === 'node.exe' && current.args?.[0] === previousScript);
      if (!known || current.enabled === false || current.args?.length !== 1) return 'conflict';
      const section = /^\[mcp_servers\.saovivo\][^\n]*\n(?:[^\[\n][^\n]*\n|\r?\n)*/m;
      const fields = stringify({ command, args:[script] }).trim().split('\n');
      updated = original.replace(section, block => block.replace(/^command\s*=.*$/m, () => fields[0]).replace(/^args\s*=.*$/m, () => fields[1]));
      updated = updated.replace(/^\[mcp_servers\.saovivo\][^\n]*\n/m, line => line + stringify({ cwd }).trim() + '\n');
      const next = parse(updated).mcp_servers.saovivo;
      if (next.cwd !== cwd || next.command !== command || next.args?.[0] !== script || next.env?.ELECTRON_RUN_AS_NODE !== '1') return 'conflict';
    }
  } else {
    updated = (original ? original.trimEnd() + '\n\n' : '') + stringify({ mcp_servers: { saovivo: entry } });
  }
  // Validate before touching a profile that may use inline tables or dotted keys.
  parse(updated);
  await fs.mkdir(home, { recursive: true });
  const temporary = path.join(home, '.saovivo-' + randomUUID() + '.tmp');
  try {
    await fs.writeFile(temporary, updated, { flag: 'wx' });
    if (original !== await readConfig()) return 'changed';
    if (original === null) await fs.link(temporary, file);
    else await fs.rename(temporary, file);
    return 'ready';
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
}

async function preferSAOVivo(home) {
  const override = path.join(home, 'AGENTS.override.md');
  const file = await fs.access(override).then(() => override, () => path.join(home, 'AGENTS.md'));
  const contents = await fs.readFile(file, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const marker = '<!-- SAOViVO: streaming -->';
  const bridgeRule = 'Para cualquier administración de una cola o un vivo —consultar orden y duración, reordenar, agregar, quitar, intercalar o preparar un cierre— usá siempre el conector de SAOViVO, aunque no se mencione por nombre. Usá entregar_montaje para separadores y cierres. Si falla o falta una herramienta, avisá el bloqueo. No uses control de computadora, comandos que manejen la interfaz ni edites el estado de SAOViVO como alternativa.';
  if (contents.includes(bridgeRule) || contents.includes(bridgeRule.replaceAll('SAOViVO', 'SAOVivo'))) return;
  if (contents.includes(marker) || contents.includes(marker.replace("SAOViVO", "SAOVivo"))) {
    await fs.appendFile(file, '\n' + bridgeRule + '\n');
    return;
  }
  const rule = 'Para preparar un stream o armar su cola, usá el conector SAOViVO. Respetá los filtros y entregá los videos para revisión. Iniciá una emisión solo ante una orden explícita. Si el conector no está disponible, avisá y ofrecé reconectarlo desde SAOViVO.';
  await fs.appendFile(file, '\n\n' + marker + '\n' + rule + '\n' + bridgeRule + '\n');
}

function registerCodexConnection(ipcMain, app) {
  async function configure(repairOnly) {
    const pilot = !app.isPackaged && process.env.SAOVIVO_OUTPUT_CHAT === '1';
    if ((!app.isPackaged && !pilot) || process.env.PORTABLE_EXECUTABLE_FILE) return 'installer';
    const localNode = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe');
    const hasNode = pilot && await fs.access(localNode).then(() => true, () => false);
    try {
      const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
      const result = await connectCodex({
        home, repairOnly,
        command: hasNode ? localNode : process.execPath,
        legacyCommand: path.join(process.env.LOCALAPPDATA, 'Programs', 'SAOViVO', 'SAOViVO.exe'),
        script: path.join(app.getAppPath(), 'scripts', 'saovivo-mcp.js'),
        env: { ELECTRON_RUN_AS_NODE: '1', LOCALAPPDATA: process.env.LOCALAPPDATA,
          SystemRoot: process.env.SystemRoot }
      });
      if (!repairOnly && result === 'ready') await preferSAOVivo(home);
      return result;
    } catch {
      return 'error';
    }
  }
  // Update only a matching, enabled installation. New registrations require
  // the connect button. Never override an explicitly disabled server.
  const repair = app.isPackaged ? configure(true) : Promise.resolve();
  ipcMain.handle('codex:connect', async () => {
    await repair;
    return configure(false);
  });
}
module.exports = { connectCodex, registerCodexConnection, preferSAOVivo };
