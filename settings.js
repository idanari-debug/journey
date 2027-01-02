// Journey — settings: goals, targets, plate, weigh days, sign out.
import { store, saveSettings } from './data.js';
import { goals, targets } from './engine.js';
import { esc, fmtNum, toast } from './ui.js';
import { signOut } from './auth.js';
import { STATION_URL } from './meals.js';
import { pushState, enablePush, disablePush } from './push.js';
import { bindBackup } from './backup.js';
import { warSettings, bindWarSettings } from './war.js';

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export function renderSettings(view, { go }) {
  const G = goals(), T = targets(), st = store.settings || {};
  view.innerHTML = `
    <button class="back-btn" data-back><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>היום</button>
    <h1 class="screen-title">הגדרות</h1>
    ${warSettings()}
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
    <section class="card" data-push-card>
      <div class="card-h"><h2>התראות</h2><span class="muted small" data-push-st></span></div>
      <ul class="push-list muted small"><li>שקילה, בבוקר, רק כשבלי היום לא תגיע ל־4 שקילות השבוע</li><li>המדידה השבועית, ביום ראשון בבוקר</li><li>לפני ארוחת הערב, ב-19:00: כמה נשאר והצעה</li><li>סגירת היום, ב-21:30, רק אם לא סגרת</li></ul>
      <div data-push-act></div>
    </section>
    <section class="card">
      <div class="card-h"><h2>שקילות</h2><span class="muted small"><span class="num">4</span> בשבוע</span></div>
      <p class="muted small">בלי ימים קבועים: נשקלים בכל בוקר שנוח, לפני אוכל ואחרי שירותים, מכרטיס השקילה במסך היום. תזכורת מגיעה רק בבוקר שבלעדיו לא תגיע ל־4 השבוע.</p>
    </section>
    <section class="card">
      <div class="card-h"><h2>קנה מידה לצילום</h2></div>
      <div class="inline-in"><span>קוטר הצלחת הרגילה</span><input class="num-in num" inputmode="decimal" data-plate value="${esc(st.plate_cm ?? 26)}"><span>ס״מ</span></div>
      <p class="muted small">מודדים פעם אחת את הצלחת שאוכלים ממנה. התחנה משתמשת בזה כדי להעריך כמויות.</p>
      <a class="btn ghost" href="${STATION_URL}" target="_blank" rel="noopener">פתיחת תחנת הארוחות</a>
    </section>
    <section class="card">
      <div class="card-h"><h2>גיבוי</h2></div>
      <p class="muted small">קובץ אחד עם כל הארוחות, האימונים, המדידות, הימים וההערות. הגלויות לא נכנסות אליו, הן נשארות מוצפנות בענן. הקובץ עצמו לא מוצפן, אז כדאי לשמור אותו במקום פרטי.</p>
      <button class="btn ghost" data-bk>שמירת גיבוי</button>
      <button class="link" data-rs>שחזור מקובץ</button><input type="file" accept=".json,application/json" data-rf hidden>
    </section>
    <section class="card">
      <div class="card-h"><h2>חשבון</h2></div>
      <p class="muted small">כניסה עם אימות דו-שלבי. הנתונים מוגנים בענן, והתמונות מוצפנות בטלפון.</p>
      <button class="btn ghost" data-out>יציאה מהחשבון</button>
    </section>`;
  view.querySelector('[data-back]').onclick = () => go('today');
  bindBackup(view);
  bindWarSettings(view, { rerender: () => renderSettings(view, { go }), go });
  paintPush(view);
  view.querySelector('[data-out]').onclick = signOut;
  view.querySelector('[data-plate]').onchange = async (e) => {
    const v = Number(e.target.value.replace(',', '.'));
    if (!(v >= 10 && v <= 40)) { toast('קוטר לא תקין', true); return; }
    try { await saveSettings({ plate_cm: v }); toast('נשמר'); } catch { toast('לא נשמר', true); }
  };
}

async function paintPush(view) {
  const st = await pushState();
  const lbl = view.querySelector('[data-push-st]'), act = view.querySelector('[data-push-act]');
  if (!lbl) return;
  const T = { on: 'פעילות', off: 'כבויות', denied: 'חסומות', install: 'דרך האפליקציה בלבד', unsupported: 'לא נתמך' };
  lbl.textContent = T[st];
  if (st === 'off') act.innerHTML = '<button class="btn" data-push-on>הפעלת התראות</button>';
  else if (st === 'on') act.innerHTML = '<button class="btn ghost" data-push-off>כיבוי התראות</button>';
  else if (st === 'denied') act.innerHTML = '<p class="muted small">ההתראות נחסמו בטלפון. כדי לפתוח: הגדרות הטלפון ← התראות ← Journey ← לאפשר.</p>';
  else if (st === 'install') act.innerHTML = '<p class="muted small">באייפון התראות עובדות רק מהאפליקציה שעל מסך הבית. פתח את ג׳רני מהאייקון, וחזור לכאן.</p>';
  else act.innerHTML = '<p class="muted small">המכשיר הזה לא תומך בהתראות.</p>';
  act.querySelector('[data-push-on]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const r = await enablePush();
      toast(r.ok ? 'ההתראות הופעלו. התראת בדיקה בדרך' : 'לא אישרת התראות', !r.ok);
    } catch { toast('לא הצלחתי להפעיל. נסה שוב', true); }
    paintPush(view);
  });
  act.querySelector('[data-push-off]')?.addEventListener('click', async () => { try { await disablePush(); toast('ההתראות כובו'); } catch {} paintPush(view); });
}
