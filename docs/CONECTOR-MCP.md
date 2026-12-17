# Vincular SAOViVO a un asistente

Necesitás SAOViVO 2.0.15 o posterior para Windows e Internet. Abrí la app y mantenela abierta mientras uses la conexión.

1. En **Configuración → Conector MCP**, copiá el enlace. Es el mismo para todos.
2. En Claude elegí **Conectores → Agregar conector personalizado**. En Codex elegí **Servidores MCP → Agregar → HTTP**. Pegá el enlace de abajo. Si ya usás el conector local en Codex, podés conservarlo y darle otro nombre al remoto.
3. Elegí **OAuth** y, si aparece la opción, **Registro automático (DCR)**. Al conectar, comprobá que el navegador muestre `https://mcp.saovivo.com`.
4. En SAOViVO pulsá **Generar código**. Pegalo en la página de vinculación y elegí **Vincular esta PC**. El código es de un solo uso y vence en cinco minutos. Generá otro para cada asistente. Nunca compartas el código por chat.
5. Pedile al asistente «Listá los streams de esta PC con SAOViVO». Si querés probar con una cola vacía, pedile «Creá un stream llamado Prueba y dejalo como borrador».

```text
https://mcp.saovivo.com/mcp
```

## Alcance del permiso

- Cada asistente vinculado puede consultar las sesiones y las colas de esta PC, crear borradores y enviar propuestas de cambios. El operador conserva el inicio del vivo.
- Para trabajar con archivos de esa PC, elegí **Autorizar MP4**. Los asistentes vinculados pueden usar únicamente los MP4 habilitados. El permiso de archivo dura hasta que cierres la app o lo retires.
- Para cortar la conexión con todos los asistentes remotos, usá **Desvincular todos** con Internet disponible. Para quitar solo un conector, retiralo en el asistente correspondiente. El puente local de Codex es independiente.
- Si SAOViVO está cerrado, abrilo antes de pedir cambios. Si no recibís una confirmación, pedí consultar la cola antes de repetir una entrega.
