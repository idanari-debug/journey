// Journey — "המסלול": the Journey Index, 12 stations, charts, health guards and quality of the road.
import { store } from './data.js';
import { journeyIndex, weekly, trendSeries, weightNow, guards, roadQuality, forecast, goals, REGIONS, calibration, strength, targets } from './engine.js';
import { esc, fmtNum, fmtDay, lineChart } from './ui.js';
import { openMeasure } from './measure.js';

export function renderRoute(view, { embedded = false } = {}) {
  const J = journeyIndex(), G = goals(), wk = weekly(), q = roadQuality(), fc = forecast(), gs = guards(), cal = calibration(), st = strength(), T = targets();
  const comps = Object.entries(J.comps);

  view.innerHTML = `
    ${embedded ? '' : `<h1 class="screen-title">המסלול</h1>
    <p class="screen-sub">המיקום זז רק משינוי מדוד בגוף. ההרגלים קובעים את הקצב.</p>`}

    ${embedded ? '' : `    <section class="card index-card">
      <div class="index-big"><span class="num" data-count="${J.index}">0</span><small>מדד המסע</small></div>
      <div class="index-meta">
        <div><b>${esc(J.region.name)}</b> · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></div>
        ${fc?.eta ? `<div class="muted small">בקצב הנוכחי: יעד המותניים בסביבות <span class="num">${esc(fmtDay(fc.eta, { day: 'numeric', month: 'long' }))}</span></div>` : `<div class="muted small">התחזית תופיע אחרי 3 מדידות שבועיות</div>`}
      </div>
    </section>`}

    ${gs.map(g => `<div class="alert">${esc(g.text)}</div>`).join('')}

    <section class="card">
      <div class="card-h"><h2>ממה מורכב המדד</h2></div>
      ${comps.length ? comps.map(([k, c]) => `<div class="comp">
        <div class="comp-h"><span>${esc(c.label)}${c.estimate ? ' <small class="muted">(הערכה)</small>' : ''}</span><span class="muted small"><span class="num">${fmtNum(c.value, 1)}</span> ${c.unit} · משקל <span class="num">${Math.round(c.weight * 100)}%</span></span></div>
        <div class="bar"><i style="--w:${Math.round(c.progress * 100)}%"></i></div>
        <div class="comp-f muted small"><span class="num">${fmtNum(c.from, 1)}</span><span>${c.capped ? 'מעבר לקצב הבריא לא נספר' : ''}</span><span class="num">${fmtNum(c.to, 1)}</span></div></div>`).join('')
        : '<p class="muted small">אחרי המדידה השבועית הראשונה המדד יתחיל לזוז.</p>'}
      ${!J.comps.bf ? `<p class="muted small">אחרי שתי מדידות צוואר תתווסף הערכת אחוז שומן כאימות (15% מהמדד).</p>` : ''}
    </section>

    ${embedded ? '' : `<section class="card route-card">${trailSvg(J)}</section>`}

    <section class="card">
      <div class="card-h"><h2>מותניים</h2><span class="muted small">ס״מ</span></div>
      ${lineChart(wk.filter(w => w.waist != null).map(w => ({ x: w.date, y: w.waist })), { goal: G.goal.waist })}
    </section>
    <section class="card">
      <div class="card-h"><h2>בטן תחתונה</h2><span class="muted small">ס״מ</span></div>
      ${lineChart(wk.filter(w => w.belly != null).map(w => ({ x: w.date, y: w.belly })), { goal: G.goal.belly })}
    </section>
    <section class="card">
      <div class="card-h"><h2>מגמת משקל</h2><span class="muted small">החלקה של כל השקילות, ק״ג</span></div>
      ${lineChart(trendSeries(), { goal: (G.goal.weight_lo + G.goal.weight_hi) / 2 })}
      ${(() => { const n = weightNow(); return n ? `<p class="small"><strong>משקל נוכחי משוער: ${n.value.toFixed(1)} ק״ג</strong> <span class="muted">(קו ישר דרך ${n.n} השקילות של השבועיים האחרונים)</span></p>` : ''; })()}
      <p class="muted small">המגמה זוכרת כעשרה ימים כדי ששקילה אחת לא תקפיץ אותה, ולכן בזמן ירידה היא מעט מעל המשקל של היום. קצב הירידה והקלוריות מחושבים מהקו הישר, לא מהמגמה.${(() => { const n = weightNow(); return n && n.span < 14 ? ' הקצב יתייצב אחרי שבועיים של שקילות.' : ''; })()}</p>
    </section>

    <section class="card">
      <div class="card-h"><h2>כיול אישי</h2><span class="muted small">צריכה מול מגמת משקל</span></div>
      ${cal.ready ? `<div class="macro4 three"><div><b class="num">${fmtNum(cal.maintenance)}</b><small>שמירה משוערת</small></div><div><b class="num">${fmtNum(cal.intake)}</b><small>צריכה ממוצעת</small></div><div><b class="num">${fmtNum(cal.weeklyRate, 2)}</b><small>ק״ג בשבוע</small></div></div>
        <p class="muted small">ביטחון בחישוב: <b>${esc(cal.confidence.label)}</b> · <span class="num">${cal.loggedDays}</span> ימים שלמים · <span class="num">${cal.weighins}</span> שקילות ב־21 הימים האחרונים${cal.excluded ? ` · <span class="num">${cal.excluded}</span> שקילות חריגות לא נכללו` : ''}.${cal.confidence.w < 1 ? ` כל עוד הביטחון לא מלא, השמירה משלבת את המדידה שלך (<span class="num">${fmtNum(cal.measured)}</span>) עם הערכה לפי נוסחה (<span class="num">${fmtNum(cal.prior)}</span>), וככל שמצטברים נתונים המדידה שלך מכריעה.` : ''}</p>
        <p class="muted small">ההערכה של הארוחות לא צריכה להיות מושלמת: אם היא עקבית, המשקל מכייל אותה. המאמן קובע את היעד מאותו חישוב בדיוק, ומשנה אותו בהדרגה.</p>
        `
      : `<p class="muted small">${cal.offline ? 'הכיול נטען מהשרת ויופיע כשיש חיבור.' : `הכיול נבנה מ־7 ימים מלאים לפחות (יום שאישרת בו שהכול רשום) ושקילות לאורך 10 ימים לפחות. יש כרגע <span class="num">${cal.loggedDays}</span> ימים מלאים.`} עד אז היעד הוא <span class="num">${T.kcal_lo}–${T.kcal_hi}</span> קק״ל.</p>`}
    </section>

    ${st.lifts.length ? `<section class="card"><div class="card-h"><h2>כוח</h2><span class="muted small">אומדן חזרה אחת מקסימלית, ק״ג</span></div>
      ${st.lifts.map(l => `<h4>${esc(l.name)}${l.dropping ? ' <small class="bad-t">יורד</small>' : ''}</h4>${lineChart(l.series, {})}`).join('')}</section>` : ''}

    <section class="card">
      <div class="card-h"><h2>איכות הדרך</h2><span class="muted small">7 ימים אחרונים</span></div>
      <div class="quality">
        ${qRow(q.logged.label, `${q.logged.v}/${q.logged.of}`, q.logged.v / 7)}
        ${qRow(q.protein.label, q.protein.of ? `${q.protein.v}/${q.protein.of}` : '—', q.protein.of ? q.protein.v / q.protein.of : 0)}
        ${qRow(q.steps.label, q.steps.v != null ? fmtNum(q.steps.v) : '—', q.steps.v ? q.steps.v / q.steps.goal : 0)}
        ${qRow(q.sleep.label, q.sleep.v != null ? fmtNum(q.sleep.v, 1) + ' ש׳' : '—', q.sleep.v ? q.sleep.v / q.sleep.goal : 0)}
        ${qRow(q.training.label, `${q.training.v}`, q.training.v / q.training.goal)}
        ${q.km.v ? qRow(q.km.label, fmtNum(q.km.v, 1), q.km.v / 30) : ''}
      </div>
      <p class="muted small">איכות הדרך משפיעה על התחזית ועל התדריך, לא על המיקום.</p>
    </section>

    <section class="card">
      <div class="card-h"><h2>מדידות</h2><button class="chip-btn" data-measure>מדידה עכשיו</button></div>
      <div class="m-table">
        <div class="m-row head"><span>תאריך</span><span>מותניים</span><span>בטן</span><span>צוואר</span><span>משקל</span></div>
        ${wk.slice().reverse().map(w => `<div class="m-row"><span>${esc(fmtDay(w.date, { day: 'numeric', month: 'numeric' }))}</span><span class="num">${fmtNum(w.waist, 1)}</span><span class="num">${fmtNum(w.belly, 1)}</span><span class="num">${w.neck ? fmtNum(w.neck, 1) : '—'}</span><span class="num">${w.weight ? fmtNum(w.weight, 1) : '—'}</span></div>`).join('')}
      </div>
    </section>`;

  view.querySelector('[data-measure]').onclick = openMeasure;
  const cu = view.querySelector('[data-count]'); if (cu) countUp(cu);
}

function qRow(label, v, p) {
  return `<div class="q-row"><span>${esc(label)}</span><div class="bar small"><i style="--w:${Math.round(Math.max(0, Math.min(1, p)) * 100)}%"></i></div><span class="num">${esc(v)}</span></div>`;
}

function countUp(el) {
  const to = Number(el.dataset.count);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmtNum(to, 1); return; }
  const t0 = performance.now(), dur = 900;
  const tick = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmtNum(to * e, 1); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// The trail: a smooth winding road through 13 stops (start + 12 stations), four region bands, live progress.
function trailSvg(J) {
  const W = 360, H = 800, top = 120, bottom = 740;
  const P = [...Array(13)].map((_, i) => ({ x: 205 + 98 * Math.sin(i * 0.95 + 0.3), y: bottom - (bottom - top) * i / 12 }));
  // Catmull-Rom sampled into a dense polyline, so progress can be cut at any fraction of a segment.
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
  };
  const seg = (i) => { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(12, i + 2)]; return [...Array(25)].map((_, k) => cr(p0, p1, p2, p3, k / 24)); };
  const all = []; for (let i = 0; i < 12; i++) all.push(...seg(i).slice(i ? 1 : 0));
  const d = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const prog = Math.min(12, J.index * 12 / 100), whole = Math.floor(prog), frac = prog - whole;
  const done = [];
  for (let i = 0; i < whole; i++) done.push(...seg(i).slice(i ? 1 : 0));
  if (whole < 12 && frac > 0) { const sg = seg(whole); done.push(...sg.slice(whole ? 1 : 0, Math.max(2, Math.round(frac * 24) + 1))); }
  const here = done.length ? done[done.length - 1] : P[0];
  const bandY = (st) => st >= 12 ? 0 : (P[st].y + P[st - 1].y) / 2;
  const bands = [
    { r: REGIONS[0], y1: H, y2: bandY(REGIONS[1].from) }, { r: REGIONS[1], y1: bandY(REGIONS[1].from), y2: bandY(REGIONS[2].from) },
    { r: REGIONS[2], y1: bandY(REGIONS[2].from), y2: bandY(REGIONS[3].from) }, { r: REGIONS[3], y1: bandY(REGIONS[3].from), y2: 0 }
  ];
  return `<svg viewBox="0 0 ${W} ${H}" class="route-svg" role="img" aria-label="המסלול: תחנה ${J.station} מתוך 12">
    <defs>
      ${bands.map((b, i) => `<clipPath id="rc${i}"><circle cx="34" cy="${(b.y1 + b.y2) / 2}" r="20"/></clipPath>`).join('')}
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    ${bands.map((b, i) => `<rect x="0" y="${Math.min(b.y1, b.y2)}" width="${W}" height="${Math.abs(b.y1 - b.y2)}" class="band ${i <= J.regionIdx ? 'open' : ''} b${i}"/>
      ${i ? `<line x1="12" x2="${W - 12}" y1="${b.y1}" y2="${b.y1}" class="band-line"/>` : ''}
      <image href="${b.r.img}" x="${34 - 34}" y="${(b.y1 + b.y2) / 2 - 34}" width="68" height="68" preserveAspectRatio="xMidYMid slice" clip-path="url(#rc${i})" class="band-img ${i <= J.regionIdx ? '' : 'locked'}"/>
      <circle cx="34" cy="${(b.y1 + b.y2) / 2}" r="20" class="band-ring ${i === J.regionIdx ? 'here' : ''}"/>
      <text x="34" y="${(b.y1 + b.y2) / 2 + 36}" text-anchor="middle" class="band-lbl">${esc(b.r.name)}</text>`).join('')}
    <path d="${d(all)}" class="road-edge"/>
    <path d="${d(all)}" class="road"/>
    <path d="${d(all)}" class="road-center"/>
    ${done.length > 1 ? `<path d="${d(done)}" class="route-done" pathLength="1" filter="url(#glow)"/>` : ''}
    ${P.map((p, i) => i === 0 ? `<g class="stop start"><circle cx="${p.x}" cy="${p.y}" r="7"/></g>`
      : i === 12 ? `<g class="stop summit ${J.station >= 12 ? 'done' : ''}"><circle cx="${p.x}" cy="${p.y}" r="13"/><path d="M${p.x - 2} ${p.y + 6} V${p.y - 8} l9 3.5 -9 3.5" class="flag"/></g>`
      : `<g class="stop ${i <= J.station ? 'done' : ''}"><circle cx="${p.x}" cy="${p.y}" r="10"/><text x="${p.x}" y="${p.y + 3.6}" text-anchor="middle">${i}</text></g>`).join('')}
    <g class="me" transform="translate(${here.x.toFixed(1)} ${here.y.toFixed(1)})"><circle r="16" class="me-halo"/><circle r="7" class="me-dot"/></g>
    <g transform="translate(${(here.x > 205 ? here.x - 26 : here.x + 26).toFixed(1)} ${(here.y - 22).toFixed(1)})"><rect x="${here.x > 205 ? -52 : 0}" y="-12" width="52" height="22" rx="11" class="me-tag"/><text x="${here.x > 205 ? -26 : 26}" y="3.5" text-anchor="middle" class="me-tag-t">אתה כאן</text></g>
  </svg>`;
}
