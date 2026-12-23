// 只支持 docs/ 里两篇文档用到的语法：标题、段落、列表（两层）、表格、引用、粗体、行内代码。
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\([\w./-]+\)/g, '$1');

/** prefix 用来区分同一页里多篇文档的标题 id */
export function renderMarkdown(source, prefix = 's') {
  const lines = source.replace(/\r/g, '').split('\n');
  const out = [];
  const headings = [];
  let i = 0;
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
  const isItem = (l) => /^\s*(-|\d+\.)\s+/.test(l ?? '');

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = /^(#{1,4})\s+(.*)/.exec(line);
    if (h) {
      const id = `${prefix}${headings.length}`;
      headings.push({ level: h[1].length, text: h[2], id });
      out.push(`<h${h[1].length} id="${id}">${inline(h[2])}</h${h[1].length}>`);
      i++;
    } else if (/^---+$/.test(line.trim())) {
      out.push('<hr>'); i++;
    } else if (line.startsWith('|')) {
      const head = cells(line);
      i += 2;
      const rows = [];
      while (lines[i]?.startsWith('|')) rows.push(cells(lines[i++]));
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (line.startsWith('>')) {
      const quote = [];
      while (lines[i]?.startsWith('>')) quote.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${inline(quote.join(''))}</blockquote>`);
    } else if (isItem(line)) {
      const list = (indent) => {
        const ordered = /^\s*\d+\./.test(lines[i]);
        let html = '';
        while (isItem(lines[i])) {
          const depth = /^\s*/.exec(lines[i])[0].length;
          if (depth < indent) break;
          if (depth > indent) { html = html.replace(/<\/li>$/, `${list(depth)}</li>`); continue; }
          html += `<li>${inline(lines[i++].replace(/^\s*(-|\d+\.)\s+/, ''))}</li>`;
        }
        return ordered ? `<ol>${html}</ol>` : `<ul>${html}</ul>`;
      };
      out.push(list(/^\s*/.exec(line)[0].length));
    } else {
      const para = [];
      while (lines[i]?.trim() && !/^(#|\||>|---)/.test(lines[i]) && !isItem(lines[i])) para.push(lines[i++].trim());
      out.push(`<p>${inline(para.join(''))}</p>`);
    }
  }
  return { html: out.join('\n'), headings };
}
