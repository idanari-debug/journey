// Journey — settings: goals, targets, plate, weigh days, sign out.
import { store, saveSettings } from './data.js';
import { goals, targets } from './engine.js';
import { esc, fmtNum, toast } from './ui.js';
import { signOut } from './auth.js';
import { STATION_URL } from './meals.js';

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export function renderSettings(view, { go }) {
  const G = goals(), T = targets(), st = store.settings || {};
  view.innerHTML = `
    <button class="back-btn" data-back><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>היום</button>
    <h1 class="screen-title">הגדרות</h1>
    <section class="card">
      <div class="card-h"><h2>היעדים</h2></div>
      <div class="kv"><span>מותניים</span><span><span class="num">${fmtNum(G.start.waist, 1)}</span> ← <span class="num">${fmtNum(G.goal.waist, 1)}</span></span></div>
      <div class="kv"><span>בטן תחתונה</span><span><span class="num">${fmtNum(G.start.belly, 1)}</span> ← <span class="num">${fmtNum(G.goal.belly, 1)}</span></span></div>
      <div class="kv"><span>משקל</span><span><span class="num">${fmtNum(G.start.weight, 1)}</span> ← <span class="num">${G.goal.weight_lo}–${G.goal.weight_hi}</span></span></div>
      <p class="muted small">היעדים נקבעו מהמדידות שלך. שינוי שלהם עובר דרך המאמן, כדי שהמדד יישאר עקבי.</p>
    </section>
    <section class="card">
      <div class="card-h"><h2>יעדים יומיים</h2><span class="muted small">המאמן מעדכן כל שבוע</span></div>
      <div class="kv"><span>קלוריות</span><span class="num">${T.kcal_lo}–${T.kcal_hi}</span></div>
      <div class="kv"><span>חלבון</span><span><span class="num">${T.protein_lo}–${T.protein_hi}</span> ג׳</span></div>
      <div class="kv"><span>צעדים</span><span class="num">${fmtNum(T.steps)}</span></div>
      <div class="kv"><span>שינה</span><span><span class="num">${T.sleep_h}</span> שעות</span></div>
    </section>
    <section class="card">
      <div class="card-h"><h2>ימי שקילה</h2></div>
      <div class="seg days" data-days>${DAYS.map((d, i) => `<button data-d="${i}" class="${G.weighDays.includes(i) ? 'on' : ''}">${d}</button>`).join('')}</div>
      <p class="muted small">כרטיס השקילה יופיע רק בבקרים האלה. מומלץ 2 עד 3 בשבוע.</p>
    </section>
    <section class="card">
      <div class="card-h"><h2>קנה מידה לצילום</h2></div>
      <div class="inline-in"><span>קוטר הצלחת הרגילה</span><input class="num-in num" inputmode="decimal" data-plate value="${esc(st.plate_cm ?? 26)}"><span>ס״מ</span></div>
      <p class="muted small">מודדים פעם אחת את הצלחת שאוכלים ממנה. התחנה משתמשת בזה כדי להעריך כמויות.</p>
      <a class="btn ghost" href="${STATION_URL}" target="_blank" rel="noopener">פתיחת תחנת הארוחות</a>
    </section>
    <section class="card">
      <div class="card-h"><h2>חשבון</h2></div>
      <p class="muted small">כניסה עם אימות דו-שלבי. הנתונים מוגנים בענן, והתמונות מוצפנות בטלפון.</p>
      <button class="btn ghost" data-out>יציאה מהחשבון</button>
    </section>`;
  view.querySelector('[data-back]').onclick = () => go('today');
  view.querySelector('[data-out]').onclick = signOut;
  view.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => {
    b.classList.toggle('on');
    const days = [...view.querySelectorAll('[data-d].on')].map(x => Number(x.dataset.d));
    try { await saveSettings({ goals: { ...(store.settings.goals || {}), weigh_days: days } }); toast('נשמר'); } catch { toast('לא נשמר', true); }
  });
  view.querySelector('[data-plate]').onchange = async (e) => {
    const v = Number(e.target.value.replace(',', '.'));
    if (!(v >= 10 && v <= 40)) { toast('קוטר לא תקין', true); return; }
    try { await saveSettings({ plate_cm: v }); toast('נשמר'); } catch { toast('לא נשמר', true); }
  };
}
