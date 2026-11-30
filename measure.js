// Journey — weekly measurement, guided step by step, with a repeat request when a number looks off.
import { addMeasurement } from './data.js';
import { weekly } from './engine.js';
import { esc, iso, fmtNum, sheet, toast } from './ui.js';

const torso = (y, label, neck) => `<svg viewBox="0 0 200 220" class="torso" aria-hidden="true">
  <path d="M80 18 Q100 4 120 18 L122 44 Q160 50 170 70 L160 120 Q150 150 146 210 L54 210 Q50 150 40 120 L30 70 Q40 50 78 44 Z" class="t-body"/>
  <circle cx="100" cy="128" r="2.5" class="t-navel"/>
  ${neck ? `<ellipse cx="100" cy="${y}" rx="22" ry="6" class="t-line"/>` : `<ellipse cx="100" cy="${y}" rx="${y > 140 ? 52 : 50}" ry="10" class="t-line"/>`}
  <text x="100" y="${y - 14}" text-anchor="middle" class="t-lbl">${label}</text></svg>`;

const STEPS = [
  { key: 'waist_cm', title: 'מותניים', svg: torso(128, 'בגובה הטבור'), min: 50, max: 160,
    how: ['עומדים זקוף, בטן רפויה. לא שואבים ולא מנפחים.', 'המטר בגובה הטבור, ישר ומקביל לרצפה מכל הצדדים.', 'צמוד לעור בלי ללחוץ. קוראים בסוף נשיפה רגילה.'] },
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
  const next = () => { i++; if (i < STEPS.length) step(); else energyStep(); };

  const energyStep = () => {
    box.innerHTML = `<div class="m-progress">${STEPS.map(() => '<i class="done"></i>').join('')}<i class="on"></i></div>
      <h2>איך האנרגיה השבוע?</h2><p class="muted small">באימונים ובמשך היום. זה אחד משומרי הבריאות של התהליך.</p>
      <div class="seg energy">${[1, 2, 3, 4, 5].map(v => `<button data-e="${v}" class="num">${v}</button>`).join('')}</div>
      <div class="energy-lbl muted small"><span>מרוקן</span><span>מצוין</span></div>`;
    box.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { energy = Number(b.dataset.e); review(); });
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

  const save = async (repeat) => {
    try {
      const d = iso();
      await addMeasurement({ measured_on: d, take: 1, ...vals, energy });
      if (repeat) await addMeasurement({ measured_on: d, take: 2, ...vals, ...repeat, energy });
      const w = weekly().slice(-1)[0];
      box.innerHTML = `<div class="done-mark"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg></div>
        <h2 class="center">נמדד</h2>
        <div class="macro4 three"><div><b class="num">${fmtNum(w.waist, 1)}</b><small>מותניים</small></div><div><b class="num">${fmtNum(w.belly, 1)}</b><small>בטן תחתונה</small></div><div><b class="num">${w.neck ? fmtNum(w.neck, 1) : '—'}</b><small>צוואר</small></div></div>
        <p class="muted small center">מדד המסע עודכן. המיקום במסלול זז רק ממדידות כאלה.</p><button class="btn" data-close>סגירה</button>`;
      box.querySelector('[data-close]').onclick = s.close;
    } catch (e) { toast('לא נשמר, בדוק רשת', true); }
  };
  intro();
}
