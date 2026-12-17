import React, { useEffect, useRef, useState } from 'react';

interface TactileNumberProps {
  value: number;
  formatted: string;
  className?: string;
}

export const TactileNumber: React.FC<TactileNumberProps> = ({
  value,
  formatted,
  className = '',
}) => {
  const prevRef = useRef<number>(value);
  const [animKey, setAnimKey] = useState(0);
  const [direction, setDirection] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    if (value !== prevRef.current) {
      setDirection(value > prevRef.current ? 'up' : 'down');
      setAnimKey((k) => k + 1);
      prevRef.current = value;
    }
  }, [value]);

  const animClass =
    direction === 'up'
      ? 'animate-bump-up'
      : direction === 'down'
        ? 'animate-bump-down'
        : '';

  return (
    <span
      key={animKey}
      className={`inline-block tabular-nums ${animClass} ${className}`}
    >
      {formatted}
    </span>
  );
};
