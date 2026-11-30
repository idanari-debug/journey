// Journey — "גלויות": progress photos, encrypted on the phone before upload. Nobody else can see them, not even the coach.
import { store, sb, addPhotoRow, saveSettings } from './data.js';
import { esc, iso, fmtDay, sheet, toast, daysBetween } from './ui.js';

const ANG = { front: 'מלפנים', side: 'מהצד', back: 'מאחור' };
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let KEY = null;
const urlCache = new Map();

// Key kept in IndexedDB as a non-extractable CryptoKey: usable on this phone, never readable as text.
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('journey', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idbGet(k) { const db = await idb(); return new Promise(res => { const t = db.transaction('k').objectStore('k').get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); }); }
async function idbSet(k, v) { const db = await idb(); return new Promise(res => { const t = db.transaction('k', 'readwrite').objectStore('k').put(v, k); t.onsuccess = () => res(); t.onerror = () => res(); }); }

async function derive(pass, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 310000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const photoCfg = () => store.settings?.goals?.photo || null;

async function ensureKey() {
  if (KEY) return KEY;
  const k = await idbGet('photo'); if (k) { KEY = k; return KEY; }
  return null;
}

async function setupOrUnlock() {
  const cfg = photoCfg();
  return new Promise((resolve) => {
    const s = sheet(cfg ? `<h2>פתיחת הגלויות</h2><p class="muted small">מקלידים את סיסמת הגלויות. היא נשמרת במכשיר הזה, אז צריך אותה רק פעם אחת בכל מכשיר.</p>
        <input type="password" class="ta" data-p autocomplete="current-password"><button class="btn" data-ok>פתיחה</button>`
      : `<h2>סיסמת גלויות</h2><p class="muted small">התמונות מוצפנות בטלפון לפני שהן עולות לענן, עם סיסמה שרק אתה יודע. גם מי שייכנס לענן, וגם המאמן, יראה רק קוד מוצפן.</p>
        <div class="alert">אם הסיסמה תישכח, אי אפשר לשחזר את התמונות. כדאי לשמור אותה באפליקציית הסיסמאות.</div>
        <input type="password" class="ta" data-p autocomplete="new-password" placeholder="לפחות 8 תווים"><input type="password" class="ta" data-p2 autocomplete="new-password" placeholder="שוב, לאימות">
        <button class="btn" data-ok>יצירה</button>`, { onClose: () => resolve(KEY) });
    s.el.querySelector('[data-ok]').onclick = async () => {
      const p = s.el.querySelector('[data-p]').value;
      try {
        if (cfg) {
          const key = await derive(p, unb64(cfg.salt));
          const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(cfg.iv) }, key, unb64(cfg.check));
          if (dec.decode(plain) !== 'journey') throw 0;
          KEY = key;
        } else {
          if (p.length < 8 || p !== s.el.querySelector('[data-p2]').value) { toast('סיסמה קצרה מדי, או לא זהה בשתי השורות', true); return; }
          const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
          const key = await derive(p, salt);
          const check = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode('journey'));
          await saveSettings({ goals: { ...(store.settings.goals || {}), photo: { salt: b64(salt), iv: b64(iv), check: b64(check) } } });
          KEY = key;
        }
        await idbSet('photo', KEY); s.close();
      } catch { toast('הסיסמה לא נכונה', true); }
    };
  });
}

async function shrink(file) {
  const img = await createImageBitmap(file);
  const m = 1600, sc = Math.min(1, m / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
}

async function photoUrl(row) {
  if (urlCache.has(row.id)) return urlCache.get(row.id);
  const key = await ensureKey(); if (!key) return null;
  const { data, error } = await sb.storage.from('progress').download(row.storage_path);
  if (error) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv) }, key, await data.arrayBuffer());
    const url = URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' }));
    urlCache.set(row.id, url); return url;
  } catch { return null; }
}

export async function renderCards(view, { rerender }) {
  const sets = new Map();
  for (const p of store.photos) { const s = sets.get(p.taken_on) || {}; s[p.angle] = p; sets.set(p.taken_on, s); }
  const dates = [...sets.keys()].sort().reverse();
  const last = dates[0];
  const due = !last || daysBetween(last, iso()) >= 14;
  const unlocked = !!(await ensureKey());

  view.innerHTML = `
    <h1 class="screen-title">גלויות</h1>
    <p class="screen-sub">תמונות התקדמות כל שבועיים עד חודש. מוצפנות בטלפון, רק אתה רואה.</p>
    <section class="card ${due ? 'moment lead' : ''}">
      <div class="card-h"><h2>${due ? 'הגיע הזמן לגלויה' : 'הגלויה הבאה'}</h2></div>
      <p class="muted small">${due ? 'שלוש זוויות: מלפנים, מהצד ומאחור.' : `בעוד <span class="num">${14 - daysBetween(last, iso())}</span> ימים.`}</p>
      <button class="btn ${due ? '' : 'ghost'}" data-new>צילום גלויה</button>
    </section>
    ${dates.length >= 2 && unlocked ? `<section class="card"><div class="card-h"><h2>לפני ועכשיו</h2></div><div class="compare" data-compare><img data-a alt="תחילה"><img data-b alt="עכשיו" class="top"><input type="range" min="0" max="100" value="50" aria-label="השוואה"></div></section>` : ''}
    ${dates.length ? (unlocked ? dates.map(d => `<section class="card postcard"><div class="card-h"><h2>${esc(fmtDay(d, { day: 'numeric', month: 'long', year: 'numeric' }))}</h2></div>
        <div class="pc-grid">${['front', 'side', 'back'].map(a => sets.get(d)[a] ? `<figure><img data-photo="${sets.get(d)[a].id}" alt="${ANG[a]}"><figcaption>${ANG[a]}</figcaption></figure>` : `<figure class="empty-ph"><figcaption>${ANG[a]}</figcaption></figure>`).join('')}</div></section>`).join('')
      : `<section class="card"><p class="muted small">יש <span class="num">${store.photos.length}</span> תמונות מוצפנות.</p><button class="btn ghost" data-unlock>פתיחה בסיסמת הגלויות</button></section>`)
      : `<section class="card empty"><div>עוד אין גלויות. הראשונה היא נקודת ההשוואה לכל השאר.</div></section>`}`;

  view.querySelector('[data-new]').onclick = async () => { if (!(await ensureKey()) && !(await setupOrUnlock())) return; capture(rerender); };
  view.querySelector('[data-unlock]')?.addEventListener('click', async () => { if (await setupOrUnlock()) rerender(); });
  view.querySelectorAll('[data-photo]').forEach(async img => { const r = store.photos.find(p => p.id === img.dataset.photo); const u = await photoUrl(r); if (u) img.src = u; });
  const cmp = view.querySelector('[data-compare]');
  if (cmp) {
    const first = sets.get(dates[dates.length - 1]).front || Object.values(sets.get(dates[dates.length - 1]))[0];
    const now = sets.get(dates[0]).front || Object.values(sets.get(dates[0]))[0];
    photoUrl(first).then(u => u && (cmp.querySelector('[data-a]').src = u));
    photoUrl(now).then(u => u && (cmp.querySelector('[data-b]').src = u));
    const r = cmp.querySelector('input'); r.oninput = () => cmp.style.setProperty('--cut', r.value + '%'); r.oninput();
  }
}

function capture(rerender) {
  const today = iso(); const shots = {};
  const prevOf = (a) => store.photos.find(p => p.angle === a);
  const s = sheet(`<h2>גלויה חדשה</h2>
    <ul class="check-list"><li>אותו מקום, אותו אור, אותו מרחק בכל פעם</li><li>הטלפון בגובה החזה, ישר, בטיימר או ביד של מישהו</li><li>עמידה רפויה, ידיים בצד, בלי לשאוב בטן</li></ul>
    <div class="pc-grid cap">${['front', 'side', 'back'].map(a => `<label class="cap-slot" data-slot="${a}"><input type="file" accept="image/*" hidden><img alt="" data-prev-${a}><span>${ANG[a]}</span></label>`).join('')}</div>
    <p class="muted small">התמונה הקודמת מאותה זווית מופיעה ברקע, כדי לשמור על אותה תנוחה. אפשר לצלם עכשיו או לבחור מספריית התמונות.</p>
    <label class="date-row"><span>תאריך הצילום</span><input type="date" data-date value="${today}" max="${today}"></label>
    <p class="muted small" data-date-note hidden></p>
    <button class="btn" data-save disabled>שמירה מוצפנת</button>`);
  const dateIn = s.el.querySelector('[data-date]'), dateNote = s.el.querySelector('[data-date-note]');
  let dateTouched = false; dateIn.onchange = () => { dateTouched = true; };
  ['front', 'side', 'back'].forEach(async a => {
    const slot = s.el.querySelector(`[data-slot="${a}"]`), img = slot.querySelector('img');
    const p = prevOf(a); if (p) { const u = await photoUrl(p); if (u) { img.src = u; img.classList.add('ghost'); } }
    slot.querySelector('input').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      shots[a] = f; img.src = URL.createObjectURL(f); img.classList.remove('ghost'); slot.classList.add('has');
      shotDate(f).then(d => {
        if (!d || dateTouched || d > today) return;
        if (d !== dateIn.value) { dateIn.value = d; dateNote.hidden = false; dateNote.textContent = 'התאריך נלקח מהתמונה. אפשר לשנות אותו.'; }
      });
      s.el.querySelector('[data-save]').disabled = false;
    };
  });
  s.el.querySelector('[data-save]').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'מצפין ומעלה…';
    const takenOn = (dateIn.value && dateIn.value <= today) ? dateIn.value : today;
    try {
      for (const [a, f] of Object.entries(shots)) {
        const blob = await shrink(f), iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, KEY, await blob.arrayBuffer());
        const path = `${store.userId}/${takenOn}-${a}-${crypto.randomUUID()}.bin`;
        const { error } = await sb.storage.from('progress').upload(path, new Blob([cipher], { type: 'application/octet-stream' }));
        if (error) throw error;
        await addPhotoRow({ taken_on: takenOn, angle: a, storage_path: path, iv: b64(iv) });
      }
      s.close(); toast('הגלויה נשמרה, מוצפנת'); rerender();
    } catch (err) { toast('לא נשמר, בדוק רשת', true); e.target.disabled = false; e.target.textContent = 'שמירה מוצפנת'; }
  };
}

// When was the photo taken? EXIF DateTimeOriginal for JPEG from the library; otherwise the file date,
// unless that date is just "now" (a fresh camera shot or a file without its own date).
async function shotDate(file) {
  try {
    const buf = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    const exif = exifDate(buf); if (exif) return exif;
  } catch {}
  const lm = file.lastModified;
  if (lm && Date.now() - lm > 10 * 60 * 1000) return iso(new Date(lm));
  return null;
}
function exifDate(v) {
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  let o = 2;
  while (o + 4 < v.byteLength) {
    const marker = v.getUint16(o), len = v.getUint16(o + 2);
    if (marker === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = (i) => v.getUint16(i, le), u32 = (i) => v.getUint32(i, le);
      const readIfd = (ifd, want) => { const n = u16(t + ifd); for (let i = 0; i < n; i++) { const e = t + ifd + 2 + i * 12; if (u16(e) === want) return e; } return -1; };
      const str = (e) => { const off = t + u32(e + 8); let r = ''; for (let i = 0; i < 19; i++) r += String.fromCharCode(v.getUint8(off + i)); return r; };
      const ifd0 = u32(t + 4), sub = readIfd(ifd0, 0x8769);
      let e = sub >= 0 ? readIfd(u32(sub + 8), 0x9003) : -1;
      if (e < 0) e = readIfd(ifd0, 0x0132);
      if (e < 0) return null;
      const m = str(e).match(/^(\d{4}):(\d{2}):(\d{2})/);
      return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
    }
    if ((marker & 0xFF00) !== 0xFF00) break;
    o += 2 + len;
  }
  return null;
}
