// 玩法文档。平时从 docs/ 读取；打 Toy 包时由 scripts/toy.mjs 换成内嵌的文本。
const cache = {};

export async function loadDoc(name) {
  if (!cache[name]) {
    const res = await fetch(`docs/${name}.md`);
    if (!res.ok) throw new Error(res.status);
    cache[name] = await res.text();
  }
  return cache[name];
}
