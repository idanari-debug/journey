// Journey — weekly measurement, guided step by step, with a repeat request when a number looks off.
import { addMeasurement } from './data.js';
import { weekly, journeyIndex, weightTrend } from './engine.js';
import { esc, iso, shiftDay, fmtNum, sheet, toast } from './ui.js';
import { showObservation } from './observe.js';

const torso = (y, label, neck) => `<svg viewBox="0 0 200 220" class="torso" aria-hidden="true">
  <path d="M80 18 Q100 4 120 18 L122 44 Q160 50 170 70 L160 120 Q150 150 146 210 L54 210 Q50 150 40 120 L30 70 Q40 50 78 44 Z" class="t-body"/>
  <circle cx="100" cy="128" r="2.5" class="t-navel"/>
  ${neck ? `<ellipse cx="100" cy="${y}" rx="22" ry="6" class="t-line"/>` : `<ellipse cx="100" cy="${y}" rx="${y > 140 ? 52 : 50}" ry="10" class="t-line"/>`}
  <text x="100" y="${y - 14}" text-anchor="middle" class="t-lbl">${label}</text></svg>`;

const STEPS = [
  { key: 'waist_cm', title: 'מותניים', svg: torso(106, 'הנקודה הצרה ביותר'), min: 50, max: 160,
    how: ['עומדים זקוף, בטן רפויה. לא שואבים ולא מנפחים.', 'המטר בנקודה הצרה ביותר של הגו: מעל הטבור, בין הצלעות התחתונות לעצם האגן.', 'ישר ומקביל לרצפה, צמוד לעור בלי ללחוץ. קוראים בסוף נשיפה רגילה.', 'זו הנקודה שממנה נמדדו כל המדידות הקודמות. לא בגובה הטבור.'] },
  { key: 'lower_belly_cm', title: 'בטן תחתונה', svg: torso(158, 'הנקודה הרחבה מתחת לטבור'), min: 50, max: 170,
    how: ['מורידים את המטר מתחת לטבור, עד הנקודה הרחבה ביותר של הבטן התחתונה (בערך 5 עד 8 ס״מ מתחת).', 'אותה נקודה כל שבוע. טריק: לזכור כמה אצבעות מתחת לטבור.', 'ישר ומקביל לרצפה, בסוף נשיפה רגילה.'] },
  { key: 'neck_cm', title: 'צוואר', svg: torso(40, 'מתחת לגרוגרת', true), min: 25, max: 60, optional: true,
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
      <button class="btn" data-n>מתחילים</button>`;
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

  const review = () => {
    // A jump of more than 1.5 cm in a week is more likely a measuring difference than a real change.
    const odd = prev && [['waist_cm', 'waist'], ['lower_belly_cm', 'belly']].filter(([k, p]) => vals[k] != null && prev[p] != null && Math.abs(vals[k] - prev[p]) > 1.5);
    if (odd && odd.length) {
      const [k] = odd[0]; const st = STEPS.find(x => x.key === k);
      box.innerHTML = `<h2>רגע, בוא נוודא</h2>
        <p>${st.title}: <span class="num">${fmtNum(vals[k], 1)}</span> לעומת <span class="num">${fmtNum(prev[k === 'waist_cm' ? 'waist' : 'belly'], 1)}</span> בשבוע שעבר. שינוי של יותר מ-1.5 ס״מ בשבוע הוא לרוב הבדל במדידה.</p>
        <p class="muted small">מודדים שוב באותה נקודה. האפליקציה תשמור את הממוצע של שתי המדידות.</p>
        <div class="inline-in big"><input class="num-in num" inputmode="decimal" data-r aria-label="מדידה חוזרת"><span>ס״מ</span></div>
        <div class="btn-row"><button class="btn" data-ok>שמירה עם המדידה החוזרת</button><button class="btn ghost" data-keep>המספר נכון</button></div>`;
      box.querySelector('[data-ok]').onclick = () => {
        const r = Number(box.querySelector('[data-r]').value.replace(',', '.'));
        if (!(r >= st.min && r <= st.max)) { toast('מספר לא תקין', true); return; }
        save({ [k]: Math.round(r * 10) / 10 });
      };
      box.querySelector('[data-keep]').onclick = () => save(null);
      return;
    }
    save(null);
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
