const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');

// Keep Codex's browser login and logout scoped to this Windows user's SAOViVO
// profile. The external MCP registration is separate and requires user consent.
function createCodexChat({ executable, profile, openBrowser }) {
  const cwd = path.join(profile, 'chat-workspace');
  const home = path.join(profile, 'codex-chat');
  let active;
  async function run(operation, signal = AbortSignal.timeout(30000)) {
    await fs.mkdir(cwd, { recursive: true });
    await fs.mkdir(home, { recursive: true });
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      !/^(OPENAI_|CODEX_|CHATGPT_|ELECTRON_RUN_AS_NODE)/i.test(key)));
    env.CODEX_HOME = home;
    const child = spawn(executable, [
      'app-server', '--stdio', '-c', 'cli_auth_credentials_store="auto"',
      '-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0',
      '--disable', 'shell_tool', '--disable', 'plugins', '--disable', 'apps',
      '--disable', 'multi_agent', '--disable', 'image_generation'
    ], { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    active = child;
    const lines = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    const reader = lines[Symbol.asyncIterator]();
    let nextId = 0;
    const close = () => { lines.close(); child.kill(); };
    child.on('error', () => lines.close());
    child.stdin.on('error', close);
    signal.addEventListener('abort', close, { once: true });
    const send = data => child.stdin.write(JSON.stringify(data) + '\n');
    async function receive() {
      const { value, done } = await reader.next();
      if (done || signal.aborted) {
        throw Error(signal.aborted ? 'La solicitud venció. Volvé a intentarlo.' : 'No se pudo iniciar Codex. Revisá la instalación de SAOViVO.');
      }
      const event = JSON.parse(value);
      if (event.method && event.id != null) {
        send({ id: event.id, error: { code: -32601, message: 'Unsupported request' } });
      }
      return event;
    }
    async function rpc(method, params) {
      const id = ++nextId;
      send({ id, method, params });
      while (true) {
        const event = await receive();
        if (event.id !== id || event.method) continue;
        if (event.error) throw Error('Codex no pudo completar la solicitud (' + method + '). Revisá tu conexión y volvé a intentar.');
        return event.result;
      }
    }
    try {
      await rpc('initialize', { clientInfo: { name: 'saovivo', title: 'SAOViVO', version: require('../package.json').version } });
      send({ method: 'initialized' });
      return await operation(rpc, receive);
    } finally {
      signal.removeEventListener('abort', close);
      active = null;
      close();
    }
  }

  const session = async rpc => {
    const { account } = await rpc('account/read', { refreshToken: false });
    const connected = account?.type === 'chatgpt';
    return { status: connected ? 'connected' : 'disconnected', sharing: connected };
  };

  return {
    close: () => active?.kill(),
    getSession: () => run(session),
    disconnect: () => run(rpc => rpc('account/logout', {})),
    signIn: ({ signal }) => run(async (rpc, receive) => {
      const { loginId, authUrl } = await rpc('account/login/start', { type: 'chatgpt' });
      const target = new URL(authUrl);
      if (target.origin !== 'https://auth.openai.com') throw Error('Destino de inicio de sesión inválido.');
      await openBrowser(target.href);
      while (true) {
        const { method, params } = await receive();
        if (method !== 'account/login/completed' || params.loginId !== loginId) continue;
        if (!params.success) throw Error('No se completó la autorización en ChatGPT. Volvé a conectar.');
        return session(rpc);
      }
    }, signal),
    listModels: ({ signal }) => run(async rpc => {
      const models = [];
      let cursor;
      do {
        const page = await rpc('model/list', { cursor, includeHidden: false });
        models.push(...page.data.map(m => ({ slug: m.model, displayName: m.displayName })));
        cursor = page.nextCursor;
      } while (cursor);
      return models;
    }, signal),
    streamResponse: ({ model, instructions, input, signal }) => run(async (rpc, receive) => {
      const { thread } = await rpc('thread/start', {
        cwd, model, ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never',
        baseInstructions: instructions + ' Respondé por texto. No uses herramientas ni archivos.'
      });
      const { turn } = await rpc('turn/start', {
        threadId: thread.id, input: [{ type: 'text', text: input }]
      });
      let text = '';
      while (true) {
        const { method, params } = await receive();
        if (params?.threadId !== thread.id) continue;
        if (method === 'item/completed' && params.item.type === 'agentMessage') text = params.item.text;
        if (method !== 'turn/completed' || params.turn.id !== turn.id) continue;
        if (params.turn.status !== 'completed' || !text) {
          throw Error('Codex no pudo responder. Revisá tu sesión, el modelo y el uso disponible en ChatGPT.');
        }
        return { text };
      }
    }, signal)
  };
}

module.exports = { createCodexChat };

