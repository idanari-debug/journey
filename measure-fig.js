// Journey — anatomical measuring guides: a front view with the exact landmark, and a side view that shows the tape angle.
// Vector, drawn once per step (the tape draws in once; no looping motion).

const TAPE = (d, back) => `<path d="${back}" class="mf-tape-back"/>
  <path d="${d}" class="mf-tape" pathLength="1"/>
  <path d="${d}" class="mf-ticks"/>`;

// front torso, arms relaxed, waistband of shorts at the bottom
const FRONT = `
  <path class="mf-skin" d="M86 18 L84 48 Q70 54 48 60 Q30 66 28 86 Q24 150 30 236 L44 236 Q40 160 44 104
    Q50 150 54 172 Q50 200 48 250 L152 250 Q150 200 146 172 Q150 150 156 104 Q160 160 156 236 L170 236
    Q176 150 172 86 Q170 66 152 60 Q130 54 116 48 L114 18 Z"/>
  <path class="mf-shorts" d="M48 226 Q100 238 152 226 L152 250 L48 250 Z"/>
  <path class="mf-skin" d="M76 0 Q77 14 89 21 Q100 26 111 21 Q123 14 124 0 Z"/>
  <path class="mf-det" d="M64 58 Q80 63 96 56 M104 56 Q120 63 136 58"/>
  <path class="mf-det" d="M58 104 Q78 121 98 112 M102 112 Q122 121 142 104"/>
  <path class="mf-det faint" d="M100 64 L100 110 M64 128 Q82 146 100 138 Q118 146 136 128"/>
  <path class="mf-det faint" d="M100 142 L100 176 M86 152 Q100 156 114 152 M86 167 Q100 170 114 167"/>
  <path class="mf-det" d="M70 198 Q84 222 96 244 M130 198 Q116 222 104 244"/>
  <path class="mf-det faint" d="M44 104 Q42 96 44 90 M156 104 Q158 96 156 90"/>`;

// side profile (facing the front view), same heights as the front view
const SIDE = `<path class="mf-skin" d="M246 18 L248 52 Q238 60 236 80 Q226 100 230 124 Q236 142 231 162 Q226 186 233 206
    Q240 222 238 250 L296 250 Q302 224 295 200 Q287 166 293 132 Q300 96 288 62 Q282 54 280 50 L278 18 Z"/>
  <path class="mf-shorts" d="M236 226 L296 222 L296 250 L238 250 Z"/>
  <path class="mf-skin" d="M238 0 Q236 12 243 19 Q255 25 268 21 L281 19 L283 0 Z"/>`;

const FLOOR = (y) => `<path class="mf-guide" d="M216 ${y} L316 ${y}"/>
  <path class="mf-floor" d="M220 256 L312 256"/>
  <text x="266" y="270" text-anchor="middle" class="mf-cap">מקביל לרצפה</text>`;

const SHIFT = (inner) => `<g transform="translate(22 0)">${inner}</g>`;
const LBL = (x, y, t, anchor = 'end') => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="mf-lbl">${t}</text>`;

function waist() {
  return `${FRONT}
    ${TAPE('M53 184 Q100 193 147 184', 'M53 184 Q100 176 147 184')}
    <circle cx="100" cy="184" r="3.2" class="mf-mark"/><circle cx="100" cy="184" r="8" class="mf-ring"/>
    <path class="mf-lead" d="M108 179 L192 152"/>${LBL(211, 150, 'הטבור', 'middle')}
    ${SHIFT(`${SIDE}<circle cx="231" cy="184" r="2.6" class="mf-mark"/>
    ${TAPE('M230 184 L292 184', 'M230 184 L292 184')}
    ${FLOOR(184)}`)}`;
}

function belly() {
  return `${FRONT}
    <circle cx="100" cy="184" r="3" class="mf-mark soft"/>
    <rect x="84" y="187.5" width="32" height="9" rx="4.5" class="mf-finger"/><path class="mf-det" d="M110 189 L110 195"/>
    ${TAPE('M52 199 Q100 208 148 199', 'M52 199 Q100 191 148 199')}
    <path class="mf-lead" d="M118 191 L188 172"/>${LBL(211, 152, 'אצבע אחת', 'middle')}
    ${LBL(211, 167, 'מתחת לטבור', 'middle')}
    ${SHIFT(`${SIDE}<circle cx="231" cy="184" r="2.4" class="mf-mark soft"/>
    ${TAPE('M232 199 L294 199', 'M232 199 L294 199')}
    ${FLOOR(199)}`)}`;
}

// neck: large profile of head and neck (tape lower at the front), small front view on the side
function neck() {
  return `
    <path class="mf-skin" d="M118 14 Q74 14 66 56 L58 78 L50 96 L60 100 Q58 110 64 116 Q62 126 70 132
      Q84 138 96 134 Q100 140 97 145 Q107 150 100 160 Q98 196 106 232 L190 232 Q168 214 154 176
      Q146 146 152 118 Q170 98 166 60 Q160 16 118 14 Z"/>
    <ellipse cx="128" cy="84" rx="8" ry="13" class="mf-det"/>
    <path class="mf-det faint" d="M70 132 Q104 128 136 112"/>
    <path class="mf-det" d="M106 214 Q130 222 160 210"/>
    <circle cx="101" cy="152" r="3" class="mf-mark"/>
    ${TAPE('M100 166 Q124 162 150 150', 'M100 166 Q124 162 150 150')}
    <path class="mf-guide" d="M150 150 L92 150"/>
    <path class="mf-lead" d="M95 152 L30 170"/>${LBL(30, 186, 'הגרוגרת', 'middle')}
    ${LBL(176, 248, 'נוטה מעט למטה מלפנים', 'middle')}
    <path class="mf-skin" d="M252 32 L250 78 Q230 84 222 92 L222 120 L310 120 L310 92 Q302 84 282 78 L280 32 Q266 40 252 32 Z"/>
    <path class="mf-det" d="M236 92 Q252 94 262 88 M270 88 Q280 94 296 92"/>
    <path class="mf-skin" d="M244 0 Q244 22 256 30 Q266 35 276 30 Q288 22 288 0 Z"/>
    <circle cx="266" cy="50" r="2.4" class="mf-mark"/>
    ${TAPE('M251 58 Q266 64 281 58', 'M251 58 Q266 53 281 58')}`;
}

const KINDS = { waist, belly, neck };

export function measureFig(kind) {
   return `<svg viewBox="0 0 ${kind === 'neck' ? 320 : 342} ${kind === 'neck' ? 256 : 276}" class="mfig" aria-hidden="true">${KINDS[kind]()}</svg>`;
}
