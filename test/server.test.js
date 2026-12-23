import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createApp, readConfig } from '../server.mjs';
import { Round } from '../src/engine/round.js';
import { makeRng } from '../src/engine/tiles.js';

const listen = async (server) => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return `http://127.0.0.1:${server.address().port}`; };
const round = new Round({ rng: makeRng(2) });
const view = round.viewFor(round.turn, [1000, 1000, 1000, 1000]);

async function withServers(reply, fn, apiKey = 'k') {
  const calls = [];
  const upstream = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    calls.push({ auth: req.headers.authorization, body: JSON.parse(body) });
    res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
  });
  const baseUrl = await listen(upstream);
  const app = createApp(readConfig({ LLM_BASE_URL: baseUrl, LLM_API_KEY: apiKey, LLM_MODEL: 'm' }));
  const url = await listen(app);
  const ask = (headers = {}, body = { view, style: 'speed' }) => fetch(`${url}/api/decide`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  try { await fn({ url, ask, calls }); } finally { app.close(); upstream.close(); app.closeAllConnections(); upstream.closeAllConnections(); }
}

test('大模型：转发文档与局面，返回合法动作', () => withServers('{"id":0,"reason":"先丢孤张"}', async ({ ask, calls }) => {
  const res = await ask();
  assert.equal(res.status, 200);
  const { action, reason } = await res.json();
  assert.equal(action.type, 'discard');
  assert.ok(view.hand.includes(action.tile));
  assert.equal(reason, '先丢孤张');
  assert.equal(calls[0].auth, 'Bearer k');
  assert.match(calls[0].body.messages[0].content, /麻将玩法与思路/);
  assert.match(calls[0].body.messages[1].content, /速攻流/);
}));

test('大模型给出非法编号时报错，由前端降级', () => withServers('{"id":99}', async ({ ask }) => {
  assert.equal((await ask()).status, 502);
}));

test('安全：跨站、伪造 Host、非 JSON、无密钥、越界文件', async () => {
  await withServers('{"id":0}', async ({ url, ask, calls }) => {
    assert.equal((await ask({ origin: 'http://evil.example' })).status, 403);
    assert.equal((await ask({ 'content-type': 'text/plain' })).status, 403);
    assert.equal((await ask({}, { view, style: 'nope' })).status, 400);
    assert.equal(calls.length, 0);
    for (const p of ['/server.mjs', '/.env', '/package.json', '/src/..%2f.env', '/docs/%2e%2e/.env']) assert.equal((await fetch(url + p)).status, 404, p);
    assert.equal((await fetch(`${url}/docs/playbook.md`)).status, 200);
    assert.deepEqual(await (await fetch(`${url}/api/status`)).json(), { llm: true, model: 'm' });
  });
  await withServers('', async ({ url, ask }) => {
    assert.equal((await ask()).status, 503);
    assert.equal((await (await fetch(`${url}/api/status`)).json()).llm, false);
  }, '');
});
