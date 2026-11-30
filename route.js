// Journey — "המסלול": the Journey Index, 12 stations, charts, health guards and quality of the road.
import { store } from './data.js';
import { journeyIndex, weekly, trendSeries, guards, roadQuality, forecast, goals, REGIONS, calibration, strength, targets } from './engine.js';
import { esc, fmtNum, fmtDay, lineChart } from './ui.js';
import { openMeasure } from './measure.js';

export function renderRoute(view) {
  const J = journeyIndex(), G = goals(), wk = weekly(), q = roadQuality(), fc = forecast(), gs = guards(), cal = calibration(), st = strength(), T = targets();
  // Station path: a winding trail with 12 stops.
  const pts = [...Array(13)].map((_, i) => ({ x: 30 + (i % 2 ? 260 : 60) + Math.sin(i) * 18, y: 560 - i * 44 }));
  const path = pts.map((p, i) => i ? `S${(pts[i - 1].x + p.x) / 2} ${p.y + 22} ${p.x} ${p.y}` : `M${p.x} ${p.y}`).join(' ');
  const comps = Object.entries(J.comps);

  view.innerHTML = `
    <h1 class="screen-title">המסלול</h1>
    <p class="screen-sub">המיקום זז רק משינוי מדוד בגוף. ההרגלים קובעים את הקצב.</p>

    <section class="card index-card">
      <div class="index-big"><span class="num" data-count="${J.index}">0</span><small>מדד המסע</small></div>
      <div class="index-meta">
        <div><b>${esc(J.region.name)}</b> · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></div>
        ${fc?.eta ? `<div class="muted small">בקצב הנוכחי: יעד המותניים בסביבות <span class="num">${esc(fmtDay(fc.eta, { day: 'numeric', month: 'long' }))}</span></div>` : `<div class="muted small">התחזית תופיע אחרי 3 מדידות שבועיות</div>`}
      </div>
    </section>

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

    <section class="card route-card">
      <svg viewBox="0 0 380 600" class="route-svg" aria-label="12 התחנות">
        ${REGIONS.slice(1).map(r => `<line x1="10" x2="370" y1="${pts[r.from].y + 22}" y2="${pts[r.from].y + 22}" class="region-line"/><text x="368" y="${pts[r.from].y + 16}" text-anchor="end" class="region-lbl">${esc(r.name)}</text>`).join('')}
        <text x="368" y="590" text-anchor="end" class="region-lbl">${esc(REGIONS[0].name)}</text>
        <path d="${path}" class="route-path"/>
        <path d="${path}" class="route-done" pathLength="12" style="--done:${12 - J.index * 12 / 100}"/>
        ${pts.map((p, i) => `<g class="stop ${i < J.station ? 'done' : i === J.station ? 'here' : ''}"><circle cx="${p.x}" cy="${p.y}" r="${i === 12 ? 12 : 8}"/>${i ? `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle">${i}</text>` : ''}</g>`).join('')}
      </svg>
    </section>

    <section class="card">
      <div class="card-h"><h2>מותניים</h2><span class="muted small">ס״מ</span></div>
      ${lineChart(wk.filter(w => w.waist != null).map(w => ({ x: w.date, y: w.waist })), { goal: G.goal.waist })}
    </section>
    <section class="card">
      <div class="card-h"><h2>בטן תחתונה</h2><span class="muted small">ס״מ</span></div>
      ${lineChart(wk.filter(w => w.belly != null).map(w => ({ x: w.date, y: w.belly })), { goal: G.goal.belly })}
    </section>
    <section class="card">
      <div class="card-h"><h2>מגמת משקל</h2><span class="muted small">ממוצע 7 ימים, ק״ג</span></div>
      ${lineChart(trendSeries(), { goal: (G.goal.weight_lo + G.goal.weight_hi) / 2 })}
    </section>

    <section class="card">
      <div class="card-h"><h2>כיול אישי</h2><span class="muted small">צריכה מול מגמת משקל</span></div>
      ${cal.ready ? `<div class="macro4 three"><div><b class="num">${fmtNum(cal.maintenance)}</b><small>שמירה משוערת</small></div><div><b class="num">${fmtNum(cal.intake)}</b><small>צריכה ממוצעת</small></div><div><b class="num">${fmtNum(cal.weeklyRate, 2)}</b><small>ק״ג בשבוע</small></div></div>
        <p class="muted small">ההערכה של הארוחות לא צריכה להיות מושלמת: אם היא עקבית, המשקל מכייל אותה. המאמן קובע את היעד מהמספר הזה.</p>`
      : `<p class="muted small">הכיול נבנה מ-7 ימים לפחות עם ארוחות מתועדות ומשקל. יש כרגע <span class="num">${cal.loggedDays}</span>. עד אז היעד הוא <span class="num">${T.kcal_lo}–${T.kcal_hi}</span> קק״ל לפי נוסחה.</p>`}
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
  countUp(view.querySelector('[data-count]'));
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
