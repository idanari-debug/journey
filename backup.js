// Journey — backup to a file, and a restore that only fills in what is missing. A restore never changes or deletes a row.
import { sb, store, loadAll } from './data.js';
import { iso, sheet, toast } from './ui.js';

// [table, label, conflict key]. Order matters: fixed items before the rows that point to them. No conflict key = kept in the
// file for the record only (the coach and the server write those).
const T = [
  ['fixed_meals', 'פריטים קבועים', 'id'], ['fixed_workouts', 'אימונים קבועים', 'id'], ['exercises', 'מכשירים ותרגילים', 'id'], ['daily_logs', 'ימים', 'user_id,day'],
  ['measurements', 'מדידות', 'user_id,measured_on,take'], ['meals', 'ארוחות', 'id'], ['workouts', 'אימונים', 'id'],
  ['coach_notes', 'הערות', 'id'], ['meal_drafts', 'ארוחות ממתינות', 'id'],
  ['settings', null, null], ['briefings', null, null], ['target_history', null, null]
];
const ORDER = { settings: 'user_id', target_history: 'from_day' };
// The server returns up to 1,000 rows at a time, so every table is read page by page.
async function readAll(t) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(t).select('*').order(ORDER[t] || 'id').range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out;
  }
}
const keyOf = (r, c) => c === 'id' ? r.id : c.split(',').filter(k => k !== 'user_id').map(k => r[k]).join('|');

async function save(btn) {
  btn.disabled = true; btn.textContent = 'מכין…';
  try {
    const tables = {}; for (const [t] of T) tables[t] = await readAll(t);
    const file = new File([JSON.stringify({ app: 'journey', v: 1, at: new Date().toISOString(), tables })], `journey-${iso()}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  } catch { toast('הגיבוי לא הושלם. בדוק רשת ונסה שוב', true); }
  btn.disabled = false; btn.textContent = 'שמירת גיבוי';
}

async function restore(file) {
  let d; try { d = JSON.parse(await file.text()); } catch {}
  if (d?.app !== 'journey' || d.v !== 1 || !d.tables) { toast('זה לא קובץ גיבוי של ג׳רני', true); return; }
  let plan;
  try {
    plan = [];
    for (const [t, label, c] of T) {
      if (!c) continue;
      const rows = Array.isArray(d.tables[t]) ? d.tables[t].filter(r => r && typeof r === 'object') : []; if (!rows.length) continue;
      const have = new Set((await readAll(t)).map(r => keyOf(r, c))), miss = rows.filter(r => keyOf(r, c) && !have.has(keyOf(r, c)));
      if (miss.length) plan.push({ t, label, c, rows: miss });
    }
  } catch { toast('השחזור לא התחיל. בדוק רשת ונסה שוב', true); return; }
  if (!plan.length) { toast('הכול כבר קיים. אין מה לשחזר'); return; }
  const s = sheet(`<h2>שחזור מגיבוי</h2><p>יתווסף רק מה שחסר עכשיו. שום דבר קיים לא ישתנה ולא יימחק.</p>
    ${plan.map(p => `<div class="kv"><span>${p.label}</span><span class="num">${p.rows.length}</span></div>`).join('')}
    <p class="muted small">אם מחקת משהו בכוונה אחרי הגיבוי, הוא יחזור.</p><button class="btn" data-go>להוסיף את החסר</button>`);
  s.el.querySelector('[data-go]').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'משחזר…';
    try {
      for (const p of plan) for (let i = 0; i < p.rows.length; i += 200) {
        const { error } = await sb.from(p.t).upsert(p.rows.slice(i, i + 200).map(r => ({ ...r, user_id: store.userId })), { onConflict: p.c, ignoreDuplicates: true });
        if (error) throw error;
      }
      s.close(); toast('השחזור הושלם'); await loadAll(store.userId);
    } catch { e.target.disabled = false; e.target.textContent = 'לנסות שוב'; toast('השחזור נעצר באמצע. אפשר לנסות שוב, בלי כפילות', true); }
  };
}

export function bindBackup(view) {
  const f = view.querySelector('[data-rf]');
  view.querySelector('[data-bk]').onclick = (e) => save(e.target);
  view.querySelector('[data-rs]').onclick = () => f.click();
  f.onchange = () => { if (f.files[0]) restore(f.files[0]); f.value = ''; };
}
