// Journey — the living map. One illustrated vertical world in four regions, a road with 12 stations.
// Where you are comes only from the Journey Index (measured body change). Passed regions and the current one
// are in colour; what is ahead is black and white, with the road still visible. When the index moves
// past a station the colour runs along the road, and a new region fills with colour in one wave.
// Complete days since the last measurement leave footprints ahead of you; they never move the marker.
import { journeyIndex, goals, REGIONS, isCompleteDay, lastMeasureDate, weekStart, weekReport, daySupplies } from './engine.js';
import { store as data } from './data.js';
import { esc, fmtNum, fmtDay, iso, shiftDay, daysBetween, sheet, reduced, hourNow } from './ui.js';

// One illustrated world (assets/world/map.jpg, 920 x 2620): summit on top, then crater, hills, coast at the bottom.
// ROAD traces the real road in the picture (image pixels, from the beach up to the peak), snapped to the road's colour.
// ST = where each station sits along the road (arc length): 0 is the start on the beach, 12 the summit flag.
// BANDS = image y where the regions meet (summit | crater | hills | coast).
const MW = 920, MH = 2620, MAP_IMG = 'assets/world/map.jpg';
const ROAD = [[513,2079],[502,2061],[476,2035],[448,2006],[442,1982],[467,1965],[525,1954],[601,1946],[664,1927],[686,1900],[663,1873],[603,1850],[535,1834],[489,1819],[453,1795],[421,1768],[416,1751],[448,1733],[514,1709],[599,1696],[687,1689],[751,1671],[772,1647],[762,1626],[725,1605],[663,1584],[596,1564],[536,1543],[473,1515],[398,1490],[334,1467],[304,1442],[315,1417],[370,1393],[460,1377],[557,1364],[629,1343],[661,1316],[656,1288],[607,1258],[527,1232],[463,1213],[414,1195],[364,1175],[328,1150],[314,1123],[325,1098],[366,1074],[429,1047],[501,1018],[573,990],[637,971],[684,954],[711,934],[717,912],[700,890],[658,866],[604,846],[549,820],[496,785],[454,757],[425,735],[411,718],[420,696],[459,670],[525,652],[602,635],[669,609],[700,582],[693,560],[653,543],[578,528],[499,515],[433,504],[375,486],[337,462],[329,440],[356,417],[422,396],[505,374],[578,347],[621,322],[632,293],[612,242],[572,179],[530,115]];
const ST = [0, 139.8, 248.6, 357.4, 520.3, 981.9, 1443.4, 1905.0, 2132.9, 2468.9, 2804.9, 3140.9, 4563.3];
const BANDS = [0, 735, 1285, 1900, MH]; // tops of summit, crater, hills, coast, bottom
const BAND_OF = { 3: [0, 1], 2: [1, 2], 1: [2, 3], 0: [3, 4] }; // region index -> its band
const ORDER = [3, 2, 1, 0]; // top to bottom: summit, crater, hills, coast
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
  const needD = Math.max(0, 14 - cd), needW = Math.max(0, 8 - wi);
  const miss = [needD ? `עוד <span class="num">${needD}</span> ימים שלמים` : '', needW ? `עוד <span class="num">${needW}</span> שקילות` : ''].filter(Boolean).join(' ו');
  return `<div class="card jm-trust">
    <div class="jm-next-h"><b>דיוק היעדים של המאמן</b><span class="muted small">${esc(C.confidence.label || '')}</span></div>
    <div class="jm-bar"><i style="width:${Math.round(w * 100)}%"></i></div>
    <div class="jm-trust-n small"><span>ימים שלמים <b class="num">${Math.min(cd, 14)}</b>/<span class="num">14</span></span><span>שקילות <b class="num">${Math.min(wi, 8)}</b>/<span class="num">8</span></span></div>
    <p class="small muted">${miss ? `${miss} בשלושת השבועות האחרונים, והמאמן יקבע יעדים מהגוף שלך ולא מנוסחה. ארבע שקילות בשבוע מספיקות.` : 'המאמן מכייל את היעדים מהנתונים שלך עצמך.'}</p>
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
    <div class="jmap ${dusk() ? 'dusk' : ''}" data-from="${from}" data-to="${pos}">
      ${ORDER.map(r => { const [t, b] = BAND_OF[r].map(k => BANDS[k]); return `<div class="jm-region ${regionState(r)} ${r > seenRegion && r <= J.regionIdx ? 'reveal' : ''}" data-r="${r}" style="clip-path:inset(${pctY(t)}% 0 ${Math.max(0, 99.8 - pctY(b)).toFixed(2)}% 0)"><img src="${MAP_IMG}" alt=""><span class="jm-name" style="top:calc(${pctY(t)}% + 14px)">${esc(REGIONS[r].name)}</span></div>`; }).join('')}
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
    </div>
    <div class="card jm-next">
      ${J.measuredWeeks === 0 ? `<b>נקודת ההתחלה</b><p class="muted small">המיקום זז רק ממדידה. אחרי המדידה השבועית הראשונה תראה את הדרך מתחילה להיצבע.</p>`
      : nxt ? `<div class="jm-next-h"><b>הבא: תחנה <span class="num">${J.station + 1}</span></b><span class="muted small">עוד <span class="num">${fmtNum(nxt.pts, 1)}</span> נקודות</span></div>
        <div class="bar"><i style="--w:${Math.round(Math.max(0, Math.min(1, 1 - nxt.pts / (100 / 12))) * 100)}%"></i></div>
        <p class="muted small">${nxt.cm != null ? `מה יזיז אותך לשם: בערך <b class="num">${fmtNum(nxt.cm, 1)}</b> ס״מ פחות במותניים, או שילוב של מותניים, בטן ומשקל.` : 'מה יזיז אותך לשם: המדידה השבועית של המותניים והבטן.'} רק מדידה מזיזה את הנקודה.</p>`
      : `<b>הגעת לפסגה</b><p class="muted small">היעד הושג. מכאן שומרים עליו.</p>`}
      ${fp.length ? `<p class="small jm-fp-line"><span class="jm-fp-dot"></span><span>${fp.length === 1 ? 'יום שלם אחד' : `${fp.length} ימים שלמים`} מאז המדידה האחרונה, וכל אחד השאיר עקבה על הדרך. המדידה הבאה תקבע כמה התקדמת.</span></p>` : ''}
    </div>
    ${weekStretch()}
    ${trustCard()}
  </section>`;
}

// After the map is in the page: draw the reveal, centre on the marker, wire the stations.
export function bindMap(view, { entering }) {
  const m = view.querySelector('.jmap'); if (!m) return;
  const J = journeyIndex();
  const from = Number(m.dataset.from), to = Number(m.dataset.to);
  const done = m.querySelector('.jm-done'), glow = m.querySelector('.jm-glow'), old = m.querySelector('.jm-from');
  const L = done.getTotalLength(), L0 = old.getTotalLength();
  old.remove();
  const animate = entering && to > from + 0.001 && !reduced();
  // the lit path: a soft glow and a bright core, drawn together
  for (const el of [done, glow]) {
    el.style.strokeDasharray = `${L} ${L}`;
    el.style.strokeDashoffset = animate ? `${L - L0}` : '0';
  }
  if (animate) requestAnimationFrame(() => requestAnimationFrame(() => { for (const el of [done, glow]) { el.style.transition = 'stroke-dashoffset 2.4s cubic-bezier(.3,.7,.2,1)'; el.style.strokeDashoffset = '0'; } }));
  m.querySelectorAll('.jm-region.reveal').forEach(r => { r.classList.remove('ahead'); r.classList.add(animate ? 'wave' : 'current'); });
  if (entering) {
    const me = m.querySelector('.jm-me');
    requestAnimationFrame(() => me.scrollIntoView({ block: 'center', behavior: 'auto' }));
  }
  save('journey.seenPos', to);
  const prevRegion = store('journey.seenRegion', 0);
  if (J.regionIdx > prevRegion && entering) setTimeout(() => regionOpened(J.regionIdx), animate ? 1800 : 300);
  save('journey.seenRegion', J.regionIdx);
  // station dates are remembered on this device the first time a station is reached
  const dates = store('journey.stationDates', {});
  for (let s = 1; s <= J.station; s++) if (!dates[s]) dates[s] = iso();
  save('journey.stationDates', dates);
  m.querySelectorAll('.jm-st').forEach(b => b.onclick = () => stationSheet(Number(b.dataset.st), J, dates));
}

function regionOf(s) { return s >= 12 ? 3 : s >= 8 ? 2 : s >= 4 ? 1 : 0; }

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
