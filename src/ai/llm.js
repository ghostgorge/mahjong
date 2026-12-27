// 浏览器端：把决定交给本地服务里的大模型；失败时由本地 AI 代打。
import { decide } from './local.js';

/** 这个版本能不能选大模型当对手。Toy 包里没有服务端，打包时换成 false */
export const LLM = true;

const TIMEOUT = 20000;

/** 本地服务是否配置好了大模型。静态托管时没有服务，返回 available: false。 */
export async function llmStatus() {
  try {
    const res = await fetch('api/status', { signal: AbortSignal.timeout(4000) });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return { available: false };
    const { llm, model } = await res.json();
    return { available: llm === true, reachable: true, model };
  } catch {
    return { available: false };
  }
}

/** 值不值得问模型：只有一种选择，或能胡时，直接用本地判断 */
const trivial = (view) => view.phase === 'exchange' || view.phase === 'lack'
  || view.actions.some((a) => a.type === 'hu')
  || new Set(view.actions.map((a) => (a.type === 'discard' ? `d${a.tile >> 2}` : `${a.type}${a.kind}`))).size < 2;

export async function decideWithLlm(view, style) {
  if (trivial(view)) return decide(view, style);
  try {
    const res = await fetch('api/decide', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ view, style: style.id }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    return { ...data, source: 'llm' };
  } catch (error) {
    return { ...decide(view, style), source: 'fallback', error: error.message };
  }
}
