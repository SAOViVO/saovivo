const test = require('node:test');
const assert = require('node:assert/strict');
const { tools, validate } = require('../src/remote-contract');

test('remote connector limits requests to the reviewed set and cannot start a broadcast', () => {
  assert.deepEqual(Object.keys(tools).sort(), [
    'consultar_cola','crear_stream','entregar_montaje','entregar_mp4','entregar_youtube',
    'listar_mp4','listar_streams','proponer_cola','usos_saovivo'
  ]);
  for (const name of ['iniciar_vivo','detener_vivo','constructor','__proto__']) {
    assert.throws(() => validate(name, {}));
  }
  assert.throws(() => validate('crear_stream', { titulo:'test', iniciar:true }));
});

test('remote clips require explicit MP4 grants or direct YouTube links', () => {
  const file = 'mp4:' + 'a'.repeat(32);
  const videos = [file, 'https://youtu.be/abcdefghijk'];
  assert.deepEqual(validate('crear_stream', { videos, bucle:true }), { videos, bucle:true });
  for (const path of ['C:/Videos/file.mp4', 'file:///video.mp4', 'https://youtube.com.example.org/watch?v=abcdefghijk']) {
    assert.throws(() => validate('crear_stream', { videos:[path] }));
    assert.throws(() => validate('entregar_mp4', { file:path }));
    assert.throws(() => validate('entregar_montaje', { separador:{ file }, cierre:[{ file:path }] }));
  }
});
