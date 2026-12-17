# SAOViVO

App de escritorio para convertir archivos MP4 locales, videos propios de YouTube o una cola combinada en una transmisión en vivo continua.

**Versión vigente: SAOViVO 2.0.15 para Windows.**

## Proyecto y mantenimiento

SAOViVO nació en 2022 y esta versión continúa ese recorrido con una reimplementación completa de la aplicación de escritorio. El código vigente está mantenido por [Nicolás Russo (`IKSNicoR`)](https://github.com/IKSNicoR) dentro de la organización [SAOViVO](https://github.com/SAOViVO).

La implementación actual en Electron reemplaza la arquitectura histórica separada en Go y React. El desarrollo anterior se conserva en el historial del proyecto como antecedente, pero no representa el código vigente ni se garantiza una migración automática de colas o configuraciones anteriores. **SAOViVO Cloud 1.0** identifica por separado el prototipo histórico de bloques de datos y clima.

Contacto actual del proyecto: [saovivoapp@gmail.com](mailto:saovivoapp@gmail.com).

## Descargar

[Descargar SAOViVO 2.0.15 para Windows x64](https://github.com/SAOViVO/saovivo/releases/download/v2.0.15/SAOViVO-Setup-2.0.15.exe)

El instalador de esta versión está sin firma digital. Windows puede indicar «Editor desconocido». Compará el SHA-256 con el publicado en [las notas de la versión](https://github.com/SAOViVO/saovivo/releases/tag/v2.0.15).

## Identidad de marca

La identidad visual y verbal se rige por `docs/brand/IDENTIDAD_BASE.md`. La marca se escribe siempre `SAOViVO`, con la `i` minúscula. Toda modificación de UI, layout, color, tipografía, Logo, Leyenda, iconos, instalador o piezas visuales debe consultar primero ese manual; una excepción o regla nueva debe decidirse en la tarea de Codex **SAOViVO — Marca y look** antes de implementarse.

## Primera prueba

1. Instalá SAOViVO y creá un proyecto. En **Cargar** elegí un video local o un enlace de YouTube.
2. Revisá el orden, la duración y el bucle. Podés preparar la cola sin transmitir.
3. Si usás Codex, elegí **Cargar → Recibir desde Codex → Conectar con Codex**. Volvé a abrir Codex y pedile que cree un borrador. Consultá la [guía del puente local](docs/ASTRA-MCP.md).
4. Para usar el chat opcional, tocá **Conectar con ChatGPT** debajo del cuadro de texto. La conexión también configura el puente local de Codex.
5. Para emitir, prepará el evento en YouTube Studio. Guardá la clave de transmisión en Configuración. Solo cuando estés listo, pulsá **Iniciar vivo** y controlá la recepción en YouTube Studio.
6. Al terminar, detené la señal en SAOViVO y comprobá que el evento haya terminado en YouTube Studio.

## Conector remoto opcional

Para vincular un asistente por HTTPS, abrí **Configuración → Conector MCP**. Seguí la [guía de vinculación](docs/CONECTOR-MCP.md). Cada instalación requiere un código propio.

## Requisitos y comportamiento

- Windows 10/11 de 64 bits.
- Conexión estable; se recomienda al menos 8 Mbps de subida.
- Los videos deben ser propios y estar disponibles para la cuenta/ubicación desde la que se ejecuta la app.
- El soporte local declarado en esta etapa es MP4. Los archivos pueden mezclarse libremente con fuentes YouTube y se agregan en el orden mostrado por Windows.
- SAOViVO nunca modifica, mueve ni elimina el archivo local original: genera una copia temporal normalizada para transmitir.
- Si un archivo local fue movido o eliminado al reabrir, la cola permite volver a ubicarlo o quitarlo.
- Una cola exclusivamente local usa FFmpeg y no descarga ni ejecuta `yt-dlp`.
- El componente `yt-dlp` se revisa como máximo una vez por día cuando se usa YouTube. SAOViVO instala únicamente una versión estable aprobada, verifica su SHA-256 y conserva una copia anterior para rollback.
- La computadora no entra en suspensión mientras el stream está activo, pero la app no puede evitar un corte eléctrico o el cierre forzado de Windows.
- La clave queda cifrada mediante la protección de credenciales de Windows y se guarda sólo en la PC.
- Las fuentes se comprueban y preparan en el orden de la cola. Las copias de trabajo son temporales y se eliminan al cerrar SAOViVO.
- Un video vertical se transmite completo dentro del cuadro 16:9, con bandas negras laterales. La app pide confirmación antes de agregarlo.
- Una fuente YouTube Live mantiene su turno hasta que termina o el usuario pulsa **SIGUIENTE**. La app la identifica en rojo y pide confirmación antes de agregarla.
- Los logs permanentes quedan en `Documentos\SAOViVO Data\logs`, separados por fecha y hora de transmisión.

## Desarrollo

```powershell
npm ci
npm start
```

Antes de empaquetar en Windows x64, prepará los componentes externos con PowerShell. El script descarga los binarios oficiales de Codex, Deno e yt-dlp y verifica sus hashes.

```powershell
./scripts/prepare-windows-runtime.ps1
```

Crear el portable para desarrollo local sin registrar el conector:

```powershell
npm run dist
```

Crear el instalador para otra computadora:

```powershell
npm run dist:installer
```

## Alcance de SAOViVO 2.0

La emisión sale a 1280×720, 30 fps, H.264 + AAC y 4.5 Mbps. Un publicador persistente recibe cada fuente de la cola en el orden vigente, lo que permite editar pendientes y navegar durante el vivo. La app muestra **SALIDA RTMPS ACTIVA** cuando FFmpeg está enviando datos; la recepción definitiva se confirma en YouTube Studio. Sin OAuth/API de YouTube, SAOViVO no puede comprobar si el evento fue terminado dentro de Studio. Si la conexión de transporte cae, intenta reconectarse automáticamente con espera progresiva y deja evidencia técnica en el log de esa transmisión.

## Privacidad, seguridad y licencia

- [Privacidad](PRIVACY.md)
- [Política de seguridad](SECURITY.md)
- [Code signing policy](CODE_SIGNING_POLICY.md)
- [Dependencias y licencias de terceros](THIRD_PARTY_NOTICES.md)
- [Autores y mantenimiento](AUTHORS.md)

SAOViVO se distribuye bajo `GPL-3.0-or-later`. Consultá [LICENSE](LICENSE) para ver el texto completo.

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

Las publicaciones oficiales para Windows siguen la [política de firma de código de SAOViVO](CODE_SIGNING_POLICY.md), que identifica los artefactos elegibles, los roles del proyecto, el build verificable en GitHub Actions y la aprobación manual requerida para cada firma.

## Participar

Los reportes de errores y propuestas pueden abrirse en [GitHub Issues](https://github.com/SAOViVO/saovivo/issues). Las vulnerabilidades o datos sensibles deben enviarse de manera privada según [SECURITY.md](SECURITY.md).
