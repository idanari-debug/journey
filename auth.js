// Journey — secure sign-in: email + password, then mandatory two-step code (TOTP).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

// Public project address and publishable key: designed to be visible; all access is limited by row-level rules.
const SUPABASE_URL = 'https://mvaitxsrghipvujrxjco.supabase.co';
const SUPABASE_KEY = 'sb_publishable_FUWL9uAwxcIWdakztXnDaw_nAuURsRL';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const ERR = {
  'Invalid login credentials': 'המייל או הסיסמה לא נכונים.',
  'Email not confirmed': 'צריך קודם לאשר את המייל מהקישור שנשלח אליך.',
  'Signups not allowed for this instance': 'ההרשמה סגורה. רק החשבון הקיים יכול להיכנס.',
  'User already registered': 'כבר קיים חשבון עם המייל הזה. אפשר להיכנס.',
  'Invalid TOTP code entered': 'הקוד לא נכון או שפג תוקפו. נסה את הקוד הנוכחי.'
};
const say = (e) => ERR[e?.message] || (e?.message?.includes('Password') ? 'הסיסמה צריכה להיות לפחות 8 תווים.' : 'משהו נכשל. נסה שוב.');

// Decide which step the person is at. Resolves when fully signed in (two steps done).
export async function ensureSignedIn(root) {
  for (;;) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { await screenLogin(root); continue; }
    const { data: aal, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) { await sb.auth.signOut(); continue; }
    if (aal.currentLevel === 'aal2') return session;
    const { data: f } = await sb.auth.mfa.listFactors();
    const verified = (f?.totp || []).find(x => x.status === 'verified');
    if (verified) await screenCode(root, verified.id);
    else await screenEnroll(root);
  }
}

export async function signOut() { await sb.auth.signOut(); location.reload(); }

function frame(root, inner) {
  root.innerHTML = '';
  const node = el(`<section class="auth enter">
    <img src="icons/icon.svg" alt="" width="64" height="64" class="auth-logo">
    <div class="wordmark">JOURNEY</div>
    ${inner}
  </section>`);
  root.append(node);
  return node;
}

function screenLogin(root) {
  return new Promise(resolve => {
    let mode = 'in';
    const n = frame(root, `
      <form class="auth-form" novalidate>
        <h1 class="auth-title">כניסה</h1>
        <label class="fld"><span>מייל</span><input name="email" type="email" autocomplete="username" inputmode="email" dir="ltr" required></label>
        <label class="fld"><span>סיסמה</span><input name="password" type="password" autocomplete="current-password" dir="ltr" required minlength="8"></label>
        <div class="auth-err" role="alert"></div>
        <button class="btn" type="submit">כניסה</button>
        <button class="link" type="button" data-switch>פעם ראשונה? יצירת החשבון</button>
      </form>`);
    const form = n.querySelector('form'), errBox = n.querySelector('.auth-err');
    const title = n.querySelector('.auth-title'), submit = n.querySelector('.btn'), sw = n.querySelector('[data-switch]');
    const pw = form.password;
    sw.addEventListener('click', () => {
      mode = mode === 'in' ? 'up' : 'in';
      title.textContent = mode === 'in' ? 'כניסה' : 'יצירת חשבון';
      submit.textContent = mode === 'in' ? 'כניסה' : 'יצירת חשבון';
      sw.textContent = mode === 'in' ? 'פעם ראשונה? יצירת החשבון' : 'כבר יש חשבון? כניסה';
      pw.autocomplete = mode === 'in' ? 'current-password' : 'new-password';
      errBox.textContent = '';
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); errBox.textContent = '';
      const email = form.email.value.trim(), password = pw.value;
      if (!email || password.length < 8) { errBox.textContent = 'צריך מייל וסיסמה של לפחות 8 תווים.'; return; }
      submit.disabled = true;
      try {
        if (mode === 'in') {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
          resolve();
        } else {
          const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (data.session) { resolve(); return; }
          form.innerHTML = `<h1 class="auth-title">בדוק את המייל</h1>
            <p class="auth-note">שלחתי קישור אישור לכתובת <span class="num"></span>. לוחצים עליו מהטלפון, והוא יחזיר אותך לכאן להמשך ההגדרה.</p>`;
          form.querySelector('.num').textContent = email;
        }
      } catch (err) { errBox.textContent = say(err); }
      finally { submit.disabled = false; }
    });
  });
}

function screenEnroll(root) {
  return new Promise(async resolve => {
    const n = frame(root, `<div class="auth-form"><h1 class="auth-title">אימות דו-שלבי</h1><p class="auth-note">מכינים…</p></div>`);
    // Clear half-finished enrollments so a fresh one can start.
    const { data: f } = await sb.auth.mfa.listFactors();
    for (const x of (f?.all || []).filter(x => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Journey ' + new Date().toISOString().slice(0, 10) });
    if (error) { n.querySelector('.auth-note').textContent = say(error); return; }
    const box = n.querySelector('.auth-form');
    box.innerHTML = `
      <h1 class="auth-title">אימות דו-שלבי</h1>
      <p class="auth-note">שלב חובה, פעם אחת. כל כניסה חדשה תדרוש גם קוד מתחלף בן 6 ספרות.</p>
      <ol class="auth-steps">
        <li>לוחצים על הכפתור. האייפון יפתח את אפליקציית הסיסמאות ויציע להוסיף קוד אימות.</li>
        <li>מקלידים כאן את 6 הספרות שמופיעות שם.</li>
      </ol>
      <a class="btn ghost" data-uri>הוספת הקוד לאייפון</a>
      <details class="auth-more"><summary>מהמחשב, או באפליקציית קודים אחרת</summary>
        <img alt="קוד לסריקה" class="qr" data-qr>
        <div class="auth-note">או מקלידים ידנית את המפתח:</div>
        <div class="secret num" data-secret></div>
      </details>
      <label class="fld"><span>קוד בן 6 ספרות</span><input inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" class="code"></label>
      <div class="auth-err" role="alert"></div>
      <button class="btn" data-go>אישור</button>`;
    box.querySelector('[data-uri]').href = data.totp.uri;
    box.querySelector('[data-qr]').src = data.totp.qr_code;
    box.querySelector('[data-secret]').textContent = data.totp.secret;
    wireCode(box, data.id, resolve);
  });
}

function screenCode(root, factorId) {
  return new Promise(resolve => {
    const n = frame(root, `<div class="auth-form">
      <h1 class="auth-title">קוד אימות</h1>
      <p class="auth-note">פותחים את קוד האימות של ג'רני באייפון ומקלידים את 6 הספרות.</p>
      <label class="fld"><span>קוד בן 6 ספרות</span><input inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" class="code"></label>
      <div class="auth-err" role="alert"></div>
      <button class="btn" data-go>אישור</button>
      <button class="link" data-out>יציאה מהחשבון</button></div>`);
    n.querySelector('[data-out]').addEventListener('click', signOut);
    wireCode(n.querySelector('.auth-form'), factorId, resolve);
  });
}

function wireCode(box, factorId, done) {
  const input = box.querySelector('.code'), btn = box.querySelector('[data-go]'), errBox = box.querySelector('.auth-err');
  const go = async () => {
    const code = input.value.replace(/\D/g, '');
    if (code.length !== 6) { errBox.textContent = 'צריך 6 ספרות.'; return; }
    btn.disabled = true; errBox.textContent = '';
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    btn.disabled = false;
    if (error) { errBox.textContent = say(error); input.select(); return; }
    done();
  };
  btn.addEventListener('click', go);
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) go(); });
  input.focus();
}
