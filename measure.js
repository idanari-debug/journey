// Journey — weekly measurement, guided step by step, with a repeat request when a number looks off.
import { store, addMeasurement, fixMeasurement } from './data.js';
import { weekly, journeyIndex, weightTrend } from './engine.js';
import { esc, iso, shiftDay, fmtNum, fmtDay, sheet, toast } from './ui.js';
import { showObservation } from './observe.js';
import { measureFig } from './measure-fig.js';

const STEPS = [
  { key: 'waist_cm', title: 'מותניים · קו הטבור', svg: measureFig('waist'), min: 50, max: 160,
    how: ['עומדים זקוף, בטן רפויה. לא שואבים ולא מנפחים.', 'המטר עובר בדיוק על הטבור, ישר ומקביל לרצפה מכל הצדדים (לבדוק במראה מהצד).', 'צמוד לעור בלי ללחוץ. קוראים בסוף נשיפה רגילה.', 'זו גם הנקודה שממנה מחושב אחוז השומן.'] },
  { key: 'lower_belly_cm', title: 'בטן תחתונה', svg: measureFig('belly'), min: 50, max: 170,
    how: ['מניחים אצבע אחת לרוחב מתחת לטבור, והמטר עובר בדיוק מתחתיה.', 'אותה נקודה בכל שבוע: אצבע אחת, לא יותר.', 'ישר ומקביל לרצפה, בסוף נשיפה רגילה.'] },
  { key: 'neck_cm', title: 'צוואר', svg: measureFig('neck'), min: 25, max: 60, optional: true,
    how: ['המטר מתחת לגרוגרת (בליטת הגרון).', 'נוטה מעט למטה לכיוון הקדמי, מבט ישר קדימה, כתפיים רפויות.', 'משמש רק להערכת אחוז שומן, כאימות. לא חובה.'] }
];

export function openMeasure() {
  const prev = weekly().filter(w => w.date !== iso()).slice(-1)[0] || null;
  const vals = {}; let i = -1; let energy = null;
  const s = sheet(`<div class="measure" data-m></div>`);
  const box = s.el.querySelector('[data-m]');

  const intro = () => {
    box.innerHTML = `<h2>המדידה השבועית</h2>
      <ul class="check-list"><li>בוקר, אחרי שירותים, לפני אוכל ושתייה</li><li>בלי חולצה, מול מראה</li><li>אותו מטר רך בכל שבוע</li></ul>
      <p class="muted small">שלוש מדידות, ואחריהן שאלה אחת על האנרגיה. אם מספר ייראה חריג, האפליקציה תבקש למדוד אותו שוב.</p>
      <button class="btn" data-n>מתחילים</button>
      ${store.measurements.length ? '<button class="link" data-fix>תיקון מדידה קודמת</button>' : ''}`;
    box.querySelector('[data-fix]')?.addEventListener('click', () => { s.close(); setTimeout(openFix, 280); });
    box.querySelector('[data-n]').onclick = () => { i = 0; step(); };
  };

  const step = () => {
    const st = STEPS[i];
    const last = prev?.[st.key === 'waist_cm' ? 'waist' : st.key === 'lower_belly_cm' ? 'belly' : 'neck'];
    box.innerHTML = `<div class="m-progress">${STEPS.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}<i></i></div>
      <h2>${st.title}</h2>${st.svg}
      <ol class="how">${st.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol>
      <div class="inline-in big"><input class="num-in num" inputmode="decimal" data-v value="${vals[st.key] ?? ''}" placeholder="${last ? fmtNum(last, 1) : '—'}" aria-label="${st.title} בס״מ"><span>ס״מ</span></div>
      ${last ? `<p class="muted small center">בשבוע שעבר: <span class="num">${fmtNum(last, 1)}</span></p>` : ''}
      <div class="btn-row"><button class="btn" data-n>הבא</button>${st.optional ? '<button class="btn ghost" data-skip>דילוג</button>' : ''}</div>`;
    const inp = box.querySelector('[data-v]'); inp.focus();
    box.querySelector('[data-n]').onclick = () => {
      const v = Number(inp.value.replace(',', '.'));
      if (!(v >= st.min && v <= st.max)) { toast('מספר לא תקין לס״מ', true); return; }
      vals[st.key] = Math.round(v * 10) / 10; next();
    };
    box.querySelector('[data-skip]')?.addEventListener('click', next);
  };
  const next = () => { document.activeElement?.blur?.(); i++; if (i < STEPS.length) step(); else setTimeout(energyStep, 120); };

  const ENERGY = [[1, 'מרוקן'], [2, 'עייף'], [3, 'בסדר'], [4, 'טוב'], [5, 'מצוין']];
  const energyStep = () => {
    box.innerHTML = `<div class="m-progress">${STEPS.map(() => '<i class="done"></i>').join('')}<i class="on"></i></div>
      <h2>איך האנרגיה השבוע?</h2><p class="muted small">באימונים ובמשך היום. זה אחד משומרי הבריאות של התהליך.</p>
      <div class="energy-pick" role="radiogroup" aria-label="רמת אנרגיה">${ENERGY.map(([v, l]) => `<button type="button" role="radio" aria-checked="${energy === v}" data-e="${v}" class="${energy === v ? 'on' : ''}"><b class="num">${v}</b><small>${l}</small></button>`).join('')}</div>
      <div class="btn-row"><button class="btn" data-fin ${energy ? '' : 'disabled'}>סיום ושמירה</button></div>`;
    const fin = box.querySelector('[data-fin]');
    box.querySelectorAll('[data-e]').forEach(b => b.onclick = () => {
      energy = Number(b.dataset.e);
      box.querySelectorAll('[data-e]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      fin.disabled = false;
    });
    fin.onclick = () => { if (energy) review(); };
  };

  const again = {}; // answers to "measure again": a number, or null when he kept the first one
  const review = () => {
    // A jump of more than 1.5 cm in a week is more likely a measuring difference than a real change. The neck hardly moves,
    // and one centimetre of it shifts the lean-mass estimate by half a kilo, so there 1 cm is already worth a second look.
    const odd = prev ? [['waist_cm', 'waist', 1.51], ['lower_belly_cm', 'belly', 1.51], ['neck_cm', 'neck', 1]].filter(([k, p, lim]) => !(k in again) && vals[k] != null && prev[p] != null && Math.abs(vals[k] - prev[p]) >= lim) : [];
    if (odd.length) {
      const [k, pk] = odd[0]; const st = STEPS.find(x => x.key === k), neck = k === 'neck_cm';
      box.innerHTML = `<h2>רגע, בוא נוודא</h2>
        <p>${st.title}: <span class="num">${fmtNum(vals[k], 1)}</span> לעומת <span class="num">${fmtNum(prev[pk], 1)}</span> במדידה הקודמת. ${neck ? 'הצוואר כמעט לא משתנה, וסנטימטר אחד מזיז את אחוז השומן. המטר צריך לשבת ממש מתחת לגרוגרת, לא קרוב לכתפיים.' : 'שינוי של יותר מ-1.5 ס״מ בשבוע הוא לרוב הבדל במדידה.'}</p>
        <p class="muted small">מודדים שוב באותה נקודה. האפליקציה תשמור את הממוצע של שתי המדידות.</p>
        <div class="inline-in big"><input class="num-in num" inputmode="decimal" data-r aria-label="מדידה חוזרת"><span>ס״מ</span></div>
        <div class="btn-row"><button class="btn" data-ok>המשך עם המדידה החוזרת</button><button class="btn ghost" data-keep>המספר נכון</button></div>`;
      box.querySelector('[data-ok]').onclick = () => {
        const r = Number(box.querySelector('[data-r]').value.replace(',', '.'));
        if (!(r >= st.min && r <= st.max)) { toast('מספר לא תקין', true); return; }
        again[k] = Math.round(r * 10) / 10; review();
      };
      box.querySelector('[data-keep]').onclick = () => { again[k] = null; review(); };
      return;
    }
    const rep = Object.fromEntries(Object.entries(again).filter(([, v]) => v != null));
    save(Object.keys(rep).length ? rep : null);
  };

  let saving = false;
  const save = async (repeat) => {
    if (saving) return;
    saving = true;
    box.querySelectorAll('button').forEach(b => { b.disabled = true; });
    const fin = box.querySelector('[data-fin], [data-ok]'); if (fin) fin.textContent = 'שומר…';
    try {
      const d = iso();
      const before = journeyIndex();
      await addMeasurement({ measured_on: d, take: 1, ...vals, energy });
      if (repeat) await addMeasurement({ measured_on: d, take: 2, ...vals, ...repeat, energy });
      const after = journeyIndex();
      const now = weekly().slice(-1)[0];
      s.close();
      setTimeout(() => showObservation({ before, after, prev, now, weightNow: weightTrend(), weightWeekAgo: weightTrend(shiftDay(d, -7)), weekNo: weekly().length }), 260);
    } catch (e) {
      saving = false;
      box.querySelectorAll('button').forEach(b => { b.disabled = false; });
      if (fin) fin.textContent = 'נסה שוב';
      toast('המדידה לא נשמרה. נסה שוב', true);
    }
  };
  intro();
}

// Correct a past measurement: pick a date, change a number. The old value is kept in the note.
const FIELDS = [['waist_cm', 'מותניים', 50, 160], ['lower_belly_cm', 'בטן תחתונה', 50, 170], ['neck_cm', 'צוואר', 25, 60]];
function openFix() {
  const list = [...store.measurements].filter(m => FIELDS.some(([k]) => m[k] != null)).reverse().slice(0, 8);
  const s = sheet(`<h2>תיקון מדידה קודמת</h2><p class="muted small">אם מדדת בנקודה הלא נכונה, מתקנים כאן. כל החישובים מתעדכנים, והמספר הישן נשמר בהערה.</p>
    <div class="mfix">${list.map(m => `<div class="mfix-r" data-id="${esc(m.id)}"><b>${esc(fmtDay(m.measured_on, { day: 'numeric', month: 'long' }))}${m.take > 1 ? ' · מדידה חוזרת' : ''}</b>
      <div class="mfix-g">${FIELDS.map(([k, l]) => `<label><span>${l}</span><input class="num" inputmode="decimal" data-k="${k}" value="${m[k] ?? ''}" placeholder="—"></label>`).join('')}</div>
      <button class="btn hidden" data-sv>שמירת התיקון</button></div>`).join('')}</div>`);
  s.el.querySelectorAll('.mfix-r').forEach(row => {
    const m = list.find(x => x.id === row.dataset.id), sv = row.querySelector('[data-sv]');
    const read = () => { const p = {}, was = []; for (const [k, l, lo, hi] of FIELDS) {
      const raw = row.querySelector(`[data-k="${k}"]`).value.trim().replace(',', '.');
      const v = raw === '' ? null : Math.round(Number(raw) * 10) / 10;
      if (v === (m[k] ?? null)) continue;
      if (v != null && !(v >= lo && v <= hi)) return { bad: l };
      p[k] = v; was.push(`${l} ${m[k] ?? 'ריק'}`);
    } return { p, was }; };
    row.addEventListener('input', () => { const r = read(); sv.classList.toggle('hidden', !r.bad && !Object.keys(r.p).length); });
    sv.onclick = async () => {
      const r = read(); if (r.bad) { toast(`${r.bad}: מספר לא תקין לס״מ`, true); return; }
      sv.disabled = true;
      try { await fixMeasurement(m.id, { ...r.p, note: [m.note, `תוקן ב-${iso()}, לפני כן: ${r.was.join(', ')}`].filter(Boolean).join(' · ') }); s.close(); toast('המדידה תוקנה והחישוב התעדכן'); }
      catch { sv.disabled = false; toast('לא נשמר. בדוק רשת', true); }
    };
  });
}
