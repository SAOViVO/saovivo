const { queueSummary, formatClock } = window.saovivoQueuePolicy;
window.sessionView.onUpdate(session => {
  document.getElementById('project').textContent = session.project;
  document.getElementById('title').textContent = session.title;
  const list = document.getElementById('playlist');
  list.replaceChildren();
  for (const item of session.queue) {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const duration = document.createElement('time');
    name.textContent = item.title;
    duration.textContent = item.isLive ? 'VIVO' : formatClock(item.duration);
    row.append(name, duration);
    list.append(row);
  }
  const total = queueSummary(session.queue);
  document.getElementById('summary').textContent = [
    session.queue.length + (session.queue.length === 1 ? ' video' : ' videos'),
    formatClock(total.duration) + (total.hasLive ? ' + vivo' : ''),
    session.loop ? 'Bucle activado' : 'Bucle desactivado'
  ].join(' · ');
});
