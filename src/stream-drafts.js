const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { readCatalog } = require('./bridge-catalog');

// Separate from the old inbox so previous versions cannot assign a draft to a live session.
const directory = path.join(process.env.LOCALAPPDATA, 'SAOViVO Studio', 'bridge', 'drafts');
const name = z.string().trim().min(1).max(100);
const request = z.object({
  id: z.string().uuid(), title: name.optional(), project: name.optional(),
  loop: z.boolean(), receivedAt: z.number().int(), copy: z.string().uuid().optional(),
  revision: z.string().optional(), failed: z.number().int().optional(),
  videos: z.array(z.union([
    z.object({ url: z.string().max(2048) }),
    z.object({ id: z.string().uuid(), title: z.string().max(260) })
  ])).max(50)
});
const file = id => path.join(directory, z.string().uuid().parse(id) + '.json');
async function write(data) {
  const target = file(data.id);
  const temp = target + '.' + randomUUID() + '.tmp';
  await fs.mkdir(directory, { recursive: true });
  try {
    await fs.writeFile(temp, JSON.stringify(request.parse(data)), { flag: 'wx' });
    await fs.rename(temp, target);
  } finally { await fs.unlink(temp).catch(() => {}); }
}
async function read(id) {
  const draft = request.parse(JSON.parse(await fs.readFile(file(id), 'utf8')));
  if (draft.id !== id) throw Error('Solicitud inválida.');
  return draft;
}
function summary(d) {
  return { id: d.id, title: d.title || 'Nuevo stream', project: d.project, receivedAt: d.receivedAt,
    draft: true, failed: d.failed, copy: d.copy, count: d.videos.length };
}
async function pendingDrafts() {
  await fs.mkdir(directory, { recursive: true });
  const names = (await fs.readdir(directory)).filter(n => /^[a-f0-9-]{36}\.json$/.test(n));
  const rows = await Promise.all(names.map(n => read(n.slice(0,-5)).then(summary).catch(() => null)));
  return rows.filter(Boolean);
}
async function createDraft({ titulo, proyecto, bucle, videos = [], duplicarDe }, deliver, canonicalVideo, paths) {
  if (duplicarDe && videos.length) throw Error('Para duplicar, omití videos. Para una cola nueva, omití duplicarDe.');
  const draft = { id: randomUUID(), receivedAt: Date.now(), title: titulo, project: proyecto, videos: [] };
  let count = 0;
  if (duplicarDe) {
    const source = (await readCatalog()).sesiones.find(s => s.id === duplicarDe);
    if (!source) throw Error('Consultá listar_streams y elegí el ID del stream de origen.');
    draft.copy = source.id;
    draft.revision = source.revision;
    draft.project ||= source.proyecto;
    draft.title ||= (source.titulo.slice(0, 91) + ' (copia)');
    bucle ??= source.bucle;
    count = source.cantidad;
  }
  draft.loop = bucle ?? true;
  const seen = new Set();
  try {
    for (const video of videos) {
      if (/^https:\/\//i.test(video)) {
        const url = canonicalVideo(video);
        if (!seen.has(url)) draft.videos.push({ url });
        seen.add(url);
      } else {
        if (!/^[a-z]:[\\/][^:]+\.mp4$/i.test(video)) throw Error('Se necesita un enlace individual de YouTube o un MP4 local autorizado.');
        draft.videos.push(await deliver({ file: video }, true));
      }
    }
    await write(draft);
  } catch (error) {
    await Promise.allSettled(draft.videos.filter(v => v.id).map(v => fs.unlink(paths(v.id).video)));
    throw Error('No se entregó el stream. Revisá los enlaces y los MP4 locales.');
  }
  return { sesion: draft.id, estado: 'pendiente de creación en SAOViVO', cantidad: count + draft.videos.length,
    repetidosOmitidos: videos.length - draft.videos.length, bucle: draft.loop,
    siguiente: 'Consultá consultar_cola con este ID y esperarSegundos 30 para verificar la creación sin reenviar. Si SAOViVO está cerrado, se procesará al abrirlo. Solo el operador puede iniciar el vivo.' };
}
async function pendingStatus(id, seconds = 0) {
  const until = Date.now() + seconds * 1000;
  let d = await read(id).catch(() => null);
  while (d && d.failed === undefined && Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, Math.min(500, until - Date.now())));
    d = await read(id).catch(() => null);
  }
  if (!d) return null;
  return { sesion: { id: d.id, titulo: d.title, proyecto: d.project, bucle: d.loop },
    estado: d.failed !== undefined ? 'Error al preparar el borrador. Revisá o reintentá en SAOViVO.' : 'Pendiente de creación en SAOViVO',
    posicionConError: d.failed || undefined };
}
function registerDrafts(ipc, engine, canonicalVideo, paths) {
  ipc.handle('draft:resolve', async (event, id) => {
    const draft = await read(id);
    const items = [];
    let position = 0;
    try {
      if (draft.copy) {
        const source = (await readCatalog()).sesiones.find(s => s.id === draft.copy);
        if (!source || source.revision !== draft.revision) throw Error();
      }
      let runtime = false;
      for (const video of draft.videos) {
        position++;
        if (!event.sender.isDestroyed()) event.sender.send('draft:progress', { title: draft.title, position, total: draft.videos.length });
        if (video.url) {
          const url = canonicalVideo(video.url);
          if (!runtime) { await engine.ensureYouTubeRuntime(); runtime = true; }
          items.push({ ...await engine.readSingleYouTube(url), sourceType: 'youtube' });
        } else {
          const [item] = await engine.getLocalMetadata([paths(video.id).video]);
          items.push({ ...item, title: video.title });
        }
      }
      return { id, title: draft.title, project: draft.project, loop: draft.loop, copy: draft.copy, items };
    } catch {
      await write({ ...draft, failed: position });
      return { failed: position };
    }
  });
  ipc.handle('draft:finish', async (_, id, reject) => {
    const draft = await read(id);
    await fs.unlink(file(id));
    if (reject === true) {
      await Promise.allSettled(draft.videos.filter(v => v.id).map(v => fs.unlink(paths(v.id).video)));
    }
  });
}
module.exports = { createDraft, pendingStatus, pendingDrafts, registerDrafts };
