import { useEffect, useId, useRef, useState } from 'react';

export type MascotKind = 'light' | 'fireflies' | 'stone' | 'fox' | 'orb' | 'off';
export type MascotMood = 'ready' | 'proud' | 'rest' | 'sleepy' | 'celebrate';
export type MilestoneTier = 'base' | 'bronze' | 'silver' | 'gold' | 'platinum';

export const MILESTONE_META: Record<
  MilestoneTier,
  {
    label: string;
    weeks: number;
    accent: string;
    hi: string;
    mid: string;
    lo: string;
    glow: string;
    stage: 0 | 1 | 2;
  }
> = {
  base: {
    label: 'Start',
    weeks: 0,
    accent: '#8a8f9a',
    hi: '#9da3af',
    mid: '#636872',
    lo: '#2c2f36',
    glow: 'rgba(180,186,198,0.12)',
    stage: 0,
  },
  bronze: {
    label: 'Bronze',
    weeks: 4,
    accent: '#d69c72',
    hi: '#f2c7a4',
    mid: '#b97a4f',
    lo: '#5e3920',
    glow: 'rgba(214,156,114,0.22)',
    stage: 1,
  },
  silver: {
    label: 'Silber',
    weeks: 12,
    accent: '#cfd6e2',
    hi: '#f4f7fc',
    mid: '#a6aebc',
    lo: '#4c525d',
    glow: 'rgba(210,218,232,0.22)',
    stage: 1,
  },
  gold: {
    label: 'Gold',
    weeks: 24,
    accent: '#e6c576',
    hi: '#fdf0c4',
    mid: '#c8a049',
    lo: '#684e18',
    glow: 'rgba(230,197,118,0.26)',
    stage: 2,
  },
  platinum: {
    label: 'Platin',
    weeks: 52,
    accent: '#cbe8f2',
    hi: '#f5fcff',
    mid: '#9ec8d9',
    lo: '#4b6574',
    glow: 'rgba(203,232,242,0.28)',
    stage: 2,
  },
};

export const MOOD_LABELS: Record<MascotMood, string> = {
  ready: 'Bereit',
  proud: 'Stolz',
  rest: 'Regeneration',
  sleepy: 'Ausgeruht',
  celebrate: 'Meilenstein',
};

interface MascotAvatarProps {
  kind: Exclude<MascotKind, 'off'>;
  mood: MascotMood;
  tier: MilestoneTier;
  size?: number;
}

function StoneEyes({
  mood,
  leftX,
  rightX,
  y,
  glowing = false,
}: {
  mood: MascotMood;
  leftX: number;
  rightX: number;
  y: number;
  glowing?: boolean;
}) {
  const fill = glowing ? '#ffe7ce' : '#0b0c0e';
  const stroke = glowing ? '#ffe7ce' : '#0b0c0e';
  const rim = glowing ? 'rgba(255,231,206,0.35)' : 'rgba(255,255,255,0.16)';

  if (mood === 'proud' || mood === 'celebrate') {
    return (
      <g>
        <path
          d={`M${leftX - 3.6} ${y + 1.2} Q${leftX} ${y - 3.6} ${leftX + 3.6} ${y + 1.2}`}
          stroke={stroke}
          strokeWidth={glowing ? '2.4' : '2.7'}
          strokeLinecap="round"
        />
        <path
          d={`M${rightX - 3.6} ${y + 1.2} Q${rightX} ${y - 3.6} ${rightX + 3.6} ${y + 1.2}`}
          stroke={stroke}
          strokeWidth={glowing ? '2.4' : '2.7'}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (mood === 'rest') {
    return (
      <g>
        <path
          d={`M${leftX - 3.4} ${y - 0.6} Q${leftX} ${y + 3.2} ${leftX + 3.4} ${y - 0.6}`}
          stroke={stroke}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <path
          d={`M${rightX - 3.4} ${y - 0.6} Q${rightX} ${y + 3.2} ${rightX + 3.4} ${y - 0.6}`}
          stroke={stroke}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (mood === 'sleepy') {
    return (
      <g>
        <line
          x1={leftX - 3.4}
          y1={y}
          x2={leftX + 3.4}
          y2={y}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line
          x1={rightX - 3.4}
          y1={y}
          x2={rightX + 3.4}
          y2={y}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    );
  }
  // Classic minimalist recessed vertical pill eyes (exact reference look)
  return (
    <g>
      {glowing && (
        <>
          <ellipse cx={leftX} cy={y} rx="3.8" ry="5.2" fill={rim} />
          <ellipse cx={rightX} cy={y} rx="3.8" ry="5.2" fill={rim} />
        </>
      )}
      <rect x={leftX - 1.9} y={y - 4.1} width="3.8" height="8.2" rx="1.9" fill={fill} />
      <rect x={rightX - 1.9} y={y - 4.1} width="3.8" height="8.2" rx="1.9" fill={fill} />
      {!glowing && (
        <>
          <rect x={leftX - 1.1} y={y - 3.1} width="1" height="2.4" rx="0.5" fill={rim} />
          <rect x={rightX - 1.1} y={y - 3.1} width="1" height="2.4" rx="0.5" fill={rim} />
        </>
      )}
    </g>
  );
}

export function MascotAvatar({ kind, mood, tier, size = 88 }: MascotAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const metal = MILESTONE_META[tier];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className="mascot-svg"
    >
      <defs>
        {/* Matte charcoal-basalt stone shading */}
        <radialGradient id={`${uid}-stone`} cx="36%" cy="24%" r="74%">
          <stop offset="0%" stopColor="#4c4e55" />
          <stop offset="46%" stopColor="#2c2e33" />
          <stop offset="84%" stopColor="#191a1e" />
          <stop offset="100%" stopColor="#111215" />
        </radialGradient>
        <radialGradient id={`${uid}-foot`} cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#3c3e44" />
          <stop offset="100%" stopColor="#121316" />
        </radialGradient>
        {/* Brushed metallic gradient per milestone tier */}
        <linearGradient id={`${uid}-metal`} x1="10%" y1="10%" x2="92%" y2="88%">
          <stop offset="0%" stopColor={metal.lo} />
          <stop offset="32%" stopColor={metal.mid} />
          <stop offset="56%" stopColor={metal.hi} />
          <stop offset="82%" stopColor={metal.mid} />
          <stop offset="100%" stopColor={metal.lo} />
        </linearGradient>
        <linearGradient id={`${uid}-metalV`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={metal.hi} />
          <stop offset="55%" stopColor={metal.mid} />
          <stop offset="100%" stopColor={metal.lo} />
        </linearGradient>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="54%" r="48%">
          <stop offset="0%" stopColor={metal.glow} />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        {/* Subtle basalt grain speckles */}
        <pattern id={`${uid}-grain`} width="10" height="10" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="3" r="0.55" fill="#fff" opacity="0.06" />
          <circle cx="7" cy="2" r="0.45" fill="#000" opacity="0.14" />
          <circle cx="5" cy="7" r="0.5" fill="#fff" opacity="0.05" />
          <circle cx="9" cy="8" r="0.55" fill="#000" opacity="0.12" />
        </pattern>
      </defs>

      {mood === 'celebrate' && <circle cx="50" cy="52" r="44" fill={`url(#${uid}-aura)`} />}

      {kind === 'stone' && (
        <g>
          {/* Contact shadow */}
          <ellipse cx="50" cy="85" rx="28" ry="5" fill="#000" opacity="0.46" />
          {/* Main matte basalt sphere */}
          <circle cx="50" cy="49" r="32" fill={`url(#${uid}-stone)`} />
          <circle cx="50" cy="49" r="32" fill={`url(#${uid}-grain)`} />

          {/* Metallic inlay evolution */}
          {metal.stage === 1 && (
            <path
              d="M19.2 57.5 C34 69, 66 69, 80.8 57.5"
              stroke={`url(#${uid}-metal)`}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          )}
          {metal.stage === 2 && (
            <path
              d="M18.3 53.5 C34 67, 63 59, 81.4 44.5 C82 48.2, 81.9 52.5, 80.6 56 C63 68, 35 74.5, 20.4 62.5 C19.1 59.8, 18.4 56.8, 18.3 53.5 Z"
              fill={`url(#${uid}-metal)`}
            />
          )}

          {/* Soft top-left rim light */}
          <path
            d="M27 28 A29 29 0 0 1 65 22"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />

          {/* Two cute stubby basalt feet */}
          <ellipse cx="35" cy="78.5" rx="9" ry="7.2" fill={`url(#${uid}-foot)`} />
          <ellipse cx="65" cy="78.5" rx="9" ry="7.2" fill={`url(#${uid}-foot)`} />
          <ellipse cx="35" cy="78.5" rx="9" ry="7.2" fill={`url(#${uid}-grain)`} />
          <ellipse cx="65" cy="78.5" rx="9" ry="7.2" fill={`url(#${uid}-grain)`} />

          <StoneEyes mood={mood} leftX={43.5} rightX={58.5} y={46} />
        </g>
      )}

      {kind === 'fox' && (
        <g>
          {/* Contact shadow */}
          <ellipse cx="50" cy="87" rx="26" ry="4.5" fill="#000" opacity="0.46" />

          {/* Seated basalt body */}
          <path
            d="M32 61 C24 67, 23 84, 34 85 L68 85 C77 84, 75 66, 65 60 C61 57, 60 54, 60 51 L40 51 C40 54, 38 57, 32 61 Z"
            fill={`url(#${uid}-stone)`}
          />
          {/* Curled tail wrapping front-bottom */}
          <path
            d="M26 74 C27 65, 42 64, 56 71 C65 75.5, 70 81.5, 63 85 L35 85 C27 85, 25 80, 26 74 Z"
            fill={`url(#${uid}-stone)`}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.8"
          />

          {/* Metallic tail inlay evolution */}
          {metal.stage === 1 && (
            <path
              d="M28.5 72.5 C38 69, 55 74, 65.5 83.2"
              stroke={`url(#${uid}-metal)`}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          )}
          {metal.stage === 2 && (
            <path
              d="M26.4 73.2 C36 69.5, 52 74, 63.5 83.5 L50 85 L33 85 C26.5 84.5, 25.2 79, 26.4 73.2 Z"
              fill={`url(#${uid}-metal)`}
            />
          )}

          {/* Pointy sculpted basalt ears */}
          <path d="M35 37 L33 17 C33 14.5, 36.2 14, 38.2 16 L49 28 Z" fill={`url(#${uid}-stone)`} />
          <path d="M67 37 L69 17 C69 14.5, 65.8 14, 63.8 16 L53 28 Z" fill={`url(#${uid}-stone)`} />

          {/* Metallic inner ear accents */}
          {metal.stage >= 1 && (
            <>
              <path
                d="M36.3 33 L35.2 18.8 L44.5 27.5"
                stroke={`url(#${uid}-metalV)`}
                strokeWidth={metal.stage === 2 ? '2.4' : '1.5'}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M65.7 33 L66.8 18.8 L57.5 27.5"
                stroke={`url(#${uid}-metalV)`}
                strokeWidth={metal.stage === 2 ? '2.4' : '1.5'}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Sculpted rounded fox head */}
          <path
            d="M30 42 C30 29, 39 24, 51 24 C63 24, 72 29, 72 42 C72 52.5, 63 58, 51 58 C39 58, 30 52.5, 30 42 Z"
            fill={`url(#${uid}-stone)`}
          />
          <path
            d="M30 42 C30 29, 39 24, 51 24 C63 24, 72 29, 72 42 C72 52.5, 63 58, 51 58 C39 58, 30 52.5, 30 42 Z"
            fill={`url(#${uid}-grain)`}
          />

          <StoneEyes mood={mood} leftX={45} rightX={59} y={42.5} />
        </g>
      )}

      {kind === 'orb' && (
        <g>
          {/* Floating shadow */}
          <ellipse cx="50" cy="86" rx="18" ry="3.6" fill="#000" opacity="0.34" />

          {/* Metallic side ear-caps/pods */}
          <rect x="16" y="40" width="8" height="20" rx="4" fill={`url(#${uid}-metalV)`} />
          <rect x="76" y="40" width="8" height="20" rx="4" fill={`url(#${uid}-metalV)`} />

          {/* Main floating matte basalt sphere */}
          <circle cx="50" cy="50" r="29" fill={`url(#${uid}-stone)`} />
          <circle cx="50" cy="50" r="29" fill={`url(#${uid}-grain)`} />

          {/* Metallic frame evolution */}
          {metal.stage === 1 && (
            <circle cx="50" cy="50" r="24.5" stroke={`url(#${uid}-metal)`} strokeWidth="1.9" />
          )}
          {metal.stage === 2 && (
            <>
              <circle cx="50" cy="50" r="25.5" stroke={`url(#${uid}-metal)`} strokeWidth="4.4" />
              <circle cx="50" cy="50" r="22.5" fill={`url(#${uid}-stone)`} />
              <circle cx="50" cy="50" r="22.5" fill={`url(#${uid}-grain)`} />
            </>
          )}

          {/* Warm glowing pill eyes */}
          <StoneEyes mood={mood} leftX={43} rightX={57} y={50} glowing />
        </g>
      )}

      {/* Subtle mood sparkle only on celebrate */}
      {mood === 'celebrate' && (
        <path
          d="M84 18 L85.6 13.5 L87.2 18 L91.5 19.6 L87.2 21.2 L85.6 25.5 L84 21.2 L79.7 19.6 Z"
          fill={metal.hi}
        />
      )}
    </svg>
  );
}

interface InteractiveMascotProps {
  kind: MascotKind;
  mood: MascotMood;
  tier: MilestoneTier;
  messages: string[];
  goalReached?: boolean;
  autoShowOnce?: boolean;
  highlight?: boolean;
}

function AmbientLight({
  tier,
  active,
  size,
}: {
  tier: MilestoneTier;
  active: boolean;
  size?: 'hero' | 'preview';
}) {
  const metal = MILESTONE_META[tier];
  return (
    <span
      className={`ambient-light ${size === 'preview' ? 'is-preview' : ''}`}
      data-active={active}
      data-stage={metal.stage}
      aria-hidden="true"
    >
      <span className="ambient-halo" />
      <span className="ambient-bloom" />
      <span className="light-core" />
      <span className="light-dust">
        {[10, 16, 24, 20, 13, 22, 18].map((radius, i) => (
          <i
            key={i}
            style={{
              animationDuration: 8 + i * 1.35 + 's',
              animationDelay: -i * 3.2 + 's',
              width: radius + 'px',
            }}
          />
        ))}
      </span>
    </span>
  );
}

export function Companion2D({
  kind,
  tier,
  size,
  active = false,
  className = '',
}: {
  kind: Exclude<MascotKind, 'off'>;
  tier: MilestoneTier;
  size?: 'hero' | 'preview';
  active?: boolean;
  className?: string;
}) {
  if (kind !== 'stone') {
    return <AmbientLight tier={tier} active={active} size={size} />;
  }
  const stage = MILESTONE_META[tier].stage;
  return (
    <span
      className={`companion-art ${size === 'preview' ? 'is-preview' : ''} ${className}`.trim()}
      data-kind={kind}
      data-stage={stage}
      data-tier={tier}
      aria-hidden="true"
    />
  );
}

export function InteractiveMascot({
  kind,
  mood,
  tier,
  messages,
  highlight = false,
  autoShowOnce = true,
}: InteractiveMascotProps) {
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [msgIdx, setMsgIdx] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [burst, setBurst] = useState(false);
  const [bounceKey, setBounceKey] = useState(0);
  const timerRef = useRef<number>();
  const burstRef = useRef<number>();
  const autoShownRef = useRef(false);

  const triggerBurst = () => {
    setBurst(true);
    window.clearTimeout(burstRef.current);
    burstRef.current = window.setTimeout(() => setBurst(false), 1600);
  };

  const scheduleHide = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setBubbleOpen(false), 5200);
  };

  useEffect(() => {
    if (
      kind === 'off' ||
      !autoShowOnce ||
      !highlight ||
      autoShownRef.current ||
      messages.length === 0
    )
      return;
    autoShownRef.current = true;
    const enter = window.setTimeout(() => {
      setBubbleOpen(true);
      setBounceKey((k) => k + 1);
      triggerBurst();
      scheduleHide();
    }, 600);
    return () => {
      window.clearTimeout(enter);
      window.clearTimeout(timerRef.current);
      window.clearTimeout(burstRef.current);
    };
  }, [kind, autoShowOnce, highlight, messages.length]);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      window.clearTimeout(burstRef.current);
    },
    [],
  );

  if (kind === 'off') return null;

  const activeMessage = messages[msgIdx % Math.max(1, messages.length)] ?? '';
  const name = kind === 'stone' ? 'Kiesel' : 'Lichtquelle';

  function handleTap() {
    setBounceKey((k) => k + 1);
    triggerBurst();
    if (bubbleOpen) {
      if (messages.length > 1) {
        setMsgIdx((i) => (i + 1) % messages.length);
        scheduleHide();
      } else {
        setBubbleOpen(false);
        window.clearTimeout(timerRef.current);
      }
    } else {
      setBubbleOpen(true);
      scheduleHide();
    }
  }

  return (
    <div className="companion-stage">
      <span className="sr-only" role="status">
        {bubbleOpen ? activeMessage : ''}
      </span>
      {bubbleOpen && activeMessage && (
        <button
          type="button"
          className="companion-bubble"
          onClick={() => {
            setBubbleOpen(false);
            window.clearTimeout(timerRef.current);
          }}
          aria-label={activeMessage + ' · Nachricht schließen'}
        >
          {activeMessage}
        </button>
      )}
      <button
        type="button"
        className="companion-trigger"
        aria-expanded={bubbleOpen}
        data-pressed={pressed}
        aria-label={`${name} · ${MOOD_LABELS[mood]} · Tippen für Hinweis`}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onClick={handleTap}
      >
        <span key={bounceKey} className={bounceKey > 0 ? 'companion-spring' : undefined}>
          <Companion2D kind={kind} tier={tier} size="hero" active={burst || bubbleOpen} />
        </span>
      </button>
    </div>
  );
}
