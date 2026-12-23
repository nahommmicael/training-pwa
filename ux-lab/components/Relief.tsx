import { memo, useId } from 'react';

// Two families of contour lines form the folded silhouette. All light comes
// from the material tokens, independently of status or training data.
export const Relief = memo(function Relief() {
  const id = useId();
  return (
    <svg
      className="relief"
      aria-hidden="true"
      viewBox="0 0 480 242"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1=".35" y2=".65">
          <stop stopColor="var(--vein)" stopOpacity=".22" />
          <stop offset=".18" stopColor="var(--glint)" stopOpacity=".82" />
          <stop offset=".36" stopColor="var(--vein)" stopOpacity=".22" />
          <stop offset=".49" stopColor="var(--vein)" stopOpacity=".7" />
          <stop offset=".61" stopColor="var(--glint)" />
          <stop offset=".73" stopColor="var(--vein)" stopOpacity=".33" />
          <stop offset=".9" stopColor="var(--glint)" stopOpacity=".9" />
          <stop offset="1" stopColor="var(--vein)" stopOpacity=".36" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={'url(#' + id + ')'}>
        {Array.from({ length: 62 }, (_, i) => {
          const f = i / 61;
          return (
            <path
              key={i}
              opacity={0.9 - 0.76 * f}
              strokeWidth={i === 0 ? 1.5 : 0.85}
              d={`M-8 ${102 + f * 145} C90 ${-45 + f * 211} 168 ${243 - f * 121} 263 ${107 + f * 56} S411 ${16 + f * 98} 495 ${82 + f * 26}`}
            />
          );
        })}
        {Array.from({ length: 46 }, (_, i) => {
          const f = i / 45;
          return (
            <path
              key={i}
              opacity={0.88 - 0.78 * f}
              strokeWidth={i === 0 ? 1.25 : 0.8}
              d={`M-8 ${177 + f * 13} C74 ${165 + f * 50} 136 ${43 + f * 180} 253 ${121 + f * 50} S380 ${194 + f * 31} 488 ${27 + f * 205}`}
            />
          );
        })}
      </g>
    </svg>
  );
});
