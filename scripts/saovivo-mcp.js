const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { root, paths, studioRoot, canonicalVideo } = require('../src/inbox');

async function deliver({ file, title, source }, staged = false) {
  if (!/^[a-z]:[\\/][^:]+\.mp4$/i.test(file)) throw Error();
  // Check drive type before touching a potentially mapped network path.
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const drive = file[0].toUpperCase();
  await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    "if ([IO.DriveInfo]::new('" + drive + "').DriveType -notin 'Fixed','Removable') { exit 1 }"
  ], { windowsHide: true, timeout: 10000 });
  const local = path.resolve(file);
  for (let p = local; ; p = path.dirname(p)) {
    const stat = await fs.lstat(p);
    if (stat.isSymbolicLink() || (p === local && (!stat.isFile() || !stat.size))) throw Error();
    if (path.dirname(p) === p) break;
  }
  await fs.mkdir(root, { recursive: true });
  const id = randomUUID();
  const { video, record } = paths(id);
  await fs.copyFile(local, video, fs.constants.COPYFILE_EXCL);
  try {
    const handle = await fs.open(video, 'r');
    const header = Buffer.alloc(12);
    try { await handle.read(header); } finally { await handle.close(); }
    if (header.toString('ascii', 4, 8) !== 'ftyp' || header.toString('ascii', 8, 12) === 'qt  ') throw Error();
    await exec(require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked'), ['-nostdin','-v','error','-xerror',
      '-protocol_whitelist','file','-f','mov','-i',video,'-map','0:V:0',
      '-an','-f','null','-'], { windowsHide: true, timeout: 120000 });
    const name = title || path.parse(local).name;
    if (staged) return { id, title: name };
    await fs.writeFile(record + '.tmp', JSON.stringify({
      title: name, source, receivedAt: Date.now()
    }), { flag: 'wx' });
    await fs.rename(record + '.tmp', record);
  } catch (error) {
    await Promise.allSettled([fs.unlink(video), fs.unlink(record + '.tmp')]);
    throw error;
  }
}

const loopInstructions = "Antes de preparar o enviar cada MP4, preguntale al usuario si quiere que la pieza se repita en bucle. Si ya eligió, respetá esa decisión. Si quiere bucle, confirmá la duración total al aire, armá un ciclo con un empalme fluido y renderizá el MP4 con las repeticiones necesarias para esa duración. Por ejemplo, un ciclo de 10 segundos puede cubrir una hora. El bucle de SAOViVO repite la cola completa. Mostrá la duración final antes de entregar el MP4 para aprobación.";
const server = new McpServer({ name: 'saovivo', title: 'SAOViVO', version: '0.4.0' }, { instructions: 'Usá SAOViVO cuando se pida preparar un stream con videos de YouTube, MP4 de una carpeta local autorizada o una pieza de Astra. Un pedido de análisis de video por sí solo no implica entrega. Para toda administración de streams leé usos_saovivo, consultá listar_streams y consultar_cola, y usá proponer_cola para ordenar, quitar o cambiar el bucle. Nunca anuncies como aplicado un cambio pendiente. Para armar un stream nuevo usá crear_stream una sola vez con todos los videos seleccionados en orden, proyecto, título y bucle. No le pidas al usuario crear la sesión. Verificá el ID devuelto con consultar_cola. Para sumar a una cola existente usá entregar_youtube y entregar_mp4. La entrega queda para revisión. Usá entregar_montaje para intercalar separadores o preparar un cierre sobre la cola existente. Si el puente no está disponible o falla, informá el bloqueo. No uses control de computadora, interfaz, comandos ni archivos de estado como alternativa. Solo el operador inicia el vivo desde SAOViVO y confirma en pantalla. Nunca lo hagas por otra vía. ' + loopInstructions });
const label = z.string().trim().min(1).max(160).optional();
server.registerTool('entregar_mp4', {
  description: 'Entrega un MP4 local ya renderizado a la cola de SAOViVO para revisión humana. ' + loopInstructions,
  inputSchema: { file: z.string().describe('Ruta absoluta de Windows'), title: label, source: label }
}, async args => {
  try {
    await deliver(args);
    return { content: [{ type: 'text', text: 'Recibido en SAOViVO. Por aprobar.' }] };
  } catch {
    return { isError: true, content: [{ type: 'text', text: 'No se pudo copiar o validar el MP4 local.' }] };
  }
});
server.registerTool('entregar_youtube', {
  description: 'Agrega enlaces a una cola existente para aprobación en SAOViVO. Para un stream nuevo con enlaces usá crear_stream. Se reciben aunque SAOViVO esté cerrado. No abras otra versión.',
  inputSchema: { urls: z.array(z.string().max(2048)).min(1).max(50), title: label }
}, async ({ urls, title }) => {
  try {
    const videos = [...new Set(urls.map(canonicalVideo))];
    await fs.mkdir(studioRoot, { recursive: true });
    const file = path.join(studioRoot, 'yt-' + randomUUID() + '.json');
    await fs.writeFile(file + '.tmp', JSON.stringify({ urls: videos, title: title || videos.length + ' videos de YouTube', receivedAt: Date.now() }), { flag: 'wx' });
    await fs.rename(file + '.tmp', file);
    return { content: [{ type: 'text', text: videos.length + ' enlaces recibidos en SAOViVO. Pendientes de aprobación.' }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: 'No se entregó el lote. ' + error.message }] };
  }
});
server.registerTool('entregar_montaje', {
  description: 'Entrega para aprobación un separador MP4 entre los videos que ya están en la cola, más un cierre opcional. Usá esta herramienta para montar la cola sin tocar la interfaz. El usuario elige la sesión y revisa el orden en SAOViVO. ' + loopInstructions,
  inputSchema: {
    separador: z.object({ file: z.string(), title: label }),
    cierre: z.array(z.object({ file: z.string(), title: label })).max(10).optional(),
    repetirSeparadorAlFinal: z.boolean().optional()
  }
}, async ({ separador, cierre = [], repetirSeparadorAlFinal = false }) => {
  const staged = [];
  const file = path.join(studioRoot, 'montaje-' + randomUUID() + '.json');
  try {
    await fs.mkdir(studioRoot, { recursive: true });
    for (const asset of [separador, ...cierre]) staged.push(await deliver(asset, true));
    const [separator, ...ending] = staged;
    await fs.writeFile(file + '.tmp', JSON.stringify({ separator, ending, repeatAtEnd: repetirSeparadorAlFinal, receivedAt: Date.now() }), { flag: 'wx' });
    await fs.rename(file + '.tmp', file);
    return { content: [{ type: 'text', text: 'Montaje recibido en SAOViVO. El orden se aplica cuando el usuario elige la sesión y aprueba el montaje.' }] };
  } catch {
    await Promise.allSettled([fs.unlink(file + '.tmp'), ...staged.map(item => fs.unlink(paths(item.id).video))]);
    return { isError: true, content: [{ type: 'text', text: 'No se pudo entregar el montaje. Revisá que los MP4 sean archivos locales válidos.' }] };
  }
});
const { readCatalog, propose } = require('../src/bridge-catalog');
function tool(action) {
  return async input => {
    try {
      return { content: [{ type:'text', text:JSON.stringify(await action(input)) }] };
    } catch (error) {
      const text = error.code ? 'Catálogo no disponible. Abrí SAOViVO o reconectá el puente.' : error.message;
      return { isError:true, content:[{type:'text', text}] };
    }
  };
}
server.registerTool('usos_saovivo', {
  description:'Guía de SAOViVO. Consultá ejemplos, límites y permisos antes de preparar o administrar un stream.',
  inputSchema:{}
}, async () => ({ content:[{type:'text', text:await fs.readFile(path.join(__dirname,'../src/USOS-SAOVIVO.md'),'utf8')}] }));
server.registerTool('listar_streams', {
  description:'Proyectos, sesiones abiertas e historial con IDs, cantidad, duración conocida, bucle y última señal local.',
  inputSchema:{}
}, tool(async () => {
  const data = await readCatalog();
  return { ...data, sesiones:data.sesiones.map(({clips, ...summary}) => summary) };
}));
server.registerTool('consultar_cola', {
  description:'Lee el orden y los IDs de clips, segundos, preparación, bucle y clip al aire de una sesión. Por defecto devuelve la abierta.',
  inputSchema:{sesion:z.string().optional(), esperarSegundos:z.number().int().min(0).max(30).optional().describe('Tras crear_stream, esperá hasta 30 segundos por el borrador antes de devolver su estado.')}
}, tool(async ({sesion, esperarSegundos}) => {
  if (sesion) {
    const pending = await pendingStatus(sesion, esperarSegundos);
    if (pending) return pending;
  }
  const {sesiones, ...status} = await readCatalog();
  const target = sesiones.find(s => s.id === (sesion || status.actual));
  if (!target) throw Error('Elegí una sesión de listar_streams.');
  return {...status, sesion:target};
}));
server.registerTool('proponer_cola', {
  description:'Enviá para aprobación el orden completo de IDs conservados, las bajas explícitas y/o el bucle. Consultá la cola primero. Conservá el tramo hasta el clip al aire.',
  inputSchema:{sesion:z.string(),revision:z.string(),orden:z.array(z.string()).optional(),quitar:z.array(z.string()).optional(),bucle:z.boolean().optional()}
}, tool(propose));
const { createDraft, pendingStatus } = require('../src/stream-drafts');
server.registerTool('crear_stream', {
  description: 'Crea un stream nuevo para revisión en SAOViVO. Usá esta herramienta para armar una cola nueva con videos elegidos, aunque ya haya otra abierta. Crea o reutiliza el proyecto por nombre. Sin proyecto crea uno nuevo. Sin videos crea un borrador vacío. Permite duplicar un stream por ID. Devuelve el ID para consultar_cola. Nunca emite ni modifica el vivo. ' + loopInstructions,
  inputSchema: {
    proyecto: z.string().trim().min(1).max(100).optional(),
    titulo: z.string().trim().min(1).max(100).optional(),
    bucle: z.boolean().optional().describe('Por defecto activado. Al duplicar conserva el original.'),
    videos: z.array(z.string().trim().min(1).max(2048)).max(50).optional().describe('En orden, enlaces individuales de YouTube o rutas absolutas de MP4 locales autorizados.'),
    duplicarDe: z.string().uuid().optional().describe('ID de la sesión de origen. No combinar con videos.')
  }
}, tool(input => createDraft(input, deliver, canonicalVideo, paths)));
server.connect(new StdioServerTransport());
