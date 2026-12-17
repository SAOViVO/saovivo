(() => {
  const output = document.querySelector('.notifications-column');
  document.body.classList.add('chat-pilot');
  byId('notificationList').replaceChildren();
  byId('outputToggle').lastChild.textContent = 'Chat';
  const feed = document.createElement('div');
  feed.className = 'chat-feed';
  feed.id = 'chatFeed';
  byId('outputDivider').setAttribute('aria-controls', feed.id);
  feed.setAttribute('role','log');
  output.append(feed);
  const panel = document.createElement('section');
  panel.className = 'output-chat';
  panel.innerHTML = '<form><textarea id="outputChatMessage" rows="2" maxlength="12000" placeholder="Preguntale a SAOViVO…" aria-label="Mensaje para SAOViVO" required></textarea><button type="submit">Enviar ↑</button></form><footer><button id="outputChatConnect" type="button"><span>Conectar con ChatGPT</span></button><button id="outputChatDisconnect" type="button" hidden>Desconectar</button><label id="chatModelLabel" hidden>Modelo <select id="chatModel"></select></label><small></small></footer><p id="chatConnectionStatus" role="status" hidden></p><div id="outputChatActions" hidden><button id="outputChatApply">Aplicar</button><button id="outputChatCancel">Cancelar</button></div>';
  output.append(panel);
  const message = panel.querySelector('textarea');
  const threads = new Map();
  const sessionId = () => (viewed || (library && current()))?.id || 'inicio';
  function messages(id = sessionId()) {
    if (!threads.has(id)) {
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem('studio-chat:' + id) || '[]'); } catch {}
      threads.set(id, Array.isArray(saved) ? saved : []);
    }
    return threads.get(id);
  }
  function say(text, role = 'assistant', id = sessionId(), model = '') {
    const turns = messages(id);
    turns.push({ text, role, model, at: Date.now() });
    if (turns.length > 100) turns.shift();
    try { localStorage.setItem('studio-chat:' + id, JSON.stringify(turns)); } catch {}
    draw();
  }
  function draw() {
    const stay = feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 8;
    const events = state.notifications.map(e => ({ role: 'event', text: e.message, at: Date.parse(e.at) }));
    const nodes = [...events, ...messages()].sort((a,b) => a.at-b.at).map(m => {
      const row = document.createElement('article');
      row.className = 'chat-' + m.role;
      const body = document.createElement('p');
      body.textContent = m.text;
      const time = document.createElement('time');
      time.textContent = new Date(m.at).toLocaleTimeString('es-AR', {hour:'2-digit',minute:'2-digit',hour12:false});
      if (m.model) time.textContent += ' · ' + m.model;
      row.append(body,time);
      return row;
    });
    feed.replaceChildren(...nodes);
    if (stay) feed.scrollTop = feed.scrollHeight;
  }
  document.addEventListener('studio-activity', draw);
  new MutationObserver(draw).observe(byId('sessionTitle'), { childList:true });
  byId('clearNotifications').addEventListener('click', draw);
  const result = { set textContent(text) { say(text); } };
  message.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!panel.querySelector('[type=submit]').disabled) panel.querySelector('form').requestSubmit();
    }
  };
  const actions = byId('outputChatActions');
  const connect = byId('outputChatConnect');
  const disconnect = byId('outputChatDisconnect');
  let proposal;
  let sharing = false;

  function report(error) {
    result.textContent = friendlyError(error);
  }
  function refreshAccount(status) {
    sharing = status.sharing;
    connect.hidden = sharing;
    disconnect.hidden = !status.connected;
    panel.querySelector('footer small').textContent = sharing
      ? 'ChatGPT recibe tu consulta, la conversación y los datos de la cola.'
      : 'También se configura Codex en esta PC. ChatGPT recibe tu consulta, la conversación y los datos de la cola.';
    panel.querySelector('button[type="submit"]').disabled = !sharing;
    message.disabled = !sharing;
    message.placeholder = sharing ? 'Preguntale a SAOViVO…' : 'Conectá tu cuenta de ChatGPT para empezar a escribir';
    byId('chatModelLabel').hidden = !sharing;
    if (sharing) {
      panel.querySelector('button[type="submit"]').disabled = true;
      window.saovivo.outputChatModels().then(models => {
        if (!models.length) throw Error('Tu cuenta no tiene modelos disponibles.');
        const select = byId('chatModel');
        select.replaceChildren(...models.map(m => new Option(m.name, m.slug)));
        const preferred = localStorage.getItem('chat-model');
        select.value = (models.find(m => m.slug === preferred) ||
          models.find(m => m.slug === 'gpt-6.2-sol') ||
          models.find(m => m.slug === 'gpt-5.4-mini') ||
          models.find(m => m.slug.includes('mini')) || models[0]).slug;
        select.onchange = () => localStorage.setItem('chat-model', select.value);
        panel.querySelector('button[type="submit"]').disabled = false;
      }).catch(report);
    }
    if (status.connected && !sharing) connect.querySelector('span').textContent = 'Autorizar el uso de mi plan';
    else connect.querySelector('span').textContent = 'Conectar con ChatGPT';
  }

  const connectionStatus = byId('chatConnectionStatus');
  function showConnectionStatus(text) {
    connectionStatus.textContent = text;
    connectionStatus.hidden = !text;
  }
  refreshAccount({ connected: false, sharing: false });
  connect.disabled = true;
  window.saovivo.outputChatStatus().then(status => {
      refreshAccount(status);
      if (status.sharing) ensureBridge(false).catch(report);
      if (status.reconnect) showConnectionStatus('Windows no pudo abrir la conexión guardada. Conectá tu cuenta de nuevo. Conservamos la conexión anterior.');
    })
    .catch(error => showConnectionStatus(friendlyError(error)))
    .finally(() => { connect.disabled = false; });
  draw();
  async function ensureBridge(announce) {
    const { ok, text } = await registerCodexBridge();
    if (sharing && (announce || !ok)) {
      showConnectionStatus('ChatGPT conectado. ' + text);
    }
  }
  connect.onclick = async () => {
    connect.disabled = true;
    showConnectionStatus('Abriendo ChatGPT. Completá la conexión en tu navegador.');
    try {
      refreshAccount(await window.saovivo.connectOutputChat());
      if (sharing) await ensureBridge(true);
      else showConnectionStatus('Falta autorizar el uso del plan.');
    } catch (error) { showConnectionStatus(friendlyError(error)); }
    finally { connect.disabled = false; }
  };
  disconnect.onclick = async () => {
    try {
      await window.saovivo.disconnectOutputChat();
      refreshAccount({ connected: false, sharing: false });
      actions.hidden = true;
      proposal = null;
      showConnectionStatus('');
      result.textContent = 'Cuenta desconectada. El puente local de Codex se administra por separado.';
    } catch (error) { report(error); }
  };
  panel.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    if (!sharing || !message.value.trim() || panel.querySelector('[type=submit]').disabled) return;
    const thread = sessionId();
    const session = viewed || (library && current());
    const activePosition = state.streaming && !viewed ? state.activeIndex + 1 : 0;
    const queue = (viewed ? viewed.queue : state.queue).slice();
    const submit = event.submitter || panel.querySelector('button[type="submit"]');
    submit.disabled = true;
    actions.hidden = true;
    proposal = null;
    const prompt = message.value.trim();
    const history = messages().slice(-24);
    say(prompt, 'user');
    message.value = '';
    submit.textContent = 'Consultando…';
    try {
      const answer = await window.saovivo.askOutputChat({
        message: prompt, activePosition, model: byId('chatModel').value, history, queue: queue.map(item => ({
          title: item.title, duration: item.duration, live: item.isLive
        }))
      });
      if ((viewed || (library && current())) !== session) {
        say(answer.action === 'answer' ? answer.message : 'Cambiaste de sesión. Volvé a solicitar el cambio.', 'assistant', thread, answer.model);
        return;
      }
      const reply = text => say(text, 'assistant', thread, answer.model);
      panel.title = answer.model ? 'Modelo: ' + answer.model : '';
      if (answer.action === 'answer') {
        reply(answer.message);
        return;
      }
      if (!session || viewed) { say('Abrí una sesión editable para aplicar cambios.'); return; }
      if (answer.action === 'links') {
        proposal = { session, urls: answer.urls };
        reply(answer.message + '\n¿Agregar estos ' + answer.urls.length + ' videos a «' + session.title + '»?');
        actions.hidden = false;
        return;
      }
      if (viewed || state.preparing || (state.streaming && state.activeIndex < 0)) {
        result.textContent = 'Para ordenar, abrí la sesión editable y esperá a que haya un video al aire si estás transmitiendo.';
        return;
      }
      const split = state.streaming ? state.activeIndex + 1 : 0;
      if (split !== activePosition || queue.length !== state.queue.length ||
          queue.some((item, index) => item.id !== state.queue[index].id)) {
        reply('La cola cambió mientras preparaba el orden. Volvé a pedirlo.');
        return;
      }
      // Keep live sources and undetermined durations in their positions.
      const sortable = item => !item.isLive && Number(item.duration) > 0;
      const suffix = state.queue.slice(split);
      const direction = answer.action === 'shortest' ? 1 : -1;
      const sorted = suffix.filter(sortable).sort((a, b) => direction * (a.duration - b.duration));
      const reordered = answer.action === 'reorder'
        ? answer.order.map(position => state.queue[position - 1])
        : state.queue.slice(0, split).concat(suffix.map(item => sortable(item) ? sorted.shift() : item));
      if (reordered.slice(0, split).some((item, index) => item.id !== state.queue[index].id)) {
        reply('El clip al aire y los anteriores conservan su posición. Pedime un cambio para los que siguen.');
        return;
      }
      const ids = state.queue.map(item => item.id);
      const moved = reordered.filter((item, index) => item.id !== ids[index]).length;
      if (!moved) {
        result.textContent = 'La cola ya está en ese orden.';
        return;
      }
      const preview = reordered.slice(split).map((item, i) => (i + split + 1) + '. ' + item.title);
      reply('Orden propuesto para «' + session.title + '»\n' + preview.join('\n'));
      proposal = { session, ids, reordered, activeItemId: state.streaming ? state.queue[state.activeIndex]?.id : null };
      actions.hidden = false;
    } catch (error) { report(error); }
    finally { submit.disabled = !sharing; submit.textContent = 'Enviar ↑'; }
  };
  byId('outputChatCancel').onclick = () => {
    proposal = null;
    actions.hidden = true;
    result.textContent = 'Conservé el orden actual.';
  };
  byId('outputChatApply').onclick = async () => {
    const pending = proposal;
    proposal = null;
    actions.hidden = true;
    if (pending?.urls) {
      if (viewed || current() !== pending.session || state.ingestingYouTube || state.preparing || state.editing || deciding) { say('La sesión cambió o está ocupada. Volvé a pedir la carga.'); return; }
      state.ingestingYouTube = true;
      render();
      let added = 0;
      try {
        for (const url of pending.urls) {
          if (current() !== pending.session) throw Error('Cambió la sesión.');
          const before = state.queue.length;
          await window.saovivo.ingestYouTube({ url, knownIds: state.queue.map(item => item.id) });
          await youtubeItemChain;
          added += state.queue.length - before;
        }
        say('Carga terminada. Videos agregados: ' + added + '.');
      } catch (error) { say('Carga interrumpida tras agregar ' + added + '. ' + friendlyError(error)); }
      finally { state.ingestingYouTube = false; render(); }
      return;
    }
    const liveId = state.streaming ? state.queue[state.activeIndex]?.id : null;
    if (!pending || viewed || current() !== pending.session || state.preparing || state.ingestingYouTube ||
        state.editing || liveId !== pending.activeItemId ||
        JSON.stringify(state.queue.map(item => item.id)) !== JSON.stringify(pending.ids)) {
      result.textContent = 'La cola cambió. Volvé a pedir el orden.';
      return;
    }
    try {
      const items = new Map(state.queue.map(item => [item.id, item]));
      const queue = pending.reordered.map(item => items.get(item.id));
      const updated = await window.saovivo.updateStreamQueue(queue, {
        action: 'REORDER', reason: 'queue_reordered', origin: 'user', guardedReorder: true,
        previousIds: pending.ids, activeItemId: liveId
      });
      if (!updated.ok || current() !== pending.session) {
        result.textContent = 'La emisión cambió. Volvé a pedir el orden.';
        return;
      }
      state.queue = updated.queue;
      if (Number.isInteger(updated.activeIndex)) state.activeIndex = updated.activeIndex;
      await persist();
      render();
      result.textContent = 'Apliqué el nuevo orden.';
      addNotification({ type: 'info', message: 'Orden aplicado desde el chat de SAOViVO.', at: new Date().toISOString() });
    } catch (error) { report(error); }
  };
})();
