import React, { useEffect, useState } from 'react';
import { generateCrispMarbleUrl } from './marbleTexture';

interface MarbleAppBackgroundProps {
  visible?: boolean;
}

export const MarbleAppBackground: React.FC<MarbleAppBackgroundProps> = ({
  visible = true,
}) => {
  const [layers, setLayers] = useState<{ stone: string; shimmer: string } | null>(null);

  useEffect(() => {
    setLayers(generateCrispMarbleUrl(window.innerWidth, window.innerHeight, [224, 229, 239]));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ visibility: visible ? 'visible' : 'hidden' }}
    >
      {layers && (
        <>
          <img
            src={layers.stone}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: 0.55 }}
          />
          <img
            src={layers.shimmer}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        </>
      )}
      <div className="absolute inset-x-0 top-0 h-[280px] bg-gradient-to-b from-[#050507]/75 via-[#050507]/35 to-transparent" />
      <div className="absolute inset-0 bg-black/[0.12]" />
    </div>
  );
};
