// Leitor de XML pequeno e fechado: não busca nada fora do texto e ignora definições de entidade, a porta de entrada dos ataques comuns.
export interface XmlNode { name: string; attributes: Record<string, string>; children: XmlNode[]; text: string }
const MOST_NODES = 2_000_000, DEEPEST = 200;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(lt|gt|amp|quot|apos));/gi, (_, dec?: string, hex?: string, name?: string) => {
  if (name) return NAMED[name.toLowerCase()];
  const code = dec ? Number(dec) : parseInt(hex!, 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attributes: {}, children: [], text: '' }, stack = [root];
  let at = 0, count = 0;
  const bad = () => new Error('arquivo XML incompleto ou danificado');
  while (at < source.length) {
    const open = source.indexOf('<', at);
    const top = stack[stack.length - 1];
    if (open < 0) break;
    if (open > at) top.text += decode(source.slice(at, open));
    if (source.startsWith('<!--', open)) { at = source.indexOf('-->', open) + 3; if (at < 3) throw bad(); continue; }
    if (source.startsWith('<![CDATA[', open)) { const end = source.indexOf(']]>', open); if (end < 0) throw bad(); top.text += source.slice(open + 9, end); at = end + 3; continue; }
    const close = source.indexOf('>', open);
    if (close < 0) throw bad();
    const tag = source.slice(open + 1, close);
    at = close + 1;
    if (tag[0] === '!' && tag.includes('[')) throw new Error('este XML traz definições próprias, que o FlipCut não aceita por segurança');
    if (tag[0] === '?' || tag[0] === '!') continue;
    if (tag[0] === '/') { if (stack.length < 2 || top.name !== tag.slice(1).trim()) throw bad(); stack.pop(); continue; }
    const alone = tag.endsWith('/'), name = /^[^\s/]+/.exec(tag)?.[0];
    if (!name || ++count > MOST_NODES || stack.length > DEEPEST) throw bad();
    const node: XmlNode = { name, attributes: Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1], decode(m[2] ?? m[3])])), children: [], text: '' };
    top.children.push(node);
    if (!alone) stack.push(node);
  }
  if (stack.length !== 1 || !root.children.length) throw bad();
  return root;
}
export const child = (n: XmlNode | undefined, name: string) => n?.children.find(c => c.name === name);
export const all = (n: XmlNode | undefined, name: string) => n?.children.filter(c => c.name === name) ?? [];
export const path = (n: XmlNode | undefined, ...names: string[]) => names.reduce<XmlNode | undefined>((x, name) => child(x, name), n);
export const textOf = (n: XmlNode | undefined, ...names: string[]) => path(n, ...names)?.text.trim() ?? '';
