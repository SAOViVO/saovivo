// End-to-end check on an isolated profile. The stream IPC is replaced by a counter.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
async function check() {
  const executablePath = path.resolve(process.argv[2]);
  const testFile = path.resolve(process.argv[3]);
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'saovivo-drafts-'));
  const env = { ...process.env, LOCALAPPDATA: dir, APPDATA: dir, CODEX_HOME: path.join(dir, 'codex') };
  delete env.ELECTRON_RUN_AS_NODE;
  const client = new Client({ name: 'qa', version: '1' });
  let app;
  try {
    await client.connect(new StdioClientTransport({
      command: executablePath, cwd: path.dirname(executablePath),
      args: [path.join(path.dirname(executablePath), 'resources', 'app.asar', 'scripts', 'saovivo-mcp.js')],
      env: { LOCALAPPDATA: dir, SystemRoot: process.env.SystemRoot, ELECTRON_RUN_AS_NODE: '1' }
    }));
    const names = (await client.listTools()).tools.map(t => t.name);
    assert(names.includes('crear_stream') && !names.some(n => /start|emitir|iniciar/.test(n)));
    const call = async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = result.content[0].text;
      assert(!result.isError, text);
      return JSON.parse(text);
    };
    const lookup = sesion => call('consultar_cola', { sesion });
    const create = args => call('crear_stream', args);
    const list = () => call('listar_streams');
    const before = await create({ titulo: 'Antes', proyecto: 'Pruebas', videos: [testFile], bucle: false });
    assert.match((await lookup(before.sesion)).estado, /Pendiente/);
    const launch = async () => {
      app = await _electron.launch({ executablePath, args: ['--user-data-dir=' + dir], env, timeout: 25000 });
      const page = await app.firstWindow();
      page.setDefaultTimeout(16000);
      page.on('pageerror', e => console.error('Page error:', e.stack));
      await app.evaluate(({ipcMain, app}, real) => {
        const { StreamEngine } = process.mainModule.require(app.getAppPath() + '/src/stream-engine.js');
        global.qaStarts = 0;
        ipcMain.removeHandler('stream:start');
        ipcMain.handle('stream:start', () => { global.qaStarts++; throw Error('QA: blocked'); });
        if (!real) {
          StreamEngine.prototype.ensureYouTubeRuntime = async () => {};
          StreamEngine.prototype.readSingleYouTube = async function(url) {
            const id = new URL(url).searchParams.get('v');
            if (id === 'bad00000000') throw Error('unavailable');
            return { id, url, title: 'Clip ' + id, duration: 25 };
          };
        }
        StreamEngine.prototype.prepare = async items => items.map(item => ({ id: item.id, ready: true }));
      }, process.env.SV_REAL_METADATA === '1');
      return page;
    };
    let page = await launch();
    const wait = async id => {
      await page.waitForFunction(id => document.querySelectorAll("#tree [data-session]").length > 0 && Array.from(document.querySelectorAll("#tree [data-session]")).some(s => s.dataset.session === id), id, { timeout: 180000 });
      await page.waitForFunction(() => !resolvingDraft);
      const data = await lookup(id);
      assert.equal(data.sesion.id, id);
      assert(!data.emitiendo);
      return data.sesion;
    };
    assert.equal((await wait(before.sesion)).cantidad, 1);
    const ids = ['0q-ZUDFx5Tw','XMpYu2jlGfo','hvJPXFeWmwA','6B3OayLO-XA','9ir1jZRTZWo'];
    const videos = ids.map(id => 'https://youtu.be/' + id);
    const options = { proyecto: 'Prueba de cola', titulo: 'Los cinco más vistos', videos: [...videos,videos[0]], bucle: true };
    const sent = await create(options);
    assert.equal(sent.repetidosOmitidos, 1);
    const verified = await call('consultar_cola', { sesion: sent.sesion, esperarSegundos: 30 });
    if (process.env.SV_REAL_METADATA !== '1') assert.equal(verified.sesion.cantidad, 5);
    const draft = await wait(sent.sesion);
    assert.equal(draft.proyecto, options.proyecto);
    assert.deepEqual(draft.clips.map(c => c.id), ids);
    assert.equal(draft.bucle, true);
    assert.equal((await list()).actual, draft.id);
    assert.equal((await lookup(before.sesion)).sesion.cantidad,1);
    console.log('New draft, five IDs, order, project, previous queue, loop OK', draft.segundosConocidos);
    const count = () => app.evaluate(() => global.qaStarts);
    assert.equal(await count(), 0);
    await page.waitForFunction(() => bufferIsReady());
    await page.evaluate(() => { state.streamKey = 'qa-never-broadcast'; });
    await page.locator('#streamButton').click();
    await page.locator('#startDraftConfirm[open]').waitFor();
    if (process.env.SV_QA_PREVIEW) await page.screenshot({path:process.env.SV_QA_PREVIEW});
    assert.equal(await count(), 0);
    await page.keyboard.press('Escape');
    await page.locator('#startDraftConfirm[open]').waitFor({state:'detached'});
    assert.equal(await count(), 0);
    await page.locator('#streamButton').click();
    await page.locator('#startDraftConfirm [value=start]').click();
    await page.waitForFunction(() => !state.preparing);
    assert.equal(await count(), 1);
    await page.evaluate(() => { state.streamKey = ''; state.streaming = true; state.activeIndex = 1; render(); });
    const copy = await create({ duplicarDe: draft.id, titulo: draft.titulo, bucle: false });
    const copied = await wait(copy.sesion);
    assert.deepEqual(copied.clips.map(c => c.id), ids);
    assert.equal(copied.titulo, draft.titulo + ' 2');
    assert.equal(copied.bucle, false);
    assert.equal((await list()).actual, draft.id);
    assert.deepEqual(await page.evaluate(() => [state.activeIndex, state.loop, state.queue.map(i=>i.id)]), [1,true,ids]);
    await page.evaluate(() => { state.streaming = false; state.activeIndex = -1; render(); });
    console.log('Manual confirmation only, cancellation and simulated live isolation OK');
    if (process.env.SV_REAL_METADATA !== '1') {
      const bad = await create({videos:[videos[0], 'https://youtu.be/bad00000000']});
      await page.locator('#draftNotice').getByText('Reintentar').waitFor();
      assert.equal((await lookup(bad.sesion)).posicionConError,2);
      assert.equal((await list()).sesiones.length,3);
      await page.locator('#draftNotice').getByText('Descartar').click();
      await page.waitForFunction(() => !resolvingDraft);
    }
    assert((await client.callTool({name:'crear_stream',arguments:{videos:['https://example.org/file.mp4']}})).isError);
    assert((await client.callTool({name:'crear_stream',arguments:{duplicarDe:draft.id,videos}})).isError);
    await app.close(); app = null;
    page = await launch();
    await wait(draft.id);
    assert.equal((await list()).sesiones.length, 3);
    assert.equal(await count(),0);
    console.log('Persistence without duplication or auto-start OK');
  } finally {
    if (app) await app.close();
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
check().catch(e => { console.error(e); process.exitCode = 1; });

