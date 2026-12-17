import React from 'react';

interface SparkleBadgeProps {
  children: React.ReactNode;
  className?: string;
}

const SPARKLES = [
  { sx: '-16px', sy: '-14px', color: '#FFD60A' },
  { sx: '0px', sy: '-18px', color: '#30D158' },
  { sx: '16px', sy: '-14px', color: '#FFD60A' },
  { sx: '20px', sy: '0px', color: '#30D158' },
  { sx: '15px', sy: '14px', color: '#FFD60A' },
  { sx: '0px', sy: '17px', color: '#30D158' },
  { sx: '-15px', sy: '14px', color: '#FFD60A' },
  { sx: '-20px', sy: '0px', color: '#30D158' },
];

export const SparkleBadge: React.FC<SparkleBadgeProps> = ({
  children,
  className = '',
}) => {
  return (
    <span className={`relative inline-flex items-center ${className}`}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        {SPARKLES.map((sp, i) => (
          <span
            key={i}
            className="absolute h-1 w-1 rounded-full animate-sparkle-dot"
            style={
              {
                backgroundColor: sp.color,
                '--sx': sp.sx,
                '--sy': sp.sy,
              } as React.CSSProperties
            }
          />
        ))}
      </span>
      {children}
    </span>
  );
};
