// Journey — training log in your own words. Write what you did; the coach reads it and draws the conclusions
// (volume, intensity, strength trend, burn). Walks and runs from Nike / Apple Health are recorded on their own.
import { store, addWorkout, patchLog, moveWorkout, updateWorkout, deleteWorkout } from './data.js';
import { esc, sheet, toast, fmtNum, iso, shiftDay } from './ui.js';

const KINDS = [['strength', 'כוח'], ['walk', 'הליכה'], ['run', 'ריצה'], ['treadmill', 'הליכון'], ['other', 'אחר']];
const HINT = {
  strength: 'למשל: חזה וכתפיים. לחיצת חזה 75 קילו 3 סטים של 8, לחיצת כתפיים, פרפר. הרגשתי חזק, הוספתי משקל בלחיצה.',
  walk: 'למשל: הליכה בשכונה עם עליות, בקצב מהיר.',
  run: 'למשל: ריצה קלה, 5 ק״מ.',
  treadmill: 'מה שכתוב על המסך: למשל 45 דקות, 4.8 ק״מ, שיפוע 10, 420 קלוריות.',
  other: 'למשל: כדורגל עם חברים, שעה וחצי.'
};
const FEEL = ['קל מאוד', 'קל', 'בינוני', 'קשה', 'קשה מאוד'];
export const liftNames = () => store.settings?.goals?.lifts || [];

// His day ends at 05:00 (decided 04.12): a workout logged between midnight and 05:00 belongs to the day before.
export const DAY_END_H = 5;
const ddmm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const KIND_HE = Object.fromEntries(KINDS);

export function openTraining(day, { onDone, activity = null, brief = null } = {}) {
  const night = day === iso() && new Date().getHours() < DAY_END_H;
  if (night) day = shiftDay(day, -1);
  const realToday = iso();
  const dayWk = store.workouts.filter(w => w.day === day);
  const recs = brief?.content?.training || [];
  const auto = store.workouts.find(w => w.day === day && w.source === 'health');
  const walk = !auto && activity && activity.km != null && activity.km >= 2;
  const lastStrength = [...store.workouts].reverse().find(w => w.kind === 'strength' && w.note);
  const s = sheet(`<h2>הוספת אימון</h2>
    ${night ? `<div class="night-day"><span>נרשם ליום <b data-dlabel>הקודם (${ddmm(day)})</b>, כי היום שלך נגמר ב-05:00</span><button class="link" data-flip>להעביר להיום</button></div>` : ''}
    ${dayWk.length ? `<h4 class="trw-h">נרשם ביום הזה</h4><div class="trw-list">${dayWk.map(w => `<div class="trw-row"><span>${esc(KIND_HE[w.kind] || 'אימון')}${w.source === 'health' ? ' · אוטומטי' : ''}${w.distance_km ? ` · <span class="num">${fmtNum(w.distance_km, 1)}</span> ק״מ` : w.duration_min ? ` · <span class="num">${w.duration_min}</span> דק׳` : ''}</span><span class="trw-move">${w.source !== 'health' ? `<button class="link trw-ed" data-ed="${w.id}">עריכה</button>` : ''}<button class="link" data-mv="${w.id}" data-to="${shiftDay(day, -1)}">ליום הקודם</button>${shiftDay(day, 1) <= realToday ? `<button class="link" data-mv="${w.id}" data-to="${shiftDay(day, 1)}">ליום הבא</button>` : ''}</span></div>`).join('')}</div>` : ''}
    ${auto ? `<div class="auto-done"><b>✓ ${auto.kind === 'run' ? 'ריצה' : 'הליכה'} נרשמה אוטומטית</b><small>${esc(auto.note || '')}</small></div>` : ''}
    ${walk ? `<button class="walk-quick" data-walk><b>הליכה מאפליקציית הבריאות</b><span><span class="num">${fmtNum(activity.km, 1)}</span> ק״מ${activity.min ? ` · <span class="num">${activity.min}</span> דק׳` : ''}${activity.kcal ? ` · <span class="num">${activity.kcal}</span> קק״ל פעילות` : ''}</span><small>לחיצה אחת לרישום</small></button>` : ''}
    <div class="chips" data-kind>${KINDS.map(([v, l], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
    <label class="fld"><span>מה עשית? במילים שלך, כמה שרלוונטי</span>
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

  let kind = 'strength', feel = null;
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
    ta.placeholder = HINT[kind]; s.el.querySelector('[data-last]')?.classList.toggle('hidden', kind !== 'strength');
  });
  s.el.querySelectorAll('[data-feel] .chip').forEach(b => b.onclick = () => {
    feel = feel === Number(b.dataset.v) ? null : Number(b.dataset.v);
    s.el.querySelectorAll('[data-feel] .chip').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === feel));
  });
  const finish = (msg) => { patchLog(day, { trained: true, rest_day: false }); s.close(); toast(msg); onDone?.(); };
  s.el.querySelector('[data-save]').onclick = async () => {
    const text = ta.value.trim();
    const dur = Number(s.el.querySelector('[data-dur]').value);
    if (!text && !(dur > 0)) { toast('כמה מילים על האימון יעזרו למאמן. אפשר גם רק משך', true); ta.focus(); return; }
    try {
      await addWorkout({ day, kind, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel, key_lifts: [], note: text || null, source: 'manual' });
      finish('האימון נשמר. המאמן יקרא אותו בתדריך הבא');
    } catch { toast('לא נשמר, בדוק רשת', true); }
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
  const s = sheet(`<h2>עריכת אימון</h2>
    <p class="muted small">${ddmm(w.day)} · אפשר להשלים פרטים ששכחת או לתקן. המאמן יקרא את הגרסה המעודכנת בתדריך הבא.</p>
    <div class="chips" data-kind>${KINDS.map(([v, l]) => `<button class="chip ${v === w.kind ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
    <label class="fld"><span>מה עשית? במילים שלך</span>
      <textarea class="ta big-ta" data-text rows="6" placeholder="${esc(HINT[w.kind] || HINT.strength)}">${esc(w.note || '')}</textarea></label>
    <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur placeholder="60" value="${w.duration_min ?? ''}"><span>דקות</span></div>
    <h4>כמה קשה היה?</h4>
    <div class="chips" data-feel>${FEEL.map((f, i) => `<button class="chip ${w.intensity === i + 1 ? 'on' : ''}" data-v="${i + 1}">${f}</button>`).join('')}</div>
    <button class="btn" data-save>שמירת השינויים</button>
    <button class="link danger-link" data-del>מחיקת האימון</button>`);
  let kind = w.kind, feel = w.intensity ?? null, busy = false;
  const ta = s.el.querySelector('[data-text]');
  s.el.querySelectorAll('[data-kind] .chip').forEach(b => b.onclick = () => {
    kind = b.dataset.v; s.el.querySelectorAll('[data-kind] .chip').forEach(x => x.classList.toggle('on', x === b));
    ta.placeholder = HINT[kind];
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
    if (!text && !(dur > 0)) { toast('צריך לפחות כמה מילים או משך', true); ta.focus(); return; }
    busy = true; saveBtn.textContent = 'שומר…';
    try {
      await updateWorkout(w.id, { kind, note: text || null, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, intensity: feel });
      s.close(); toast('האימון עודכן'); onDone?.();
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
