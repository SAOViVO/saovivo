const state = {
  queue: [],
  streamKey: '',
  loop: true,
  editing: false,
  streaming: false,
  preparing: false,
  ingestingYouTube: false,
  signalLive: false,
  youtubeStudioReminderShown: false,
  readySignature: '',
  activeIndex: -1,
  notifications: []
};

const $ = (selector) => document.querySelector(selector);
const elements = {
  addForm: $('#addForm'), urlInput: $('#urlInput'), addButton: $('#addButton'), addLocalButton: $('#addLocalButton'),
  queueList: $('#queueList'), emptyState: $('#emptyState'),
  queueDuration: $('#queueDuration'), queueFooterCount: $('#queueFooterCount'), modifyButton: $('#modifyButton'), loopButton: $('#loopButton'),
  streamButton: $('#streamButton'), previousButton: $('#previousButton'), nextButton: $('#nextButton'), settingsButton: $('#settingsButton'),
  settingsModal: $('#settingsModal'), closeSettings: $('#closeSettings'), streamKeyInput: $('#streamKeyInput'),
  toggleKey: $('#toggleKey'), saveSettings: $('#saveSettings'), notificationList: $('#notificationList'),
  notificationsEmpty: $('#notificationsEmpty'), clearNotifications: $('#clearNotifications'),
  nowPlaying: $('#nowPlaying'), nowPlayingTitle: $('#nowPlayingTitle'),
  videoProgress: $('#videoProgress'), videoTime: $('#videoTime'), toast: $('#toast'), openDataFolder: $('#openDataFolder'),
  operationalAlert: $('#operationalAlert'), operationalAlertLabel: $('#operationalAlertLabel'),
  operationalAlertMessage: $('#operationalAlertMessage'), dismissOperationalAlert: $('#dismissOperationalAlert'),
  mediaConfirmModal: $('#mediaConfirmModal'), mediaConfirmTitle: $('#mediaConfirmTitle'), mediaConfirmMessage: $('#mediaConfirmMessage'),
  cancelMedia: $('#cancelMedia'), acceptMedia: $('#acceptMedia'),
  stopConfirmModal: $('#stopConfirmModal'), continueStream: $('#continueStream'), confirmStop: $('#confirmStop'), appVersion: $('#appVersion')
};

function formatDuration(seconds, compact = false) {
  seconds = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (compact) return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`;
  if (hours) return `${hours} H ${minutes} MIN`;
  if (minutes) return `${minutes} MIN ${secs ? `${secs} SEG` : ''}`.trim();
  return `${secs} SEG`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

function friendlyError(error) {
  return String(error?.message || error || 'Ocurrió un problema.')
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '');
}

function bufferIsReady() {
  const required = state.queue.slice(0, Math.min(3, state.queue.length));
  return required.length > 0 && required.every((item) => item.prepareStatus === 'ready');
}

function maybeNotifyReady() {
  if (state.ingestingYouTube || !state.streamKey || !bufferIsReady()) return;
  const signature = state.queue.slice(0, 3).map((item) => item.id).join('|');
  if (signature === state.readySignature) return;
  state.readySignature = signature;
  addNotification({ type: 'success', message: 'Buffer inicial preparado. Listo para transmitir.', at: new Date().toISOString() });
}

function waitingOnYouTube(item) {
  return item?.prepareStatus === 'error' && item.prepareErrorCode === 'YOUTUBE_VERIFICATION';
}
function render() {
  const notice = byId('youtubeHold');
  const showHold = !viewed && state.queue.some(waitingOnYouTube);
  if (showHold && notice.hidden) elements.queueList.scrollTop = 0;
  notice.hidden = !showHold;
  byId('retryYouTube').disabled = state.preparing || state.editing || state.ingestingYouTube || deciding;
  byId('useLocalFiles').disabled = !canReplaceDownloads();
  byId('recoveryLive').hidden = !state.streaming;
  const summary = window.saovivoQueuePolicy.queueSummary(state.queue);
  const total = summary.duration;
  const hasLiveSource = summary.hasLive;
  if (!state.queue.length && state.editing) state.editing = false;
  const requiredCount = Math.min(3, state.queue.length);
  const bufferItems = state.queue.slice(0, requiredCount);
  const readyCount = bufferItems.filter((item) => item.prepareStatus === 'ready').length;
  const hasErrors = bufferItems.some((item) => item.prepareStatus === 'error');
  const ready = bufferIsReady();
  if (hasLiveSource) {
    elements.queueDuration.innerHTML = `<b class="summary-live-plus">+</b><b class="summary-live-badge">LIVE</b><b class="summary-live-separator">-</b><b class="summary-live-time">${window.saovivoQueuePolicy.formatClock(total)}</b>`;
  } else elements.queueDuration.textContent = window.saovivoQueuePolicy.formatClock(total);
  elements.queueFooterCount.textContent = `${state.queue.length} ${state.queue.length === 1 ? 'video' : 'videos'}`;
  updateQueueVisibility();
  elements.modifyButton.disabled = state.ingestingYouTube || !state.queue.length;
  elements.modifyButton.classList.toggle('editing', state.editing);
  elements.modifyButton.querySelector('span').textContent = state.editing ? 'Listo' : 'Editar';
  $('#loadContent').disabled = state.editing || state.ingestingYouTube;
  elements.urlInput.disabled = state.editing || state.ingestingYouTube;
  elements.addButton.disabled = state.editing || state.ingestingYouTube;
  elements.addLocalButton.disabled = state.editing || state.ingestingYouTube;
  elements.loopButton.disabled = !state.queue.length && !state.streaming;
  elements.loopButton.classList.toggle('active', state.loop);
  elements.loopButton.setAttribute('aria-pressed', String(state.loop));
  elements.loopButton.querySelector('span').textContent = state.loop ? 'Bucle sí' : 'Bucle no';
  elements.previousButton.disabled = !state.streaming || state.preparing || state.queue.length < 2;
  elements.nextButton.disabled = !state.streaming || state.preparing || state.queue.length < 2;

  elements.streamButton.disabled = ((!state.queue.length || !ready || state.editing || state.ingestingYouTube) && !state.streaming);
  elements.streamButton.classList.toggle('streaming', state.streaming);
  elements.streamButton.classList.toggle('preparing', state.preparing);
  elements.streamButton.querySelector('span').textContent = state.ingestingYouTube && !state.streaming
    ? 'LEYENDO PLAYLIST…'
    : state.preparing
    ? 'CONECTANDO…'
    : state.streaming
      ? 'Detener'
      : !ready && state.queue.length
        ? hasErrors ? 'REVISAR COLA' : `PREPARANDO ${readyCount}/${requiredCount}`
        : 'Iniciar vivo';

  const queueMarkup = state.queue.map((item, index) => {
    const active = index === state.activeIndex;
    const sourceType = item.sourceType === 'local' ? 'local' : 'youtube';
    const status = item.prepareStatus || 'pending';
    const loading = status === 'pending' || status === 'checking' || status === 'preparing';
    const progressValue = status === 'ready' ? 100 : Math.max(0, Math.min(99, Number(item.prepareProgress) || 0));
    const percentage = `${Math.round(progressValue)}%`;
    const verification = waitingOnYouTube(item);
    const errorCopy = verification ? 'Descarga en pausa' : item.prepareErrorCode === 'LOCAL_MISSING' ? 'Archivo local no encontrado' : item.prepareErrorCode === 'LOCAL_UNSUPPORTED' ? 'Formato local no compatible' : 'Necesita atención';
    const preparingCopy = item.preparePhase === 'downloading' ? 'Descargando video' : item.preparePhase === 'adjusting' ? 'Ajustando para el vivo' : 'Preparando para el vivo';
    const statusCopy = { pending: `En espera · ${percentage}`, checking: `Comprobando archivo · ${percentage}`, preparing: `${preparingCopy} · ${percentage}`, ready: 'Listo para transmitir', error: errorCopy }[status] || '';
    const errorAction = verification ? 'replace-youtube' : sourceType === 'local' && item.prepareErrorCode === 'LOCAL_MISSING' ? 'relink' : 'retry';
    const errorLabel = verification ? 'Usar MP4' : errorAction === 'relink' ? 'UBICAR ARCHIVO' : 'REINTENTAR';
    const retry = !state.editing && status === 'error' && !(verification && (state.streaming || state.preparing)) ? `<button class="retry-button" data-action="${errorAction}" data-index="${index}">${errorLabel}</button>` : '';
    const canRemove = !(state.streaming && active);
    const canMoveUp = index > 0 && !(state.streaming && (active || index - 1 === state.activeIndex));
    const editStart = state.editing ? `<button class="remove-button" data-action="remove" data-index="${index}" aria-label="Borrar video" ${canRemove ? '' : 'disabled title="El video en reproducción se conserva"'}>−</button>` : '';
    const durationLabel = window.saovivoQueuePolicy.durationLabel(item);
    const editControls = `<div class="edit-controls"><button class="up-button" data-action="up" data-index="${index}" ${canMoveUp ? '' : 'disabled'} aria-label="Subir una posición"><svg viewBox="0 0 24 24"><path d="M12 20V5m-6 6 6-6 6 6"/></svg></button><button class="drag-handle" data-action="drag" data-index="${index}" draggable="${canRemove}" ${canRemove ? '' : 'disabled'} aria-label="Arrastrar para reordenar"><svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button></div>`;
    const right = state.editing
      ? `<div class="editing-end"><span class="duration">${durationLabel}</span>${editControls}</div>`
      : `<span class="duration">${durationLabel}</span>`;
    const thumbnail = item.thumbnail
      ? `<img src="${escapeHtml(item.thumbnail)}" alt="" loading="lazy">`
      : '<div class="thumbnail-placeholder" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 6.5h7l2 2h9v10H3v-12Z"/><path d="m10 11 5 3-5 3v-6Z"/></svg></div>';
    const sourceLabel = window.saovivoQueuePolicy.sourceLabel(item);
    return `<article class="queue-item ${sourceType}${verification ? ' verification' : ''} status-${status} ${loading ? 'loading' : ''} ${loading && progressValue > 0 ? 'has-progress' : ''} ${state.editing ? 'editing' : ''} ${active ? 'active' : ''}" title="${escapeHtml(statusCopy)}" data-index="${index}" data-prepare-progress="${progressValue}">
      ${editStart}
      <div class="thumbnail">${thumbnail}${active ? '<span class="playing-badge">REPRODUCIENDO</span>' : ''}</div>
      <div class="item-copy"><span class="item-index">${String(index + 1).padStart(2, '0')} · <b class="source-tag ${item.isLive ? 'live-source' : item.isShort || item.isVertical ? 'short-source' : ''}">${sourceLabel}</b> ${active ? '· AHORA' : ''}</span><p class="item-title">${escapeHtml(item.title)}</p><span class="item-status ${status}">${statusCopy}</span>${retry}</div>
      ${right}
    </article>`;
  }).join('');
  const removeAll = state.editing && state.queue.length ? '<button class="remove-all-button" data-action="remove-all">Borrar todo</button>' : '';
  $('#playableRows').innerHTML = queueMarkup + removeAll;
  elements.queueList.querySelectorAll('.queue-item.loading').forEach((element) => {
    const progress = Math.max(0, Math.min(99, Number(element.dataset.prepareProgress) || 0));
    element.style.setProperty('--prepare-progress', `${progress}%`);
  });

  if (state.editing) elements.queueList.querySelectorAll('.queue-item').forEach((item) => {
    item.addEventListener('dragstart', handleDragStart);
    item.addEventListener('dragover', handleDragOver);
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', handleDrop);
    item.addEventListener('dragend', () => document.querySelectorAll('.dragging,.drag-over').forEach((el) => el.classList.remove('dragging', 'drag-over')));
  });
  drawStudio();
}

let draggedIndex = null;
function handleDragStart(event) {
  draggedIndex = Number(event.currentTarget.dataset.index);
  event.currentTarget.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
}
function handleDragOver(event) { event.preventDefault(); event.currentTarget.classList.add('drag-over'); }
async function handleDrop(event) {
  event.preventDefault();
  const targetIndex = Number(event.currentTarget.dataset.index);
  if (draggedIndex === null || draggedIndex === targetIndex) return;
  if (state.streaming && Math.min(draggedIndex, targetIndex) <= state.activeIndex && Math.max(draggedIndex, targetIndex) >= state.activeIndex) return;
  const [moved] = state.queue.splice(draggedIndex, 1);
  state.queue.splice(targetIndex, 0, moved);
  await persistAndSyncQueue({ action: 'REORDER', reason: 'queue_reordered' }); render();
}

function persist() { return window.saovivo.saveState({ library: snapshot(), queue: state.queue, streamKey: state.streamKey, loop: state.loop }); }

async function persistAndSyncQueue(context = {}) {
  const session = current();
  const queue = state.queue;
  await persist();
  if (session !== current() || queue !== state.queue) return;
  const result = await window.saovivo.updateStreamQueue(queue, { origin: 'user', ...context });
  if (session !== current() || queue !== state.queue) return;
  if (Array.isArray(result?.queue)) state.queue = result.queue;
  if (Number.isInteger(result?.activeIndex)) state.activeIndex = result.activeIndex;
}

let toastTimer;
function showToast(message, error = false) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.remove('hidden');
  elements.toast.classList.toggle('error', error);
  toastTimer = setTimeout(() => elements.toast.classList.add('hidden'), 4200);
}

let mediaConfirmationResolve = null;
function confirmExceptionalMedia(item) {
  if (!item.isVertical && !item.isLive) return Promise.resolve(true);
  const messages = [];
  if (item.isVertical) messages.push('Estás agregando un video vertical a una salida 16:9. Se mostrará completo, con bandas negras a los costados.');
  if (item.isLive) messages.push('Este enlace está en vivo. Cuando llegue su turno, la cola no avanzará hasta que termine el vivo o elijas SIGUIENTE.');
  elements.mediaConfirmTitle.textContent = item.isLive && item.isVertical ? 'Video vertical y en vivo' : item.isLive ? 'Video de YouTube en vivo' : 'Video vertical';
  elements.mediaConfirmMessage.textContent = `${messages.join(' ')} ¿Querés agregarlo igualmente?`;
  elements.mediaConfirmModal.classList.remove('hidden');
  return new Promise((resolve) => { mediaConfirmationResolve = resolve; });
}

function closeMediaConfirmation(accepted) {
  elements.mediaConfirmModal.classList.add('hidden');
  const resolve = mediaConfirmationResolve;
  mediaConfirmationResolve = null;
  resolve?.(accepted);
}

elements.cancelMedia.addEventListener('click', () => closeMediaConfirmation(false));
elements.acceptMedia.addEventListener('click', () => closeMediaConfirmation(true));

let youtubeItemChain = Promise.resolve();
function queueYouTubeItem(event) {
  youtubeItemChain = youtubeItemChain.then(async () => {
    if (state.queue.some((candidate) => candidate.id === event.item.id)) return;
    const accepted = await confirmExceptionalMedia(event.item);
    if (!accepted) {
      addNotification({ type: 'info', message: `No agregamos “${event.item.title}”.`, at: new Date().toISOString(), source: 'youtube' });
      return;
    }
    const item = { ...event.item, sourceType: 'youtube', prepareStatus: 'pending' };
    state.queue.push(item);
    await persistAndSyncQueue({ action: 'ADD_CONTENT', reason: 'queue_added', sourceType: 'youtube' });
    render();
    const message = item.isLive
      ? 'YouTube Live agregado. La cola esperará a que termine o a que elijas SIGUIENTE.'
      : item.isVertical
        ? 'Video vertical agregado. Se transmitirá completo dentro de la salida 16:9.'
        : event.message;
    addNotification({ ...event, type: item.isLive ? 'warning' : 'download', message });
    prepareItems([item]);
  }).catch((error) => reportYouTubeError(error));
}

function reportYouTubeError(error) {
  const message = friendlyError(error);
  if (window.saovivoFeedback.destinationFor(message) === 'toast') showToast(message, true);
  else addNotification({ type: 'error', message, at: new Date().toISOString(), source: 'youtube' });
}

function addNotification(event) {
  if (event.type === 'progress') return;
  state.notifications.unshift(event);
  document.dispatchEvent(new Event('studio-activity'));
  state.notifications = state.notifications.slice(0, 60);
  elements.notificationsEmpty.classList.add('hidden');
  if (document.body.classList.contains('chat-pilot')) { elements.notificationList.replaceChildren(); return; }
  elements.notificationList.innerHTML = state.notifications.map((notice) => `<article class="notice ${escapeHtml(notice.type)}"><p>${escapeHtml(notice.message)}</p><time>${new Date(notice.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time></article>`).join('');
}

function clearOperationalAlert() {
  elements.operationalAlert.classList.add('hidden');
  elements.operationalAlert.classList.remove('warning', 'danger', 'done');
}

function showOperationalAlert(kind, message) {
  const labels = { scheduled: 'FIN PROGRAMADO', stopping: 'CERRANDO TRANSMISIÓN', danger: 'RIESGO DE CORTE', done: 'TRANSMISIÓN FINALIZADA', 'live-source': 'YOUTUBE LIVE EN REPRODUCCIÓN' };
  const visual = kind === 'danger' ? 'danger' : kind === 'done' ? 'done' : 'warning';
  elements.operationalAlert.classList.remove('hidden', 'warning', 'danger', 'done');
  elements.operationalAlert.classList.add(visual);
  elements.operationalAlertLabel.textContent = labels[kind] || 'ATENCIÓN';
  elements.operationalAlertMessage.textContent = message;
}

async function prepareItems(items, retryYouTube = false) {
  if (!items.length) return;
  const session = current();
  try {
    const results = await window.saovivo.prepareItems(items, retryYouTube);
    if (session !== current()) return;
    for (const result of results) {
      const item = state.queue.find((candidate) => candidate.id === result.id);
      if (item) {
        item.prepareStatus = result.ready ? 'ready' : 'error';
        item.prepareProgress = result.ready ? 100 : item.prepareProgress;
        item.prepareErrorCode = result.errorCode || '';
        item.prepareMessage = result.error || '';
      }
    }
  } catch (error) {
    if (session !== current()) return;
    const message = friendlyError(error);
    for (const candidate of items) {
      const item = state.queue.find((queued) => queued.id === candidate.id);
      if (item && item.prepareStatus !== 'ready') item.prepareStatus = 'error';
    }
    addNotification({ type: 'error', message: `${message} Usá Reintentar en la cola.`, at: new Date().toISOString() });
  }
  await persist();
  render();
  maybeNotifyReady();
}

async function addLocalItems(items) {
  const known = new Set(state.queue.map((item) => item.id));
  const unique = items.filter((item) => !known.has(item.id)).map((item) => ({ ...item, prepareStatus: 'pending' }));
  state.queue.push(...unique);
  await persistAndSyncQueue({ action: 'ADD_CONTENT', reason: 'queue_added', sourceType: 'local' }); render();
  if (items.length && !unique.length) showToast('Esos archivos ya estaban en la cola.');
  if (unique.length) prepareItems(unique);
}

const contentDialog = $('#contentDialog');
const reviewRows = $('#reviewRows');
const arrival = $('#arrival');
dropdown($('#loadContent'), contentDialog);
$('#closeContent').onclick = () => contentDialog.close();
contentDialog.onclose = () => {
  $('#receiveHelp').hidden = true;
  elements.addForm.hidden = true;
};
$('#youtubeChoice').onclick = () => {
  $('#receiveHelp').hidden = true;
  elements.addForm.hidden = false;
  elements.urlInput.focus();
};
$('#receive').onclick = () => {
  elements.addForm.hidden = true;
  $('#receiveHelp').hidden = false;
};

const connectCodex = $('#connectCodex');
async function registerCodexBridge() {
  connectCodex.disabled = true;
  try {
    const result = await window.saovivo.connectCodex();
    const text = {
      ready: 'Puente registrado. Volvé a abrir Codex para entregar enlaces de YouTube o MP4 a SAOViVO.',
      installer: 'Instalá SAOViVO con el instalador de Windows para conectar Codex.',
      conflict: 'Codex ya tiene una entrada de SAOViVO distinta o deshabilitada. Revisala en la configuración de Codex.',
      changed: 'La configuración de Codex cambió. Volvé a intentar.',
      error: 'No se pudo registrar SAOViVO en Codex.'
    }[result];
    $('#codexStatus').textContent = text;
    return { ok: result === 'ready', text };
  } finally {
    connectCodex.disabled = false;
  }
};

connectCodex.onclick = registerCodexBridge;

// Only state.queue is persisted, prepared and passed to the playback engine.
// Review rows keep their own DOM so progress updates never restart a preview.
const reviews = new Map();
let deciding = false;
let revision = 0;
function updateQueueVisibility() {
  const visible = state.queue.length || reviewRows.childElementCount;
  elements.emptyState.classList.toggle('hidden', Boolean(visible));
  elements.queueList.style.display = visible ? 'block' : 'none';
  reviewRows.querySelectorAll('button').forEach(button => {
    button.disabled = button.dataset.decision === 'approve' && (state.editing || state.ingestingYouTube || (button.dataset.montage && state.streaming));
  });
}

function showArrival() {
  const latest = Array.from(reviews.values()).at(-1);
  arrival.hidden = !latest;
  if (!latest) return;
  const message = 'Por aprobar · ' + (latest.destination && !latest.destination.ended ? latest.destination.stream + ' / ' + latest.destination.title : 'Sin asignar') + ' · ' + latest.title;
  arrival.querySelector('span').textContent = message;
  arrival.title = message;
  arrival.querySelector('button').onclick = latest.preview;
}

function addReview(row) {
  const destination = row.change ? library.sessions.find(s => s.id === row.change.sesion) : deliveryTarget(row);
  const article = document.createElement('article');
  article.className = 'review-row';
  article.innerHTML = '<span>Por aprobar</span><strong></strong>' +
    '<button>Previsualizar</button><button data-decision="approve">Aprobar video</button>' +
    '<button data-decision="discard">Descartar</button>';
  article.querySelector('strong').textContent = [row.title, row.source].filter(Boolean).join(' · ');
  const [view, approve, discard] = article.querySelectorAll('button');
  const assign = document.createElement("select");
  assign.setAttribute("aria-label", "Sesión de destino");
  article.insertBefore(assign, approve);
  let reviewedMontage;
  const targetSession = () => destination && !destination.ended ? destination : library.sessions.find(s => s.id === assign.value && !s.ended);
  const targetQueue = target => target === current() ? state.queue : target.queue;
  const signature = items => JSON.stringify(items.map(item => item.id));
  let reviewedChange = false;
  if (row.change) {
    view.textContent = 'Revisar cambios';
    approve.textContent = 'Aprobar cambios';
    assign.dataset.fixed = 'true';
  }
  function changePlan() {
    const change = row.change;
    if (!destination || destination.ended || state.editing || state.ingestingYouTube || state.preparing) return null;
    const queue = targetQueue(destination);
    const active = destination === current() && state.streaming;
    const loop = destination === current() ? state.loop : destination.loop;
    if (signature(queue) !== JSON.stringify(change.before) || loop !== change.previousLoop ||
        typeof change.loop !== 'boolean' || !Array.isArray(change.after) ||
        new Set(change.after).size !== change.after.length) return null;
    if (active && (state.activeIndex < 0 || queue[state.activeIndex]?.id !== change.active ||
        queue.slice(0,state.activeIndex + 1).some((item,i) => item.id !== change.after[i]))) return null;
    if (!active && change.active) return null;
    const items = new Map(queue.map(item => [item.id, item]));
    const next = change.after.map(id => items.get(id));
    if (next.some(item => !item)) return null;
    return { next, removed:queue.filter(item => !change.after.includes(item.id)) };
  }
  async function applyChange() {
    const plan = changePlan();
    if (!reviewedChange || !plan) throw Error('Revisá la propuesta o pedí una nueva si cambió la cola.');
    const change = row.change;
    if (destination === current()) {
      const result = await window.saovivo.updateStreamQueue(plan.next, {
        guardedReorder:true, allowRemoval:true, previousIds:change.before, activeItemId:change.active,
        origin:'user', reason:'codex_approved'
      });
      if (!result.ok || current() !== destination) throw Error('Cambió el vivo. Pedí una nueva propuesta.');
      state.queue = result.queue;
      state.activeIndex = result.activeIndex;
      if (state.streaming && state.loop !== change.loop) await window.saovivo.updateLoop(change.loop);
      state.loop = change.loop;
    } else {
      destination.queue = plan.next;
      destination.loop = change.loop;
    }
    await persist();
    render();
  }
  if (row.montage) {
    view.textContent = 'Revisar orden';
    approve.textContent = 'Aprobar montaje';
    approve.dataset.montage = 'true';
    assign.onchange = () => { reviewedMontage = null; };
  }
  function preview() {
    browse(null);
    togglePanel('right', true);
    if (row.change) {
      const plan = changePlan();
      if (!plan) { showToast('La cola cambió o está ocupada. Revisá el destino antes de seguir.', true); return; }
      const list = document.createElement('ol');
      for (const item of plan.next) {
        const line = document.createElement('li');
        line.textContent = item.title;
        list.append(line);
      }
      const summary = document.createElement('p');
      summary.textContent = 'Bucle ' + (row.change.loop ? 'activado' : 'desactivado') +
        ' · Quitar ' + plan.removed.length + ' videos ' + plan.removed.map(item => item.title).join(', ');
      byId('details').hidden = true;
      byId('reviewPreview').replaceChildren(document.createTextNode(destination.stream + ' / ' + destination.title), summary, list);
      reviewedChange = true;
      return;
    }
    if (row.montage) {
      const session = targetSession();
      if (!session) { showToast('Elegí la sesión de destino.'); return; }
      const { separator, ending, repeatAtEnd } = row.montage;
      const queue = targetQueue(session);
      if (!queue.length) { showToast('La sesión necesita videos para intercalar el separador.', true); return; }
      reviewedMontage = { session, ids: signature(queue) };
      const list = document.createElement('ol');
      const addLine = title => { const li = document.createElement('li'); li.textContent = title; list.append(li); };
      queue.forEach((item, index) => { if (index) addLine(separator); addLine(item.title); });
      ending.forEach(addLine);
      if (repeatAtEnd) addLine(separator);
      byId('details').hidden = true;
      byId('reviewPreview').replaceChildren(document.createTextNode(session.title), list);
      return;
    }
    if (row.urls) {
      byId('details').hidden = true;
      const text = document.createElement('p');
      text.textContent = row.urls.join('\n');
      text.style.whiteSpace = 'pre-line';
      byId('reviewPreview').replaceChildren(text);
      return;
    }
    let video = byId('reviewPreview').querySelector('video');
    if (video && video.src !== row.url) { video.remove(); video = null; }
    if (!video) {
      reviewRows.querySelectorAll('video').forEach(other => { other.pause(); other.remove(); });
      video = document.createElement('video');
      video.controls = true;
      video.muted = true;
      video.src = row.url;
      byId('reviewPreview').replaceChildren(document.createTextNode(row.title), video);
      byId('details').hidden = true;
    }
    video.play().catch(() => showToast('No se pudo reproducir la vista previa.', true));
    article.scrollIntoView({ block: 'nearest' });
    video.focus({ preventScroll: true });
  }
  async function decide(reject) {
    if (deciding) return;
    deciding = true;
    revision++;
    const player = byId('reviewPreview').querySelector('video');
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      player.remove();
      byId('reviewPreview').replaceChildren();
      byId('details').hidden = false;
    }
    byId('reviewPreview').replaceChildren();
    byId('details').hidden = false;
    article.inert = true;
    try {
      if (!reject && row.change) await applyChange();
      else if (!reject) {
        const target = targetSession();
        if (!target) { showToast("Elegí la sesión de destino."); return; }
        if (row.montage && (state.streaming || state.preparing || reviewedMontage?.session !== target || reviewedMontage.ids !== signature(targetQueue(target)))) {
          showToast('Revisá el orden de la cola y detené el vivo antes de aplicar el montaje.', true);
          return;
        }
        const approved = await window.saovivo.approve(row.id);
        const items = Array.isArray(approved) ? approved : [approved];
        if (state.editing || state.ingestingYouTube) throw Error();
        if (target.ended) throw Error();
        if (row.montage) {
          const queue = targetQueue(target);
          if (state.streaming || state.preparing || reviewedMontage.ids !== signature(queue)) throw Error();
          let sequence = 0;
          const copy = item => ({ ...item, id: row.id + '-' + (++sequence), prepareStatus: 'pending' });
          const [separator, ...ending] = items;
          const proposed = queue.flatMap((item, index) => index ? [copy(separator), item] : [item]);
          proposed.push(...ending.map(copy));
          if (row.montage.repeatAtEnd) proposed.push(copy(separator));
          if (target === current()) {
            state.queue = proposed;
            await persistAndSyncQueue({ action: 'ADD_CONTENT', reason: 'queue_montage' });
            render();
            prepareItems(proposed.filter(item => item.id.startsWith(row.id + '-')));
          } else {
            target.queue = proposed;
            await persist();
          }
        } else if (target === current()) await addLocalItems(items);
        else {
          for (const item of items) if (!target.queue.some(entry => entry.id === item.id)) target.queue.push(item);
          await persist();
        }
      }
      if (reject) await window.saovivo.finish(row.id, true);
      else await window.saovivo.finish(row.id, false).catch(() => {
        showToast('Video agregado. No se pudo retirar la ficha de revisión.', true);
      });
      article.remove();
      reviews.delete(row.id);
      updateQueueVisibility();
      refreshDestinations();
      showArrival();
    } catch (error) {
      showToast(row.change ? friendlyError(error) : 'No se pudo completar la acción. Revisá la cola.', true);
    } finally {
      article.inert = false;
      deciding = false;
      drawStudio();
    }
  }
  view.onclick = preview;
  approve.onclick = () => decide(false);
  discard.onclick = () => decide(true);
  reviews.set(row.id, { article, preview, destination, assign, title: row.title });
  reviewRows.append(article);
  refreshDestinations();
  article.title = destination?.title || "Sin asignar";
}

// A new stream is a separate draft. Never route it through deliveryTarget,
// which intentionally assigns ordinary contributions to the live session.
let resolvingDraft = false;
const banner = byId('draftNotice');
function draftNotice(text, actions = []) {
  banner.hidden = !text;
  const label = document.createElement('span');
  label.textContent = text;
  banner.replaceChildren(label, ...actions.map(([caption, fn]) => button(caption, fn)));
}
window.saovivo.onDraftProgress(({ title, position, total }) => {
  if (resolvingDraft) draftNotice('Codex · ' + (title || 'Nuevo stream') + ' · Comprobando video ' + position + ' de ' + total);
});
function processDrafts(rows) {
  if (resolvingDraft) return;
  const row = rows.find(d => d.failed === undefined || library.sessions.some(s => s.id === d.id)) || rows[0];
  if (!row) { draftNotice(''); return; }
  if (row.failed !== undefined && !library.sessions.some(s => s.id === row.id)) {
    draftProblem(row);
    return;
  }
  resolveDraft(row);
}
function draftProblem(row) {
  const cause = row.failed ? 'Revisá el video ' + row.failed : 'Revisá el stream de origen';
  draftNotice('«' + row.title + '» · ' + cause + '. La cola anterior se conservó.', [
    ['Reintentar', () => resolveDraft(row)],
    ['Descartar', async () => {
      if (resolvingDraft) return;
      resolvingDraft = true;
      try { await window.saovivo.finishDraft(row.id, true); draftNotice(''); }
      catch { showToast('No se pudo descartar el borrador.', true); }
      finally { resolvingDraft = false; }
    }]
  ]);
}
async function resolveDraft(row) {
  if (resolvingDraft) return;
  resolvingDraft = true;
  const original = current();
  const canOpen = () => !state.streaming && !state.preparing && !state.ingestingYouTube &&
    !state.editing && !deciding && !viewed && !original?.started && original === current() &&
    !document.querySelector('dialog[open], .modal:not(.hidden)');
  const wasFree = canOpen();
  try {
    // Persist before acknowledging, even after a restart or a failed acknowledgement.
    if (library.sessions.some(s => s.id === row.id)) {
      await persist();
      await window.saovivo.finishDraft(row.id, false);
      draftNotice('');
      return;
    }
    draftNotice('Codex está preparando «' + row.title + '»' + (row.count ? ' · ' + row.count + ' videos' : ''));
    const draft = await window.saovivo.resolveDraft(row.id);
    if (draft.failed !== undefined) return draftProblem({ ...row, failed: draft.failed });
    snapshot();
    const source = draft.copy && library.sessions.find(s => s.id === draft.copy);
    if (draft.copy && !source) return draftProblem(row);
    const queue = (source ? structuredClone(source.queue) : draft.items).map(item => ({
      ...item, prepareStatus: 'pending', prepareProgress: 0, preparePhase: '', prepareErrorCode: '', prepareMessage: ''
    }));
    const stream = draft.project
      ? library.sessions.find(s => s.stream.toLocaleLowerCase('es') === draft.project.toLocaleLowerCase('es'))?.stream || draft.project
      : defaultProjectName();
    const title = unusedName(draft.title || defaultStreamName(), library.sessions.filter(s => s.stream === stream).map(s => s.title));
    const session = { id: draft.id, stream, title, queue, loop: draft.loop, fromCodex: true };
    library.sessions.unshift(session);
    try { await persist(); }
    catch (error) {
      library.sessions = library.sessions.filter(s => s !== session);
      throw error;
    }
    if (wasFree && canOpen()) browse(session);
    else refreshTree();
    const note = 'Codex creó «' + stream + ' / ' + title + '» con ' + queue.length +
      (queue.length === 1 ? ' video' : ' videos') + '. ' +
      (current() === session ? 'Revisá la lista antes de iniciar el vivo.' : 'La sesión abierta sigue igual.');
    addNotification({ type: 'info', message: note, at: new Date().toISOString() });
    showToast(note);
    draftNotice('');
    await window.saovivo.finishDraft(row.id, false);
  } catch {
    draftNotice('No se completó la recepción del stream. SAOViVO volverá a intentarlo.');
  } finally { resolvingDraft = false; }
}


async function watchDeliveries() {
  const version = revision;
  try {
    if (deciding) return;
    const rows = await window.saovivo.pending();
    if (version !== revision || deciding) return;
    let changed = false;
    for (const [id, review] of reviews) {
      if (!rows.some(row => row.id === id)) {
        review.article.remove();
        reviews.delete(id);
        changed = true;
      }
    }
    processDrafts(rows.filter(row => row.draft));
    for (const row of rows) {
      if (row.draft || reviews.has(row.id) || alreadyApproved(row.id)) continue;
      addReview(row);
      changed = true;
    }
    if (changed) {
      updateQueueVisibility();
      refreshDestinations();
      showArrival();
    }
  } catch {
    $('#codexStatus').textContent = 'No se pudo leer la carpeta de entregas de Codex.';
  } finally {
    setTimeout(watchDeliveries, 2000);
  }
}

elements.addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = elements.urlInput.value.trim();
  if (!url) { showToast('Pegá un enlace de YouTube.', true); return; }
  contentDialog.close();
  state.ingestingYouTube = true;
  render();
  elements.addButton.querySelector('svg').classList.add('busy-spinner');
  try {
    const result = await window.saovivo.ingestYouTube({ url, knownIds: state.queue.map((item) => item.id) });
    await youtubeItemChain;
    elements.urlInput.value = '';
    if (result.duplicates) {
      const count = result.duplicates;
      const message = count === 1 ? '1 video de esta carga ya estaba en la cola. Conservé el original.' : count + ' videos de esta carga ya estaban en la cola. Conservé los originales.';
      addNotification({ type: 'info', message, at: new Date().toISOString() });
      showToast(message);
    }
    if (!result.added && !result.omitted && !result.pending && result.repeated) showToast('La playlist repetía videos. Agregué cada video una sola vez.');
  } catch (error) { reportYouTubeError(error); }
  finally {
    state.ingestingYouTube = false;
    elements.addButton.querySelector('svg').classList.remove('busy-spinner');
    render(); maybeNotifyReady();
  }
});

elements.addLocalButton.addEventListener('click', async () => {
  contentDialog.close();
  elements.addLocalButton.disabled = true;
  try {
    const items = await window.saovivo.selectLocalFiles({ single: false });
    await addLocalItems(items);
  } catch (error) { showToast(friendlyError(error), true); }
  finally { render(); }
});

const removeAllConfirm = $('#removeAllConfirm');
removeAllConfirm.addEventListener('close', async () => {
  if (removeAllConfirm.returnValue !== 'yes' || !state.editing) return;
  state.queue = window.saovivoQueuePolicy.removeAll(state.queue, { streaming: state.streaming, activeIndex: state.activeIndex });
  state.editing = false;
  state.readySignature = '';
  if (state.streaming) {
    state.loop = false;
    await window.saovivo.updateLoop(false);
    const message = 'Quitamos todos los videos pendientes. El vivo terminará cuando finalice el video actual.';
    addNotification({ type: 'warning', message, at: new Date().toISOString(), attention: 'scheduled' });
    showOperationalAlert('scheduled', message);
  }
  await persistAndSyncQueue({ action: 'REMOVE_ALL', reason: 'remove_all' });
  render();
  $('#loadContent').focus();
});

elements.modifyButton.addEventListener('click', () => { state.editing = !state.editing; render(); });
function canReplaceDownloads() {
  return !viewed && !state.streaming && !state.preparing && !state.editing && !state.ingestingYouTube && !deciding;
}

function checkReplacements(session, changes) {
  const used = new Set(state.queue.map(item => item.id));
  for (const {item, index, file} of changes) {
    if (!canReplaceDownloads() || session !== current() || state.queue[index] !== item || !waitingOnYouTube(item)) {
      throw new Error('La cola cambió. Volvé a elegir los videos.');
    }
    if (!file) continue;
    if (used.has(file.id)) throw new Error('Ese MP4 ya está en la cola o lo elegiste para otro video.');
    used.add(file.id);
  }
}

async function replaceDownloads(session, changes) {
  checkReplacements(session, changes);
  // Keep each file's own cache key and the original slot, even for partial replacements.
  for (const {index, file} of changes) state.queue[index] = { ...file, prepareStatus: 'pending' };
  state.readySignature = '';
  await persistAndSyncQueue({ action: 'RELINK_CONTENT', reason: 'queue_relinked', sourceType: 'local' });
  if (current() !== session || changes.some(({index, file}) => state.queue[index]?.id !== file.id)) return;
  const added = changes.map(({index}) => state.queue[index]);
  if (!viewed) selected = added[0];
  addNotification({
    type: 'success', at: new Date().toISOString(),
    message: added.length === 1 ? 'Reemplacé un video por un MP4 local.' : 'Reemplacé ' + added.length + ' videos por MP4 locales.'
  });
  render();
  await prepareItems(added);
}

byId('useLocalFiles').onclick = () => {
  if (!canReplaceDownloads()) return;
  const session = current();
  const entries = state.queue.map((item, index) => ({item, index})).filter(entry => waitingOnYouTube(entry.item));
  if (!entries.length) return;
  const dialog = byId('localRecovery');
  const rows = byId('recoveryRows');
  const apply = byId('applyRecovery');
  const error = byId('recoveryError');
  const chosen = () => entries.filter(entry => entry.file);
  const refresh = () => {
    const count = chosen().length;
    apply.disabled = !count;
    apply.textContent = count ? 'Reemplazar (' + count + ')' : 'Reemplazar';
    error.textContent = '';
  };
  rows.replaceChildren();
  for (const entry of entries) {
    const row = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = (entry.index + 1) + '. ' + entry.item.title;
    const filename = document.createElement('small');
    name.append(filename);
    const update = file => {
      entry.file = file;
      filename.textContent = file ? file.localPath.split(/[\\/]/).pop() : '';
      choose.textContent = file ? 'Cambiar' : 'Elegir MP4';
      undo.hidden = !file;
      refresh();
    };
    const choose = button('Elegir MP4', async () => {
      try {
        const [file] = await window.saovivo.selectLocalFiles({single: true});
        if (!file || !dialog.open || !row.isConnected) return;
        checkReplacements(session, [...entries.filter(other => other !== entry), {...entry, file}]);
        update(file);
      } catch (err) { error.textContent = friendlyError(err); }
    });
    const undo = button('Deshacer', () => { update(null); choose.focus(); });
    undo.hidden = true;
    row.append(name, choose, undo);
    rows.append(row);
  }
  byId('cancelRecovery').onclick = () => dialog.close();
  apply.onclick = async () => {
    const changes = chosen();
    if (!changes.length) return;
    try { checkReplacements(session, changes); }
    catch (err) { error.textContent = err.message; return; }
    dialog.close();
    try { await replaceDownloads(session, changes); }
    catch (err) { showToast(friendlyError(err), true); }
  };
  refresh();
  dialog.showModal();
  rows.scrollTop = 0;
};

byId('retryYouTube').onclick = () => {
  if (viewed || state.preparing || state.editing || state.ingestingYouTube || deciding) return;
  const pending = state.queue.filter(waitingOnYouTube);
  if (!pending.length) return;
  for (const item of pending) Object.assign(item, {
    prepareStatus: 'pending', prepareProgress: 0, preparePhase: '', prepareErrorCode: '', prepareMessage: ''
  });
  render();
  prepareItems(pending, true);
};
elements.queueList.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (button.dataset.action === 'drag') return;
  const index = Number(button.dataset.index);
  let queueContext = {};
  if (button.dataset.action === 'remove') {
    if (state.streaming && index === state.activeIndex) return;
    state.queue.splice(index, 1);
    state.readySignature = '';
    state.editing = window.saovivoQueuePolicy.editingAfterRemoval(state.queue);
    queueContext = { action: 'REMOVE_ITEM', reason: 'queue_removed' };
  }
  if (button.dataset.action === 'up' && index > 0) {
    if (state.streaming && [index, index - 1].includes(state.activeIndex)) return;
    [state.queue[index - 1], state.queue[index]] = [state.queue[index], state.queue[index - 1]];
    queueContext = { action: 'REORDER', reason: 'queue_reordered' };
  }
  if (button.dataset.action === 'remove-all') {
    $('#removeAllMessage').textContent = state.streaming
      ? 'Se quitarán los demás videos de la cola. El vivo terminará cuando termine el video actual.'
      : 'Esta acción va a sacar todos los videos de la cola.';
    removeAllConfirm.returnValue = 'no';
    removeAllConfirm.showModal();
    return;
  }
  if (button.dataset.action === 'retry') {
    const item = state.queue[index];
    item.prepareStatus = 'pending';
    item.prepareProgress = 0;
    item.preparePhase = '';
    item.prepareErrorCode = '';
    item.prepareMessage = '';
    render();
    prepareItems([item]);
    return;
  }
  if (button.dataset.action === 'replace-youtube') {
    const session = current();
    const item = state.queue[index];
    if (!canReplaceDownloads() || !waitingOnYouTube(item)) return;
    try {
      const [file] = await window.saovivo.selectLocalFiles({single: true});
      if (file) await replaceDownloads(session, [{item, index, file}]);
    } catch (error) { showToast(friendlyError(error), true); }
    return;
  }
  if (button.dataset.action === 'relink') {
    const selected = await window.saovivo.selectLocalFiles({ single: true });
    if (!selected.length) return;
    const replacement = selected[0];
    if (state.queue.some((candidate, candidateIndex) => candidateIndex !== index && candidate.id === replacement.id)) {
      showToast('Ese archivo ya está en la cola.');
      return;
    }
    state.queue[index] = { ...replacement, id: state.queue[index].id, prepareStatus: 'pending' };
    await persistAndSyncQueue({ action: 'RELINK_CONTENT', reason: 'queue_relinked', sourceType: 'local' }); render();
    prepareItems([state.queue[index]]);
    return;
  }
  await persistAndSyncQueue(queueContext); render();
  maybeNotifyReady();
});

elements.loopButton.addEventListener('click', async () => {
  state.loop = !state.loop;
  await persist();
  if (state.streaming) await window.saovivo.updateLoop(state.loop);
  render();
});
elements.previousButton.addEventListener('click', async () => {
  elements.previousButton.disabled = true;
  elements.nextButton.disabled = true;
  try { await window.saovivo.navigateStream('previous'); }
  catch (error) { addNotification({ type: 'error', message: friendlyError(error), at: new Date().toISOString() }); }
  finally { render(); }
});
elements.nextButton.addEventListener('click', async () => {
  elements.previousButton.disabled = true;
  elements.nextButton.disabled = true;
  try { await window.saovivo.navigateStream('next'); }
  catch (error) { addNotification({ type: 'error', message: friendlyError(error), at: new Date().toISOString() }); }
  finally { render(); }
});
elements.streamButton.addEventListener('click', async event => {
  if (state.preparing) return;
  if (state.streaming) {
    openStopConfirmation();
    return;
  }
  if (!state.streamKey) { openSettings(); showToast('Primero guardá tu stream key de YouTube.', true); return; }
  if (current()?.fromCodex) {
    if (!event.isTrusted || viewed || deciding || !bufferIsReady()) return;
    const session = current();
    const signature = () => JSON.stringify([session.id, state.queue.map(item => item.id), state.loop]);
    const before = signature();
    const prompt = byId('startDraftConfirm');
    byId('draftDescription').textContent = session.stream + ' / ' + session.title + '\n' +
      state.queue.length + (state.queue.length === 1 ? ' video' : ' videos') +
      ' · ' + elements.queueDuration.textContent + ' · Bucle ' + (state.loop ? 'activado' : 'desactivado');
    prompt.returnValue = '';
    const accepted = await new Promise(resolve => {
      prompt.onclose = () => resolve(prompt.returnValue === 'start');
      prompt.showModal();
    });
    if (!accepted) return;
    if (current() !== session || signature() !== before || viewed || state.preparing || state.streaming ||
        state.ingestingYouTube || state.editing || deciding || !bufferIsReady()) {
      showToast('La cola cambió. Revisala antes de iniciar.', true);
      return;
    }
  }
  state.preparing = true; state.editing = false; render();
  try {
    await window.saovivo.startStream({ queue: state.queue, streamKey: state.streamKey, loop: state.loop });
    state.streaming = true;
  } catch (error) {
    const message = friendlyError(error);
    if (window.saovivoFeedback.destinationFor(message) === 'toast') showToast(message, true);
    else addNotification({ type: 'error', message, at: new Date().toISOString() });
  }
  finally { state.preparing = false; render(); }
});

let stopInFlight = false;
function openStopConfirmation() {
  if (!state.streaming || stopInFlight) return;
  elements.stopConfirmModal.classList.remove('hidden');
  setTimeout(() => elements.continueStream.focus(), 30);
}
function closeStopConfirmation() {
  if (stopInFlight) return;
  elements.stopConfirmModal.classList.add('hidden');
}
elements.continueStream.addEventListener('click', closeStopConfirmation);
elements.stopConfirmModal.addEventListener('click', (event) => { if (event.target === elements.stopConfirmModal) closeStopConfirmation(); });
elements.confirmStop.addEventListener('click', async () => {
  if (stopInFlight) return;
  stopInFlight = true;
  elements.continueStream.disabled = true;
  elements.confirmStop.disabled = true;
  try { await window.saovivo.stopStream(); }
  catch (error) { showToast(friendlyError(error), true); }
  finally {
    stopInFlight = false;
    elements.continueStream.disabled = false;
    elements.confirmStop.disabled = false;
    elements.stopConfirmModal.classList.add('hidden');
    render();
  }
});

function openSettings() { elements.streamKeyInput.value = state.streamKey; elements.settingsModal.classList.remove('hidden'); setTimeout(() => elements.streamKeyInput.focus(), 50); }
function closeSettings() {
  byId('remotePanel').open = false;
  elements.settingsModal.classList.add('hidden');
  elements.streamKeyInput.type = 'password';
  elements.toggleKey.textContent = 'VER';
}
elements.settingsButton.addEventListener('click', openSettings);
elements.closeSettings.addEventListener('click', closeSettings);
elements.settingsModal.addEventListener('click', (event) => { if (event.target === elements.settingsModal) closeSettings(); });
elements.streamKeyInput.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  elements.streamKeyInput.focus();
  window.saovivo.showStreamKeyContextMenu();
});
elements.toggleKey.addEventListener('click', () => {
  const show = elements.streamKeyInput.type === 'password';
  elements.streamKeyInput.type = show ? 'text' : 'password';
  elements.toggleKey.textContent = show ? 'OCULTAR' : 'VER';
});
elements.saveSettings.addEventListener('click', async () => {
  state.streamKey = elements.streamKeyInput.value.trim();
  await persist(); closeSettings();
  addNotification({ type: 'success', message: 'Stream key guardada.', at: new Date().toISOString() });
  maybeNotifyReady();
});
elements.openDataFolder.addEventListener('click', () => window.saovivo.openDataFolder());
elements.dismissOperationalAlert.addEventListener('click', clearOperationalAlert);

elements.clearNotifications.addEventListener('click', () => {
  state.notifications = []; elements.notificationList.innerHTML = ''; elements.notificationsEmpty.classList.remove('hidden');
});

window.saovivo.onEngineEvent((event) => {
  if (event.type === 'attention-clear') { clearOperationalAlert(); return; }
  if (event.type === 'youtube-item') {
    queueYouTubeItem(event);
    return;
  }
  if (event.type === 'progress') {
    const previousIndex = state.activeIndex;
    const reportedIndex = event.activeItemId
      ? state.queue.findIndex((candidate) => candidate.id === event.activeItemId)
      : event.activeIndex;
    state.activeIndex = reportedIndex >= 0 ? reportedIndex : event.activeIndex;
    const item = state.queue[state.activeIndex];
    if (item) {
      elements.nowPlaying.classList.remove('hidden');
      elements.nowPlayingTitle.textContent = item.title;
      const elapsed = Math.max(0, event.elapsed || 0);
      elements.videoProgress.style.width = item.isLive ? '100%' : `${Math.min(100, (elapsed / Math.max(1, item.duration)) * 100)}%`;
      elements.videoTime.textContent = item.isLive ? `${formatDuration(elapsed, true)} / EN VIVO` : `${formatDuration(elapsed, true)} / ${formatDuration(item.duration, true)}`;
      if (previousIndex !== state.activeIndex) render();
      else document.querySelectorAll('.queue-item').forEach((el, index) => el.classList.toggle('active', index === state.activeIndex));
    }
    return;
  }
  if (event.type === 'prepare') {
    const itemIndex = state.queue.findIndex((candidate) => candidate.id === event.itemId);
    const item = state.queue[itemIndex];
    if (!item) return;
    if (item) {
      item.prepareStatus = event.status;
      item.preparePhase = event.phase || item.preparePhase || '';
      if (event.status === 'ready') item.prepareProgress = 100;
      if (event.status === 'checking') item.prepareProgress = 0;
      if (event.status === 'preparing' && !Number.isFinite(item.prepareProgress)) item.prepareProgress = 0;
      item.prepareErrorCode = event.errorCode || '';
      item.prepareMessage = event.status === 'error' ? event.message : '';
    }
    if (event.status === 'error' && event.permanent && itemIndex >= 0 && item?.sourceType !== 'local' && !current()?.fromCodex) {
      state.queue.splice(itemIndex, 1);
      state.readySignature = '';
      addNotification({ ...event, type: 'warning', message: `${event.message} Se omitió y seguimos con el resto.` });
      persist(); render(); maybeNotifyReady();
      return;
    }
    if (!event.cached && !event.paused && event.errorCode !== 'YOUTUBE_VERIFICATION') {
      addNotification({ ...event, type: event.status === 'error' ? 'error' : event.status === 'ready' ? 'success' : 'download' });
    }
    persist(); render(); maybeNotifyReady();
    return;
  }
  if (event.type === 'prepare-progress') {
    const item = state.queue.find((candidate) => candidate.id === event.itemId);
    if (item) { item.prepareStatus = 'preparing'; item.preparePhase = event.phase || item.preparePhase || ''; item.prepareProgress = event.progress; render(); }
    return;
  }
  addNotification(event);
  if (event.attention === 'clear') clearOperationalAlert();
  if (event.attention && event.attention !== 'clear') showOperationalAlert(event.attention, event.message);
  if (event.type === 'connecting') { state.streaming = true; state.signalLive = false; clearOperationalAlert(); render(); }
  if (event.type === 'live') {
    beginSession();
    state.streaming = true; state.signalLive = true; state.preparing = false;
    if (!state.youtubeStudioReminderShown) {
      state.youtubeStudioReminderShown = true;
      addNotification({
        type: 'info',
        message: 'Si terminás el vivo desde YouTube Studio, usá Detener también en SAOViVO antes de volver a comenzar.',
        at: new Date().toISOString()
      });
    }
    render();
  }
  if (event.stopped) {
    endSession();
    showArrival();
    state.streaming = false; state.signalLive = false; state.preparing = false; state.activeIndex = -1; state.youtubeStudioReminderShown = false;
    stopInFlight = false;
    elements.continueStream.disabled = false;
    elements.confirmStop.disabled = false;
    elements.stopConfirmModal.classList.add('hidden');
    elements.nowPlaying.classList.add('hidden'); render();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  closeSettings();
  if (!elements.mediaConfirmModal.classList.contains('hidden')) closeMediaConfirmation(false);
  if (!elements.stopConfirmModal.classList.contains('hidden')) closeStopConfirmation();
});

(async function init() {
  const [saved, appVersion] = await Promise.all([window.saovivo.loadState(), window.saovivo.getAppVersion()]);
  elements.appVersion.textContent = `VERSIÓN ${appVersion}`;
  Object.assign(state, saved);
  const status = await window.saovivo.getStreamStatus();
  state.streaming = status.streaming;
  state.signalLive = status.signalLive;
  restoreLibrary(saved);
  state.queue = state.queue.map((item) => ({
    ...item,
    sourceType: item.sourceType === 'local' || item.localPath ? 'local' : 'youtube',
    prepareStatus: 'checking',
    prepareProgress: 0,
    preparePhase: ''
  }));
  state.activeIndex = Number.isInteger(status.activeIndex) ? status.activeIndex : -1;
  render();
  addNotification({ type: 'info', message: 'Comprobando la cola…', at: new Date().toISOString() });
  prepareItems([...state.queue]);
  watchDeliveries();
})();
