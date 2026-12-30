// Journey — training log in your own words. Write what you did; the coach reads it and draws the conclusions
// (volume, intensity, strength trend, burn). Walks and runs from Nike / Apple Health are recorded on their own.
import { store, addWorkout, patchLog, moveWorkout, updateWorkout, deleteWorkout, addFixedWorkout, updateFixedWorkout, removeFixedWorkout } from './data.js';
import { esc, sheet, toast, fmtNum, iso, shiftDay, daysBetween, endedAt, hhmmOf } from './ui.js';
import { openLive, liveDraft } from './live.js';
import { weekStart, treadmillSteps, daySupplies, muscleBalance } from './engine.js';

const KINDS = [['strength', 'כוח'], ['walk', 'הליכה'], ['run', 'ריצה'], ['treadmill', 'הליכון'], ['other', 'אחר']];
const HINT = {
  strength: 'למשל: חזה וכתפיים. לחיצת חזה 75 קילו 3 סטים של 8, לחיצת כתפיים, פרפר. הרגשתי חזק, הוספתי משקל בלחיצה.',
  walk: 'למשל: הליכה בשכונה עם עליות, בקצב מהיר.',
  run: 'למשל: ריצה קלה, 5 ק״מ.',
  treadmill: 'שיפוע, קצב, קלוריות שעל המסך, איך הרגיש. למשל: 20 דקות בשיפוע 11, קצב 5.5, 420 קלוריות.',
  other: 'למשל: כדורגל עם חברים, שעה וחצי.'
};
const FEEL = ['קל מאוד', 'קל', 'בינוני', 'קשה', 'קשה מאוד'];
export const liftNames = () => store.settings?.goals?.lifts || [];

// Treadmill: three numbers off the machine's screen. They become the steps the iPhone missed (it often lies on the machine).
function treadFields({ min = null, km = null, end = '' } = {}) {
  return { html: `<div class="tread-f hidden" data-tread>
      <div class="tread-g">
        <label class="time-f"><span>דקות</span><input class="num" inputmode="numeric" data-tmin value="${min ?? ''}" placeholder="45"></label>
        <label class="time-f"><span>ק״מ</span><input class="num" inputmode="decimal" data-tkm value="${km ?? ''}" placeholder="4.5"></label>
        <label class="time-f"><span>סיימתי ב</span><input type="time" data-tend value="${esc(end)}"></label>
      </div>
      <p class="muted small" data-tprev></p></div>`,
    bind(root) {
      const box = root.querySelector('[data-tread]'), prev = box.querySelector('[data-tprev]');
      const draw = () => { const { min: m, km: k } = this.read(root), n = treadmillSteps(m, k);
        prev.innerHTML = n ? `בערך <b class="num">${fmtNum(Math.round(n / 50) * 50)}</b> צעדים. ליום יתווסף רק מה שהאייפון לא ספר.` : 'מהמספרים האלה מחושבים הצעדים שהאייפון לא ספר.'; };
      box.addEventListener('input', draw); draw();
    },
    show(root, on) { root.querySelector('[data-tread]').classList.toggle('hidden', !on); root.querySelectorAll('[data-dur]').forEach(i => i.closest('.inline-in').classList.toggle('hidden', on)); },
    read(root) {
      const v = (s) => Number(String(root.querySelector(s).value).trim().replace(',', '.'));
      const m = v('[data-tmin]'), k = v('[data-tkm]');
      return { min: m > 0 && m < 600 ? Math.round(m) : null, km: k > 0 && k <= 60 ? Math.round(k * 100) / 100 : null, end: root.querySelector('[data-tend]').value };
    },
    // The columns to save, or null after telling him what is missing.
    row(root, day) {
      const x = this.read(root);
      const miss = (text, sel) => { toast(text, true); root.querySelector(sel).focus(); return null; };
      if (!x.min) return miss('כמה דקות היה ההליכון?', '[data-tmin]');
      if (!x.end) return miss('באיזו שעה סיימת? בערך זה מספיק', '[data-tend]');
      const ended_at = endedAt(day, x.end);
      if (!ended_at) return miss('השעה הזאת עוד לא הגיעה', '[data-tend]');
      if (x.km && x.km / (x.min / 60) > 20) return miss('הקצב יוצא מהיר מדי. בדוק דקות וק״מ', '[data-tkm]');
      return { duration_min: x.min, distance_km: x.km, ended_at };
    } };
}
const nowEnd = (day) => day === iso() || (day === shiftDay(iso(), -1) && new Date().getHours() < DAY_END_H) ? hhmmOf(Date.now()) : '';
const treadMsg = (day) => { const n = daySupplies(day).steps.tread; return n ? ` · ${fmtNum(n)} צעדים נוספו ליום` : ''; };

// His day ends at 05:00 (decided 04.12): a workout logged between midnight and 05:00 belongs to the day before.
export const DAY_END_H = 5;
const ddmm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const KIND_HE = Object.fromEntries(KINDS);

export function openTraining(day, { onDone, activity = null, brief = null, menu = false } = {}) {
  if (!menu && liveDraft()) { openLive(day, { onDone, menu: () => openTraining(day, { onDone, activity, brief, menu: true }) }); return; } // a workout is running: straight back to it
  const night = day === iso() && new Date().getHours() < DAY_END_H;
  if (night) day = shiftDay(day, -1);
  const realToday = iso();
  const dayWk = store.workouts.filter(w => w.day === day);
  const recs = brief?.content?.training || [];
  const auto = store.workouts.find(w => w.day === day && w.source === 'health');
  const walk = !auto && !dayWk.some(w => w.kind === 'treadmill') && activity && activity.km != null && activity.km >= 2;
  const lastStrength = [...store.workouts].reverse().find(w => w.kind === 'strength' && w.note);
  const fixed = store.fixedWorkouts || [];
  const tf = treadFields({ end: nowEnd(day) });
  const s = sheet(`<h2>אימון</h2>
    <button class="lv-start" data-live><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4zM12 10.2a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z"/></svg><span><b>אימון חי</b><small>מצלמים מכשיר, מאשרים מספרים, ממשיכים</small></span></button>
    ${weekStrip(day)}
    ${muscleHtml(day)}
    ${night ? `<div class="night-day"><span>נרשם ליום <b data-dlabel>הקודם (${ddmm(day)})</b>, כי היום שלך נגמר ב-05:00</span><button class="link" data-flip>להעביר להיום</button></div>` : ''}
    ${dayWk.length ? `<h4 class="trw-h">נרשם ביום הזה</h4><div class="trw-list">${dayWk.map(w => `<div class="trw-row"><span>${esc(KIND_HE[w.kind] || 'אימון')}${w.source === 'health' ? ' · אוטומטי' : ''}${w.distance_km ? ` · <span class="num">${fmtNum(w.distance_km, 1)}</span> ק״מ` : w.duration_min ? ` · <span class="num">${w.duration_min}</span> דק׳` : ''}</span><span class="trw-move">${w.source !== 'health' ? `<button class="link trw-ed" data-ed="${w.id}">עריכה</button>` : ''}<button class="link" data-mv="${w.id}" data-to="${shiftDay(day, -1)}">ליום הקודם</button>${shiftDay(day, 1) <= realToday ? `<button class="link" data-mv="${w.id}" data-to="${shiftDay(day, 1)}">ליום הבא</button>` : ''}</span></div>`).join('')}</div>` : ''}
    ${auto ? `<div class="auto-done"><b>✓ ${auto.kind === 'run' ? 'ריצה' : 'הליכה'} נרשמה אוטומטית</b><small>${esc(auto.note || '')}</small></div>` : ''}
    ${walk ? `<button class="walk-quick" data-walk><b>הליכה מאפליקציית הבריאות</b><span><span class="num">${fmtNum(activity.km, 1)}</span> ק״מ${activity.min ? ` · <span class="num">${activity.min}</span> דק׳` : ''}${activity.kcal ? ` · <span class="num">${activity.kcal}</span> קק״ל פעילות` : ''}</span><small>לחיצה אחת לרישום</small></button>` : ''}
    <div class="fw-head"><h4>האימונים הקבועים שלי</h4>${fixed.length ? '<button class="link small-link" data-fw-manage>עריכה</button>' : ''}</div>
    <div class="fw-grid">${fixed.map(fwCard).join('')}
      <button class="fw-card fw-new" data-fw-new><span class="fw-plus" aria-hidden="true">+</span><b>אימון קבוע חדש</b><small>שגרה שחוזרת: נבנית פעם אחת, ונרשמת בלחיצה</small></button></div>
    <h4 class="fw-or">או אימון חופשי, במילים שלך</h4>
    <div class="chips" data-kind>${KINDS.map(([v, l], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
    ${tf.html}
    <label class="fld"><span>מה עשית? כמה שרלוונטי</span>
      <textarea class="ta big-ta" data-text rows="5" placeholder="${esc(HINT.strength)}"></textarea></label>
    ${lastStrength ? `<p class="muted small" data-last>בפעם הקודמת: ${esc(lastStrength.note.slice(0, 120))}${lastStrength.note.length > 120 ? '…' : ''}</p>` : ''}
    <details class="quick"><summary>עוד פרטים (לא חובה)</summary>
      <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur placeholder="60"><span>דקות</span></div>
      <h4>כמה קשה היה?</h4>
      <div class="chips" data-feel>${FEEL.map((f, i) => `<button class="chip" data-v="${i + 1}">${f}</button>`).join('')}</div>
    </details>
    ${recs.length ? `<details class="recs"><summary>המלצות המאמן לשבוע</summary><ul>${recs.map(r => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
    <button class="btn" data-save>שמירה</button>
    <p class="muted small center">המאמן קורא את מה שכתבת ומסיק ממנו את הנפח, העצימות ומגמת הכוח, ומשקלל אותם בתדריך.</p>
    <button class="link" data-rest>היום יום חניה (מנוחה מתוכננת)</button>`);

  let kind = 'strength', feel = null, saving = false;
  s.el.querySelector('[data-live]').onclick = () => { s.close(); setTimeout(() => openLive(day, { onDone }), 280); };
  tf.bind(s.el);
  s.el.querySelectorAll('[data-fw]').forEach(b => b.onclick = () => { const f = fixed.find(x => x.id === b.dataset.fw); if (f) { s.close(); setTimeout(() => logFixed(f, day, { onDone }), 280); } });
  s.el.querySelector('[data-fw-new]').onclick = () => { s.close(); setTimeout(() => editFixed(null, { after: () => openTraining(day, { onDone, activity, brief }) }), 280); };
  s.el.querySelector('[data-fw-manage]')?.addEventListener('click', () => { s.close(); setTimeout(() => manageFixed(() => openTraining(day, { onDone, activity, brief })), 280); });
  s.el.querySelector('[data-flip]')?.addEventListener('click', (e) => {
    const toToday = day !== realToday; day = toToday ? realToday : shiftDay(realToday, -1);
    s.el.querySelector('[data-dlabel]').textContent = toToday ? `של היום (${ddmm(day)})` : `הקודם (${ddmm(day)})`;
    e.target.textContent = toToday ? 'להחזיר ליום הקודם' : 'להעביר להיום';
  });
  s.el.querySelectorAll('[data-mv]').forEach(b => b.onclick = async () => {
    try { await moveWorkout(b.dataset.mv, b.dataset.to); s.close(); toast(`האימון הועבר ל-${ddmm(b.dataset.to)}`); onDone?.(); }
    catch { toast('לא הועבר, בדוק רשת', true); }
  });
  s.el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
    const w = store.workouts.find(x => x.id === b.dataset.ed); if (!w) return;
    s.close(); setTimeout(() => openWorkoutEdit(w, { onDone }), 280);
  });
  const ta = s.el.querySelector('[data-text]');
  s.el.querySelectorAll('[data-kind] .chip').forEach(b => b.onclick = () => {
    kind = b.dataset.v; s.el.querySelectorAll('[data-kind] .chip').forEach(x => x.classList.toggle('on', x === b));
    ta.placeholder = HINT[kind]; tf.show(s.el, kind === 'treadmill'); s.el.querySelector('[data-last]')?.classList.toggle('hidden', kind !== 'strength');
  });
  s.el.querySelectorAll('[data-feel] .chip').forEach(b => b.onclick = () => {
    feel = feel === Number(b.dataset.v) ? null : Number(b.dataset.v);
    s.el.querySelectorAll('[data-feel] .chip').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === feel));
  });
  const finish = (msg) => { patchLog(day, { trained: true, rest_day: false }); s.close(); toast(msg); onDone?.(); };
  s.el.querySelector('[data-save]').onclick = async () => {
    const text = ta.value.trim();
    const dur = Number(s.el.querySelector('[data-dur]').value);
    if (saving) return;
    const tr = kind === 'treadmill' ? tf.row(s.el, day) : {};
    if (!tr) return;
    if (kind !== 'treadmill' && !text && !(dur > 0)) { toast('כמה מילים על האימון יעזרו למאמן. אפשר גם רק משך', true); ta.focus(); return; }
    saving = true;
    try {
      const saved = await addWorkout({ day, kind, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel, key_lifts: [], note: text || null, source: 'manual', ...tr });
      finish(kind === 'treadmill' ? `ההליכון נשמר${treadMsg(day)}` : 'האימון נשמר. המאמן יקרא אותו בתדריך הבא');
      if (kind === 'strength' && text.length > 20) setTimeout(() => offerKeep(saved), 2600);
    } catch { saving = false; toast('לא נשמר, בדוק רשת', true); }
  };
  s.el.querySelector('[data-rest]').onclick = () => { patchLog(day, { rest_day: true, trained: false }); s.close(); toast('יום חניה, חלק מהתוכנית'); onDone?.(); };
  s.el.querySelector('[data-walk]')?.addEventListener('click', async () => {
    try { await addWorkout({ day, kind: 'walk', duration_min: activity.min || null, distance_km: activity.km, active_kcal: activity.kcal || null, key_lifts: [], source: 'health', note: `${activity.km} ק״מ${activity.min ? ` · ${activity.min} דק׳` : ''}${activity.kcal ? ` · ${activity.kcal} קק״ל` : ''} (מאפליקציית הבריאות)` }); finish('אימון הליכה נרשם'); }
    catch { toast('לא נשמר, בדוק רשת', true); }
  });
}

// Edit (or delete) a workout he already logged. Only his own entries: Nike / Health workouts are rewritten by the
// iPhone sync, so an edit there would be overwritten.
export function openWorkoutEdit(w, { onDone } = {}) {
  const inner = w.kind !== 'treadmill' && w.ended_at && w.sets_log?.some(e => e.tm); // a treadmill walk inside a live workout
  const tf = treadFields({ min: w.duration_min, km: w.distance_km, end: w.ended_at ? hhmmOf(w.ended_at) : '' });
  const s = sheet(`<h2>עריכת אימון</h2>
    <p class="muted small">${ddmm(w.day)} · אפשר להשלים פרטים ששכחת או לתקן. המאמן יקרא את הגרסה המעודכנת בתדריך הבא.</p>
    <div class="chips" data-kind>${KINDS.map(([v, l]) => `<button class="chip ${v === w.kind ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
    ${tf.html}
    <label class="fld"><span>מה עשית? במילים שלך</span>
      <textarea class="ta big-ta" data-text rows="6" placeholder="${esc(HINT[w.kind] || HINT.strength)}">${esc(w.note || '')}</textarea></label>
    <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur placeholder="60" value="${w.duration_min ?? ''}"><span>דקות</span></div>
    ${inner ? `<label class="lv-end"><span>סיימתי ב</span><input type="time" data-wend value="${hhmmOf(w.ended_at)}"></label><p class="muted small">לפי השעה מחושב אילו צעדים מההליכון האייפון לא ספר.</p>` : ''}
    <h4>כמה קשה היה?</h4>
    <div class="chips" data-feel>${FEEL.map((f, i) => `<button class="chip ${w.intensity === i + 1 ? 'on' : ''}" data-v="${i + 1}">${f}</button>`).join('')}</div>
    <button class="btn" data-save>שמירת השינויים</button>
    <button class="link" data-asfixed>שמירה כאימון קבוע</button>
    <button class="link danger-link" data-del>מחיקת האימון</button>`);
  s.el.querySelector('[data-asfixed]').onclick = () => { s.close(); setTimeout(() => fixedFromWorkout(w), 280); };
  let kind = w.kind, feel = w.intensity ?? null, busy = false;
  tf.bind(s.el); tf.show(s.el, kind === 'treadmill');
  const ta = s.el.querySelector('[data-text]');
  s.el.querySelectorAll('[data-kind] .chip').forEach(b => b.onclick = () => {
    kind = b.dataset.v; s.el.querySelectorAll('[data-kind] .chip').forEach(x => x.classList.toggle('on', x === b));
    ta.placeholder = HINT[kind]; tf.show(s.el, kind === 'treadmill');
  });
  s.el.querySelectorAll('[data-feel] .chip').forEach(b => b.onclick = () => {
    feel = feel === Number(b.dataset.v) ? null : Number(b.dataset.v);
    s.el.querySelectorAll('[data-feel] .chip').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === feel));
  });
  const saveBtn = s.el.querySelector('[data-save]');
  saveBtn.onclick = async () => {
    if (busy) return;
    const text = ta.value.trim();
    const dur = Number(s.el.querySelector('[data-dur]').value);
    const tr = kind === 'treadmill' ? tf.row(s.el, w.day) : w.kind === 'treadmill' ? { ended_at: null } : {};
    if (!tr) return;
    if (inner && kind === w.kind) {
      const v = s.el.querySelector('[data-wend]').value, at = v !== hhmmOf(w.ended_at) && endedAt(w.day, v);
      if (at === null) { toast('השעה הזאת עוד לא הגיעה', true); return; }
      if (at) tr.ended_at = at;
    }
    if (kind !== 'treadmill' && !text && !(dur > 0)) { toast('צריך לפחות כמה מילים או משך', true); ta.focus(); return; }
    busy = true; saveBtn.textContent = 'שומר…';
    try {
      await updateWorkout(w.id, { kind, note: text || null, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel, ...tr });
      s.close(); toast(`האימון עודכן${kind === 'treadmill' || inner ? treadMsg(w.day) : ''}`); onDone?.();
    } catch { busy = false; saveBtn.textContent = 'שמירת השינויים'; toast('לא נשמר, בדוק רשת', true); }
  };
  // Two taps to delete, no browser dialog.
  const del = s.el.querySelector('[data-del]');
  del.onclick = async () => {
    if (busy) return;
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'לחיצה נוספת למחיקה סופית'; return; }
    busy = true;
    try { await deleteWorkout(w.id); s.close(); toast('האימון נמחק'); onDone?.(); }
    catch { busy = false; toast('לא נמחק, בדוק רשת', true); }
  };
}

// ---------- the week at a glance (Sunday–Saturday): what was done each day ----------
const KIND_IC = { strength: 'M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10', walk: 'M13 4a1.6 1.6 0 1 0 0 .1M10 21l2-6 3 3v3M9 11l3-3 3 3 3 1M12 8l-1 5', run: 'M14 4a1.6 1.6 0 1 0 0 .1M6 20l4-5 3 2 1-5 4 3M9 10l3-2 3 2', treadmill: 'M4 18h16M6 18l2-6h9l1 6M9 8a1.5 1.5 0 1 0 0 .1', other: 'M12 4l2.4 5 5.6.8-4 3.9.9 5.6-4.9-2.6-4.9 2.6.9-5.6-4-3.9 5.6-.8z', rest: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z' };
const DOW = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
// Muscle balance of the last 14 days, read from his own descriptions (v45). Counts exercises, never reps.
function muscleHtml(day) {
  const M = muscleBalance(day); if (!M.sessions) return '';
  return `<details class="mus" ${M.low ? 'open' : ''}><summary><b>איזון שרירים</b><span class="muted small">${M.low ? `הכי פחות עבודה: ${M.low.label}` : 'מאוזן'}</span></summary>
    <div class="mus-g">${M.rows.map(r => `<div class="mus-r ${M.low?.k === r.k ? 'low' : ''}"><span>${r.label}</span><span class="mus-b"><i style="--w:${Math.round(r.n / M.max * 100)}%"></i></span><b class="num">${r.n}</b><small>${r.last ? ago(r.last) : 'לא עבד'}</small></div>`).join('')}</div>
    <p class="muted small">מספר התרגילים בשבועיים האחרונים, מתוך מה שכתבת ב־<span class="num">${M.sessions}</span> אימוני כוח. הליכות לא נספרות כאימון רגליים.</p></details>`;
}
function weekStrip(day) {
  const start = weekStart(day), today = iso();
  const cells = [...Array(7)].map((_, i) => {
    const d = shiftDay(start, i), wk = store.workouts.filter(w => w.day === d);
    const l = store.logs.find(x => x.day === d) || {};
    const k = wk.length ? (wk.find(w => w.kind === 'strength') || wk[0]).kind : l.rest_day ? 'rest' : null;
    return `<div class="tw-d ${d === day ? 'cur' : ''} ${d > today ? 'fut' : ''} ${k ? 'has ' + k : ''}"><small>${DOW[i]}</small>
      <span class="tw-ic">${k ? `<svg viewBox="0 0 24 24"><path d="${KIND_IC[k]}"/></svg>` : ''}</span>${wk.length > 1 ? `<i class="num">${wk.length}</i>` : ''}</div>`;
  }).join('');
  const days = [...Array(7)].map((_, i) => shiftDay(start, i)), ws = store.workouts.filter(w => days.includes(w.day));
  const n = (k) => ws.filter(w => w.kind === k).length, rest = days.filter(d => (store.logs.find(x => x.day === d) || {}).rest_day && !ws.some(w => w.day === d)).length;
  const sum = [n('strength') && `כוח <b class="num">${n('strength')}</b>`, (n('walk') + n('treadmill')) && `הליכה <b class="num">${n('walk') + n('treadmill')}</b>`, n('run') && `ריצה <b class="num">${n('run')}</b>`, n('other') && `אחר <b class="num">${n('other')}</b>`, rest && `מנוחה <b class="num">${rest}</b>`].filter(Boolean).join(' · ');
  return `<div class="tw"><div class="tw-h"><b>השבוע שלך</b><span class="muted small">${sum || 'עוד אין אימונים השבוע'}</span></div><div class="tw-row">${cells}</div></div>`;
}

// ---------- fixed workouts ----------
const ago = (d) => { const n = daysBetween(d, iso()); return n <= 0 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`; };
const lastDone = (f) => [...store.workouts].reverse().find(w => w.fixed_workout_id === f.id);
function fwCard(f) {
  const parts = Array.isArray(f.parts) ? f.parts : [], last = lastDone(f);
  return `<button class="fw-card" data-fw="${esc(f.id)}">
    <span class="fw-k"><svg viewBox="0 0 24 24"><path d="${KIND_IC[f.kind] || KIND_IC.other}"/></svg>${esc(KIND_HE[f.kind] || 'אימון')}</span>
    <b>${esc(f.name)}</b>
    <small>${parts.length ? `<span class="num">${parts.length}</span> תרגילים` : 'בלי רשימת תרגילים'}${f.duration_min ? ` · <span class="num">${f.duration_min}</span> דק׳` : ''}</small>
    <small class="fw-last">${last ? `לאחרונה ${ago(last.day)}` : 'עוד לא נרשם'}</small></button>`;
}

// Editable exercise rows: a name and a free detail in his own words (sets, weight, time). No targets, no rep counting.
function partsEditor(parts) {
  const row = (p = { n: '', d: '' }) => `<div class="fw-row"><span class="fw-grip" aria-hidden="true">⋮</span>
    <input class="ta fw-n" data-pn value="${esc(p.n)}" placeholder="תרגיל" maxlength="60" aria-label="שם התרגיל">
    <input class="ta fw-d" data-pd value="${esc(p.d)}" placeholder="פירוט, לא חובה" maxlength="80" aria-label="פירוט">
    <button class="ic-btn danger" data-prm aria-label="הסרת התרגיל"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
  return { html: `<div class="fw-rows" data-rows>${(parts.length ? parts : [{ n: '', d: '' }]).map(row).join('')}</div><button class="link fw-add" data-padd>+ תרגיל</button>`,
    bind(root) {
      const box = root.querySelector('[data-rows]');
      // "3×8, 75 ק״ג" reads backwards inside a right-to-left field (8×3). A detail that starts with a number is shown left to right.
      const dirFix = (i) => { i.dir = /^\s*[\d(]/.test(i.value) ? 'ltr' : 'rtl'; };
      box.querySelectorAll('[data-pd]').forEach(dirFix);
      box.addEventListener('input', (e) => { if (e.target.matches('[data-pd]')) dirFix(e.target); });
      root.querySelector('[data-padd]').onclick = () => { box.insertAdjacentHTML('beforeend', row()); box.lastElementChild.querySelector('input').focus(); };
      box.addEventListener('click', (e) => { const x = e.target.closest('[data-prm]'); if (!x) return; const r = x.closest('.fw-row'); if (box.children.length > 1) r.remove(); else r.querySelectorAll('input').forEach(i => i.value = ''); });
    },
    read(root) { return [...root.querySelectorAll('.fw-row')].map(r => ({ n: r.querySelector('[data-pn]').value.trim(), d: r.querySelector('[data-pd]').value.trim() })).filter(p => p.n); } };
}
const kindChips = (k) => `<div class="chips" data-kind>${KINDS.map(([v, l]) => `<button class="chip ${v === k ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
const feelChips = (f) => `<div class="chips" data-feel>${FEEL.map((x, i) => `<button class="chip ${f === i + 1 ? 'on' : ''}" data-v="${i + 1}">${x}</button>`).join('')}</div>`;
function bindChips(root, sel, get, set, toggle = false) {
  root.querySelectorAll(`${sel} .chip`).forEach(b => b.onclick = () => {
    const v = /^\d+$/.test(b.dataset.v) ? Number(b.dataset.v) : b.dataset.v;
    set(toggle && get() === v ? null : v);
    root.querySelectorAll(`${sel} .chip`).forEach(x => x.classList.toggle('on', String(x.dataset.v) === String(get())));
  });
}
// The text the coach reads: the routine's name, then one line per exercise, then his words.
const compose = (name, parts, extra) => [name, ...parts.map(p => `• ${p.n}${p.d ? ` — ${p.d}` : ''}`), extra].filter(Boolean).join('\n');

// Log a fixed workout: everything prefilled, every line can be changed for today only, or kept into the routine.
export function logFixed(f, day, { onDone } = {}) {
  const ed = partsEditor(Array.isArray(f.parts) ? f.parts : []);
  const tf = treadFields({ min: f.duration_min, end: nowEnd(day) });
  const s = sheet(`<h2>${esc(f.name)}</h2>
    <p class="muted small">${ddmm(day)} · מה שמשנים כאן נרשם לאימון של היום. אפשר גם לעדכן את הקבוע.</p>
    ${f.note ? `<blockquote class="draft-note">${esc(f.note)}</blockquote>` : ''}
    ${kindChips(f.kind)}
    ${tf.html}
    <h4>התרגילים</h4>${ed.html}
    <label class="fld"><span>עוד משהו על האימון של היום</span><textarea class="ta" rows="3" data-extra placeholder="למשל: הוספתי 2.5 ק״ג בלחיצה, הכתף הרגישה טוב"></textarea></label>
    <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur value="${f.duration_min ?? ''}" placeholder="60"><span>דקות</span></div>
    <h4>כמה קשה היה?</h4>${feelChips(f.intensity ?? null)}
    <label class="fw-keep"><input type="checkbox" data-keep><span>לשמור את השינויים גם באימון הקבוע</span></label>
    <button class="btn" data-save>שמירת האימון</button>`);
  ed.bind(s.el);
  let kind = f.kind, feel = f.intensity ?? null, busy = false;
  tf.bind(s.el); tf.show(s.el, kind === 'treadmill');
  bindChips(s.el, '[data-kind]', () => kind, v => { kind = v; tf.show(s.el, kind === 'treadmill'); });
  bindChips(s.el, '[data-feel]', () => feel, v => feel = v, true);
  const btn = s.el.querySelector('[data-save]');
  btn.onclick = async () => {
    if (busy) return;
    const parts = ed.read(s.el), extra = s.el.querySelector('[data-extra]').value.trim();
    const tr = kind === 'treadmill' ? tf.row(s.el, day) : {};
    if (!tr) return;
    const dur = tr.duration_min ?? Number(s.el.querySelector('[data-dur]').value);
    busy = true; btn.textContent = 'שומר…';
    try {
      await addWorkout({ day, kind, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel, key_lifts: [], note: compose(f.name, parts, extra), source: 'manual', fixed_workout_id: f.id, ...tr });
      patchLog(day, { trained: true, rest_day: false });
      if (s.el.querySelector('[data-keep]').checked) { try { await updateFixedWorkout(f.id, { kind, parts, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel }); } catch { toast('האימון נשמר, אבל הקבוע לא עודכן', true); } }
      s.close(); toast(kind === 'treadmill' ? `${f.name} נרשם${treadMsg(day)}` : `${f.name} נרשם. המאמן יקרא אותו בתדריך הבא`); onDone?.();
    } catch { busy = false; btn.textContent = 'שמירת האימון'; toast('לא נשמר, בדוק רשת', true); }
  };
}

// Build or edit a fixed workout.
export function editFixed(f, { after, seed = null } = {}) {
  const base = f || seed || { name: '', kind: 'strength', parts: [], duration_min: null, intensity: null, note: '' };
  const ed = partsEditor(Array.isArray(base.parts) ? base.parts : []);
  const s = sheet(`<h2>${f ? 'עריכת אימון קבוע' : 'אימון קבוע חדש'}</h2>
    <label class="fld"><span>שם</span><input class="ta" data-name maxlength="40" value="${esc(base.name || '')}" placeholder="למשל: חזה וכתפיים, רגליים ובטן, הליכה ארוכה"></label>
    ${kindChips(base.kind || 'strength')}
    <h4>התרגילים</h4>${ed.html}
    <p class="muted small">שם התרגיל, ובפירוט מה שנוח לך (סטים, משקל, זמן). אין כאן יעדים ואין ספירה: זה רק כדי לא לכתוב מחדש כל פעם.</p>
    <div class="inline-in"><span>משך רגיל</span><input class="num-in num" inputmode="numeric" data-dur value="${base.duration_min ?? ''}" placeholder="60"><span>דקות</span></div>
    <label class="fld"><span>דגשים קבועים (לא חובה)</span><textarea class="ta" rows="2" data-note maxlength="300" placeholder="למשל: חימום 10 דקות, מנוחה דקה וחצי בין סטים">${esc(base.note || '')}</textarea></label>
    <button class="btn" data-save>${f ? 'שמירת השינויים' : 'שמירה'}</button>
    ${f ? '<button class="link danger-link" data-del>מחיקת האימון הקבוע</button>' : ''}`, { onClose: () => {} });
  ed.bind(s.el);
  let kind = base.kind || 'strength', busy = false;
  bindChips(s.el, '[data-kind]', () => kind, v => kind = v);
  const btn = s.el.querySelector('[data-save]');
  btn.onclick = async () => {
    if (busy) return;
    const name = s.el.querySelector('[data-name]').value.trim().replace(/[\u0000-\u001f<>]/g, '');
    if (!name) { toast('צריך שם לאימון', true); s.el.querySelector('[data-name]').focus(); return; }
    const dur = Number(s.el.querySelector('[data-dur]').value);
    const row = { name, kind, parts: ed.read(s.el), duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, note: s.el.querySelector('[data-note]').value.trim() || null };
    busy = true; btn.textContent = 'שומר…';
    try { f ? await updateFixedWorkout(f.id, row) : await addFixedWorkout(row); s.close(); toast(f ? 'האימון הקבוע עודכן' : `"${name}" נשמר כאימון קבוע`); if (after) setTimeout(after, 300); }
    catch { busy = false; btn.textContent = 'שמירה'; toast('לא נשמר, בדוק רשת', true); }
  };
  const del = s.el.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'לחיצה נוספת למחיקה. אימונים שכבר נרשמו נשארים'; return; }
    try { await removeFixedWorkout(f.id); s.close(); toast('האימון הקבוע נמחק'); if (after) setTimeout(after, 300); } catch { toast('לא נמחק, בדוק רשת', true); }
  };
}

function manageFixed(back) {
  const list = store.fixedWorkouts || [];
  const s = sheet(`<h2>האימונים הקבועים</h2>
    ${list.map(f => `<div class="meal-row"><div class="mr-main static"><span class="meal-name">${esc(f.name)}<small>${esc(KIND_HE[f.kind] || '')} · ${(f.parts || []).length} תרגילים${lastDone(f) ? ` · לאחרונה ${ago(lastDone(f).day)}` : ''}</small></span></div>
      <button class="ic-btn" data-fe="${esc(f.id)}" aria-label="עריכה"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/></svg></button></div>`).join('') || '<p class="muted small">אין עדיין אימונים קבועים.</p>'}
    <button class="btn ghost" data-new>+ אימון קבוע חדש</button>`);
  s.el.querySelectorAll('[data-fe]').forEach(b => b.onclick = () => { const f = list.find(x => x.id === b.dataset.fe); s.close(); setTimeout(() => editFixed(f, { after: back }), 280); });
  s.el.querySelector('[data-new]').onclick = () => { s.close(); setTimeout(() => editFixed(null, { after: back }), 280); };
}

// A workout he already logged becomes a fixed one: lines that start with "•" become the exercises.
export function fixedFromWorkout(w) {
  const lines = String(w.note || '').split('\n').map(x => x.trim()).filter(Boolean);
  const parts = lines.filter(x => /^[•\-*]/.test(x)).map(x => { const t = x.replace(/^[•\-*]\s*/, ''); const [n, ...d] = t.split(/\s+—\s+/); return { n: n.slice(0, 60), d: d.join(' — ').slice(0, 80) }; });
  const rest = lines.filter(x => !/^[•\-*]/.test(x));
  let name = w.fixed_workout_id ? (rest.shift() || '') : '';
  // Free text such as "גב ויד אחורית: פולי עליון 3 סטים, חתירה בכבל": the words before ":" are the name,
  // and the comma-separated pieces become the exercises (each one stays editable before saving).
  if (!parts.length && !w.fixed_workout_id) {
    const txt = String(w.note || '').trim(), c = txt.indexOf(':');
    if (c > 0 && c <= 40) name = txt.slice(0, c).trim();
    const segs = (c > 0 ? txt.slice(c + 1) : txt).split(/[,\n،]+/).map(x => x.trim()).filter(Boolean);
    if (segs.length >= 2) { parts.push(...segs.slice(0, 20).map(x => ({ n: x.slice(0, 60), d: '' }))); rest.length = 0; }
  }
  editFixed(null, { seed: { name, kind: w.kind, parts, duration_min: w.duration_min, note: parts.length ? rest.join(' ').slice(0, 300) : (w.note || '').slice(0, 300) } });
}

// After a free strength workout: one quiet offer to keep it as a fixed one (no sheet, a small bar that goes away).
function offerKeep(w) {
  if (document.querySelector('.sheet-back') || document.querySelector('.keep-bar')) return;
  const bar = document.createElement('div'); bar.className = 'keep-bar';
  bar.innerHTML = '<span>חוזר על האימון הזה?</span><button class="link" data-k>שמירה כאימון קבוע</button><button class="ic-btn" data-x aria-label="סגירה">×</button>';
  document.body.append(bar);
  const go = () => bar.remove(); const t = setTimeout(go, 8000);
  bar.querySelector('[data-x]').onclick = () => { clearTimeout(t); go(); };
  bar.querySelector('[data-k]').onclick = () => { clearTimeout(t); go(); fixedFromWorkout(w); };
}
