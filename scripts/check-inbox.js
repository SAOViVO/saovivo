// Run from the repo root with two private MP4 paths.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { _electron } = require('playwright-core');

async function check() {
  const [first, second] = process.argv.slice(2).map(file => path.resolve(file));
  assert(first && second && first !== second);
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'saovivo-test-'));
  const client = new Client({ name: 'qa', version: '1' });
  let app;
  try {
    const packagedExe = process.argv[4] && path.resolve(process.argv[4]);
    await client.connect(new StdioClientTransport({
      command: packagedExe || process.execPath,
      args: [packagedExe ? path.join(path.dirname(packagedExe), 'resources', 'app.asar', 'scripts', 'saovivo-mcp.js') : 'scripts/saovivo-mcp.js'],
      env: { LOCALAPPDATA: dir, SystemRoot: process.env.SystemRoot,
        ...(packagedExe && { ELECTRON_RUN_AS_NODE: '1' }) }
    }));
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), ['entregar_mp4', 'entregar_youtube', 'entregar_montaje', 'usos_saovivo', 'listar_streams', 'consultar_cola', 'proponer_cola', 'crear_stream']);
    assert.match(client.getInstructions(), /preguntale al usuario si quiere que la pieza se repita en bucle/);
    assert.match((await client.listTools()).tools[0].description, /confirmá la duración total al aire/);
    const send = (file, title) => client.callTool({
      name: 'entregar_mp4', arguments: { file, title, source: 'Astra' }
    });
    const result = await send(first, 'San Siro');
    assert(!result.isError, JSON.stringify(result));
    console.log('MCP OK');
    const bootstrap = path.join(dir, 'launch.js');
    fs.writeFileSync(bootstrap, [
      "const { app } = require('electron');",
      "app.setPath('userData', __dirname);",
      "app.setPath('documents', __dirname);",
      'const { StreamEngine } = require(' + JSON.stringify(require.resolve('../src/stream-engine')) + ');',
      'StreamEngine.prototype.ensureYouTubeRuntime = async () => {};',
      "StreamEngine.prototype.readSingleYouTube = async url => ({ id: new URL(url).searchParams.get('v'), title: 'YouTube QA', url, duration: 24 });",
      'const prepare = StreamEngine.prototype.prepare;',
      "StreamEngine.prototype.prepare = function(items) { return prepare.call(this, items.filter(item => item.sourceType === 'local')); };",
      'require(' + JSON.stringify(require.resolve('../src/main')) + ');'
    ].join('\n'));
    const sdk = path.join(dir, 'fake.mjs');
    fs.writeFileSync(sdk, "export function createChatGPT(){return {getSession:async()=>({status:'connected',sharing:true}),listModels:async()=>[{slug:'mini'}],streamResponse:async({input})=>({text:JSON.stringify({action:'answer',message:JSON.parse(input).historial.length?'Respuesta con contexto':'Primera respuesta'})})}}");
    app = await _electron.launch({ args: [bootstrap], env: { ...process.env, LOCALAPPDATA: dir, CODEX_HOME: path.join(dir, 'codex'), SAOVIVO_OUTPUT_CHAT:'1', SAOVIVO_SIWC_MODULE:sdk } });
    const page = await app.firstWindow();
    page.setDefaultTimeout(9000);
    page.on('pageerror', e => console.error(e.message));
    const click = id => page.locator('#' + id).click();
    const queue = page.locator('.queue-item');
    await page.locator('.chat-feed').getByText(/Comprobando la cola/).waitFor();
    const review = page.locator('.review-row');
    await review.getByText('Por aprobar').waitFor();
    assert.equal(await queue.count(), 0);
    assert(await page.locator('#streamButton').isDisabled());
    await page.getByText('Ver video', { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#reviewPreview video')?.currentTime > 0);
    console.log('Preview', await page.locator('#reviewPreview video').evaluate(v => v.duration));
    await click('newStream');
    assert.match(await page.locator('#name').inputValue(), /^Proyecto nuevo$/);
    await page.locator('#name').fill('Prueba');
    await page.locator('#naming button[value="ok"]').click();
    async function local(file, count) {
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, file);
      await click('loadContent');
      await click('addLocalButton');
      await queue.nth(count - 1).waitFor();
    }
    await local(second, 1);
    await review.locator('select').selectOption({index:1});
    await review.getByText('Aprobar video').click();
    await review.waitFor({ state: 'detached' });
    await local(first, 3);
    assert.match(await queue.nth(1).innerText(), /San Siro/i);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    assert.equal(saved.queue.length, 3);
    assert.equal(saved.queue[1].title, 'San Siro');
    assert.equal(saved.queue[0].localPath, second);
    assert.equal(saved.queue[2].localPath, first);
    console.log('Local + approval + local OK');
    await page.evaluate(async () => {
      for (let i = 0; i < 30; i++) {
        state.queue.push({ id: 'test-' + i, title: 'Test ' + i, duration: 20, sourceType: 'youtube', prepareStatus: 'ready' });
      }
      await persistAndSyncQueue();
      render();
      document.querySelector('#queueList').scrollTop = 90;
    });
    const position = await page.locator('#queueList').evaluate(e => e.scrollTop);
    assert(!(await send(second, 'Otra pieza')).isError);
    await page.getByText('Por aprobar · Sin asignar · Otra pieza').waitFor();
    assert.equal(await review.count(), 1);
    assert(await page.evaluate(position => {
      const list = document.querySelector('#queueList');
      return Math.abs(list.scrollTop - position) < 1 && document.querySelector('.review-row').getBoundingClientRect().top > list.getBoundingClientRect().bottom;
    }, position));
    assert(await page.locator('.chat-feed').isVisible());
    const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).queue;
    assert.equal(stored().length, 33);
    const { StreamEngine } = require('../src/stream-engine');
    async function simulate(expected) {
      const calls = [];
      const engine = Object.assign(Object.create(StreamEngine.prototype), {
        queue: stored(), isStreaming: true, activeItemId: 'test-29', loop: true,
        logActionRequested() {}, logActionCompleted() {}, emit() {},
        startPlaybackAt: async i => { calls.push(i); return true; },
        stop: async () => calls.push('stop')
      });
      await engine.advancePlayback(engine.activeItemId);
      await engine.navigate('next');
      engine.loop = false;
      await engine.advancePlayback(engine.activeItemId);
      assert.deepEqual(calls, expected);
    }
    await simulate([0, 0, 'stop']);
    await page.getByText('Ver video', { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#reviewPreview video')?.currentTime > 0);
    assert(await review.evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector('#queueList').getBoundingClientRect().bottom + 1));
    await review.locator('select').selectOption({index:1});
    await review.getByText('Aprobar video').click();
    await review.waitFor({ state: 'detached' });
    assert.equal(stored().length, 34);
    assert.equal(stored()[33].title, 'Otra pieza');
    await simulate([33, 33, 33]);
    console.log('Offscreen arrival, preview, auto, loop and manual OK');
    assert(!(await send(second, 'Descartable')).isError);
    await review.getByText('Descartar').click();
    await review.waitFor({ state: 'detached' });
    assert(fs.existsSync(second));
    assert.equal(await queue.count(), 34);
    const bad = path.join(dir, 'bad.mp4');
    fs.writeFileSync(bad, '1234ftyp1234');
    assert((await send(bad)).isError);
    assert((await send('https://example.org/file.mp4')).isError);
    assert.equal(fs.readdirSync(path.join(dir, 'SAOViVO','inbox')).length, 2);
    console.log('Reject + invalid files OK');
    await click('loadContent');
    await click('youtubeChoice');
    await page.fill('#urlInput', 'https://example.org/');
    await click('addButton');
    await page.waitForFunction(() => !document.querySelector('#loadContent').disabled);
    assert.equal(await queue.count(), 34);
    await page.getByText(/acepta solamente links de YouTube/).waitFor();
    await click('loadContent');
    await click('youtubeChoice');
    await page.fill('#urlInput', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    await click('addButton');
    await queue.nth(34).waitFor();
    assert.match(await queue.nth(34).innerText(), /YouTube QA/i);
    console.log('YouTube validation + simulated metadata OK');
    await click('modifyButton');
    const removeAll = page.locator('[data-action="remove-all"]');
    const confirmation = page.locator('#removeAllConfirm');
    await removeAll.click();
    await confirmation.waitFor();
    const cancel = confirmation.getByRole('button', { name: 'No', exact: true });
    assert(await cancel.evaluate(button => document.activeElement === button));
    await cancel.click();
    assert.equal(await queue.count(), 35);
    await removeAll.click();
    await page.keyboard.press('Escape');
    assert.equal(await queue.count(), 35);
    await removeAll.click();
    await confirmation.getByRole('button', { name: 'Sí', exact: true }).click();
    await queue.first().waitFor({ state: 'detached' });
    assert.deepEqual(stored(), []);
    if (await page.locator('#modifyButton').evaluate(button => button.classList.contains('editing'))) await click('modifyButton');
    for (const question of ['Explicá cómo funciona un bucle', 'Dame otro ejemplo']) {
      await page.locator('#outputChatMessage').fill(question);
      await page.locator('#outputChatMessage').press('Enter');
      await page.locator('.chat-assistant').filter({hasText:question.startsWith('Dame')?'Respuesta con contexto':'Primera respuesta'}).waitFor();
    }
    const urls = Array.from({length:6}, (_, i) => 'https://youtu.be/abc1234567' + i);
    const batch = await client.callTool({name:'entregar_youtube',arguments:{ urls: [...urls, urls[0]], title:'Seis enlaces QA' }});
    assert(!batch.isError);
    await review.getByText('Seis enlaces QA', {exact:false}).waitFor();
    await review.locator('select').selectOption({index:1});
    await review.getByText('Aprobar video').click();
    await queue.nth(5).waitFor();
    assert.deepEqual(stored().map(item=>item.id), urls.map(url=>url.slice(-11)));
    const montage = await client.callTool({name:'entregar_montaje',arguments:{
      separador:{file:first,title:'Separador CAN'},
      cierre:[{file:second,title:'San Siro final'}],
      repetirSeparadorAlFinal:true
    }});
    assert(!montage.isError);
    await review.getByText('Montaje · Separador CAN', {exact:false}).waitFor();
    await review.locator('select').selectOption({index:1});
    await review.getByText('Revisar orden').click();
    assert.equal(await page.locator('#reviewPreview li').count(),13);
    assert.deepEqual(stored().map(item=>item.id),urls.map(url=>url.slice(-11)));
    await review.getByText('Aprobar montaje').click();
    await review.waitFor({state:'detached'});
    assert.equal(stored().length,13);
    assert.equal(new Set(stored().map(item=>item.id)).size,13);
    assert.equal(stored()[1].title,'Separador CAN');
    assert.equal(stored()[11].title,'San Siro final');
    assert.equal(stored()[12].title,'Separador CAN');
    const inspect = await client.callTool({name:'consultar_cola',arguments:{}});
    const session = JSON.parse(inspect.content[0].text).sesion;
    assert.equal(session.cantidad,13);
    assert(!inspect.content[0].text.includes('localPath'));
    const order = session.clips.slice(1).reverse().map(item => item.id);
    const args = {sesion:session.id,revision:session.revision,orden:order,quitar:[session.clips[0].id],bucle:false};
    const proposed = await client.callTool({name:'proponer_cola',arguments:args});
    assert(!proposed.isError,proposed.content[0].text);
    await review.getByText('Revisar cambios').click();
    assert.equal(stored().length,13);
    await review.getByText('Aprobar cambios').click();
    await review.waitFor({state:'detached'});
    assert.deepEqual(stored().map(item=>item.id),order);
    assert((await client.callTool({name:'proponer_cola',arguments:args})).isError);
    console.log('Consulta, aprobación, reordenamiento, baja y rechazo de propuesta obsoleta OK');
    console.log('Montaje MCP: seis videos intercalados, San Siro y separador al cierre');
    console.log('Conversación de dos turnos y MCP → Studio con seis links OK');
    console.log('Remove all: No, Escape and Yes OK');
  } finally {
    if (app) await app.close();
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
