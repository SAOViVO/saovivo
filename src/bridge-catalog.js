const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const directory = path.join(process.env.LOCALAPPDATA, 'SAOViVO Studio', 'bridge');
const catalog = path.join(directory, 'catalog.json');
const proposals = path.join(directory, 'proposals');

async function publish(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  await fs.writeFile(temp, JSON.stringify(value), { flag: 'wx' });
  await fs.rename(temp, file);
}

// Only export the fields the operator needs. Never export paths, keys or chat.
function describe(session) {
  const clips = session.queue.map(item => ({
    id: item.id, titulo: item.title, fuente: item.localPath ? 'MP4' : 'YouTube',
    segundos: !item.isLive && item.duration > 0 ? Number(item.duration) : null,
    directo: Boolean(item.isLive), preparacion: item.prepareStatus
  }));
  const revision = createHash('sha256').update(JSON.stringify([session.id, session.loop, clips.map(c => c.id)])).digest('hex');
  return { id:session.id, proyecto:session.stream, titulo:session.title, inicio:session.started, fin:session.ended,
    bucle:session.loop, revision, clips, cantidad:clips.length,
    segundosConocidos:clips.reduce((sum,c) => sum + (c.segundos || 0), 0),
    duracionCompleta:clips.every(c => c.segundos !== null) };
}

function catalogWriter(engine) {
  let writes = Promise.resolve();
  let sessions = [];
  let current;
  let lastStatus;
  return library => {
    if (library) {
      sessions = library.sessions.map(describe);
      current = library.current;
    }
    const data = { actualizado:Date.now(), actual:current, sesiones:sessions,
      emitiendo:engine.isStreaming, senal:engine.isStreaming && engine.liveConfirmed,
      clipActivo:engine.isStreaming ? engine.activeItemId : null };
    const status = JSON.stringify([data.emitiendo, data.senal, data.clipActivo]);
    const touch = !library && status === lastStatus;
    lastStatus = status;
    writes = writes.then(() => {
      if (!touch) return publish(catalog, data);
      const now = new Date();
      return fs.utimes(catalog, now, now);
    }).catch(() => { lastStatus = null; });
    return writes;
  };
}

async function readCatalog() {
  const data = JSON.parse(await fs.readFile(catalog, 'utf8'));
  data.actualizado = (await fs.stat(catalog)).mtimeMs;
  data.reciente = Date.now() - data.actualizado < 12000;
  if (!data.reciente) {
    data.emitiendo = null;
    data.senal = null;
    data.clipActivo = null;
  }
  return data;
}

async function propose({ sesion, revision, orden, quitar = [], bucle }) {
  const data = await readCatalog();
  const target = data.sesiones.find(s => s.id === sesion);
  if (!target || target.fin || target.revision !== revision) throw Error('Consultá la cola editable actualizada.');
  const before = target.clips.map(c => c.id);
  const kept = before.filter(id => !quitar.includes(id));
  const after = orden ?? kept;
  if (quitar.some(id => !before.includes(id)) || new Set(after).size !== after.length ||
      after.length !== kept.length || after.some(id => !kept.includes(id))) throw Error('Enviá todos los IDs conservados una sola vez. Indicá cada baja en quitar.');
  if (JSON.stringify(before) === JSON.stringify(after) && (bucle ?? target.bucle) === target.bucle) throw Error('La cola ya coincide con el pedido.');
  const active = data.actual === sesion && data.emitiendo;
  const position = before.indexOf(data.clipActivo);
  if (active && (position < 0 || before.slice(0, position + 1).some((id,i) => after[i] !== id))) throw Error('Conservá los clips hasta el que está al aire inclusive.');
  const id = 'cola-' + randomUUID();
  const change = { sesion, before, after, previousLoop:target.bucle, loop:bucle ?? target.bucle,
    active:active ? data.clipActivo : null };
  await publish(path.join(proposals,id + '.json'), { id, change, receivedAt:Date.now(), title:'Editar cola · ' + target.titulo, source:'Codex' });
  return { propuesta:id, estado:'por aprobar', cantidad:after.length, eliminados:quitar.length, bucle:change.loop };
}

async function pendingChanges() {
  await fs.mkdir(proposals, { recursive:true });
  const names = (await fs.readdir(proposals)).filter(name => /^cola-[a-f0-9-]{36}\.json$/.test(name));
  return Promise.all(names.map(async name => JSON.parse(await fs.readFile(path.join(proposals,name),'utf8'))));
}

async function finishChange(id) {
  if (!/^cola-[a-f0-9-]{36}$/.test(id)) throw Error('Propuesta inválida');
  await fs.unlink(path.join(proposals,id + '.json'));
}

module.exports = { catalogWriter, readCatalog, propose, pendingChanges, finishChange };
