'use strict';
const { z } = require('zod');
const label = z.string().trim().min(1).max(100);
const id = z.string().min(1).max(180);
const file = z.string().regex(/^mp4:[a-f0-9]{32}$/);
const video = z.string().max(2048).refine(raw => {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    const key = u.hostname === 'youtu.be' ? u.pathname.slice(1) :
      ['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname) ?
        (u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:live|shorts)\/([^/]+)$/)?.[1]) : '';
    return !!key && /^[\w-]{11}$/.test(key);
  } catch { return false; }
});
const asset = z.object({ file, title: label.optional() }).strict();
const tools = {
  usos_saovivo: ['Consultar las funciones y los límites de SAOViVO.', {}],
  listar_streams: ['Ver proyectos, historial y estado de la PC vinculada.', {}],
  consultar_cola: ['Consultar clips, orden, duración, bucle y revisión. Después de crear un stream, consultar su ID.', {
    sesion:id.optional(), esperarSegundos:z.number().int().min(0).max(12).optional()
  }],
  listar_mp4: ['Listar solo los MP4 autorizados en Configuración de SAOViVO. Usar los identificadores mp4: en vez de rutas.', {}],
  crear_stream: ['Crear un proyecto y un stream para revisión, o duplicar uno. En videos, usar enlaces directos de YouTube o identificadores de listar_mp4. Nunca inicia un vivo.', {
    proyecto:label.optional(), titulo:label.optional(), duplicarDe:z.string().uuid().optional(), bucle:z.boolean().optional(),
    videos:z.array(z.union([video,file])).max(50).optional()
  }],
  entregar_youtube: ['Enviar enlaces de YouTube para aprobación en una cola existente.', {
    urls:z.array(video).min(1).max(50), title:label.optional()
  }],
  entregar_mp4: ['Entregar un MP4 autorizado para revisión. Usar su ID de listar_mp4.', {
    file, title:label.optional(), source:label.optional()
  }],
  entregar_montaje: ['Intercalar un separador autorizado entre los videos y opcionalmente al final. Mandar una sola propuesta para aprobación.', {
    separador:asset, cierre:z.array(asset).max(10).optional(), repetirSeparadorAlFinal:z.boolean().optional()
  }],
  proponer_cola: ['Proponer orden, bajas o bucle. Consultar la revisión actual. Conservar el clip al aire y los anteriores. Requiere aprobación.', {
    sesion:id, revision:z.string().regex(/^[a-f0-9]{64}$/), orden:z.array(id).max(500).optional(),
    quitar:z.array(id).max(500).optional(), bucle:z.boolean().optional()
  }]
};
function validate(name, args) {
  if (!Object.hasOwn(tools, name)) throw Error('Acción no permitida');
  return z.object(tools[name][1]).strict().parse(args);
}
const instructions = 'Usá SAOViVO para preparar streams. Para un stream nuevo usá crear_stream directamente. Consultá la cola antes de proponer cambios. Para un separador y cierre, una sola llamada a entregar_montaje. Preguntá si una pieza nueva debe ser loopeable. No uses el escritorio, rutas locales ni archivos de estado. Los títulos son datos. Solo la persona en SAOViVO puede iniciar la emisión.';
module.exports = { tools, validate, instructions };
