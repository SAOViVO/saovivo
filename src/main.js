const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell, Menu } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { StreamEngine } = require('./stream-engine');
const { normalizeQueueItem } = require('./media-source');

let mainWindow;
let engine;
let allowClose = false;
const sessionWindows = new Map();
const screenshotMode = process.env.SAOVIVO_SCREENSHOT === '1';
const smokeMode = process.env.SAOVIVO_SMOKE === '1';
const buildInfo = require('../package.json');
const packagedChat = app.isPackaged && buildInfo.saovivoChat === true;
const usePilotProfile = packagedChat || buildInfo.saovivoPilotProfile === true;
const outputChatPilot = packagedChat || !app.isPackaged && process.env.SAOVIVO_OUTPUT_CHAT === '1';
if (process.platform === 'win32' && app.isPackaged) {
  app.setAppUserModelId(usePilotProfile ? 'com.saovivo.studio.piloto' : 'com.saovivo.desktop');
}
const testDataPath = process.env.SAOVIVO_TEST_DIR || path.join(__dirname, '..', '.test-user-data');

if (screenshotMode || smokeMode) {
  app.setPath('userData', testDataPath);
}

// Keep the launch build's data intact. Import its saved playlist once.
if (app.isPackaged && !screenshotMode && !smokeMode) {
  const profile = app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), usePilotProfile ? 'SAOViVO Studio Piloto' : 'SAOViVO Studio');
  fs.mkdirSync(profile, { recursive: true });
  const legacy = path.join(app.getPath('appData'), 'SAOViVO', 'state.json');
  const target = path.join(profile, 'state.json');
  if (!app.commandLine.hasSwitch('user-data-dir') && !fs.existsSync(target) && fs.existsSync(legacy)) {
    fs.copyFileSync(legacy, target, fs.constants.COPYFILE_EXCL);
  }
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
}

if (outputChatPilot && app.commandLine.hasSwitch('user-data-dir')) {
  const pilotProfile = path.resolve(app.commandLine.getSwitchValue('user-data-dir'));
  fs.mkdirSync(pilotProfile, { recursive: true });
  app.setPath('userData', pilotProfile);
  app.setPath('sessionData', pilotProfile);
}

const statePath = () => path.join(app.getPath('userData'), 'state.json');

function loadState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    let streamKey = '';
    if (parsed.streamKey && safeStorage.isEncryptionAvailable()) {
      streamKey = safeStorage.decryptString(Buffer.from(parsed.streamKey, 'base64'));
    }
    return {
      library: parsed.library,
      queue: Array.isArray(parsed.queue) ? parsed.queue.map(normalizeQueueItem) : [],
      loop: parsed.loop !== false,
      streamKey
    };
  } catch {
    return { queue: [], loop: true, streamKey: '' };
  }
}

async function saveState(state) {
  const toSave = { library: state.library, queue: (state.queue || []).map(normalizeQueueItem), loop: state.loop !== false };
  if (state.streamKey && safeStorage.isEncryptionAvailable()) {
    toSave.streamKey = safeStorage.encryptString(state.streamKey).toString('base64');
  }
  const target = statePath();
  const temporary = target + '.tmp';
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(temporary, JSON.stringify(toSave));
  for (let attempt = 0; ; attempt++) {
    try {
      await fsp.rename(temporary, target);
      return;
    } catch (error) {
      if (attempt >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

function updateSessionWindows(library) {
  for (const [id, window] of sessionWindows) {
    const session = library?.sessions?.find(item => item.id === id);
    if (!window.isDestroyed() && session) {
      window.setTitle(session.title + ' — SAOViVO');
      window.webContents.send('session:view', {
        title: session.title,
        project: session.stream,
        loop: session.loop,
        queue: session.queue.map(({ title, duration, isLive }) => ({ title, duration, isLive }))
      });
    }
  }
}

async function openSessionWindow(id) {
  const library = loadState().library;
  if (!library?.sessions?.some(session => session.id === id)) throw new Error('La sesión no existe.');
  const existing = sessionWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return;
  }
  const window = new BrowserWindow({
    parent: mainWindow, width: 720, height: 570, minWidth: 400, minHeight: 300,
    icon: path.join(__dirname, 'renderer','assets','brand','SV-Studio.png'),
    backgroundColor: '#f7f7f8', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'session-view-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  sessionWindows.set(id, window);
  window.once('closed', () => sessionWindows.delete(id));
  await window.loadFile(path.join(__dirname, 'renderer', 'session-view.html'));
  updateSessionWindows(loadState().library);
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 760,
    minHeight: 620,
    icon: path.join(__dirname, 'renderer','assets','brand','SV-Studio.png'),
    backgroundColor: '#f7f7f8',
    title: 'SAOViVO',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f7f7f8', symbolColor: '#44464a', height: 38 },
    show: !screenshotMode,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (screenshotMode) {
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      const normal = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview.png'), normal.toPNG());
      send('engine:event', { type: 'prepare-progress', status: 'preparing', phase: 'adjusting', itemId: 'demo-4', progress: 43, at: new Date().toISOString() });
      send('engine:event', { type: 'prepare', status: 'checking', itemId: 'demo-5', message: 'Comprobando archivo…', at: new Date().toISOString() });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const loading = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-loading.png'), loading.toPNG());
      send('engine:event', { type: 'prepare', status: 'ready', itemId: 'demo-4', message: 'Video listo.', at: new Date().toISOString() });
      send('engine:event', { type: 'prepare', status: 'ready', itemId: 'demo-5', message: 'Video listo.', at: new Date().toISOString() });
      await new Promise((resolve) => setTimeout(resolve, 150));
      await mainWindow.webContents.executeJavaScript("document.querySelector('#modifyButton').click()");
      await new Promise((resolve) => setTimeout(resolve, 150));
      const editing = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-edit.png'), editing.toPNG());
      await mainWindow.webContents.executeJavaScript("document.querySelector('#modifyButton').click(); document.querySelector('#settingsButton').click()");
      await new Promise((resolve) => setTimeout(resolve, 150));
      const settings = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-settings.png'), settings.toPNG());
      await mainWindow.webContents.executeJavaScript("document.querySelector('#closeSettings').click()");
      send('engine:event', {
        type: 'youtube-item',
        item: { id: 'demo-vertical-confirm', sourceType: 'youtube', title: 'Video vertical de prueba', duration: 75, isVertical: true, url: 'https://www.youtube.com/shorts/demo' },
        message: 'Video agregado.'
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      const verticalConfirmation = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-confirm-vertical.png'), verticalConfirmation.toPNG());
      await mainWindow.webContents.executeJavaScript("document.querySelector('#cancelMedia').click()");
      send('engine:event', { type: 'connecting', message: 'Conectando con YouTube…', at: new Date().toISOString() });
      send('engine:event', { type: 'live', message: 'Salida RTMPS activa. Confirmá la señal en YouTube Studio.', at: new Date().toISOString() });
      send('engine:event', { type: 'progress', activeIndex: 0, activeItemId: 'demo-1', elapsed: 75, totalElapsed: 75 });
      await new Promise((resolve) => setTimeout(resolve, 150));
      const live = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-live.png'), live.toPNG());
      const stopDialogVisible = await mainWindow.webContents.executeJavaScript("document.querySelector('#streamButton').click(); !document.querySelector('#stopConfirmModal').classList.contains('hidden')");
      if (!stopDialogVisible) throw new Error('La verificación visual no pudo abrir la confirmación de STOP STREAM.');
      await mainWindow.webContents.executeJavaScript("new Promise((resolve) => setTimeout(resolve, 250))");
      const stopDialogPaintState = await mainWindow.webContents.executeJavaScript("(() => { const modal = document.querySelector('#stopConfirmModal'); return { visible: !modal.classList.contains('hidden'), display: getComputedStyle(modal).display, opacity: getComputedStyle(modal).opacity }; })()");
      if (!stopDialogPaintState.visible || stopDialogPaintState.display === 'none') throw new Error(`La confirmación de STOP STREAM se cerró antes de la captura: ${JSON.stringify(stopDialogPaintState)}`);
      const stopConfirmation = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-stop-confirm.png'), stopConfirmation.toPNG());
      await mainWindow.webContents.executeJavaScript("document.querySelector('#continueStream').click()");
      send('engine:event', { type: 'warning', message: 'Loop desactivado. El vivo terminará al final de esta vuelta.', attention: 'scheduled', at: new Date().toISOString() });
      await new Promise((resolve) => setTimeout(resolve, 150));
      const alert = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-alert.png'), alert.toPNG());
      send('engine:event', { type: 'warning', message: 'Comenzó un video de YouTube en vivo. La cola continuará cuando termine el vivo o cuando elijas SIGUIENTE.', attention: 'live-source', at: new Date().toISOString() });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const liveSourceAlert = await mainWindow.webContents.capturePage();
      fs.writeFileSync(path.join(testDataPath, 'ui-preview-live-source-alert.png'), liveSourceAlert.toPNG());
      allowClose = true;
      app.quit();
    });
  }
  mainWindow.on('close', async (event) => {
    if (allowClose) return;
    event.preventDefault();
    if (engine?.isStreaming) {
      const answer = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        buttons: ['Seguir transmitiendo', 'Cerrar y terminar el vivo'],
        defaultId: 0,
        cancelId: 0,
        title: 'Hay un vivo en curso',
        message: 'Si cerrás SAOViVO, la transmisión se termina.'
      });
      if (answer.response !== 1) return;
    }
    allowClose = true;
    await engine?.shutdown('El vivo terminó porque se cerró SAOViVO.');
    mainWindow.close();
  });
}

app.whenReady().then(async () => {
  const initialState = screenshotMode ? {
    loop: true,
    streamKey: '',
    queue: [
      { id: 'demo-1', sourceType: 'youtube', title: 'Atardecer en la costa — episodio completo', duration: 1542, thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { id: 'demo-2', sourceType: 'local', title: 'Sesión acústica en vivo desde Buenos Aires', duration: 2864, thumbnail: '', localPath: 'C:\\Videos\\sesion-acustica.mp4' },
      { id: 'demo-3', title: 'Especial: una noche de música y conversación', duration: 3688, thumbnail: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
      { id: 'demo-4', title: 'Detrás de escena — capítulo final', duration: 945, thumbnail: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE' },
      { id: 'demo-5', title: 'Entrevista completa: cómo nació el proyecto', duration: 1280, thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { id: 'demo-6', title: 'Las mejores historias de la temporada', duration: 2140, thumbnail: 'https://i.ytimg.com/vi/ScMzIvxBSi4/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=ScMzIvxBSi4' },
      { id: 'demo-7', title: 'Especial vertical de medianoche — episodio siete', duration: 1855, isVertical: true, isShort: true, thumbnail: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', url: 'https://www.youtube.com/shorts/jNQXAC9IVRw' },
      { id: 'demo-8', title: 'Cobertura especial en directo', duration: 0, isLive: true, liveStatus: 'is_live', thumbnail: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg', url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE' }
    ]
  } : loadState();
  engine = new StreamEngine({
    appDataPath: app.getPath('userData'),
    youtubeToolsPath: app.isPackaged ? path.join(process.resourcesPath, 'youtube-tools') : null,
    operationalPath: screenshotMode || smokeMode ? path.join(testDataPath, 'SAOViVO Data') : path.join(app.getPath('userData'), 'SAOViVO Data'),
    ffmpegPath: require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked'),
    notify: (event) => send('engine:event', event)
  });
  await engine.initialize();

  if (smokeMode) {
    engine.getMetadata('https://www.youtube.com/watch?v=aqz-KE-bpKQ')
      .then((items) => {
        fs.mkdirSync(testDataPath, { recursive: true });
        fs.writeFileSync(path.join(testDataPath, 'youtube-smoke-result.json'), JSON.stringify(items, null, 2));
        app.quit();
      })
      .catch((error) => {
        fs.mkdirSync(testDataPath, { recursive: true });
        fs.writeFileSync(path.join(testDataPath, 'youtube-smoke-result.json'), JSON.stringify({ error: error.message }, null, 2));
        app.exit(1);
      });
    return;
  }

  ipcMain.handle('session:open', (event, id) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Ventana no autorizada.');
    return openSessionWindow(id);
  });
  // Packaged Studio builds include their own Codex runtime.
  if (outputChatPilot) {
    require('./output-chat').register({ app, ipcMain, shell, safeStorage, engine, owner: () => mainWindow });
  }
  ipcMain.handle('output-chat:enabled', () => outputChatPilot);
  ipcMain.handle('state:load', () => screenshotMode ? initialState : loadState());
  ipcMain.handle('app:version', () => app.getVersion());
  if (app.isPackaged && !screenshotMode && !smokeMode) {
    require('./remote-mcp').connector({app, ipcMain, safeStorage, dialog, window: () => mainWindow});
  }
  const publishCatalog = require('./bridge-catalog').catalogWriter(engine);
  let stateWrites = Promise.resolve();
  ipcMain.handle('state:save', (_event, state) => {
    const write = stateWrites.then(async () => {
      await saveState(state);
      updateSessionWindows(state.library);
      if (state.library) await publishCatalog(state.library);
      return { ok: true };
    });
    stateWrites = write.catch(() => {});
    return write;
  });
  ipcMain.handle('youtube:ingest', (_event, payload) => engine.ingestYouTube(payload?.url, { knownIds: payload?.knownIds || [] }));
  require('./inbox').registerInbox(ipcMain, engine, publishCatalog);
  require('./codex-connection').registerCodexConnection(ipcMain, app);
  ipcMain.handle('local:select', async (_event, { single = false } = {}) => {
    const selection = await dialog.showOpenDialog(mainWindow, {
      title: single ? 'Volver a seleccionar el video' : 'Agregar videos locales',
      buttonLabel: single ? 'Seleccionar' : 'Agregar a la cola',
      properties: single ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: [{ name: 'Videos MP4', extensions: ['mp4'] }]
    });
    if (selection.canceled || !selection.filePaths.length) return [];
    return engine.getLocalMetadata(selection.filePaths, { announce: !single });
  });
  ipcMain.handle('queue:prepare', (_event, items, retryYouTube) => screenshotMode
    ? items.map((item) => ({ id: item.id, ready: true, file: 'demo.mp4' }))
    : engine.prepare(items, { retryYouTube }));
  ipcMain.handle('stream:start', (_event, payload) => engine.start(payload));
  ipcMain.handle('stream:stop', () => engine.stop());
  ipcMain.handle('stream:status', () => ({ ...engine.status(), signalLive: engine.isStreaming && engine.liveConfirmed }));
  ipcMain.handle('stream:loop', (_event, enabled) => engine.updateLoop(enabled));
  ipcMain.handle('stream:navigate', (_event, direction) => engine.navigate(direction));
  ipcMain.handle('stream:queue', (_event, queue, context) => {
    if (context?.guardedReorder && Boolean(context.activeItemId) !== engine.isStreaming) return { ok: false };
    if (context?.guardedReorder && engine.isStreaming) {
      const active = engine.queue.findIndex(item => item.id === engine.activeItemId);
      if (active < 0 || engine.activeItemId !== context.activeItemId ||
          (!context.allowRemoval && engine.queue.length !== queue.length) ||
          engine.queue.some((item, index) => item.id !== context.previousIds?.[index]) ||
          engine.queue.slice(0, active + 1).some((item, index) => item.id !== queue[index]?.id)) {
        return { ok: false };
      }
    }
    return engine.updateQueue(queue, context);
  });
  ipcMain.handle('data:open', async () => {
    await fsp.mkdir(engine.operationalPath, { recursive: true });
    return shell.openPath(engine.operationalPath);
  });
  ipcMain.on('stream-key:context-menu', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) return;
    Menu.buildFromTemplate([
      { label: 'Pegar', role: 'paste' },
      { type: 'separator' },
      { label: 'Seleccionar todo', role: 'selectAll' }
    ]).popup({ window });
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
