# Componentes de terceros

SAOViVO 2.0 incorpora o utiliza los siguientes componentes principales. El detalle completo y las versiones exactas están en `package-lock.json`.

## FFmpeg y `ffmpeg-static`

- `ffmpeg-static` 5.3.0: `GPL-3.0-or-later`.
- Binario incluido en Windows: FFmpeg 6.1.1 `essentials_build`, construido por Gyan.dev con opciones GPL y Version 3.
- Build upstream: [`GyanD/codexffmpeg` 6.1.1](https://github.com/GyanD/codexffmpeg/releases/tag/6.1.1).
- Código fuente correspondiente de FFmpeg: commit [`e38092ef93`](https://github.com/FFmpeg/FFmpeg/commit/e38092ef93).

El texto GPL aplicable se incluye en `LICENSE`. Las bibliotecas integradas por esa build conservan sus avisos y licencias upstream.

## Componentes para Windows x64

- [yt-dlp 2026.12.12](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12) se incluye en el instalador. Consultá [la licencia del proyecto](licenses/youtube-tools/YT-DLP-LICENSE.txt) y los [términos de los binarios empaquetados](https://github.com/yt-dlp/yt-dlp#licensing).
- [Deno 2.9.9](https://github.com/denoland/deno/releases/tag/v2.9.9) usa la [licencia MIT](licenses/youtube-tools/DENO-LICENSE.md).
- [Codex 0.144.6](https://github.com/openai/codex/releases/tag/rust-v0.144.6) incluye la [licencia Apache 2.0](licenses/codex/LICENSE) y su [aviso de atribución](licenses/codex/NOTICE).
- Los hashes de los ejecutables están en `scripts/check-windows-runtime.js`.

## Electron

- Electron 37.10.3: MIT.
- El paquete de Electron incluye Chromium, Node.js y sus avisos de terceros correspondientes.

## Herramientas de desarrollo

- electron-builder 26.15.3: MIT.
- opentype.js 1.3.4: MIT.

Las marcas YouTube, GitHub, Windows y las restantes marcas de terceros pertenecen a sus respectivos titulares. SAOViVO no está afiliado ni respaldado por YouTube o Google.
