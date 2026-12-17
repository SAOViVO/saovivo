# Recibir un MP4 de Astra en SAOViVO para Windows

## Preparar un stream nuevo desde Codex

- En SAOViVO 2.0.14, conectá ChatGPT y reiniciá Codex para cargar las herramientas locales. Si ya tenías el puente, alcanza con volver a abrir Codex después de actualizar.
- Pedí «Armá un stream nuevo en Mi proyecto con los cinco videos más vistos, sin Shorts ni programas completos. Dejalo en bucle para revisar».
- Codex selecciona los videos y llama a `crear_stream` con `proyecto`, `titulo`, `videos` y `bucle`. Puede mezclar enlaces individuales y MP4 locales autorizados. Para copiar un stream, indicá `duplicarDe` en lugar de `videos`.
- El puente devuelve un ID de sesión. Consultá `consultar_cola` con `sesion` y `esperarSegundos` de hasta 30. Si sigue pendiente, volvé a consultar el mismo ID. Evitá reenviar el pedido.
- SAOViVO procesa el borrador al abrirse. Si falla la lectura de un clip, permite reintentar o descartar el lote. La sesión anterior se conserva. Durante un vivo crea el borrador aparte y deja la preparación de archivos para cuando lo abras.
- Revisá el destino, el orden, la duración y el bucle. Solo el operador puede pulsar **Iniciar vivo** y confirmar **Sí, iniciar vivo**. El servidor carece de herramientas para iniciar o programar emisiones.

## Prueba en Windows

1. Instalá SAOViVO con el instalador de Windows y abrilo.
2. Entrá a **Cargar → Recibir desde Codex → Conectar con Codex**. La app registra el puente local la primera vez.
3. Volvé a abrir Codex, elegí Astra y pegá este mensaje en un chat local.

   > Usá la herramienta entregar_mp4 del servidor saovivo con este archivo local: C:/Videos/ejemplo.mp4. Poné “San Siro” como título y “Astra” como fuente.

4. En SAOViVO, tocá **Ver video** en el aviso de llegada o buscá la fila **Por aprobar**. Podés previsualizar, aprobar o descartar.

La conexión usa el registro local de Codex para Windows. Podés desactivar **saovivo** desde la configuración de servidores MCP de Codex.

## Bucle de una pieza

Antes de enviar, Astra pregunta si querés un bucle. Si lo querés, acuerda la duración total al aire y entrega el MP4 con las repeticiones ya renderizadas. El bucle del control de SAOViVO repite la cola completa.

## Alcance

- Astra genera el MP4 completo fuera de SAOViVO. Para sumar un archivo a una sesión existente, el servidor usa `entregar_mp4` por stdio. Recibe `file` obligatorio, `title` y `source` opcionales. Usá texto corto sin secretos para título y fuente.
- Usá un disco local, archivo descargado, extensión MP4 y video reproducible. Para la demo preferí H.264 y AAC. El puente verifica el contenedor y decodifica video con FFmpeg. La validación corta a los 120 segundos. El cliente puede agotar su tiempo antes. Revisá la cola antes de reenviar.
- La carpeta `%LOCALAPPDATA%\SAOViVO\inbox` guarda la copia con un nombre aleatorio. La entrega aparece al terminar la validación. La fila queda fuera del motor, del loop y del avance manual hasta aprobarla. Al aprobar pasa al final de los clips normales, incluso si agregaste otros después de recibirla. Conservá la copia aprobada mientras la cola la use. Quitar el clip de la cola no borra la copia. El original permanece intacto.
- No hay conexión permanente. Si no ves entregas, comprobá el registro, la cuenta de Windows, y el resultado de la herramienta. La app no detecta si Codex tiene el servidor habilitado.
- Si no tenés el puente, elegí **Cargar → Agregar video local** y seleccioná el MP4 final. Es importación manual directa, sin MCP ni revisión previa. La versión anterior usa **Archivos**.

## Verificación aislada

Desde la raíz ejecutá `npm.cmd test` y después lo siguiente con dos archivos privados distintos.

```powershell
node scripts/check-inbox.js "C:\Videos\San-Siro-360.mp4" "C:\Videos\otro.mp4"
```

La prueba usa un cliente MCP de prueba y abre Electron con datos temporales. Simula la selección del diálogo nativo y los metadatos de YouTube. Comprueba inicio de reproducción, orden guardado, llegada fuera de vista, avance automático y manual simulado con y sin loop, descarte, archivo inválido y validación de enlaces. No transmite. No agregues los videos al repositorio.

## Enlaces de YouTube para SAOViVO

Usá la herramienta `entregar_youtube` con una lista ordenada de hasta 50 enlaces a videos o Shorts y un título opcional. SAOViVO recibe el lote completo para aprobación. Si está cerrado, lo conserva hasta la próxima apertura. Para un canal, seleccioná primero los videos y entregá sus URL individuales. La versión anterior solo recibe MP4.

### Prueba de borradores en el paquete de Windows

Ejecutá el control con una copia extraída del instalador y un MP4 local de prueba. El control aísla el perfil y sustituye la salida de emisión por un contador. Por defecto simula los metadatos. Con la variable de entorno SV_REAL_METADATA=1 consulta los cinco enlaces públicos. En ambos casos simula la preparación de archivos.

```powershell
node scripts/check-stream-drafts.js "C:\Pruebas\SAOViVO.exe" "C:\Pruebas\clip.mp4"
```
