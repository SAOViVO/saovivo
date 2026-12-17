const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

test('isolated drafts never start the engine or enter the approval inbox', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saovivo-draft-'));
  const saved = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = dir;
  t.after(async () => {
    if (saved === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = saved;
    await fs.rm(dir, {recursive:true, force:true});
  });
  const { canonicalVideo, paths, registerInbox } = require('../src/inbox');
  const { createDraft, pendingStatus } = require('../src/stream-drafts');
  const { catalogWriter } = require('../src/bridge-catalog');
  const handlers = new Map();
  let failing = true;
  let starts = 0;
  const engine = {
    start() { starts++; },
    ensureYouTubeRuntime: async () => {},
    readSingleYouTube: async url => {
      if (failing && url.endsWith('B')) throw Error('offline');
      return { id: url.slice(-11), url };
    }
  };
  registerInbox({ handle: (name, fn) => handlers.set(name, fn) }, engine);
  const send = args => createDraft(args, async () => { throw Error('MP4 inválido'); }, canonicalVideo, paths);
  const progress = [];
  const event = { sender: { isDestroyed: () => false, send: (_, data) => progress.push(data.position) } };
  const a = 'https://youtu.be/abcdefghijA', b = 'https://youtu.be/abcdefghijB';
  const empty = await send({});
  assert.equal(empty.cantidad, 0);
  assert.equal(empty.bucle, true);
  await handlers.get('draft:finish')(event, empty.sesion, true);
  const result = await send({ videos:[a, b, canonicalVideo(a)], bucle:false });
  assert.equal(result.cantidad, 2);
  assert.equal(result.repetidosOmitidos, 1);
  const [row] = await handlers.get('inbox:list')();
  assert(row.draft);
  assert.equal(row.id, result.sesion);
  const resolve = () => handlers.get('draft:resolve')(event,row.id);
  assert.deepEqual(await resolve(), {failed:2});
  assert.equal((await pendingStatus(row.id)).posicionConError, 2);
  failing = false;
  const resolved = await resolve();
  assert.equal(resolved.loop, false);
  assert.deepEqual(resolved.items.map(i=>i.id), ['abcdefghijA','abcdefghijB']);
  assert.deepEqual(progress,[1,2,1,2]);
  await handlers.get('draft:finish')(event, row.id, false);
  assert.equal(await pendingStatus(row.id), null);
  await assert.rejects(send({videos:[a,'https://example.org/wrong']}));
  assert.deepEqual(await handlers.get('inbox:list')(), []);
  const write = catalogWriter(engine);
  const session = {id:result.sesion, stream:'Proyecto', title:'Prueba', queue:resolved.items, loop:false};
  await write({sessions:[session],current:session.id});
  const copy = await send({duplicarDe:session.id});
  assert.equal(copy.bucle, false);
  session.queue.reverse();
  await write({sessions:[session],current:session.id});
  assert.deepEqual(await handlers.get('draft:resolve')(event,copy.sesion), {failed:0});
  assert.equal(starts,0);
});
