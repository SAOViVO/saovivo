const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { connectCodex } = require('../src/codex-connection');

test('adds the installed bridge once and preserves existing Codex settings', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'saovivo-codex-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const file = path.join(home, 'config.toml');
  const existing = '# Comentario de usuario\n[mcp_servers.other]\ncommand = "other"\n';
  await fs.writeFile(file, existing);
  const options = { home, command: 'C:\\Program Files\\SAOViVO\\SAOViVO.exe',
    script: 'C:\\Program Files\\SAOViVO\\resources\\app.asar\\scripts\\saovivo-mcp.js',
    env: { ELECTRON_RUN_AS_NODE: '1' } };
  assert.equal(await connectCodex(options), 'ready');
  const updated = await fs.readFile(file, 'utf8');
  assert(updated.startsWith(existing));
  assert.equal(await connectCodex(options), 'ready');
  assert.equal(await connectCodex({ ...options, command: 'different.exe' }), 'conflict');
  assert.equal(await fs.readFile(file, 'utf8'), updated);
});

test('migrates a Windows bridge when the chat directory is missing, preserving other settings', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'saovivo-codex-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const file = path.join(home, 'config.toml');
  const command = 'C:\\Users\\Test User\\Programs\\SAOViVO.exe';
  const script = 'C:\\Users\\Test User\\Programs\\resources\\app.asar\\scripts\\saovivo-mcp.js';
  const options = { home, command, script, env: { ELECTRON_RUN_AS_NODE: '1' }, repairOnly: true };
  assert.equal(await connectCodex(options), 'absent');
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  const header = '[mcp_servers.saovivo]\r\n';
  const old = '# Other project\r\n' + header + 'command = ' + JSON.stringify(command.toLowerCase()) +
    '\r\nargs = [\r\n' + JSON.stringify(script) + ' ]\r\n[mcp_servers.saovivo.env]\r\nELECTRON_RUN_AS_NODE = "1"\r\n';
  await fs.writeFile(file, old);
  assert.equal(await connectCodex(options), 'ready');
  const repaired = await fs.readFile(file, 'utf8');
  assert.equal(repaired.replace(/^cwd = .*\r\n/m, ''), old);
  assert.equal(require('smol-toml').parse(repaired).mcp_servers.saovivo.cwd, path.win32.dirname(command));
  assert.equal(await connectCodex(options), 'ready');
  assert.equal(await fs.readFile(file, 'utf8'), repaired);
  for (const setting of ['enabled = false', 'cwd = "D:/custom"']) {
    const custom = old.replace(header, header + setting + '\r\n');
    await fs.writeFile(file, custom);
    assert.equal(await connectCodex(options), 'conflict');
    assert.equal(await fs.readFile(file, 'utf8'), custom);
  }
});

test('one ChatGPT connection registers the local bridge without a checkbox', async () => {
  const chat = await fs.readFile(path.join(__dirname, '../src/renderer/output-chat.js'), 'utf8');
  assert.doesNotMatch(chat, /bridgeChoice|linkCodex|type="checkbox"/);
  assert.match(chat, /if \(sharing\) await ensureBridge\(true\)/);
  assert.match(chat, /if \(status.sharing\) ensureBridge\(false\)/);
});
