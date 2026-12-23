import { useId, type CSSProperties } from 'react';
import { band, type Period, type Region, type Summary } from './data';

// Each contour describes one anatomical half, mirrored around the sagittal plane.
// The neutral shell remains visible under the illuminated individual regions.
type Contour = [Region | null, string];
const frame: Contour[] = [
  [null, 'M0 22 L10 23 Q7 40 14 43 L35 50 Q45 53 46 72 L36 86 Q27 112 26 127 L30 154 0 170Z'],
  [
    null,
    'M34 59 C52 55 54 75 54 87 L57 103 Q65 111 66 124 L70 149 76 162 76 177 72 185 70 183 71 168 67 172 64 169 66 151 52 126 49 111 38 94 32 71Z',
  ],
  ['forearms', 'M49 105 Q60 102 64 117 L69 145 Q59 132 55 120Z'],
  ['forearms', 'M51 112 Q58 128 66 145 L65 151 Q61 142 54 129Z'],
  [null, 'M66 150 L71 149 77 161 76 177 73 183 72 167 68 164Z'],
  [null, 'M67 154 Q64 158 63 167 Q63 171 66 168 L69 161Z'],
  [
    null,
    'M10 132 Q31 129 33 158 Q40 183 31 216 L30 233 Q36 249 29 268 L24 298 13 300 11 267 12 231 Q4 208 3 185 L1 164Z',
  ],
  [null, 'M12 222 Q22 214 30 220 L28 234 20 240 13 234Z'],
  [null, 'M12 236 Q18 234 20 244 L18 290 Q13 268 12 258Z'],
  [null, 'M24 296 L26 305 Q39 315 33 318 L13 318 Q9 315 13 304 L14 296Z'],
];
const front: Contour[] = [
  ['traps', 'M1 43 L10 31 Q7 43 23 48 L3 52Z'],
  ['side_delts', 'M34 51 Q53 50 53 78 L46 73 39 61Z'],
  ['front_delts', 'M23 51 Q39 47 45 67 L44 80 36 73 Q33 60 23 51Z'],
  ['chest', 'M1 57 C8 52 16 52 24 54 L37 71 Q30 85 10 82 Q1 82 1 77Z'],
  ['biceps', 'M39 78 L47 74 C55 80 54 99 54 105 Q44 101 40 89Z'],
  ['triceps', 'M36 80 Q39 94 47 103 L43 100 Q37 94 36 80Z'],
  ['obliques', 'M18 84 L33 78 Q30 92 19 96Z'],
  ['obliques', 'M19 97 L31 88 27 101 19 110Z'],
  ['obliques', 'M17 112 L26 103 25 123 16 137Z'],
  ['abs', 'M1 85 Q9 82 16 85 L16 97 Q9 94 1 96Z'],
  ['abs', 'M1 98 Q9 96 16 99 L15 110 Q8 109 1 110Z'],
  ['abs', 'M1 112 Q9 110 15 113 L14 125 Q7 122 1 124Z'],
  ['abs', 'M1 126 Q8 124 14 127 Q12 141 1 151Z'],
  ['obliques', 'M27 125 L28 142 4 160Z'],
  ['adductors', 'M3 161 22 145 Q15 173 10 196 Q5 182 3 161Z'],
  ['quads', 'M24 145 Q34 156 33 187 Q32 205 27 214 L22 204 Q29 175 24 145Z'],
  ['quads', 'M23 147 Q28 176 20 206 Q12 183 23 147Z'],
  ['quads', 'M14 180 Q16 200 23 212 L15 218 Q7 207 14 180Z'],
  [null, 'M14 220 Q19 216 27 219 L26 228 21 233 16 229Z'],
  ['calves', 'M14 232 Q6 243 12 261 L15 273 18 250Z'],
  ['calves', 'M29 233 Q36 248 26 274 L28 253Z'],
  [null, 'M21 236 L27 234 Q27 263 20 291Z'],
];
const back: Contour[] = [
  ['traps', 'M1 37 L11 41 34 52 Q18 57 11 73 L1 87Z'],
  ['upper_back', 'M12 73 Q16 59 26 56 L37 74 20 86Z'],
  ['rear_delts', 'M25 54 Q36 46 45 63 L43 75 Q31 71 25 54Z'],
  ['side_delts', 'M35 51 Q52 50 53 76 L46 70 Q44 57 35 51Z'],
  ['triceps', 'M39 76 L46 73 Q54 77 54 98 L49 91 45 101 Q37 91 39 76Z'],
  ['triceps', 'M48 93 L54 102 51 108 46 103Z'],
  ['lats', 'M2 91 L12 76 19 87 36 76 Q32 101 8 117Z'],
  ['lats', 'M11 117 L29 96 Q24 115 26 125Z'],
  ['lower_back', 'M1 93 L7 119 23 131 1 143Z'],
  ['glutes', 'M2 146 Q12 133 26 131 Q35 148 31 161 Q27 171 11 169 L2 164Z'],
  ['adductors', 'M4 168 L12 171 10 193Z'],
  ['hamstrings', 'M13 171 L23 170 Q18 189 16 216 Q10 202 13 171Z'],
  ['hamstrings', 'M26 170 L33 164 Q37 191 28 218 L21 200Z'],
  ['hamstrings', 'M19 202 L26 221 18 217Z'],
  [null, 'M13 221 L22 224 29 221 24 236 17 236Z'],
  ['calves', 'M16 235 Q7 245 14 268 L20 264 Q24 247 16 235Z'],
  ['calves', 'M24 235 Q36 242 28 262 L23 267 22 251Z'],
  [null, 'M16 270 L22 267 27 266 21 298Z'],
  [null, 'M14 299 L23 299 25 313 Q20 318 13 315Z'],
];

export function Anatomy({
  summary,
  period,
  days,
  select,
  reveal,
}: {
  summary: Summary;
  period: Period;
  days?: number;
  select: (id: Region) => void;
  reveal: boolean;
}) {
  const prefix = useId().replace(/:/g, '');
  const paint = (name: string) => 'url(#' + prefix + name + ')';
  const levels = new Map(summary.rows.map((r) => [r.id, band(r.sets, period, days)]));
  const involved = new Map(summary.rows.map((r) => [r.id, r.sets === 0 && r.involved > 0]));
  const sequence: Region[] = [
    'traps',
    'chest',
    'upper_back',
    'front_delts',
    'rear_delts',
    'side_delts',
    'lats',
    'lower_back',
    'biceps',
    'triceps',
    'forearms',
    'abs',
    'obliques',
    'glutes',
    'quads',
    'adductors',
    'hamstrings',
    'calves',
  ];
  const paths = (parts: Contour[]) => (
    <g>
      {parts.map(([id, path], j) => {
        const lvl = id ? levels.get(id)! : 0;
        const sub = id ? !!involved.get(id) : false;
        return (
          <g key={j} data-muscle={id ?? undefined}>
            <path d={path} fill={paint('metal')} stroke="#0c0e18" strokeWidth="1.6" />
            {id && (lvl > 0 || sub) && (
              <path
                className="lit"
                d={path}
                fill={lvl > 0 ? 'var(--atlas-' + lvl + ')' : 'var(--atlas-sub)'}
                fillOpacity={lvl > 0 ? 0.92 : 0.42}
                style={{ '--delay': sequence.indexOf(id) * 30 + 'ms' } as CSSProperties}
              />
            )}
            <path d={path} fill={paint('light')} stroke={paint('edge')} strokeWidth=".65" />
          </g>
        );
      })}
    </g>
  );
  return (
    <svg
      viewBox="0 0 356 332"
      className={'anatomy' + (reveal ? ' reveal' : '')}
      aria-hidden="true"
      onClick={(event) => {
        const target = (event.target as Element).closest<SVGGElement>('[data-muscle]');
        if (target) select(target.dataset.muscle as Region);
      }}
    >
      <defs>
        <radialGradient id={prefix + 'metal'} cx=".39" cy=".27" r=".8">
          <stop stopColor="#989fa9" />
          <stop offset=".46" stopColor="#5a606b" />
          <stop offset=".83" stopColor="#353944" />
          <stop offset="1" stopColor="#272b34" />
        </radialGradient>
        <radialGradient id={prefix + 'light'} cx=".42" cy=".3" r=".76">
          <stop stopColor="#fff" stopOpacity=".4" />
          <stop offset=".36" stopColor="#fff" stopOpacity=".03" />
          <stop offset=".7" stopColor="#120e22" stopOpacity=".24" />
          <stop offset="1" stopColor="#080915" stopOpacity=".67" />
        </radialGradient>
        <linearGradient id={prefix + 'edge'} x2="0" y2="1">
          <stop stopColor="#dae1ee" stopOpacity=".7" />
          <stop offset=".5" stopColor="#9ca2ba" stopOpacity=".16" />
          <stop offset="1" stopColor="#060813" stopOpacity=".9" />
        </linearGradient>
        <pattern
          id={prefix + 'fibres'}
          patternUnits="userSpaceOnUse"
          width="3"
          height="3"
          patternTransform="rotate(18)"
        >
          <path d="M1 0V3" stroke="#fff" strokeWidth=".55" opacity=".22" />
        </pattern>
        <radialGradient id={prefix + 'floor'}>
          <stop stopColor="#9aa7c5" stopOpacity=".29" />
          <stop offset="1" stopColor="#9aa7c5" stopOpacity="0" />
        </radialGradient>
      </defs>
      {[0, 1].map((side) => (
        <g key={side} transform={'translate(' + (side ? 267 : 89) + ' 3)'}>
          <ellipse cx="0" cy="315" rx="72" ry="10" fill={paint('floor')} />
          {[-1, 1].map((sign) => (
            <g key={sign} transform={'scale(' + sign + ',1)'}>
              {paths(frame)}
              {paths(side ? back : front)}
            </g>
          ))}
          <path
            d="M-14 20 Q-17 1 0 1 Q17 1 14 20 Q17 18 14 26 L12 27 Q9 38 0 39 Q-9 38 -12 27 L-14 26 Q-17 18 -14 20Z"
            fill={paint('metal')}
            stroke={paint('edge')}
          />
          {!side && <path d="M-12 17 Q0 25 12 17 L9 26 0 35 -9 26Z" fill="#222630" opacity=".38" />}
        </g>
      ))}
    </svg>
  );
}
