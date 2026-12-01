// Journey — small UI helpers: escaping, bottom sheet, toast, formatting.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const iso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const shiftDay = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
export const fmtDay = (s, opts = { weekday: 'long', day: 'numeric', month: 'numeric' }) => {
  const t = iso();
  if (s === t) return 'היום';
  if (s === shiftDay(t, -1)) return 'אתמול';
  return new Intl.DateTimeFormat('he-IL', opts).format(new Date(s + 'T12:00:00'));
};
export const fmtNum = (n, d = 0) => n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: d });
export const hourNow = () => new Date().getHours();

// Bottom sheet
export function sheet(html, { onClose } = {}) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div><button class="sheet-x" aria-label="סגירה">×</button><div class="sheet-body">${html}</div></div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('open'));
  const close = () => {
    back.classList.remove('open');
    setTimeout(() => back.remove(), reduced() ? 0 : 260);
    onClose?.();
    setTimeout(() => document.dispatchEvent(new Event('sheet-closed')), reduced() ? 0 : 270);
  };
  back.addEventListener('click', e => { if (e.target === back) close(); });
  back.querySelector('.sheet-x').addEventListener('click', close);
  return { el: back.querySelector('.sheet-body'), close };
}

let toastTimer;
export function toast(text, bad) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// Simple SVG line chart. points: [{x: iso, y: number}], goal: optional y.
export function lineChart(points, { goal, h = 140, unit = '', digits = 1 } = {}) {
  if (!points.length) return `<div class="chart-empty">עוד אין מספיק נתונים לגרף</div>`;
  const w = 320, pad = 18;
  const ys = points.map(p => p.y).concat(goal != null ? [goal] : []);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (max - min < 1) { max += 0.5; min -= 0.5; }
  const x0 = points[0].x, span = Math.max(1, daysBetween(x0, points[points.length - 1].x));
  const X = (s) => pad + (w - 2 * pad) * (points.length === 1 ? 0.5 : daysBetween(x0, s) / span);
  const Y = (v) => pad + (h - 2 * pad) * (1 - (v - min) / (max - min));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="גרף">
    ${goal != null ? `<line x1="${pad}" x2="${w - pad}" y1="${Y(goal)}" y2="${Y(goal)}" class="chart-goal"/><text x="${pad}" y="${Y(goal) - 5}" class="chart-lbl">יעד ${fmtNum(goal, digits)}${unit}</text>` : ''}
    <path d="${d}" class="chart-line" pathLength="1"/>
    ${points.map(p => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3" class="chart-dot"/>`).join('')}
    <text x="${X(last.x)}" y="${Y(last.y) - 9}" class="chart-lbl strong" text-anchor="middle">${fmtNum(last.y, digits)}</text>
  </svg>`;
}

// ---- Personal order by dragging -------------------------------------------------------------
// Saved per screen on this device. Unknown keys keep their default place at the end.
export const savedOrder = (name, keys) => {
  let o = []; try { o = JSON.parse(localStorage.getItem('journey.order.' + name) || '[]'); } catch {}
  return [...o.filter(k => keys.includes(k)), ...keys.filter(k => !o.includes(k))];
};
const saveOrder = (name, keys) => { try { localStorage.setItem('journey.order.' + name, JSON.stringify(keys)); } catch {} };
export let sorting = false; // while true the app does not re-render under the finger

// Edit mode on a container of [data-key] items: each item is dragged by its whole body
// (grid or list alike). A "סיום" press, or onDone, ends it and saves the order.
export function editOrder(container, name, { onDone } = {}) {
  sorting = true;
  container.classList.add('editing');
  const items = () => [...container.querySelectorAll(':scope > [data-key]')];
  let drag = null;
  const down = (e) => {
    const it = e.target.closest('[data-key]'); if (!it || it.parentElement !== container) return;
    e.preventDefault();
    const r = it.getBoundingClientRect();
    drag = { it, gx: e.clientX - r.left, gy: e.clientY - r.top, tx: 0, ty: 0, id: e.pointerId };
    it.setPointerCapture(e.pointerId); it.classList.add('dragging');
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { it } = drag;
    it.style.pointerEvents = 'none';
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]');
    it.style.pointerEvents = '';
    if (under && under !== it && under.parentElement === container) {
      const list = items(), a = list.indexOf(it), b = list.indexOf(under);
      under.insertAdjacentElement(a < b ? 'afterend' : 'beforebegin', it);
    }
    // keep the item under the finger wherever its slot now is
    const r = it.getBoundingClientRect(), nx = r.left - drag.tx, ny = r.top - drag.ty;
    drag.tx = e.clientX - drag.gx - nx; drag.ty = e.clientY - drag.gy - ny;
    it.style.transform = `translate(${drag.tx}px, ${drag.ty}px)`;
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.it.classList.remove('dragging'); drag.it.style.transform = '';
    drag = null; saveOrder(name, items().map(x => x.dataset.key));
  };
  container.addEventListener('pointerdown', down); container.addEventListener('pointermove', move);
  container.addEventListener('pointerup', up); container.addEventListener('pointercancel', up);
  const block = (e) => { if (container.classList.contains('editing')) { e.preventDefault(); e.stopPropagation(); } };
  container.addEventListener('click', block, true);
  return function done() {
    sorting = false; container.classList.remove('editing');
    container.removeEventListener('pointerdown', down); container.removeEventListener('pointermove', move);
    container.removeEventListener('pointerup', up); container.removeEventListener('pointercancel', up);
    setTimeout(() => container.removeEventListener('click', block, true), 0);
    saveOrder(name, items().map(x => x.dataset.key));
    onDone?.();
  };
}

export const ICON_ORDER = '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';

// One button toggles edit mode: "סידור" → drag → "סיום".
export function bindOrderButton(btn, box, name, onDone) {
  if (!btn || !box) return;
  let done = null;
  btn.onclick = () => {
    if (done) { done(); done = null; btn.classList.remove('on'); btn.querySelector('span').textContent = btn.dataset.label; return; }
    btn.dataset.label = btn.querySelector('span').textContent;
    done = editOrder(box, name, { onDone });
    btn.classList.add('on'); btn.querySelector('span').textContent = 'סיום · גרור כרטיס למקום';
  };
}
