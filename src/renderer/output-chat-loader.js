window.saovivo.outputChatEnabled().then(enabled => {
  if (!enabled) return;
  const script = document.createElement('script');
  script.src = 'output-chat.js';
  document.body.append(script);
}).catch(() => {});
