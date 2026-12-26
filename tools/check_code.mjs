// Reads the viewer's code without running it: names nobody declares, imports that do not exist, unused names, circles of files.
//   node --expose-internals tools/check_code.mjs
import { createRequire } from 'node:module'; import { readdirSync, readFileSync, existsSync } from 'node:fs'; import { dirname, join, relative, resolve } from 'node:path';
const { parse } = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
const KNOWN = new Set('undefined NaN Infinity Math Object Array Map Set WeakMap Promise Number String Boolean JSON Date Error RegExp Symbol parseInt parseFloat isNaN isFinite Float32Array Float64Array Int8Array Int16Array Int32Array Uint8Array Uint8ClampedArray Uint16Array Uint32Array ArrayBuffer DataView window document location navigator performance fetch URL URLSearchParams Worker Image ImageBitmap ImageData createImageBitmap OffscreenCanvas localStorage sessionStorage setTimeout clearTimeout setInterval clearInterval requestAnimationFrame addEventListener innerWidth innerHeight devicePixelRatio console Option AudioContext AbortController AbortSignal TextDecoder TextEncoder Response Headers DecompressionStream crypto postMessage onmessage globalThis Intl structuredClone queueMicrotask arguments'.split(' '));
const names = (p, out = []) => { if (!p) return out; if (p.type === 'Identifier') out.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach(q => names(q.value || q.argument, out)); else if (p.type === 'ArrayPattern') p.elements.forEach(q => names(q, out)); else if (p.type === 'AssignmentPattern') names(p.left, out); else if (p.type === 'RestElement') names(p.argument, out); return out; };
export function read(code) {
  const tree = parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), top = { names: new Set(), up: null }, used = new Set(), free = new Set(), set = new Set(), imports = [], exports = new Set(), kids = n => Object.entries(n).filter(([k]) => k !== 'type').flatMap(([, v]) => Array.isArray(v) ? v : [v]).filter(v => v && typeof v.type === 'string');
  const hoist = (n, s) => { if (!n) return; if (n.type === 'VariableDeclaration') n.declarations.forEach(d => names(d.id).forEach(q => s.names.add(q))); if (/^(Function|Class)Declaration$/.test(n.type) && n.id) s.names.add(n.id.name); if (/^Export/.test(n.type)) hoist(n.declaration, s); };
  const look = (n, s, w) => { let q = s; while (q && !q.names.has(n)) q = q.up; if (!q) free.add(n); else if (q === top) { used.add(n); if (w) set.add(n); } }, block = (L, up) => { const s = { names: new Set(), up }; L.forEach(n => hoist(n, s)); return s; };
  const pat = (p, s) => { if (!p || p.type === 'Identifier') return; if (p.type === 'AssignmentPattern') { pat(p.left, s); walk(p.right, s); } else if (p.type === 'ObjectPattern') p.properties.forEach(q => { if (q.computed) walk(q.key, s); pat(q.value || q.argument, s); }); else if (p.type === 'ArrayPattern') p.elements.forEach(q => pat(q, s)); else if (p.type === 'RestElement') pat(p.argument, s); };
  const write = (p, s) => { if (p.type === 'Identifier') look(p.name, s, true); else if (/Pattern$/.test(p.type)) names(p).forEach(n => look(n, s, true)); else walk(p, s); };
  function walk(n, s) {
    if (!n) return; switch (n.type) {
      case 'Identifier': return look(n.name, s);
      case 'ImportDeclaration': n.specifiers.forEach(q => top.names.add(q.local.name)); imports.push([n.source.value, n.specifiers.map(q => [q.imported?.name || (q.type === 'ImportNamespaceSpecifier' ? '*' : 'default'), q.local.name])]); return;
      case 'ExportAllDeclaration': exports.add('*' + n.source.value); imports.push([n.source.value, []]); return;
      case 'ExportNamedDeclaration': if (n.declaration) { const t = { names: new Set() }; hoist(n.declaration, t); t.names.forEach(q => { exports.add(q); used.add(q); }); walk(n.declaration, s); } n.specifiers.forEach(q => { exports.add(q.exported.name); if (n.source) return; used.add(q.local.name); }); if (n.source) imports.push([n.source.value, n.specifiers.map(q => [q.local.name, null])]); return;
      case 'ExportDefaultDeclaration': exports.add('default'); return walk(n.declaration, s);
      case 'MemberExpression': walk(n.object, s); if (n.computed) walk(n.property, s); return;
      case 'Property': if (n.computed) walk(n.key, s); return walk(n.value, s);
      case 'PropertyDefinition': case 'MethodDefinition': if (n.computed) walk(n.key, s); return walk(n.value, s);
      case 'VariableDeclarator': pat(n.id, s); return walk(n.init, s);
      case 'AssignmentExpression': write(n.left, s); return walk(n.right, s);
      case 'UpdateExpression': return write(n.argument, s);
      case 'LabeledStatement': return walk(n.body, s); case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': { const f = { names: new Set(n.params.flatMap(p => names(p))), up: s }; if (n.type === 'FunctionExpression' && n.id) f.names.add(n.id.name); n.params.forEach(p => pat(p, f)); if (n.body.type === 'BlockStatement') { const b = block(n.body.body, f); n.body.body.forEach(q => walk(q, b)); } else walk(n.body, f); return; }
      case 'ClassDeclaration': case 'ClassExpression': walk(n.superClass, s); return n.body.body.forEach(q => walk(q, s)); case 'StaticBlock': return n.body.forEach(q => walk(q, s));
      case 'BlockStatement': { const b = block(n.body, s); return n.body.forEach(q => walk(q, b)); }
      case 'SwitchStatement': { walk(n.discriminant, s); const b = block(n.cases.flatMap(c => c.consequent), s); return n.cases.forEach(c => { walk(c.test, b); c.consequent.forEach(q => walk(q, b)); }); }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const b = block([n.init, n.left].filter(Boolean), s); if (n.left && n.left.type !== 'VariableDeclaration') write(n.left, b); return kids(n).forEach(q => { if (q !== n.left || q.type === 'VariableDeclaration') walk(q, b); }); }
      case 'CatchClause': { const c = { names: new Set(names(n.param)), up: s }; return walk(n.body, c); }
      default: kids(n).forEach(q => walk(q, s));
    }
  }
  tree.body.forEach(n => { hoist(n, top); if (n.type === 'ImportDeclaration') walk(n, top); }); tree.body.forEach(n => { if (n.type !== 'ImportDeclaration') walk(n, top); }); return { declared: top.names, used, free: [...free].filter(n => !KNOWN.has(n)), set, imports, exports };
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '../public/src'), files = readdirSync(ROOT, { recursive: true }).filter(f => f.endsWith('.js')).map(f => join(ROOT, f)), R = new Map(files.map(f => [f, read(readFileSync(f, 'utf8'))])), bad = [], from = (f, s) => s.startsWith('.') ? resolve(dirname(f), s) : null, short = f => relative(ROOT, f);
  const gives = (f, n) => { const r = R.get(f); return r.exports.has(n) || [...r.exports].some(e => e[0] === '*' && gives(from(f, e.slice(1)), n)); };
  for (const [f, r] of R) { r.free.forEach(n => bad.push(`${short(f)}: ${n} is not declared`)); [...r.declared].filter(n => !r.used.has(n) && !r.set.has(n)).forEach(n => bad.push(`${short(f)}: ${n} is never used`)); for (const [s, L] of r.imports) { const t = from(f, s); if (!t) continue; if (!existsSync(t)) { bad.push(`${short(f)}: no file ${s}`); continue; } for (const [n, l] of L) { if (n !== '*' && !gives(t, n)) bad.push(`${short(f)}: ${s} has no ${n}`); if (r.set.has(l)) bad.push(`${short(f)}: changes ${l}, which belongs to ${s}`); } } }
  const seen = new Map(), go = (f, way) => { if (way.includes(f)) { bad.push(`circle: ${[...way.slice(way.indexOf(f)), f].map(short).join(' > ')}`); return; } if (seen.has(f)) return; for (const [s] of R.get(f).imports) { const t = from(f, s); if (t && R.has(t)) go(t, [...way, f]); } seen.set(f, 1); }; files.forEach(f => go(f, []));
  console.log(bad.length ? bad.join('\n') : `${files.length} files, nothing wrong`); process.exitCode = bad.length ? 1 : 0;
}
