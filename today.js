// Journey — "היום": fast daily entry, every change saved to the cloud at once.
import { sb } from './auth.js';

const FIELDS = [
  { key: 'steps', label: 'צעדים' },
  { key: 'sleep_h', label: 'שינה' },
  { key: 'protein_meals', label: 'חלבון' },
  { key: 'bread_slices', label: 'לחם' },
  { key: 'trained', label: 'אימון' },
  { key: 'creatine', label: 'קריאטין' }
];
const RING_LEN = 2 * Math.PI * 52;

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const todayIso = () => iso(new Date());
const shift = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const dayName = (s) => {
  if (s === todayIso()) return 'היום';
  if (s === shift(todayIso(), -1)) return 'אתמול';
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }).format(new Date(s + 'T12:00:00'));
};

let state = { day: todayIso(), row: blank(), userId: null };
let saveTimer = null, root = null;

function blank() {
  return { steps: null, sleep_h: null, protein_meals: null, bread_slices: null, trained: null, creatine: null, weight_kg: null, rest_day: false };
}

export async function renderToday(container, userId) {
  root = container; state.userId = userId;
  root.insertAdjacentHTML('beforeend', `
    <div class="day-nav">
      <button class="icon-btn" data-prev aria-label="יום קודם"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
      <div class="day-label" data-label></div>
      <button class="icon-btn" data-next aria-label="יום הבא"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
    </div>
    <section class="card ring-card">
      <svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" class="ring-track"/>
        <circle cx="60" cy="60" r="52" class="ring-fill" data-ring stroke-dasharray="${RING_LEN}" stroke-dashoffset="${RING_LEN}"/>
      </svg>
      <div class="ring-center"><div class="ring-num num" data-count>0/6</div><div class="ring-cap">סגירת יום</div></div>
      <div class="ring-missing" data-missing></div>
      <div class="save-state" data-save aria-live="polite"></div>
    </section>

    <section class="card entry">
      <div class="row">
        <div class="row-label"><b>צעדים</b><small>יתמלא אוטומטית כשנחבר את קיצור הדרך</small></div>
        <input class="num-in num" data-k="steps" inputmode="numeric" placeholder="—" aria-label="צעדים">
      </div>
      <div class="row">
        <div class="row-label"><b>שינה</b><small>שעות, למשל 7.5</small></div>
        <input class="num-in num" data-k="sleep_h" inputmode="decimal" placeholder="—" aria-label="שעות שינה">
      </div>
      <div class="row col">
        <div class="row-label"><b>חלבון</b><small>בכמה ארוחות היה מקור חלבון משמעותי</small></div>
        <div class="seg" data-k="protein_meals">${[0,1,2,3].map(v => `<button data-v="${v}" class="num">${v}</button>`).join('')}</div>
      </div>
      <div class="row">
        <div class="row-label"><b>לחם</b><small>פרוסות, כולל חלה ופיתה</small></div>
        <div class="stepper"><button data-dec aria-label="פחות">−</button><span class="num" data-bread>—</span><button data-inc aria-label="יותר">+</button></div>
      </div>
      <div class="row">
        <div class="row-label"><b>אימון</b></div>
        <div class="seg yn" data-k="trained"><button data-v="true">כן</button><button data-v="false">לא</button></div>
      </div>
      <div class="row">
        <div class="row-label"><b>קריאטין</b><small>5 גרם</small></div>
        <div class="seg yn" data-k="creatine"><button data-v="true">כן</button><button data-v="false">לא</button></div>
      </div>
      <div class="row">
        <div class="row-label"><b>יום חניה</b><small>מנוחה מתוכננת, נספר כחלק מהתוכנית</small></div>
        <button class="toggle" data-rest role="switch" aria-checked="false"><i></i></button>
      </div>
    </section>

    <section class="card entry">
      <div class="row">
        <div class="row-label"><b>משקל</b><small>רק בבקרים שבהם שוקלים, 2 עד 3 בשבוע</small></div>
        <input class="num-in num" data-k="weight_kg" inputmode="decimal" placeholder="—" aria-label="משקל בקילו">
      </div>
      <details class="howto">
        <summary>איך לשקול נכון</summary>
        <ol>
          <li>בבוקר, אחרי שירותים, לפני אוכל ושתייה.</li>
          <li>בלי בגדים, או תמיד עם אותם בגדים.</li>
          <li>אותו משקל, באותו מקום על רצפה קשה וישרה.</li>
          <li>מספר אחד ביום לא אומר כלום. האפליקציה מסתכלת על מגמה של שבוע.</li>
        </ol>
      </details>
    </section>`);

  root.querySelector('[data-prev]').addEventListener('click', () => go(shift(state.day, -1)));
  root.querySelector('[data-next]').addEventListener('click', () => { if (state.day < todayIso()) go(shift(state.day, 1)); });

  root.querySelectorAll('.num-in').forEach(inp => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.k, raw = inp.value.replace(',', '.').trim();
      if (raw === '') { set(k, null); return; }
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      if (k === 'steps') set(k, Math.max(0, Math.min(100000, Math.round(n))));
      else if (k === 'sleep_h') { if (n >= 0 && n <= 24) set(k, Math.round(n * 10) / 10); }
      else if (k === 'weight_kg') { if (n >= 30 && n <= 250) set(k, Math.round(n * 100) / 100); }
    });
  });
  root.querySelectorAll('.seg').forEach(seg => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = seg.dataset.k; let v = b.dataset.v;
      v = v === 'true' ? true : v === 'false' ? false : Number(v);
      set(k, state.row[k] === v ? null : v); paint();
    });
  });
  root.querySelector('[data-dec]').addEventListener('click', () => { const v = state.row.bread_slices; set('bread_slices', v == null ? 0 : Math.max(0, v - 1)); paint(); });
  root.querySelector('[data-inc]').addEventListener('click', () => { const v = state.row.bread_slices; set('bread_slices', Math.min(20, (v ?? 0) + 1)); paint(); });
  root.querySelector('[data-rest]').addEventListener('click', () => { set('rest_day', !state.row.rest_day); paint(); });

  await go(state.day);
}

async function go(day) {
  await flush();
  state.day = day; state.row = blank();
  root.querySelector('[data-label]').textContent = dayName(day);
  root.querySelector('[data-next]').disabled = day >= todayIso();
  saveState('');
  const { data, error } = await sb.from('daily_logs').select('*').eq('day', day).maybeSingle();
  if (error) { saveState('שגיאה בטעינה', true); return; }
  if (data) Object.keys(state.row).forEach(k => { if (k in data) state.row[k] = data[k] === null ? null : (['sleep_h', 'weight_kg'].includes(k) ? Number(data[k]) : data[k]); });
  root.querySelectorAll('.num-in').forEach(inp => { const v = state.row[inp.dataset.k]; inp.value = v == null ? '' : String(v); });
  paint(true);
}

function set(k, v) {
  state.row[k] = v;
  paintRing();
  saveState('שומר…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 600);
}

async function flush() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; await save(); } }

async function save() {
  saveTimer = null;
  const payload = { user_id: state.userId, day: state.day, ...state.row };
  const { error } = await sb.from('daily_logs').upsert(payload, { onConflict: 'user_id,day' });
  if (error) saveState('לא נשמר. בדוק רשת, ננסה שוב בשינוי הבא', true);
  else saveState('נשמר ✓');
}

function saveState(text, bad) {
  const el = root?.querySelector('[data-save]'); if (!el) return;
  el.textContent = text; el.classList.toggle('bad', !!bad);
}

function done(k) {
  if (k === 'trained' && state.row.rest_day) return true;
  return state.row[k] !== null && state.row[k] !== undefined;
}

function paintRing(instant) {
  const n = FIELDS.filter(f => done(f.key)).length;
  const ring = root.querySelector('[data-ring]');
  if (instant) { ring.style.transition = 'none'; requestAnimationFrame(() => { ring.style.transition = ''; }); }
  ring.style.strokeDashoffset = RING_LEN * (1 - n / FIELDS.length);
  root.querySelector('.ring-card').classList.toggle('closed', n === FIELDS.length);
  root.querySelector('[data-count]').textContent = `${n}/${FIELDS.length}`;
  const miss = FIELDS.filter(f => !done(f.key)).map(f => f.label);
  root.querySelector('[data-missing]').textContent = miss.length ? 'חסר: ' + miss.join(' · ') : 'היום סגור. כל הכבוד.';
}

function paint(instant) {
  root.querySelectorAll('.seg').forEach(seg => {
    const v = state.row[seg.dataset.k];
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(v) === b.dataset.v));
  });
  root.querySelector('[data-bread]').textContent = state.row.bread_slices ?? '—';
  const t = root.querySelector('[data-rest]');
  t.classList.toggle('on', !!state.row.rest_day); t.setAttribute('aria-checked', String(!!state.row.rest_day));
  paintRing(instant);
}
