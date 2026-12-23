// 本地服务：提供网页，并代为调用大模型（密钥只留在这里，不进浏览器）。
// 不配置密钥也能运行，只是没有大模型玩家。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analysedActions, modeSection, parseChoice, statePrompt, systemPrompt } from './src/ai/prompt.js';
import { STYLES } from './src/ai/styles.js';
import { RULES } from './src/engine/rules.js';
import { sameAction } from './src/engine/round.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const PUBLIC = /^(index\.html|sw\.js|manifest\.webmanifest|(src|docs)\/[\w./-]+)$/;
const MAX_BODY = 64 * 1024;

export function readConfig(env = process.env) {
  const baseUrl = (env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '');
  return {
    baseUrl,
    model: env.LLM_MODEL || 'deepseek-flash',
    apiKey: env.LLM_API_KEY || env.DEEPSEEK_API_KEY || '',
    // 关掉 DeepSeek 的长思考，一手牌约一两秒；其他服务商不认识这个参数
    extra: new URL(baseUrl).hostname === 'api.deepseek.com' ? { thinking: { type: 'disabled' } } : {},
  };
}

export async function askModel(config, view, style, docs) {
  const options = analysedActions(view, style);
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: systemPrompt(docs.playbook, modeSection(docs.modes, view.rules)) },
        { role: 'user', content: statePrompt(view, style, options) },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 400,
      ...config.extra,
    }),
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw new Error(`模型接口返回 ${res.status}`);
  const data = await res.json();
  const choice = parseChoice(data.choices?.[0]?.message?.content, options);
  if (!choice) throw new Error('模型没有给出合法选择');
  // 选项来自 view.actions，这里再核对一次，保证交回去的一定合法
  if (!view.actions.some((a) => sameAction(a, choice.action))) throw new Error('模型选择不合法');
  return choice;
}

/** 只接受本页面发来的请求，避免别的网站借用你的密钥 */
export function sameSite(req) {
  const { host = '', origin } = req.headers;
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) return false;
  // 只监听本机时，Host 必须是本机名（防 DNS 重绑定）
  return process.env.HOST ? true : /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('请求过大'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createApp(config = readConfig()) {
  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  return createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path === '/api/status') {
        json(res, 200, { llm: !!config.apiKey, model: config.apiKey ? config.model : null });
        return;
      }
      if (path === '/api/decide') {
        if (req.method !== 'POST') { json(res, 405, { error: '只接受 POST' }); return; }
        if (!sameSite(req) || !req.headers['content-type']?.startsWith('application/json')) { json(res, 403, { error: '拒绝跨站请求' }); return; }
        if (!config.apiKey) { json(res, 503, { error: '未配置大模型密钥' }); return; }
        const { view, style } = await readJson(req);
        if (!Object.hasOwn(STYLES, style) || !Object.hasOwn(RULES, view?.rules) || !view.actions?.length) { json(res, 400, { error: '请求格式不对' }); return; }
        const [playbook, modes] = await Promise.all(['playbook', 'modes'].map((f) => readFile(join(ROOT, `docs/${f}.md`), 'utf8')));
        json(res, 200, await askModel(config, view, STYLES[style], { playbook, modes }));
        return;
      }
      const file = normalize(path === '/' ? 'index.html' : path.slice(1)).split(sep).join('/');
      if (!PUBLIC.test(file) || file.includes('..')) { json(res, 404, { error: '没有这个页面' }); return; }
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') { json(res, 404, { error: '没有这个页面' }); return; }
      if (!res.headersSent) json(res, error.status ?? 502, { error: error.message });
      else res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.loadEnvFile(join(ROOT, '.env')); } catch { /* 没有 .env 就用环境变量 */ }
  const config = readConfig();
  const port = Number(process.env.PORT ?? 5173);
  createApp(config).listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`麻将已启动：http://localhost:${port}`);
    console.log(config.apiKey ? `大模型玩家可用：${config.model}` : '未配置 LLM_API_KEY，只用本地 AI（见 README）');
  });
}
