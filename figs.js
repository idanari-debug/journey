// Journey — moving figures (v50). One mannequin, drawn in code: it performs the exercise and the working muscle lights up at the effort.
// No pictures to download, works offline, and every exercise belongs to the same family.
const C = { body: '#DDD8CF', shade: '#B9B4AB', far: '#85827D', farS: '#6D6A66', short: '#50556A', shortF: '#3C404F', shoe: '#F6F3EC', shoeF: '#9C9993', metal: '#7C818E', metalD: '#555A66', pad: '#15161A', padE: '#3E424D', hot: [255, 122, 47] };
const L = { ua: 13.5, fa: 13, th: 19, sh: 18.5 };
const mix = (a, b, t) => a + (b - a) * t, rad = (d) => d * Math.PI / 180;
const at = (p, deg, l) => [p[0] + Math.sin(rad(deg)) * l, p[1] + Math.cos(rad(deg)) * l]; // 0 = straight down, 90 = to the right
function ik(a, b, l1, l2, dir) {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || .01; const m = l1 + l2 - .05;
  if (d > m) { b = [a[0] + dx * m / d, a[1] + dy * m / d]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = m; }
  d = Math.max(d, Math.abs(l1 - l2) + .1);
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), ux = dx / d, uy = dy / d;
  return [[a[0] + ux * k - uy * h * dir, a[1] + uy * k + ux * h * dir], b];
}
const hot = (a) => `rgba(${C.hot},${a})`;

function pen(g) {
  const limb = (a, b, r1, r2, fill) => {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]), h = Math.PI / 2;
    g.beginPath(); g.arc(a[0], a[1], r1, t + h, t - h); g.arc(b[0], b[1], r2, t - h, t + h); g.closePath(); g.fillStyle = fill; g.fill();
  };
  const line = (p, w, col) => { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.lineWidth = w; g.strokeStyle = col; g.lineCap = g.lineJoin = 'round'; g.stroke(); };
  const dot = (p, r, col) => { g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = col; g.fill(); };
  // a muscle lying on a segment, a little to one side of it
  const muscle = (a, b, off, len, wid, e, pos = .5) => {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]), x = mix(a[0], b[0], pos) - Math.sin(t) * off, y = mix(a[1], b[1], pos) + Math.cos(t) * off;
    g.beginPath(); g.ellipse(x, y, len, wid * (1 + e * .18), t, 0, 7); g.fillStyle = hot(.42 + .58 * e); g.fill();
  };
  return {
    g, limb, line, dot, muscle,
    bar: (...p) => { line(p, 2.6, C.metalD); line(p, 1.3, C.metal); },
    cable: (...p) => line(p, .8, '#B8BDC9'),
    pad: (a, b, w = 5) => { line([a, b], w + 1.4, C.padE); line([a, b], w, C.pad); },
    disc: (p, r) => { dot(p, r, C.padE); dot(p, r - .9, C.pad); dot(p, r * .3, C.metal); },
    wheel: (p) => { dot(p, 2.6, C.metal); dot(p, 1.2, C.pad); },
    grip: (p) => { dot(p, 2.3, C.pad); dot(p, 1.2, C.metal); },
    stack: (x, y, t, n = 6) => { for (let i = 0; i < n; i++) { const up = i < 3 ? t * 9 : 0; g.fillStyle = i < 3 ? C.metal : C.metalD; g.fillRect(x - 5, y + i * 3.6 - up, 10, 2.8); } },
    floor: (y) => { const f = g.createLinearGradient(6, 0, 94, 0); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(.5, 'rgba(255,255,255,.2)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(6, y, 88, .9); }
  };
}

// ---------- side view ----------
function side(d, P, m, e, props) {
  const { limb, dot, muscle, g } = d, { hip, sho } = P, on = (k) => m.includes(k);
  const ax = [sho[0] - hip[0], sho[1] - hip[1]], al = Math.hypot(...ax), u = [ax[0] / al, ax[1] / al], n = P.flip ? [u[1], -u[0]] : [-u[1], u[0]]; // n = the front of the body
  const arm = (h, a) => a ? [at(sho, a[0], L.ua), at(at(sho, a[0], L.ua), a[1], L.fa)] : ik(sho, h, L.ua, L.fa, P.e ?? 1);
  const leg = (f, l) => l ? [at(hip, l[0], L.th), at(at(hip, l[0], L.th), l[1], L.sh)] : ik(hip, f, L.th, L.sh, P.k ?? -1);
  const [el, ha] = arm(P.hand, P.arm), [kn, fo] = leg(P.foot, P.leg), [el2, ha2] = arm(P.hand2 || P.hand, P.arm2 || P.arm), [kn2, fo2] = leg(P.foot2 || P.foot, P.leg2 || P.leg);
  const J = { el, ha, kn, fo, hip, sho, ha2, fo2 }, shift = (p, x = 1.8, y = -.9) => [p[0] + x, p[1] + y];
  const foot = (k, f, fa, col) => { const a = fa ?? 90, t = at(f, a, 6.4), hl = at(f, a - 180, 1.6); limb([hl[0], hl[1] + 1.1], [t[0], t[1] + 1.4], 2.3, 1.7, col); };
  props?.(d, J, 'back');
  // far side
  foot(shift(kn2), shift(fo2), P.fa2 ?? P.fa, C.shoeF); limb(shift(kn2), shift(fo2), 3, 2, C.far); limb(shift(hip), shift(kn2), 4.6, 3.2, C.shortF);
  limb(shift(sho), shift(el2), 2.9, 2.3, C.far); limb(shift(el2), shift(ha2), 2.3, 1.7, C.farS); dot(shift(ha2), 1.9, C.far);
  // torso
  const pt = (k, f) => [hip[0] + ax[0] * k + n[0] * f, hip[1] + ax[1] * k + n[1] * f];
  const a0 = pt(-.06, 4.4), a1 = pt(.38, 4.3), a2 = pt(.78, 6.4), a3 = pt(1.08, 2.6), b3 = pt(1.1, -2.6), b2 = pt(.78, -5.6), b1 = pt(.36, -3.4), b0 = pt(-.06, -5);
  g.beginPath(); g.moveTo(...a0); g.bezierCurveTo(...a1, ...a2, ...a3); g.lineTo(...b3); g.bezierCurveTo(...b2, ...b1, ...b0); g.closePath();
  const sh = g.createLinearGradient(...pt(.5, -6), ...pt(.5, 6)); sh.addColorStop(0, C.shade); sh.addColorStop(.6, C.body); g.fillStyle = sh; g.fill();
  if (on('chest')) muscle(pt(.6, 3.1), pt(.94, 2.9), 0, 4.6, 2.3, e);
  if (on('back')) muscle(pt(.42, -2.1), pt(.96, -2.3), 0, 6.6, 2.2, e);
  if (on('core')) muscle(pt(.08, 2.5), pt(.56, 2.5), 0, 6, 1.8, e);
  if (on('low')) muscle(pt(.05, -2.6), pt(.45, -2.2), 0, 5, 1.7, e);
  // head
  const tilt = P.head || 0, hd = [sho[0] + u[0] * 10.4 + n[0] * (1.4 + tilt), sho[1] + u[1] * 10.4 + n[1] * (1.4 + tilt)];
  limb(sho, hd, 2.9, 2.6, C.shade); g.beginPath(); g.ellipse(hd[0], hd[1], 5.7, 4.9, Math.atan2(u[1], u[0]), 0, 7); g.fillStyle = C.body; g.fill();
  g.save(); g.beginPath(); g.ellipse(hd[0], hd[1], 5.7, 4.9, Math.atan2(u[1], u[0]), 0, 7); g.clip(); dot([hd[0] - n[0] * 2.6 + u[0] * 2.6, hd[1] - n[1] * 2.6 + u[1] * 2.6], 5, '#2E3038'); g.restore();
  props?.(d, J, 'mid');
  // near leg
  foot(kn, fo, P.fa, C.shoe); limb(kn, fo, 3.3, 2.1, C.body);
  if (on('calf')) muscle(kn, fo, P.flip ? -1.3 : 1.3, 5.4, 1.9, e, .36);
  limb(hip, kn, 5.2, 3.5, C.body); limb(hip, [mix(hip[0], kn[0], .55), mix(hip[1], kn[1], .55)], 5.4, 4.5, C.short);
  const q = P.flip ? 1 : -1;
  if (on('legs')) muscle(hip, kn, q * 1.3, 7.4, 2.3, e, .58);
  if (on('ham')) muscle(hip, kn, -q * 1.5, 7.2, 2, e, .58);
  if (on('glute')) muscle(pt(-.12, -3.4), pt(.14, -3.4), 0, 3.9, 2.9, e);
  props?.(d, J, 'mid2');
  // near arm
  limb(sho, el, 3.5, 2.6, C.body); limb(el, ha, 2.6, 1.8, C.body);
  const s = P.as ?? 1;
  if (on('bi')) muscle(sho, el, -s * .8, 4.8, 1.9, e, .55);
  if (on('tri')) muscle(sho, el, s * .9, 5.2, 1.9, e, .5);
  if (on('shoulders')) { dot(sho, 3.9 + e * .4, hot(.42 + .58 * e)); }
  dot(ha, 2.2, C.body);
  props?.(d, J, 'front');
}

// ---------- front view: symmetric unless hands are given one by one ----------
function front(d, P, m, e, props) {
  const { limb, dot, muscle, g } = d, on = (k) => m.includes(k), [cx, hy] = P.hip, sy = P.sho[1], sx = P.sho[0];
  const S = [[sx - 9.6, sy], [sx + 9.6, sy]], H = [[cx - 4.6, hy], [cx + 4.6, hy]], two = (v, c = cx) => Array.isArray(v[0]) ? v : [[c - v[0], v[1]], [c + v[0], v[1]]];
  const hands = two(P.hand, sx), feet = two(P.foot), kn = P.knee && two(P.knee);
  const A = [0, 1].map(i => ik(S[i], hands[i], L.ua, L.fa, (i ? 1 : -1) * (P.e ?? 1))), G = [0, 1].map(i => kn ? [kn[i], feet[i]] : [[mix(H[i][0], feet[i][0], .5) + (i ? 1 : -1), mix(H[i][1], feet[i][1], .51)], feet[i]]);
  const J = { ha: A.map(a => a[1]), el: A.map(a => a[0]), fo: feet, kn: G.map(k => k[0]), hip: P.hip, sho: P.sho };
  props?.(d, J, 'back');
  for (const i of [0, 1]) {
    const [k, f] = G[i], o = i ? 1 : -1; limb([f[0], f[1] + 1], [f[0] + o * 1.6, f[1] + 3.2], 2.2, 2.5, C.shoe); limb(k, f, 3.3, 2.1, i ? C.body : C.shade);
    limb(H[i], k, 5, 3.6, i ? C.body : C.shade); limb(H[i], [mix(H[i][0], k[0], .5), mix(H[i][1], k[1], .5)], 5.2, 4.7, C.short);
    if (on('legs')) muscle(H[i], k, 0, P.knee ? 5 : 6.6, 2.4, e, .62);
    if (on('inner')) muscle(H[i], k, o * 1.6, 6, 1.7, e, .55);
    if (on('outer')) muscle(H[i], k, -o * 1.8, 6, 1.7, e, .5);
  }
  g.beginPath(); g.moveTo(sx - 11.4, sy - .6); g.quadraticCurveTo(sx, sy - 5.4, sx + 11.4, sy - .6); g.bezierCurveTo(sx + 10.6, mix(sy, hy, .4), cx + 6.6, mix(sy, hy, .6), cx + 7.6, hy + 2); g.lineTo(cx - 7.6, hy + 2); g.bezierCurveTo(cx - 6.6, mix(sy, hy, .6), sx - 10.6, mix(sy, hy, .4), sx - 11.4, sy - .6); g.closePath();
  const sh = g.createLinearGradient(sx - 11, 0, sx + 11, 0); sh.addColorStop(0, C.shade); sh.addColorStop(.5, C.body); sh.addColorStop(1, C.body); g.fillStyle = sh; g.fill();
  const M = (x, y, rx, ry, r = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry * (1 + e * .1), r, 0, 7); g.fillStyle = hot(.42 + .58 * e); g.fill(); };
  if (on('chest')) { M(sx - 4.5, sy + 5, 4.2, 3.3, .18); M(sx + 4.5, sy + 5, 4.2, 3.3, -.18); }
  if (on('back')) { M(sx - 6, sy + 9, 2.7, 7, -.22); M(sx + 6, sy + 9, 2.7, 7, .22); }
  if (on('core')) for (let i = 0; i < 3; i++) { M(mix(sx, cx, .6) - 2.1, mix(sy, hy, .5 + i * .17), 1.8, 1.7); M(mix(sx, cx, .6) + 2.1, mix(sy, hy, .5 + i * .17), 1.8, 1.7); }
  if (on('obl')) { M(mix(sx, cx, .7) - 5.2, mix(sy, hy, .66), 1.6, 4.6, -.1); M(mix(sx, cx, .7) + 5.2, mix(sy, hy, .66), 1.6, 4.6, .1); }
  const hd = [sx + (P.head || 0), sy - 11]; limb([sx, sy - 1], hd, 3.2, 2.8, C.shade); g.beginPath(); g.ellipse(hd[0], hd[1], 4.9, 5.8, 0, 0, 7); g.fillStyle = C.body; g.fill();
  g.save(); g.clip(); g.fillStyle = '#2E3038'; g.fillRect(hd[0] - 6, P.rear ? hd[1] - 7 : hd[1] - 7, 12, P.rear ? 9.5 : 4); g.restore();
  props?.(d, J, 'mid');
  for (const i of [0, 1]) {
    const [el, ha] = A[i], o = i ? 1 : -1; limb(S[i], el, 3.4, 2.6, i ? C.body : C.shade); limb(el, ha, 2.6, 1.8, i ? C.body : C.shade);
    if (on('bi')) muscle(S[i], el, 0, 4.7, 1.9, e, .55);
    if (on('tri')) muscle(S[i], el, o * .8, 4.7, 1.8, e, .5);
    if (on('shoulders')) dot(S[i], 3.8 + e * .4, hot(.42 + .58 * e));
    dot(ha, 2.1, C.body);
  }
  props?.(d, J, 'front');
}

// ---------- the exercises: two poses each, the machine around them, and what works ----------
const seatS = (d, back = true) => { d.bar([38, 66], [38, 84]); d.pad([31, 66.5], [48, 66.5], 4.6); if (back) d.pad([28.4, 34], [29.6, 61], 4.6); };
const SEAT = { hip: [36, 60], sho: [35, 36], foot: [57, 79] };
const STAND = { hip: [46, 52], sho: [46, 27.5], foot: [45, 88] };
const cableF = (x1, y1, x2 = 100 - x1) => (d, J, z) => { if (z === 'back') { d.bar([x1 - 3, 8], [x1 - 3, 91]); d.bar([x2 + 3, 8], [x2 + 3, 91]); } if (z === 'front') { d.cable([x1, y1], J.ha[0]); d.cable([x2, y1], J.ha[1]); d.wheel([x1, y1]); d.wheel([x2, y1]); J.ha.forEach(d.grip); } };
const towerR = (y, x = 88) => (d, J, z) => { if (z === 'back') { d.bar([x + 3, 6], [x + 3, 91]); } if (z === 'front') { d.cable([x, y], J.ha); d.wheel([x, y]); d.grip(J.ha); } };
const X = {
  chestpress: { m: ['chest', 'tri'], fl: 84, A: { ...SEAT, hand: [46, 43], e: 1 }, B: { ...SEAT, hand: [60.5, 40], e: 1 }, p: (d, J, z, t) => { if (z === 'back') { seatS(d); d.stack(17, 58, t); d.bar([20, 12], [20, 84]); d.bar([20, 12], [62, 12]); } if (z === 'front') { d.bar([62, 12], [J.ha[0] + 3, J.ha[1]]); d.pad([J.ha[0], J.ha[1] - 3], [J.ha[0], J.ha[1] + 3], 2.4); } } },
  bench: { m: ['chest', 'tri'], fl: 84, A: { hip: [59, 62], sho: [35, 62], foot: [76, 79], hand: [37, 50], k: -1, e: -1 }, B: { hip: [59, 62], sho: [35, 62], foot: [76, 79], hand: [36, 35.8], k: -1, e: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([20, 69], [64, 69], 5); d.bar([28, 72], [28, 84]); d.bar([58, 72], [58, 84]); d.bar([24, 84], [24, 40]); } if (z === 'front') d.disc(J.ha, 8); } },
  incline: { m: ['chest', 'shoulders'], fl: 86, A: { hip: [52, 66], sho: [34, 49], foot: [72, 81], hand: [42, 40], k: -1, e: -1 }, B: { hip: [52, 66], sho: [34, 49], foot: [72, 81], hand: [44, 25], k: -1, e: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([25, 48], [47, 69], 5); d.pad([48, 73], [60, 73], 5); d.bar([52, 76], [52, 86]); d.bar([34, 60], [30, 86]); } if (z === 'front') d.disc(J.ha, 6.4); } },
  fly: { m: ['chest'], front: 1, fl: 88, A: { hip: [50, 61], sho: [50, 36], hand: [34, 38], foot: [9, 84], knee: [8, 68], e: -1 }, B: { hip: [50, 61], sho: [50, 36], hand: [6, 45], foot: [9, 84], knee: [8, 68], e: -1 }, p: (d, J, z) => { if (z === 'back') { d.bar([50, 8], [50, 88]); d.bar([22, 10], [78, 10]); d.pad([50, 42], [50, 58], 15); d.pad([42, 66], [58, 66], 5); } if (z === 'front') J.ha.forEach((h, i) => { d.bar([i ? 72 : 28, 10], [h[0], h[1] - 7]); d.pad([h[0], h[1] - 7], [h[0], h[1] + 4], 3); }); } },
  cablefly: { m: ['chest'], front: 1, A: { hip: [50, 53], sho: [50, 29], hand: [31, 25], foot: [9, 88], e: 1 }, B: { hip: [50, 53], sho: [50, 29.5], hand: [5, 49], foot: [9, 88], e: -1 }, p: cableF(10, 12) },
  cableflylow: { m: ['chest'], front: 1, A: { hip: [50, 53], sho: [50, 29], hand: [26, 53], foot: [9, 88], e: 1 }, B: { hip: [50, 53], sho: [50, 29], hand: [5, 37], foot: [9, 88], e: -1 }, p: cableF(10, 84) },
  pushup: { m: ['chest', 'tri'], fl: 88, A: { hip: [50.2, 79], sho: [26, 75.5], foot: [86.4, 83], hand: [28, 86], fa: 15, k: 1, e: 1, flip: true, head: 1 }, B: { hip: [52, 70.8], sho: [29, 62], foot: [86.4, 83], hand: [28, 86], fa: 15, k: 1, e: 1, flip: true, head: 1 } },
  pulldown: { m: ['back', 'bi'], fl: 84, A: { ...SEAT, sho: [36, 36], hand: [46, 13], e: 1 }, B: { ...SEAT, sho: [33.5, 36.5], hand: [44, 35], e: 1 }, p: (d, J, z, t) => { if (z === 'back') { seatS(d, false); d.stack(80, 58, t); d.bar([84, 5], [84, 84]); d.bar([84, 5], [45, 5]); d.cable([80, 6], [80, 58 - t * 9]); } if (z === 'mid2') { d.pad([49, 56], [53, 56], 5); } if (z === 'front') { d.cable([45, 5], J.ha); d.wheel([45, 5]); d.pad([J.ha[0] - 3, J.ha[1]], [J.ha[0] + 3, J.ha[1]], 2.4); } } },
  row: { m: ['back', 'bi'], fl: 84, A: { hip: [32, 63], sho: [37, 39], foot: [66, 68], fa: 160, hand: [61, 47], e: 1 }, B: { hip: [32, 63], sho: [30, 38.5], foot: [66, 68], fa: 160, hand: [40, 51], e: 1 }, p: (d, J, z, t) => { if (z === 'back') { d.pad([22, 69.5], [44, 69.5], 4.6); d.bar([32, 72], [32, 84]); d.bar([32, 80], [84, 80]); d.bar([72, 60], [68, 80]); d.stack(86, 58, t); d.bar([86, 40], [86, 80]); } if (z === 'front') { d.cable([84, 50], J.ha); d.wheel([84, 50]); d.pad([J.ha[0], J.ha[1] - 2.6], [J.ha[0], J.ha[1] + 2.6], 2.4); } } },
  bagrow: { m: ['back', 'bi'], A: { hip: [36, 57], sho: [56, 42], foot: [46, 88], hand: [57, 67], e: 1, k: 1 }, B: { hip: [36, 57], sho: [55.5, 41], foot: [46, 88], hand: [47, 53], e: -1, k: 1 }, p: (d, J, z) => { if (z === 'front') d.pad([J.ha[0], J.ha[1] + 3], [J.ha[0], J.ha[1] + 12], 11); } },
  facepull: { m: ['back', 'shoulders'], A: { ...STAND, hand: [71, 30], e: -1, foot2: [52, 88] }, B: { ...STAND, sho: [44.5, 27.5], hand: [54, 26], e: 1, foot2: [52, 88] }, p: towerR(26) },
  pullup: { m: ['back', 'bi'], front: 1, A: { hip: [50, 60], sho: [50, 35.5], hand: [17, 11], foot: [4, 95], rear: 1, e: -1 }, B: { hip: [50, 44], sho: [50, 20], hand: [17, 11], foot: [4, 78], rear: 1, e: -1 }, y: 1, noFloor: 1, p: (d, J, z) => { if (z === 'back') { d.bar([10, 11], [90, 11]); d.bar([10, 11], [10, 96]); d.bar([90, 11], [90, 96]); } if (z === 'front') J.ha.forEach(d.grip); } },
  invrow: { m: ['back', 'bi'], fl: 88, A: { hip: [51, 75], sho: [27, 70], foot: [87, 82], fa: 190, hand: [29, 44], e: -1, k: -1 }, B: { hip: [53.3, 66.4], sho: [31, 56], foot: [87, 82], fa: 190, hand: [29, 44], e: -1, k: -1 }, p: (d, J, z) => { if (z === 'back') { d.bar([12, 14], [12, 88]); d.bar([12, 14], [40, 14]); d.cable([29, 14], [29, 44]); } if (z === 'front') d.grip(J.ha); } },
  backext: { m: ['low', 'glute'], fl: 90, A: { hip: [50, 52], sho: [67, 70], foot: [27, 79], hand: [64, 62], k: 1, e: -1, fa: 60 }, B: { hip: [50, 52], sho: [70, 38], foot: [27, 79], hand: [67, 48], k: 1, e: 1, fa: 60 }, p: (d, J, z) => { if (z === 'back') { d.bar([20, 90], [52, 62]); d.bar([44, 90], [52, 62]); d.pad([46, 62], [56, 57], 6); d.pad([24, 74], [27, 71], 4); } } },
  deadlift: { m: ['low', 'glute', 'ham'], A: { hip: [36, 63], sho: [54, 46], foot: [46, 88], hand: [53, 71], e: 1 }, B: { hip: [46, 52], sho: [46.5, 27.5], foot: [46, 88], hand: [51, 53], e: 1 }, p: (d, J, z) => { if (z === 'front') d.disc([J.ha[0], J.ha[1] + 1], 9.5); } },
  shoulderpress: { m: ['shoulders', 'tri'], front: 1, fl: 88, A: { hip: [50, 62], sho: [50, 38], hand: [17, 31], foot: [9, 85], knee: [8, 69], e: 1 }, B: { hip: [50, 62], sho: [50, 38], hand: [12, 12.5], foot: [9, 85], knee: [8, 69], e: 1 }, p: (d, J, z) => { if (z === 'back') { d.pad([50, 44], [50, 60], 15); d.pad([42, 67], [58, 67], 5); d.bar([22, 24], [22, 88]); d.bar([78, 24], [78, 88]); } if (z === 'front') J.ha.forEach((h, i) => { const o = i ? 1 : -1; d.bar([50 + o * 28, h[1] + 12], [h[0] + o * 5, h[1]], [h[0], h[1]]); d.disc([50 + o * 30, h[1] + 13], 5); d.grip(h); }); } },
  overhead: { m: ['shoulders', 'tri'], front: 1, A: { hip: [50, 53], sho: [50, 30], hand: [17, 25], foot: [8, 88], e: 1 }, B: { hip: [50, 53], sho: [50, 30], hand: [12, 4.5], foot: [8, 88], e: 1 }, y: 3, p: cableF(12, 84) },
  lateral: { m: ['shoulders'], front: 1, A: { hip: [50, 53], sho: [50, 29], hand: [13, 54], foot: [7, 88], e: -1 }, B: { hip: [50, 53], sho: [50, 29], hand: [34.6, 26], foot: [7, 88], e: -1 }, p: (d, J, z) => { if (z === 'front') J.ha.forEach((h) => { d.disc([h[0], h[1] + 1], 4.2); }); } },
  cablelateral: { m: ['shoulders'], front: 1, A: { hip: [50, 53], sho: [50, 29], hand: [[41, 54], [58, 55]], foot: [7, 88], e: -1 }, B: { hip: [50, 53], sho: [50, 29], hand: [[41, 54], [84.4, 26]], foot: [7, 88], e: -1 }, p: (d, J, z) => { if (z === 'back') d.bar([13, 8], [13, 91]); if (z === 'mid') d.cable([16, 84], J.ha[1]); if (z === 'front') { d.wheel([16, 84]); d.grip(J.ha[1]); } } },
  rearfly: { m: ['shoulders', 'back'], front: 1, fl: 88, A: { hip: [50, 61], sho: [50, 36], hand: [5, 42], foot: [9, 84], knee: [8, 68], rear: 1, e: -1 }, B: { hip: [50, 61], sho: [50, 36], hand: [35, 36], foot: [9, 84], knee: [8, 68], rear: 1, e: -1 }, p: (d, J, z) => { if (z === 'back') { d.bar([22, 8], [78, 8]); d.bar([50, 8], [50, 30]); d.pad([42, 66], [58, 66], 5); } if (z === 'front') J.ha.forEach((h, i) => { d.bar([i ? 72 : 28, 8], [h[0], h[1] - 5]); d.grip(h); }); } },
  curl: { m: ['bi'], A: { ...STAND, arm: [6, 22] }, B: { ...STAND, arm: [14, 158] }, p: towerR(84) },
  dbcurl: { m: ['bi'], A: { ...STAND, arm: [3, 16] }, B: { ...STAND, arm: [12, 156] }, p: (d, J, z) => { if (z === 'front') d.disc(J.ha, 4.6); } },
  preacher: { m: ['bi'], fl: 84, A: { ...SEAT, sho: [38, 36], arm: [48, 62] }, B: { ...SEAT, sho: [38, 36], arm: [48, 176] }, p: (d, J, z) => { if (z === 'back') { seatS(d, false); d.bar([56, 54], [56, 84]); } if (z === 'mid2') d.pad([44, 47], [56, 57], 4.4); if (z === 'front') { d.bar([J.el[0] + 6, J.el[1] + 4], J.ha); d.grip(J.ha); } } },
  pushdown: { m: ['tri'], A: { ...STAND, arm: [8, 118] }, B: { ...STAND, arm: [4, 10] }, p: towerR(10, 76) },
  dip: { m: ['tri', 'chest'], A: { hip: [47, 63], sho: [51, 39.5], hand: [47, 52], leg: [22, -58], e: 1 }, B: { hip: [46, 50.5], sho: [48, 26], hand: [47, 52], leg: [14, -52], e: 1 }, p: (d, J, z) => { if (z === 'back') { d.bar([40, 53], [74, 53]); d.bar([72, 53], [72, 91]); } if (z === 'front') { d.bar([34, 54], [66, 54]); d.bar([64, 54], [64, 91]); d.dot(J.ha, 2.2, C.body); } } },
  seateddip: { m: ['chest', 'tri'], fl: 84, A: { ...SEAT, hand: [45, 47], e: 1 }, B: { ...SEAT, hand: [44, 60.5], e: 1 }, p: (d, J, z, t) => { if (z === 'back') { seatS(d); d.stack(82, 58, t); d.bar([82, 30], [82, 84]); } if (z === 'front') { d.bar([82, 40], [J.ha[0], J.ha[1]]); d.grip(J.ha); } } },
  benchdip: { m: ['tri'], fl: 88, A: { hip: [44, 74], sho: [40, 50.5], hand: [30, 62], foot: [74, 84], e: 1, k: -1 }, B: { hip: [40, 62], sho: [36, 38], hand: [30, 62], foot: [74, 84], e: 1, k: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([12, 66], [32, 66], 5); d.bar([16, 69], [16, 88]); d.bar([28, 69], [28, 88]); } } },
  legpress: { m: ['legs', 'glute'], fl: 90, A: { hip: [38, 74], sho: [19, 58.5], foot: [58, 57], fa: 135, hand: [36, 78], e: -1 }, B: { hip: [38, 74], sho: [19, 58.5], foot: [66, 47], fa: 135, hand: [36, 78], e: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([11, 58], [31, 76], 5); d.pad([32, 80], [44, 80], 5); d.bar([34, 83], [34, 90]); d.bar([46, 88], [94, 32]); d.bar([90, 38], [90, 90]); } if (z === 'mid') { const f = J.fo; d.pad([f[0] - 3, f[1] - 10], [f[0] + 12, f[1] + 8], 3.4); d.disc([f[0] + 11, f[1] - 6], 8.5); } } },
  legpressh: { m: ['legs', 'glute'], fl: 86, A: { hip: [34, 66], sho: [26, 43], foot: [59, 60], fa: 175, hand: [38, 68], e: 1 }, B: { hip: [34, 66], sho: [26, 43], foot: [70, 60], fa: 175, hand: [38, 68], e: 1 }, p: (d, J, z) => { if (z === 'back') { d.pad([19, 43], [27, 68], 5); d.pad([28, 72], [42, 72], 5); d.bar([34, 75], [34, 86]); d.bar([20, 82], [90, 82]); } if (z === 'mid') { d.pad([J.fo[0] + 4.6, 48], [J.fo[0] + 4.6, 72], 3.4); d.bar([J.fo[0] + 5, 72], [J.fo[0] + 5, 82]); } } },
  hack: { m: ['legs', 'glute'], fl: 91, A: { hip: [50, 69], sho: [39, 47], foot: [63, 84], fa: 100, hand: [48, 41], e: 1 }, B: { hip: [42, 53.5], sho: [31, 31.5], foot: [63, 84], fa: 100, hand: [40, 26], e: 1 }, p: (d, J, z) => { if (z === 'back') { d.bar([20, 12], [57, 86]); d.bar([20, 12], [16, 91]); d.pad([J.sho[0] - 7.6, J.sho[1] - 2], [J.hip[0] - 7, J.hip[1] + 1], 5); d.disc([J.hip[0] - 12, J.hip[1] - 2], 7.4); d.bar([58, 90], [76, 86]); } if (z === 'front') d.pad([J.sho[0] - 1, J.sho[1] - 5.4], [J.sho[0] + 5, J.sho[1] - 5.4], 3.2); } },
  legext: { m: ['legs'], fl: 86, A: { hip: [36, 60], sho: [33, 36], leg: [90, 6], hand: [42, 61], e: 1, fa: 90 }, B: { hip: [36, 60], sho: [33, 36], leg: [90, 80], hand: [42, 61], e: 1, fa: 165 }, p: (d, J, z) => { if (z === 'back') { seatS(d); d.pad([31, 66.5], [51, 66.5], 4.6); d.bar([54, 64], [54, 86]); } if (z === 'front') { const a = Math.atan2(J.fo[1] - J.kn[1], J.fo[0] - J.kn[0]), q = [J.fo[0] - Math.cos(a) * 3 + Math.sin(a) * 4.4, J.fo[1] - Math.sin(a) * 3 - Math.cos(a) * 4.4]; d.disc(q, 3.4); } } },
  legcurl: { m: ['ham'], fl: 86, A: { hip: [36, 60], sho: [33, 36], leg: [90, 78], hand: [42, 61], e: 1, fa: 160 }, B: { hip: [36, 60], sho: [33, 36], leg: [90, -22], hand: [42, 61], e: 1, fa: 80 }, p: (d, J, z) => { if (z === 'back') { seatS(d); d.pad([31, 66.5], [49, 66.5], 4.6); } if (z === 'mid2') d.pad([48, 54.5], [53, 54.5], 4); if (z === 'front') { const a = Math.atan2(J.fo[1] - J.kn[1], J.fo[0] - J.kn[0]); d.disc([J.fo[0] - Math.cos(a) * 3 - Math.sin(a) * 4.4, J.fo[1] - Math.sin(a) * 3 + Math.cos(a) * 4.4], 3.4); } } },
  squat: { m: ['legs', 'glute'], A: { hip: [35, 69], sho: [49, 48.5], foot: [46, 88], hand: [47, 46], e: -1 }, B: { hip: [46, 52], sho: [46.5, 27.5], foot: [46, 88], hand: [43.5, 26], e: -1 }, p: (d, J, z) => { if (z === 'front') d.disc([J.sho[0] - 5, J.sho[1] - 1], 7.6); } },
  jump: { m: ['legs', 'glute', 'calf'], A: { hip: [36, 70], sho: [50, 50], foot: [46, 88], hand: [34, 62], e: -1 }, B: { hip: [47, 45], sho: [48, 21], foot: [44, 80], fa: 35, hand: [61, 1], e: -1 }, y: 3 },
  lunge: { m: ['legs', 'glute'], A: { hip: [44, 66], sho: [44, 41.5], foot: [61, 88], leg2: [-8, -72], fa2: 40, hand: [45, 66], e: 1 }, B: { hip: [44, 54], sho: [44, 29.5], foot: [58, 88], foot2: [28, 84], fa2: 50, hand: [45, 55], e: 1 }, p: (d, J, z) => { if (z === 'front') d.disc(J.ha, 4.4); } },
  adductor: { m: ['inner'], front: 1, fl: 88, A: { hip: [50, 61], sho: [50, 37], hand: [12, 61], foot: [24, 84], knee: [22, 67], e: -1 }, B: { hip: [50, 61], sho: [50, 37], hand: [12, 61], foot: [7, 85], knee: [7, 69], e: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([50, 43], [50, 58], 15); d.pad([40, 67], [60, 67], 5); } if (z === 'front') J.kn.forEach((k, i) => d.pad([k[0] + (i ? -5 : 5), k[1] - 4], [k[0] + (i ? -5 : 5), k[1] + 6], 3)); } },
  abductor: { m: ['outer'], front: 1, fl: 88, A: { hip: [50, 61], sho: [50, 37], hand: [12, 61], foot: [8, 85], knee: [8, 69], e: -1 }, B: { hip: [50, 61], sho: [50, 37], hand: [12, 61], foot: [24, 84], knee: [22, 67], e: -1 }, p: (d, J, z) => { if (z === 'back') { d.pad([50, 43], [50, 58], 15); d.pad([40, 67], [60, 67], 5); } if (z === 'front') J.kn.forEach((k, i) => d.pad([k[0] + (i ? 5 : -5), k[1] - 4], [k[0] + (i ? 5 : -5), k[1] + 6], 3)); } },
  calf: { m: ['calf'], A: { hip: [46, 50], sho: [46, 25.5], foot: [44, 86], fa: 102, hand: [54, 22], e: 1 }, B: { hip: [47, 43.5], sho: [47, 19], foot: [45, 79.5], fa: 48, hand: [55, 15.5], e: 1 }, fl: 91, y: 2, p: (d, J, z) => { if (z === 'back') { d.bar([72, 8], [72, 91]); d.pad([46, 87.5], [58, 87.5], 4); } if (z === 'front') { d.bar([72, J.sho[1] - 5], [J.sho[0], J.sho[1] - 5]); d.pad([J.sho[0] - 3, J.sho[1] - 5], [J.sho[0] + 4, J.sho[1] - 5], 3.6); } } },
  bridge: { m: ['glute', 'ham'], fl: 88, A: { hip: [48, 81], sho: [24, 82], foot: [70, 84], hand: [44, 86], k: -1, e: 1 }, B: { hip: [46, 66], sho: [24, 80], foot: [70, 84], hand: [44, 86], k: -1, e: 1 }, p: (d, J, z) => { if (z === 'front') d.disc([J.hip[0] + 1, J.hip[1] - 6], 6.4); } },
  cablecrunch: { m: ['core'], A: { hip: [38, 66], sho: [47, 43.5], leg: [6, -92], hand: [57, 34], e: 1, fa: -80 }, B: { hip: [37, 67], sho: [57, 56], leg: [6, -92], hand: [68, 55], e: 1, fa: -80, head: 3 }, p: (d, J, z) => { if (z === 'back') { d.bar([82, 6], [82, 91]); d.bar([82, 6], [66, 6]); } if (z === 'front') { d.cable([66, 7], J.ha); d.wheel([66, 7]); d.grip(J.ha); } } },
  woodchop: { m: ['obl', 'core'], front: 1, A: { hip: [50, 53], sho: [47, 29.5], hand: [[25, 20], [27.5, 21.5]], foot: [11, 88], head: -2, e: 1 }, B: { hip: [50, 53], sho: [53, 30.5], hand: [[66, 53], [69, 53]], foot: [11, 88], head: 2, e: 1 }, p: (d, J, z) => { if (z === 'back') d.bar([10, 6], [10, 91]); if (z === 'front') { d.cable([13, 10], J.ha[0]); d.wheel([13, 10]); d.grip(J.ha[1]); } } },
  crunch: { m: ['core'], fl: 88, A: { hip: [46, 80], sho: [22, 79], foot: [70, 84], hand: [15, 71], k: -1, e: 1 }, B: { hip: [46, 80], sho: [27, 64.5], foot: [70, 84], hand: [21, 55], k: -1, e: 1, head: 2 } },
  legtuck: { m: ['core'], fl: 88, A: { hip: [42, 64], sho: [26, 45.5], leg: [84, 78], hand: [28, 66], e: 1, fa: 150 }, B: { hip: [42, 64], sho: [33, 41.5], leg: [138, 40], hand: [30, 66], e: 1, fa: 110 }, p: (d, J, z) => { if (z === 'back') { d.pad([22, 71], [52, 71], 5); d.bar([27, 74], [27, 88]); d.bar([47, 74], [47, 88]); } } },
  abmachine: { m: ['core'], fl: 84, A: { ...SEAT, hand: [43, 28], e: 1 }, B: { ...SEAT, sho: [48, 39], hand: [58, 35], e: 1, head: 3 }, p: (d, J, z) => { if (z === 'back') { seatS(d); d.bar([24, 20], [24, 84]); } if (z === 'front') { d.bar([24, 22], [J.ha[0] - 6, J.ha[1] - 12], J.ha); d.grip(J.ha); } } },
  kneeraise: { m: ['core'], A: { hip: [50, 57], sho: [50, 33], leg: [2, -6], hand: [52, 7.5], e: 1, fa: 50 }, B: { hip: [51, 56], sho: [49, 32.5], leg: [112, 14], hand: [52, 7.5], e: 1, fa: 60 }, noFloor: 1, p: (d, J, z) => { if (z === 'back') { d.bar([30, 7], [74, 7]); d.bar([30, 7], [30, 96]); } if (z === 'front') d.grip(J.ha); } },
  abwheel: { m: ['core'], fl: 88, A: { hip: [35, 66], sho: [51, 48], leg: [8, -92], hand: [55, 73], e: 1, fa: -80 }, B: { hip: [42, 69], sho: [62, 60], leg: [-34, -88], hand: [81, 78], e: 1, fa: -80 }, p: (d, J, z) => { if (z === 'front') { d.disc([J.ha[0], J.ha[1] + 1.5], 7.6); d.dot(J.ha, 2.2, C.body); } } },
  plank: { m: ['core'], fl: 88, A: { hip: [52.6, 77], sho: [29, 71], foot: [88, 83], arm: [0, -86], fa: 15, k: 1, flip: true, head: 1 }, B: { hip: [52.6, 75.4], sho: [29, 70.4], foot: [88, 83], arm: [0, -86], fa: 15, k: 1, flip: true, head: 1 } },
  body: { m: [], front: 1, A: { hip: [50, 53], sho: [50, 29], hand: [21, 47], foot: [8, 88], e: 1 }, B: { hip: [50, 53], sho: [50, 28.4], hand: [20, 45], foot: [8, 88], e: 1 } }
};
const GEN = { chest: ['chest'], back: ['back'], shoulders: ['shoulders'], arms: ['bi'], legs: ['legs'], core: ['core'] };

// walking: a gait cycle instead of two poses
function walk(d, ph, tread) {
  const up = tread ? -9 : 0, base = 88 + up * .4, bob = Math.sin(ph * 2) * .8, hip = [48, 52.4 + bob + up * .4];
  const stride = (p) => { const s = Math.sin(p), l = Math.max(0, Math.cos(p)); return [hip[0] + s * 13.5, base - l * 6 + (tread ? -s * 1.6 : 0)]; };
  const sw = (p) => [Math.sin(p) * 26, Math.sin(p) * 26 + 34];
  const P = { hip, sho: [hip[0] + 2, hip[1] - 24.4], foot: stride(ph), foot2: stride(ph + Math.PI), arm: sw(ph + Math.PI), arm2: sw(ph), fa: 90 - Math.max(0, Math.cos(ph)) * 26 + Math.sin(ph) * 14, fa2: 90 - Math.max(0, Math.cos(ph + Math.PI)) * 26 + Math.sin(ph + Math.PI) * 14, k: -1 };
  side(d, P, ['legs', 'calf'], .45 + .35 * Math.sin(ph * 2), (q, J, z) => {
    if (z !== 'back') return;
    if (tread) { q.pad([20, 90], [80, 86], 4.4); const g = q.g; g.save(); g.setLineDash([3, 5]); g.lineDashOffset = ph * 6; q.line([[21, 87.4], [79, 83.4]], .9, C.metal); g.restore(); q.bar([78, 86], [84, 38]); q.bar([84, 42], [70, 45]); q.pad([81, 36], [88, 40], 3.4); }
    else { const g = q.g; g.save(); g.setLineDash([9, 7]); g.lineDashOffset = ph * 6; q.line([[6, 92], [94, 92]], 1, 'rgba(255,255,255,.22)'); g.restore(); }
  });
}

const ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
// one repetition: up, a short hold, a slower way down, a short rest
export function beat(s, T = 3) { const k = (s % T) / T; return k < .3 ? ease(k / .3) : k < .42 ? 1 : k < .86 ? 1 - ease((k - .42) / .44) : 0; }
const lerp = (a, b, t) => Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : typeof a === 'number' && typeof b === 'number' ? mix(a, b, t) : t < .5 ? a : b;
export function drawFig(cv, key, s, still = false) {
  const px = cv.width, g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.scale(px / 100, px / 100);
  const d = pen(g), [name, gen] = key.split(':'), x = X[name];
  if (name === 'walk' || name === 'treadmill') { walk(d, still ? .9 : s * 5.4, name === 'treadmill'); return; }
  if (!x) return;
  const t = still ? .82 : beat(s), P = {}; for (const k of new Set([...Object.keys(x.A), ...Object.keys(x.B)])) P[k] = k in x.A && k in x.B ? lerp(x.A[k], x.B[k], t) : x.A[k] ?? x.B[k];
  if (x.y) g.translate(0, x.y);
  if (!x.noFloor) d.floor(x.fl || 91.6);
  (x.front ? front : side)(d, P, gen ? GEN[gen] || [] : x.m, name === 'body' ? .55 + .45 * t : t, x.p && ((q, J, z) => x.p(q, J, z, t)));
}
export const FIGS = [...Object.keys(X).filter(k => k !== 'body'), 'walk', 'treadmill'];

// ---------- which figure fits a name, in Hebrew or in English. The first rule that matches wins ----------
const has = (...r) => (n) => r.every(q => q.test(n)), cab = /כבל|cable|פולי|קרוס|cross/i;
const RULES = [
  ['treadmill', has(/הליכון|treadmill/i)], ['walk', has(/הליכ|walk/i, /^(?!.*(איכר|farmer))/i)],
  ['jump', has(/קפיצ|jump/i)], ['kneeraise', has(/הרמות? ?(ברכ|רגל)|תלי|knee ?raise|leg ?raise|hanging/i)], ['legtuck', has(/כינוס|קצה ספסל.*(רגל|בטן)|leg ?tuck|v-?up|knee ?tuck/i)], ['abwheel', has(/גלגל|wheel|rollout/i)], ['plank', has(/פלאנק|פלנק|plank/i)],
  ['woodchop', has(/אלכסון.*(כבל|בטן)|בטן.*(אלכסון|צד)|חוטב|wood ?chop|oblique|russian/i)], ['cablecrunch', has(/בטן|crunch/i, cab)], ['abmachine', has(/בטן|crunch|ab(s|dominal)?\b/i, /מכשיר|מכונה|machine/i)], ['crunch', has(/בטן|crunch|sit ?-?up/i)],
  ['hack', has(/hack|האק/i)], ['legext', has(/פשיטת ?(ברכ|רגל)|leg ?ext|knee ?ext/i)], ['legcurl', has(/כפיפת ?(ברכ|רגל)|leg ?curl|ham(string)?/i)], ['legpressh', has(/(לחיצ|leg ?press).*(ישיב|אופק|seated|horizontal)|seated leg ?press/i)], ['legpress', has(/לחיצת? ?רגל|leg ?press|רגל.*(זווית|אלכסונ)/i)],
  ['adductor', has(/מקרב|adduct/i)], ['abductor', has(/מרחיק|abduct/i)], ['calf', has(/תאומ|שוק|calf|calves/i)], ['bridge', has(/גשר|hip ?thrust|אגן|ישבן|glute|bridge/i)], ['lunge', has(/מכרע|מפוצל|לאנג|lunge|bulgarian|split/i)], ['squat', has(/סקוו?א?ט|squat/i)], ['deadlift', has(/דדליפט|דד ליפט|מתים|deadlift|rdl|romanian/i)], ['backext', has(/פשיטת גו|זוקפ|back ?ext|hyper/i)],
  ['benchdip', has(/(יד אחורית|dip|מקביל).*(ספסל|כיסא|bench)|bench ?dip/i)], ['seateddip', has(/(dip|מקביל).*(seated|מכשיר|ישיב|machine)|seated ?dip/i)], ['dip', has(/מקביל|\bdips?\b/i)],
  ['invrow', has(/חתירה הפוכה|סמיכ.*הפוכ|inverted|trx/i)], ['pushup', has(/שכיב|push ?-?up/i)], ['pullup', has(/^(?!.*(משיכה|מתחת)).*מתח|pull ?-?up|chin ?-?up/i)],
  ['facepull', has(/שכמ|face ?pull/i)], ['pulldown', has(/פולי עליון|pull ?-?down|lat\b|משיכ.*(למטה|עליונה)/i)], ['bagrow', has(/חתיר.*תיק/i)], ['row', has(/חתיר|\brow/i)],
  ['rearfly', has(/פרפר הפוך|כתף אחורית|rear|reverse fly/i)], ['cableflylow', has(/(פרפר|fly|חזה).*(מלמטה|low)/i)], ['cablefly', has(/פרפר|fly|flies/i, cab)], ['fly', has(/פרפר|fly|flies|pec|butterfly/i)],
  ['incline', has(/(חזה|bench|press|לחיצ).*(שיפוע|incline)|incline/i)], ['bench', has(/חזה.*(מוט|ספסל|משקול)|bench|barbell press/i)], ['chestpress', has(/חזה|chest/i)],
  ['cablelateral', has(/הרחק|lateral/i, cab)], ['lateral', has(/הרחק|lateral|side raise/i)], ['overhead', has(/מעל הראש|overhead|כתפ/i, /כבל|cable/i)], ['shoulderpress', has(/כתפ|shoulder|מעל הראש|overhead|military/i)],
  ['pushdown', has(/אחורית|פשיטת מרפק|tricep|push ?-?down/i)], ['preacher', has(/(כפיפת מרפק|curl|קדמית|קידמית).*(מכשיר|machine|כומר)|preacher/i)], ['curl', has(/כפיפת מרפק|קי?דמית|curl|bicep/i, cab)], ['dbcurl', has(/כפיפת מרפק|קי?דמית|curl|bicep/i)]
];
export function figFor(name, muscle) { const n = String(name || ''); return RULES.find(([, f]) => f(n))?.[0] || `body:${muscle || 'none'}`; }

// ---------- playing: only figures that are on screen move, and none when the phone asks for less motion ----------
const live = new Set(); let raf = 0, t0 = 0, lastT = 0;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = new IntersectionObserver((es) => { for (const e of es) { e.target._on = e.isIntersecting; } kick(); });
function kick() { if (!raf && live.size && !calm()) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0; t0 ||= now;
  for (const c of live) if (!c.isConnected) { live.delete(c); seen.unobserve(c); }
  if (![...live].some(c => c._on)) return;
  if (now - lastT > 30) { lastT = now; for (const c of live) if (c._on) drawFig(c, c.dataset.fig, (now - t0) / 1000 + c._ph); }
  raf = requestAnimationFrame(frame);
}
export const figHtml = (key, cls = '') => `<canvas class="fig ${cls}" data-fig="${key}" aria-hidden="true"></canvas>`;
export function playFigs(root) {
  root.querySelectorAll('canvas.fig').forEach((c, i) => {
    const w = Math.round((c.clientWidth || 58) * Math.min(3, devicePixelRatio || 1)); c.width = c.height = w; c._ph = i * .37;
    drawFig(c, c.dataset.fig, 0, true); live.add(c); seen.observe(c);
  });
  kick();
}
// Names for choosing a figure by hand, grouped by the muscle it works.
export const FIG_HE = { chestpress: 'לחיצת חזה', bench: 'לחיצה על ספסל', incline: 'לחיצה בשיפוע', fly: 'פרפר במכשיר', cablefly: 'פרפר בכבל', cableflylow: 'פרפר מלמטה', pushup: 'שכיבות סמיכה', seateddip: 'מקבילים במכשיר',
  pulldown: 'פולי עליון', row: 'חתירה בישיבה', bagrow: 'חתירה עם תיק', facepull: 'משיכה לשכמות', pullup: 'מתח', invrow: 'חתירה הפוכה', backext: 'פשיטת גו', deadlift: 'דדליפט', shoulderpress: 'לחיצת כתפיים', overhead: 'לחיצה בכבל', lateral: 'הרחקה לצד', cablelateral: 'הרחקה בכבל', rearfly: 'פרפר הפוך',
  curl: 'יד קדמית בכבל', dbcurl: 'יד קדמית במשקולת', preacher: 'יד קדמית במכשיר', pushdown: 'יד אחורית בכבל', dip: 'מקבילים', benchdip: 'יד אחורית על ספסל', legpress: 'לחיצת רגליים בזווית', legpressh: 'לחיצת רגליים בישיבה', hack: 'האק סקוואט', legext: 'פשיטת ברכיים', legcurl: 'כפיפת ברכיים', squat: 'סקוואט', jump: 'קפיצות סקוואט', lunge: 'מכרעים', adductor: 'מקרבים', abductor: 'מרחיקים', calf: 'תאומים', bridge: 'גשר אגן',
  cablecrunch: 'בטן בכבל', woodchop: 'בטן באלכסון', crunch: 'כפיפות בטן', legtuck: 'כינוס רגליים', abmachine: 'בטן במכשיר', kneeraise: 'הרמות ברכיים', abwheel: 'גלגל בטן', plank: 'פלאנק', walk: 'הליכה', treadmill: 'הליכון' };
const GROUP = { chest: 'chest', back: 'back', low: 'back', shoulders: 'shoulders', bi: 'arms', tri: 'arms', legs: 'legs', ham: 'legs', glute: 'legs', calf: 'legs', inner: 'legs', outer: 'legs', core: 'core', obl: 'core' };
export const figMuscle = (key) => GROUP[X[key]?.m[0]] || null;
