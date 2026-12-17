const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(process.env.LOCALAPPDATA, 'SAOViVO', 'inbox');
const valid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function paths(id) {
  if (!valid.test(id) || typeof id !== 'string') throw Error('Entrega inválida');
  return { video: path.join(root, id + '.mp4'), record: path.join(root, id + '.json') };
}

async function read(id) {
  const { record, video } = paths(id);
  const { title, source, receivedAt } = JSON.parse(await fs.readFile(record, 'utf8'));
  if (!(await fs.lstat(video)).isFile()) throw Error('Video inválido');
  return { id, title, source, receivedAt, url: pathToFileURL(video).href };
}

// Studio deliveries live outside the MP4 inbox watched by older releases.
const studioRoot = path.join(process.env.LOCALAPPDATA, 'SAOViVO Studio', 'links');
function canonicalVideo(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw Error('Enlace inválido');
  let id;
  if (u.hostname === 'youtu.be') id = u.pathname.slice(1);
  else if (['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)) {
    id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|live)\/([^/]+)$/)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) throw Error('Se necesita un enlace directo a un video de YouTube.');
  return 'https://www.youtube.com/watch?v=' + id;
}
async function readBatch(id) {
  if (!id.startsWith('yt-') || !valid.test(id.slice(3))) throw Error('Entrega inválida');
  const file = path.join(studioRoot, id + '.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!Array.isArray(data.urls) || !data.urls.length || data.urls.length > 50) throw Error('Lote inválido');
  return { id, title: data.title, urls: data.urls.map(canonicalVideo), receivedAt: data.receivedAt, source: 'Codex' };
}
async function readMontage(id) {
  if (!id.startsWith('montaje-') || !valid.test(id.slice(8))) throw Error('Montaje inválido');
  const data = JSON.parse(await fs.readFile(path.join(studioRoot, id + '.json'), 'utf8'));
  if (!Array.isArray(data.ending) || data.ending.length > 10) throw Error('Montaje inválido');
  const assets = [data.separator, ...data.ending];
  for (const item of assets) {
    if (typeof item.title !== 'string' || !(await fs.lstat(paths(item.id).video)).isFile()) throw Error('MP4 inválido');
  }
  return { id, title: 'Montaje · ' + data.separator.title, source: 'Codex', receivedAt: data.receivedAt,
    montage: { separator: data.separator.title, ending: data.ending.map(item => item.title), repeatAtEnd: data.repeatAtEnd === true },
    assets };
}
const { pendingChanges, finishChange } = require('./bridge-catalog');
function registerInbox(ipc, engine, publishCatalog) {
  const { registerDrafts, pendingDrafts } = require('./stream-drafts');
  registerDrafts(ipc, engine, canonicalVideo, paths);
  ipc.handle('inbox:list', async () => {
    await fs.mkdir(root, { recursive: true });
    const entries = (await fs.readdir(root)).filter(name => name.endsWith('.json'));
    const rows = await Promise.all(entries.map(name => read(name.slice(0,-5)).catch(() => null)));
    await fs.mkdir(studioRoot, { recursive: true });
    for (const name of await fs.readdir(studioRoot)) {
      if (name.endsWith('.json')) rows.push(await (name.startsWith('montaje-') ? readMontage(name.slice(0,-5)) : readBatch(name.slice(0,-5))).catch(() => null));
    }
    if (publishCatalog) await publishCatalog();
    rows.push(...await pendingChanges(), ...await pendingDrafts());
    return rows.filter(Boolean).sort((a, b) => (a.receivedAt || 0) - (b.receivedAt || 0));
  });
  ipc.handle('inbox:approve', async (_, id) => {
    if (id.startsWith('montaje-')) {
      const { assets } = await readMontage(id);
      const items = await engine.getLocalMetadata(assets.map(item => paths(item.id).video));
      return items.map((item, index) => ({ ...item, title: assets[index].title }));
    }
    if (id.startsWith('yt-')) {
      const { urls } = await readBatch(id);
      await engine.ensureYouTubeRuntime();
      const items = [];
      for (const url of urls) items.push({ ...await engine.readSingleYouTube(url), sourceType: 'youtube' });
      return items;
    }
    const { title } = await read(id);
    const [item] = await engine.getLocalMetadata([paths(id).video]);
    return { ...item, title };
  });
  ipc.handle('inbox:finish', async (_, id, reject) => {
    if (id.startsWith('cola-')) return finishChange(id);
    if (id.startsWith('montaje-')) {
      const { assets } = await readMontage(id);
      await fs.unlink(path.join(studioRoot, id + '.json'));
      if (reject === true) await Promise.all(assets.map(item => fs.unlink(paths(item.id).video)));
      return;
    }
    if (id.startsWith('yt-')) {
      await readBatch(id);
      return fs.unlink(path.join(studioRoot, id + '.json'));
    }
    const { video, record } = paths(id);
    await read(id);
    if (reject === true) await fs.unlink(video);
    await fs.unlink(record);
  });
}
module.exports = { root, paths, registerInbox, canonicalVideo, studioRoot };
