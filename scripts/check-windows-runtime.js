const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..', 'build');
const expected = {
  'codex/codex.exe': '4b76ded066d0239115ca97473d010c92072bc5c5550a45dd7cbebe1e9eb956a7',
  'youtube-tools/deno.exe': '0c4af03c7512cd49fb3133539a75d4df13359ea4dc60fbf0029c8303ec061b88',
  'youtube-tools/yt-dlp.exe': '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6'
};

async function verify() {
  for (const name of ['codex/LICENSE', 'codex/NOTICE', 'youtube-tools/DENO-LICENSE.md',
    'youtube-tools/YT-DLP-LICENSE.txt', 'youtube-tools/THIRD_PARTY_NOTICES.md']) {
    if (!fs.statSync(path.join(root, name)).size) throw Error('Licencia vacía en build/' + name);
  }
  for (const [name, digest] of Object.entries(expected)) {
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(path.join(root, name))) hash.update(chunk);
    if (hash.digest('hex') !== digest) throw Error('Revisá la versión de build/' + name);
  }
}
verify().catch(error => {
  console.error('No se puede empaquetar SAOViVO. ' + error.message);
  process.exitCode = 1;
});
