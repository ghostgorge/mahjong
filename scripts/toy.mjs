// 打包成哔哩哔哩 Toy 能上传的样子：npm run toy
//   dist/quesi-mahjong-toy.zip   推荐上传，里面只有 .html、.js、.css
//   dist/single/index.html       单文件版，内容相同
// 需要 npm（临时下载 esbuild）、python3 和 pip install fonttools brotli。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'dist');
const NAME = 'quesi-mahjong-toy';
const ENTRY_LIMIT = 1024 * 1024; // 平台规定入口 index.html 解压后不能超过 1 MB
const tmp = mkdtempSync(join(tmpdir(), 'toy-'));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: tmp, stdio: ['ignore', 'inherit', 'inherit'] });
const esbuild = (...args) => run('npx', ['--yes', 'esbuild@0.28.2', ...args, '--minify', '--charset=utf8', '--log-level=warning']);

/** 替换一处内容；原文变了就报错，免得悄悄漏掉 */
function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`找不到或不唯一：${from}`);
  return text.replace(from, () => to);
}

try {
  // 1. 平台上没有服务端，也不保证放行 .md：文档内嵌，大模型对手去掉
  cpSync(join(ROOT, 'src'), join(tmp, 'src'), { recursive: true });
  const docs = {
    playbook: read('docs/playbook.md').replace(/^>.*\n/gm, ''),
    modes: read('docs/modes.md').replace(/^>.*\n/gm, '').replace(/\n## 关于商用[\s\S]*$/, '\n'),
  };
  writeFileSync(join(tmp, 'src/ui/docs.js'), `const docs = ${JSON.stringify(docs)};\nexport const loadDoc = async (name) => docs[name];\n`);
  writeFileSync(join(tmp, 'src/ai/llm.js'), `import { decide } from './local.js';
export const LLM = false;
export const llmStatus = async () => ({ available: false });
export const decideWithLlm = async (view, style) => decide(view, style);\n`);

  // 2. 所有脚本合成一个文件
  esbuild('src/ui/app.js', '--bundle', '--format=iife', '--target=es2022', '--legal-comments=none', '--outfile=game.js');
  const code = readFileSync(join(tmp, 'game.js'), 'utf8');

  // 3. 毛笔字体只用在标题和按钮这类短文字上，按短文字重新取字；漏掉的字会显示成系统楷体
  const cjk = /[\u3400-\u9fff]/g;
  const texts = ['ui', 'engine', 'solo'].flatMap((dir) => readdirSync(join(ROOT, 'src', dir)).filter((f) => f.endsWith('.js')).map((f) => read(`src/${dir}/${f}`)));
  const words = [...texts, read('src/ai/styles.js')].join('\n').replace(/^\s*(\/\/|\/?\*).*$/gm, '').replace(/ \/\/ .*$/gm, '')
    .split(/["'`<>{}\n]/).filter((s) => (s.match(cjk) ?? []).length <= 6);
  const heads = Object.values(docs).flatMap((d) => d.match(/^##? .*$/gm));
  const used = [...new Set([...words, ...heads].join('').match(cjk))].join('');
  run('python3', ['-m', 'fontTools.subset', 'src/ui/fonts/brush.woff2', `--text=${used}0123456789 +-×/·—，。！？、：（）`, '--flavor=woff2', '--layout-features=', '--output-file=brush.woff2']);

  // 4. 字体内嵌进样式，附上许可
  const font = (path) => `url(data:font/woff2;base64,${readFileSync(join(tmp, path)).toString('base64')})`;
  let css = read('src/ui/styles.css');
  css = swap(css, 'url(fonts/tiles.woff2)', font('src/ui/fonts/tiles.woff2'));
  css = swap(css, 'url(fonts/brush.woff2)', font('brush.woff2'));
  writeFileSync(join(tmp, 'style.src.css'), css);
  esbuild('style.src.css', '--outfile=style.css');
  const serif = read('src/ui/fonts/LICENSE-NotoSerifSC.txt').trim();
  const brush = read('src/ui/fonts/LICENSE-MaShanZheng.txt').trim().split('\n')[0];
  const style = `/*! 内嵌字体 Noto Serif SC、Ma Shan Zheng（均为子集）\n${brush}\n${serif.replaceAll('*/', '* /')}\n*/\n${readFileSync(join(tmp, 'style.css'), 'utf8')}`;
  const script = `/*! three.js\n${read('src/vendor/three/LICENSE.txt').trim()}\n*/\n${code}`;

  // 5. 页面：去掉桌面安装、模块脚本和仓库说明，图标内嵌
  let html = read('index.html');
  html = html.replace(/<meta name="claude:search".*>\n/, '').replace(/<script>\nif \(location\.protocol[\s\S]*?<\/script>\n/, '');
  html = swap(html, '<link rel="manifest" href="manifest.webmanifest">\n', '');
  html = swap(html, '，离线可玩。', '。');
  html = swap(html, 'src/ui/icon.svg', `data:image/svg+xml,${encodeURIComponent(read('src/ui/icon.svg').trim())}`);
  const page = (link, tag) => swap(swap(html, '<link rel="stylesheet" href="src/ui/styles.css">', link), '<script type="module" src="src/ui/app.js"></script>', tag);

  // 文件名带内容指纹，更新后没变的文件玩家不用重新下载
  const named = (base, ext, text) => `${base}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.${ext}`;
  const files = { [named('style', 'css', style)]: style, [named('game', 'js', script)]: script };
  const [cssName, jsName] = Object.keys(files);
  files['index.html'] = page(`<link rel="stylesheet" href="./${cssName}">`, `<script src="./${jsName}"></script>`);
  const single = page(`<style>\n${style}</style>`, `<script>\n${script}</script>`);
  if (/<\/(script|style)/i.test(code) || /<\/style/i.test(style)) throw new Error('内容里有会截断页面的标签');

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, NAME), { recursive: true });
  mkdirSync(join(OUT, 'single'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(OUT, NAME, name), text);
  writeFileSync(join(OUT, 'single/index.html'), single);
  run('python3', ['-c', 'import shutil,sys; shutil.make_archive(sys.argv[1], "zip", sys.argv[1])', join(OUT, NAME)]);

  const size = (text) => `${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`;
  for (const [name, text] of Object.entries(files)) console.log(`${NAME}/${name}  ${size(text)}`);
  console.log(`single/index.html  ${size(single)}，毛笔字体 ${used.length} 字`);
  if (Buffer.byteLength(single) > ENTRY_LIMIT) { console.error('单文件版超过 1 MB，Toy 会拒收，请上传 zip'); process.exitCode = 1; }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
