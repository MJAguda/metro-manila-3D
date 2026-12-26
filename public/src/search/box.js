// A text field that suggests places while somebody types. Used by the search at the top and by Trip time.
export function suggest(field, box, { find, take, leave = () => {} }) {
  let L = [], sel = 0; const close = () => { L = []; box.hidden = true; };
  const show = () => { box.replaceChildren(...L.map(({ n, note }, i) => { const b = document.createElement('button'), t = document.createElement('span'), k = document.createElement('small'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === sel); t.textContent = n.s; k.textContent = note; b.append(t, k); b.onpointerdown = e => { e.preventDefault(); pick(n); }; return b; })); if (!L.length && field.value.trim().length > 1) { const d = document.createElement('p'); d.textContent = 'Nothing by that name in this area'; box.append(d); } box.hidden = !box.childNodes.length; };
  const pick = n => { close(); field.blur(); take(n); };
  field.oninput = () => { sel = 0; L = find(field.value); show(); };
  field.onblur = () => setTimeout(close, 150);
  field.onkeydown = e => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && L.length) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; show(); } else if (e.key === 'Enter' && L[sel]) pick(L[sel].n); else if (e.key === 'Escape') { close(); field.blur(); leave(); } };
}
