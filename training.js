// Journey — light training log: type, duration, and the top set of up to 3 key lifts (feeds the strength guard).
import { store, addWorkout, patchLog, saveSettings } from './data.js';
import { esc, sheet, toast, fmtNum } from './ui.js';

const KINDS = [['strength', 'כוח'], ['walk', 'הליכה'], ['run', 'ריצה'], ['other', 'אחר']];
export const liftNames = () => store.settings?.goals?.lifts || ['לחיצת חזה', 'סקוואט או לחיצת רגליים', 'חתירה או מתח'];

export function openTraining(day, { onDone, activity = null, brief = null } = {}) {
  const lifts = liftNames();
  const lastOf = (name) => {
    for (const w of [...store.workouts].reverse()) { const l = (w.key_lifts || []).find(x => x.name === name); if (l) return l; }
    return null;
  };
  const recs = brief?.content?.training || [];
  const walk = activity && activity.km != null && activity.km >= 2;
  const s = sheet(`<h2>הוספת אימון</h2>
    ${walk ? `<button class="walk-quick" data-walk><b>הליכה מאפליקציית הבריאות</b><span><span class="num">${fmtNum(activity.km, 1)}</span> ק״מ${activity.min ? ` · <span class="num">${activity.min}</span> דק׳` : ''}${activity.kcal ? ` · <span class="num">${activity.kcal}</span> קק״ל פעילות` : ''}</span><small>לחיצה אחת לרישום</small></button>` : ''}
    ${recs.length ? `<details class="recs"><summary>המלצות המאמן לשבוע</summary><ul>${recs.map(r => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
    <div class="seg" data-kind>${KINDS.map(([v, l], i) => `<button data-v="${v}" class="${i === 0 ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur placeholder="60"><span>דקות</span></div>
    <div data-lifts>
      <h4>תרגילי המפתח <small class="muted">הסט הכבד ביותר בלבד</small></h4>
      ${lifts.map((n, i) => { const l = lastOf(n); return `<div class="lift">
        <input class="lift-name" data-ln="${i}" value="${esc(n)}" aria-label="שם התרגיל">
        <div class="lift-in"><input class="num-in num" inputmode="decimal" data-kg="${i}" placeholder="${l ? fmtNum(l.kg, 1) : 'ק״ג'}" aria-label="משקל"><span>×</span><input class="num-in num" inputmode="numeric" data-reps="${i}" placeholder="${l ? l.reps : 'חזרות'}" aria-label="חזרות"></div>
        ${l ? `<small class="muted">בפעם הקודמת: <span class="num">${fmtNum(l.kg, 1)}×${l.reps}</span></small>` : ''}</div>`; }).join('')}
      <p class="muted small">שלושה מספרים בשבוע מספיקים כדי לוודא שהכוח נשמר בחיטוב. ירידה שבועיים ברצף עוצרת את המסלול.</p>
    </div>
    <input class="ta" data-note placeholder="הערה (לא חובה)">
    <div class="btn-row"><button class="btn" data-save>שמירה</button><button class="btn ghost" data-mark>רק לסמן שהתאמנתי</button></div>
    <button class="link" data-rest>היום יום חניה (מנוחה מתוכננת)</button>`);
  let kind = 'strength';
  const liftsBox = s.el.querySelector('[data-lifts]');
  s.el.querySelectorAll('[data-kind] button').forEach(b => b.onclick = () => {
    kind = b.dataset.v; s.el.querySelectorAll('[data-kind] button').forEach(x => x.classList.toggle('on', x === b));
    liftsBox.classList.toggle('hidden', kind !== 'strength');
  });
  const finish = (msg) => { patchLog(day, { trained: true, rest_day: false }); s.close(); toast(msg); onDone?.(); };
  s.el.querySelector('[data-mark]').onclick = () => finish('אימון נרשם');
  s.el.querySelector('[data-rest]').onclick = () => { patchLog(day, { rest_day: true, trained: false }); s.close(); toast('יום חניה, חלק מהתוכנית'); onDone?.(); };
  s.el.querySelector('[data-walk]')?.addEventListener('click', async () => {
    try { await addWorkout({ day, kind: 'walk', duration_min: activity.min || null, key_lifts: [], note: `${activity.km} ק״מ${activity.kcal ? `, ${activity.kcal} קק״ל פעילות` : ''} (מאפליקציית הבריאות)` }); finish('אימון הליכה נרשם'); }
    catch { toast('לא נשמר, בדוק רשת', true); }
  });
  s.el.querySelector('[data-save]').onclick = async () => {
    const names = [...s.el.querySelectorAll('[data-ln]')].map(i => i.value.trim()).filter(Boolean);
    const key_lifts = kind === 'strength' ? names.map((name, i) => ({
      name, kg: Number(String(s.el.querySelector(`[data-kg="${i}"]`).value).replace(',', '.')), reps: Number(s.el.querySelector(`[data-reps="${i}"]`).value)
    })).filter(l => l.kg > 0 && l.kg < 500 && l.reps > 0 && l.reps < 100) : [];
    const dur = Number(s.el.querySelector('[data-dur]').value);
    try {
      await addWorkout({ day, kind, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null, key_lifts, note: s.el.querySelector('[data-note]').value.trim() || null });
      if (kind === 'strength' && names.join('|') !== liftNames().join('|') && names.length) await saveSettings({ goals: { ...(store.settings.goals || {}), lifts: names.slice(0, 3) } });
      finish(key_lifts.length ? 'האימון נשמר עם תרגילי המפתח' : 'האימון נשמר');
    } catch { toast('לא נשמר, בדוק רשת', true); }
  };
}
