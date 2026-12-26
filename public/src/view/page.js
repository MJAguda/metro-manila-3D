// Small helpers for the page itself.
const say = s => { $('msg').textContent = s; };
const $ = id => document.getElementById(id), press = (id, v) => $(id).setAttribute('aria-pressed', v);
export { $, press, say };
