// Journey — the living map. One illustrated vertical world in four regions, a road with 12 stations.
// Where you are comes only from the Journey Index (measured body change). Passed regions and the current one
// are in colour; what is ahead is black and white, with the road still visible. When the index moves
// past a station the colour runs along the road, and a new region fills with colour in one wave.
// Complete days since the last measurement leave footprints ahead of you; they never move the marker.
import { journeyIndex, goals, REGIONS, regionOfStation, isCompleteDay, lastMeasureDate, weekStart, weekReport, daySupplies } from './engine.js';
import { store as data } from './data.js';
import { esc, fmtNum, fmtDay, iso, shiftDay, daysBetween, sheet, reduced, hourNow, loadGsap } from './ui.js';

// One illustrated world (assets/world/map.webp, 900 x 2510, the island cut out with a transparent background): summit on top, then crater, hills, coast at the bottom.
// ROAD traces the real road in the picture (image pixels, from the beach up to the peak), snapped to the road's colour.
// ST = where each station sits along the road (arc length): 0 is the start on the beach, 12 the summit flag.
// Regions by station (engine.js regionOfStation): coast 0-1, hills 2-5, crater 6-8, summit 9-12.
// BANDS = image y where the regions meet (summit | crater | hills | coast).
const MW = 900, MH = 2510, MAP_IMG = 'assets/world/map.webp';
const ROAD = [[456,2069],[445,2051],[419,2025],[391,1996],[385,1972],[410,1955],[468,1944],[544,1936],[607,1917],[629,1890],[606,1863],[546,1840],[478,1824],[432,1809],[396,1785],[364,1758],[359,1741],[391,1723],[457,1699],[542,1686],[630,1679],[694,1661],[715,1637],[705,1616],[668,1595],[606,1574],[539,1554],[479,1533],[416,1505],[341,1480],[277,1457],[247,1432],[258,1407],[313,1383],[403,1367],[500,1354],[572,1333],[604,1306],[599,1278],[550,1248],[470,1222],[406,1203],[357,1185],[307,1165],[271,1140],[257,1113],[268,1088],[309,1064],[372,1037],[444,1008],[516,980],[580,961],[627,944],[654,924],[660,902],[643,880],[601,856],[547,836],[492,810],[439,775],[397,747],[368,725],[354,708],[363,686],[402,660],[468,642],[545,625],[612,599],[643,572],[636,550],[596,533],[521,518],[442,505],[376,494],[318,476],[280,452],[272,430],[299,407],[365,386],[448,364],[521,337],[564,312],[575,283],[555,232],[515,169],[473,105]];
const ST = [0.0, 279.2, 760.6, 1140.9, 1521.2, 1901.5, 2281.7, 2662.0, 3042.3, 3422.6, 3802.9, 4183.2, 4563.5]; // evenly spaced along the road, each kept inside its region
const BANDS = [0, 725, 1275, 1890, MH]; // tops of summit, crater, hills, coast, bottom
const BAND_OF = { 3: [0, 1], 2: [1, 2], 1: [2, 3], 0: [3, 4] }; // region index -> its band
const ORDER = [3, 2, 1, 0];
// Where colour ends: the top of the region you are in, as % of the picture height. Above it the world fades to grey.
const frontier = (r) => +(BANDS[BAND_OF[r][0]] / MH * 100).toFixed(2); // top to bottom: summit, crater, hills, coast
const CUM = ROAD.reduce((a, p, i) => (a.push(i ? a[i - 1] + Math.hypot(p[0] - ROAD[i - 1][0], p[1] - ROAD[i - 1][1]) : 0), a), []);

// Smooth path through points (Catmull-Rom as cubic Bezier).
function curve(p) {
  if (p.length < 2) return '';
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
    d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0]} ${c[1]}`;
  }
  return d;
}
const lenAt = (pos) => { const i = Math.min(11, Math.floor(pos)), f = Math.min(1, pos - i); return ST[i] + (ST[i + 1] - ST[i]) * f; };
function pointAtLen(l) {
  for (let i = 1; i < ROAD.length; i++) if (CUM[i] >= l) {
    const f = (l - CUM[i - 1]) / ((CUM[i] - CUM[i - 1]) || 1);
    return [ROAD[i - 1][0] + (ROAD[i][0] - ROAD[i - 1][0]) * f, ROAD[i - 1][1] + (ROAD[i][1] - ROAD[i - 1][1]) * f];
  }
  return ROAD[ROAD.length - 1];
}
const at = (pos) => pointAtLen(lenAt(pos)); // a point at a fractional station position
const upTo = (pos) => { const l = lenAt(Math.max(0, pos)); const pts = ROAD.filter((_, i) => CUM[i] < l); return [...(pts.length ? pts : [ROAD[0]]), pointAtLen(l)]; };
const pctX = (x) => (x / MW * 100).toFixed(2), pctY = (y) => (y / MH * 100).toFixed(2);
const PTS = ST.map((_, s) => at(s));

function store(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } }
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }

// Complete days since the last measurement (yesterday backwards, max 7): the footprints.
function footprints() {
  const last = lastMeasureDate(); const out = [];
  for (let d = shiftDay(iso(), -1); out.length < 7 && (!last || d > last) && daysBetween(d, iso()) <= 7; d = shiftDay(d, -1)) if (isCompleteDay(d)) out.push(d);
  return out;
}

// How much body change the next station needs, in waist centimetres if waist were the only thing moving.
function nextNeed(J) {
  if (J.station >= 12) return null;
  const pts = Math.max(0, J.nextStationAt - J.index);
  const { start, goal } = goals();
  const share = J.comps.waist?.weight;
  const cm = share ? pts / 100 * (start.waist - goal.waist) / share : null;
  return { pts, cm };
}

// Evening on the map: from 18:30 the world takes the colours of dusk, like the evening card. Never judges anything.
const dusk = () => { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); return m >= 18 * 60 + 30 || m < 6 * 60; };

// This week's stretch of road: three checkpoints from the week's own numbers, and the coach's focus.
function weekStretch() {
  const start = weekStart(), W = weekReport(start), today = iso();
  const days = [...Array(7)].map((_, i) => shiftDay(start, i)).filter(d => d < today);
  const complete = days.filter(isCompleteDay).length;
  const prot = W.domains.find(d => d.k === 'protein');
  const trained = [...Array(7)].map((_, i) => shiftDay(start, i)).filter(d => d <= today && daySupplies(d).train.v === true).length;
  const brief = (data.briefings || []).find(b => b.kind === 'weekly' && b.week_start === start) || (data.briefings || []).find(b => b.kind === 'weekly');
  const cps = [
    { label: 'ימים שנסגרו כשלמים', v: complete, of: 5, note: 'מזה המאמן מכייל' },
    { label: 'ימים ביעד החלבון', v: prot ? prot.hit : 0, of: 5, note: 'שומר על השריר' },
    { label: 'אימונים', v: trained, of: 4, note: 'כוח והליכה' }
  ];
  return `<div class="card jm-week">
    <div class="jm-next-h"><b>קטע הדרך של השבוע</b><span class="muted small">${W.avg != null ? `ציון ממוצע <span class="num">${W.avg}</span>` : ''}</span></div>
    <div class="jm-cps">${cps.map(c => `<div class="jm-cp ${c.v >= c.of ? 'ok' : ''}"><i>${c.v >= c.of ? '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>' : ''}</i><div><b><span class="num">${Math.min(c.v, 7)}</span>/<span class="num">${c.of}</span></b><span>${c.label}</span><small>${c.note}</small></div></div>`).join('')}</div>
    ${brief?.content?.focus ? `<p class="small jm-focus"><span class="muted">הדגש של המאמן:</span> ${esc(brief.content.focus)}</p>` : ''}
  </div>`;
}

// How much the coach can trust its own targets (journey_calc.confidence), and what is missing to raise it.
// Full trust = 14 complete days and 8 weigh-ins in the 21-day window. Numbers come from the server, never computed here.
function trustCard() {
  const C = data.calc; if (!C?.confidence) return '';
  const w = Number(C.confidence.w) || 0, cd = Number(C.complete_days) || 0, wi = Number(C.weighins) || 0;
  const R = C.maintenance_range;
  const needD = Math.max(0, 14 - cd), needW = Math.max(0, 8 - wi);
  const miss = [needD ? `עוד <span class="num">${needD}</span> ימים שלמים` : '', needW ? `עוד <span class="num">${needW}</span> שקילות` : ''].filter(Boolean).join(' ו');
  return `<div class="card jm-trust">
    <div class="jm-next-h"><b>דיוק היעדים של המאמן</b><span class="muted small">${esc(C.confidence.label || '')}</span></div>
    <div class="jm-bar"><i style="width:${Math.round(w * 100)}%"></i></div>
    <div class="jm-trust-n small"><span>ימים שלמים <b class="num">${Math.min(cd, 14)}</b>/<span class="num">14</span></span><span>שקילות <b class="num">${Math.min(wi, 8)}</b>/<span class="num">8</span></span></div>
    <p class="small muted">${miss ? `${miss} בשלושת השבועות האחרונים, והמאמן יקבע יעדים מהגוף שלך ולא מנוסחה. ארבע שקילות בשבוע מספיקות.` : R && R.hi - R.lo > 200 ? `הנתונים שלמים, אבל שני חישובים עוד לא מסכימים: השמירה שלך בין <bdi dir="ltr" class="num">${R.lo.toLocaleString('en-US')}–${R.hi.toLocaleString('en-US')}</bdi>. עוד שבועיים של שקילות יצמצמו את הפער.` : 'המאמן מכייל את היעדים מהנתונים שלך עצמך.'}</p>
    ${C.held ? `<p class="small">יעד הקלוריות מוקפא לבקשתך עד <span class="num">${esc(String(C.hold_until).slice(8, 10))}.${esc(String(C.hold_until).slice(5, 7))}</span>. שומר בטיחות עדיין יכול לשנות אותו.</p>` : ''}
  </div>`;
}

export function mapHtml() {
  const J = journeyIndex();
  const pos = Math.min(12, J.index * 12 / 100);
  const seen = store('journey.seenPos', null);
  const from = seen == null ? pos : Math.min(seen, pos);
  const fp = footprints();
  const nxt = nextNeed(J);
  const here = at(pos);
  // footprints between you and the next station, never past it
  const nextSt = Math.min(12, Math.floor(pos) + 1), step = (nextSt - pos) / (fp.length + 1);
  const fpPts = pos >= 12 ? [] : fp.map((_, i) => at(pos + step * (i + 1)));
  const regionState = (r) => r < J.regionIdx ? 'passed' : r === J.regionIdx ? 'current' : 'ahead';
  const seenRegion = store('journey.seenRegion', J.regionIdx);
  return `<section class="jmap-wrap">
    <div class="jmap ${dusk() ? 'dusk' : ''}" data-from="${from}" data-to="${pos}" data-front="${frontier(J.regionIdx)}" style="--f:${frontier(Math.min(seenRegion, J.regionIdx))}%"><div class="jm-shadow"></div><div class="jm-world">
      <img class="jm-img far" src="${MAP_IMG}" alt="">
      <img class="jm-img mist" src="${MAP_IMG}" alt="">
      <img class="jm-img lit" src="${MAP_IMG}" alt="">
      ${dusk() ? '<div class="jm-dusk"></div>' : ''}
      ${ORDER.map(r => `<span class="jm-name ${regionState(r)}" data-r="${r}" style="top:calc(${pctY(BANDS[BAND_OF[r][0]])}% + 14px)">${esc(REGIONS[r].name)}</span>`).join('')}
      <svg class="jm-road" viewBox="0 0 ${MW} ${MH}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <filter id="jmGlow" x="-20%" y="-5%" width="140%" height="110%"><feGaussianBlur stdDeviation="7"/></filter>
          <linearGradient id="jmCore" gradientUnits="userSpaceOnUse" x1="0" y1="${MH}" x2="0" y2="0"><stop offset="0" stop-color="#FFF4E6"/><stop offset="1" stop-color="#FFE0BF"/></linearGradient>
        </defs>
        <path class="jm-glow" d="${curve(upTo(pos))}" filter="url(#jmGlow)"/>
        <path class="jm-done" d="${curve(upTo(pos))}"/>
        <path class="jm-from" d="${curve(upTo(from))}"/>
        ${fpPts.map(p => `<circle class="jm-fp" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="9"/>`).join('')}
      </svg>
      ${PTS.map((p, s) => s === 0 ? '' : `<button class="jm-st ${s <= J.station ? 'done' : ''} ${s === 12 ? 'top' : ''}" style="left:${pctX(p[0])}%;top:${pctY(p[1])}%" data-st="${s}" aria-label="תחנה ${s}">${s === 12 ? '<svg viewBox="0 0 24 24"><path d="M6 21V4l11 4-11 4"/></svg>' : s}</button>`).join('')}
      <div class="jm-me ${here[0] > MW / 2 ? 'lbl-l' : 'lbl-r'}" style="left:${pctX(here[0])}%;top:${pctY(here[1])}%"><i></i><span>אתה כאן</span></div>
    </div></div>
  </section>`;
}

// The cards under the map, by key, so the journey screen can order them as he likes.
export function journeyCards() {
  const J = journeyIndex(), fp = footprints(), nxt = nextNeed(J);
  return {
    next: `<div class="card jm-next">
      ${J.measuredWeeks === 0 ? `<b>נקודת ההתחלה</b><p class="muted small">המיקום זז רק ממדידה. אחרי המדידה השבועית הראשונה תראה את הדרך מתחילה להיצבע.</p>`
      : nxt ? `<div class="jm-next-h"><b>הבא: תחנה <span class="num">${J.station + 1}</span></b><span class="muted small">עוד <span class="num">${fmtNum(nxt.pts, 1)}</span> נקודות</span></div>
        <div class="bar"><i style="--w:${Math.round(Math.max(0, Math.min(1, 1 - nxt.pts / (100 / 12))) * 100)}%"></i></div>
        <p class="muted small">${nxt.cm != null ? `מה יזיז אותך לשם: בערך <b class="num">${fmtNum(nxt.cm, 1)}</b> ס״מ פחות במותניים, או שילוב של מותניים, בטן ומשקל.` : 'מה יזיז אותך לשם: המדידה השבועית של המותניים והבטן.'} רק מדידה מזיזה את הנקודה.</p>`
      : `<b>הגעת לפסגה</b><p class="muted small">היעד הושג. מכאן שומרים עליו.</p>`}
      ${fp.length ? `<p class="small jm-fp-line"><span class="jm-fp-dot"></span><span>${fp.length === 1 ? 'יום שלם אחד' : `${fp.length} ימים שלמים`} מאז המדידה האחרונה, וכל אחד השאיר עקבה על הדרך. המדידה הבאה תקבע כמה התקדמת.</span></p>` : ''}
    </div>`,
    week: weekStretch(),
    trust: trustCard()
  };
}

// After the map is in the page: draw the reveal, centre on the marker, wire the stations.
// Accuracy first: "אתה כאן", the index and the header show the true values from the first frame.
// Only the story of how you got there plays: the line runs from where you were, each station lights
// when the line reaches it, a new region is painted from its border when the line passes its gate station,
// and the "new region" sheet opens only after all of that ended. On a live refresh nothing animates.
export function bindMap(view, { entering }) {
  const m = view.querySelector('.jmap'); if (!m) return;
  const J = journeyIndex();
  const from = Number(m.dataset.from), to = Number(m.dataset.to);
  const done = m.querySelector('.jm-done'), glow = m.querySelector('.jm-glow'), old = m.querySelector('.jm-from');
  const L = done.getTotalLength(), L0 = old.getTotalLength();
  old.remove();
  const animate = entering && to > from + 0.001 && !reduced();
  for (const el of [done, glow]) {
    el.style.strokeDasharray = `${L} ${L}`;
    el.style.strokeDashoffset = animate ? `${L - L0}` : '0';
  }
  const front = Number(m.dataset.front);
  const prevRegion = store('journey.seenRegion', 0);
  const newRegion = entering && J.regionIdx > prevRegion ? J.regionIdx : null;
  if (animate) playReveal(m, { from, to, L, done, glow, front, region: newRegion });
  else {
    // no line to draw: the colour still rises once to the new edge on entering (instant otherwise), as before
    if (parseFloat(m.style.getPropertyValue('--f')) !== front) {
      if (entering && !reduced()) requestAnimationFrame(() => requestAnimationFrame(() => { m.classList.add('rise'); m.style.setProperty('--f', front + '%'); }));
      else m.style.setProperty('--f', front + '%');
    }
    if (newRegion != null) setTimeout(() => regionOpened(newRegion), 300);
  }
  if (entering) {
    const me = m.querySelector('.jm-me');
    requestAnimationFrame(() => me.scrollIntoView({ block: 'center', behavior: 'auto' }));
  }
  save('journey.seenPos', to);
  save('journey.seenRegion', J.regionIdx);
  // station dates are remembered on this device the first time a station is reached
  const dates = store('journey.stationDates', {});
  for (let s = 1; s <= J.station; s++) if (!dates[s]) dates[s] = iso();
  save('journey.stationDates', dates);
  m.querySelectorAll('.jm-st').forEach(b => b.onclick = () => stationSheet(Number(b.dataset.st), J, dates));
}

// The reveal as one timeline (GSAP, loaded on demand). The moment the line reaches a station is found by
// inverting the ease, so a station lights exactly when the bright tip arrives, not by a guess per frame.
// While the reveal plays the app does not re-render the screen (app.js busy()); a refresh waits for 'reveal-done'.
export let revealing = false;
const revealDone = () => { if (!revealing) return; revealing = false; document.dispatchEvent(new Event('reveal-done')); };
async function playReveal(m, { from, to, L, done, glow, front, region }) {
  revealing = true;
  const lit = []; for (let s = Math.floor(from) + 1; s <= Math.floor(to + 1e-9) && s <= 12; s++) lit.push(s);
  const stEl = (s) => m.querySelector(`.jm-st[data-st="${s}"]`);
  const gate = region != null ? REGIONS[region].from : null;
  const newName = region != null ? m.querySelector(`.jm-name[data-r="${region}"]`) : null;
  lit.forEach(s => stEl(s)?.classList.remove('done'));
  newName?.classList.add('ahead');
  const finish = () => { // the final, true state at once
    for (const el of [done, glow]) el.style.strokeDashoffset = '0';
    lit.forEach(s => stEl(s)?.classList.add('done'));
    newName?.classList.remove('ahead');
    m.style.setProperty('--f', front + '%');
  };
  let gsap;
  try { gsap = await Promise.race([loadGsap(), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 2500))]); }
  catch { finish(); revealDone(); if (region != null) setTimeout(() => regionOpened(region), 300); return; }
  if (!m.isConnected) { revealDone(); if (region != null) regionOpened(region); return; }

  // lengths along the very curve that is drawn, sampled once, so the bright tip matches the data position
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  probe.setAttribute('fill', 'none'); m.querySelector('.jm-road').append(probe);
  const N = 40, table = [...Array(N + 1)].map((_, i) => { const p = from + (to - from) * i / N; probe.setAttribute('d', curve(upTo(p))); return probe.getTotalLength(); });
  probe.remove();
  const lenFor = (p) => { const f = Math.max(0, Math.min(N, (p - from) / (to - from) * N)), i = Math.min(N - 1, Math.floor(f)); return table[i] + (table[i + 1] - table[i]) * (f - i); };

  const D = Math.min(2.4, Math.max(1.4, 0.9 + 0.55 * (to - from)));
  const EASE = 'power2.inOut', ease = gsap.parseEase(EASE);
  const timeAt = (p) => { const target = (p - from) / (to - from); let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ease(mid) < target) lo = mid; else hi = mid; } return lo * D; };
  const proxy = { p: from };
  const tl = gsap.timeline({ delay: 0.25, onComplete: revealDone });
  setTimeout(revealDone, 8000); // a safety net: never block live updates for long
  tl.to(proxy, { p: to, duration: D, ease: EASE, onUpdate: () => { const off = L - lenFor(proxy.p); done.style.strokeDashoffset = off; glow.style.strokeDashoffset = off; } }, 0);
  let end = D;
  for (const s of lit) {
    const t = timeAt(s);
    tl.call(() => lightStation(m, stEl(s)), null, t);
    if (s === gate) {
      tl.call(() => newName?.classList.remove('ahead'), null, t);
      tl.to(m, { '--f': front + '%', duration: 1.7, ease: 'power2.out' }, t);
      end = Math.max(end, t + 1.7);
    }
  }
  // a region whose gate was passed before (rare): paint it from the start of the line
  if (region != null && !lit.includes(gate)) { tl.call(() => newName?.classList.remove('ahead'), null, 0); tl.to(m, { '--f': front + '%', duration: 1.7, ease: 'power2.out' }, 0); end = Math.max(end, 1.7); }
  if (region != null) tl.call(() => regionOpened(region), null, end + 0.35);
}

// A station lights the moment the line reaches it: one short swell and a ring that fades out. Once, never looping.
function lightStation(m, b) {
  if (!b) return;
  b.classList.add('done');
  b.animate?.([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-50%) scale(1.32)' }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 320, easing: 'ease-out' });
  const ring = document.createElement('i');
  ring.className = 'jm-ring'; ring.style.left = b.style.left; ring.style.top = b.style.top;
  b.parentElement.append(ring);
  const a = ring.animate?.([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 0.9 }, { transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0 }], { duration: 600, easing: 'ease-out' });
  if (a) a.onfinish = () => ring.remove(); else ring.remove();
}

const regionOf = regionOfStation;

function stationSheet(s, J, dates) {
  const r = REGIONS[regionOf(s)], at = Math.round(s * 100 / 12 * 10) / 10;
  const { start, goal } = goals();
  const share = J.comps.waist?.weight;
  const cm = share && s > J.station ? (at - J.index) / 100 * (start.waist - goal.waist) / share : null;
  sheet(`<div class="st-sheet">
    <div class="st-img"><img src="${r.img}" alt=""></div>
    <h2>תחנה <span class="num">${s}</span> · ${esc(r.name)}</h2>
    ${s <= J.station
      ? `<p><b>עברת אותה.</b> ${dates[s] ? `הגעת אליה ב־<span class="num">${esc(fmtDay(dates[s], { day: 'numeric', month: 'long' }))}</span>.` : ''}</p><p class="muted small">התחנה נפתחת במדד <span class="num">${fmtNum(at, 1)}</span>. המדד שלך עכשיו <span class="num">${fmtNum(J.index, 1)}</span>.</p>`
      : `<p>נפתחת במדד <b class="num">${fmtNum(at, 1)}</b>. המדד שלך עכשיו <span class="num">${fmtNum(J.index, 1)}</span>.</p>
        ${cm != null ? `<p class="muted small">אם רק המותניים יזוזו, זה בערך <span class="num">${fmtNum(cm, 1)}</span> ס״מ מהיום. בפועל גם הבטן והמשקל תורמים.</p>` : ''}`}
    ${s === 12 ? `<p class="muted small">הפסגה: מותניים <span class="num">${goal.waist}</span>, בטן תחתונה <span class="num">${goal.belly}</span>, משקל <span class="num">${goal.weight_lo}–${goal.weight_hi}</span>.</p>` : ''}
  </div>`);
}

function regionOpened(r) {
  const R = REGIONS[r];
  sheet(`<div class="st-sheet opened">
    <div class="st-img big"><img src="${R.img}" alt=""></div>
    <p class="eyebrow">אזור חדש נפתח</p>
    <h2>${esc(R.name)}</h2>
    <p class="muted small">הגעת לכאן משינוי מדוד בגוף, לא מניחוש. אזור שנפתח לא נסגר.</p>
  </div>`);
}
