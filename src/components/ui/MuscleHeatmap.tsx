import React, { useState } from 'react';
import type { VolumeBucket } from '../../engine/recomp';
import type { MuscleGroupLevel } from '../../engine/standards';

type HeatmapMode = 'volume' | 'strength';

interface MuscleHeatmapProps {
  weeklyVolume: VolumeBucket[];
  muscleGroups: MuscleGroupLevel[];
}

function volumeColor(completed: number, target: number): string {
  const pct = (completed / Math.max(1, target)) * 100;
  if (completed === 0) return '#271A1D'; // subtle warm dark red-slate for untouched
  if (pct < 40) return '#FF9F0A';
  if (pct < 80) return '#0A84FF';
  return '#30D158';
}

function volumeGlow(completed: number, target: number): string | undefined {
  const pct = (completed / Math.max(1, target)) * 100;
  if (pct >= 80) return 'drop-shadow(0 0 6px rgba(48, 209, 88, 0.45))';
  if (pct >= 40) return 'drop-shadow(0 0 4px rgba(10, 132, 255, 0.3))';
  return undefined;
}

function strengthColor(group?: MuscleGroupLevel): string {
  if (!group || !group.hasData) return '#2C2C32';
  return group.tier.color;
}

export const MuscleHeatmap: React.FC<MuscleHeatmapProps> = ({
  weeklyVolume,
  muscleGroups,
}) => {
  const [mode, setMode] = useState<HeatmapMode>('volume');

  const volMap = new Map(weeklyVolume.map((b) => [b.id, b]));
  const strMap = new Map(
    muscleGroups.map((g) => [g.id === 'core_calves' ? 'calves_abs' : g.id, g]),
  );

  const getStyle = (bucketId: string): React.CSSProperties => {
    if (mode === 'volume') {
      const b = volMap.get(bucketId);
      const fill = volumeColor(b?.completedSets ?? 0, b?.targetSets ?? 10);
      const filter = volumeGlow(b?.completedSets ?? 0, b?.targetSets ?? 10);
      return {
        fill,
        filter,
        transition: 'fill 450ms ease, filter 450ms ease',
      };
    }
    const g = strMap.get(bucketId);
    const fill = strengthColor(g);
    const filter =
      g?.hasData && g.tier.index >= 3
        ? `drop-shadow(0 0 5px ${fill}66)`
        : undefined;
    return {
      fill,
      filter,
      transition: 'fill 450ms ease, filter 450ms ease',
    };
  };

  return (
    <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-1">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight text-white">
            Muskel-Atlas
          </h2>
          <p className="text-[12px] text-ink-secondary">
            {mode === 'volume'
              ? 'Diese Woche getroffene Fokus-Partien'
              : 'Dein 80-kg-Kraftlevel pro Muskelpartie'}
          </p>
        </div>

        {/* 1-Tap Mode Toggle */}
        <div className="inline-flex rounded-full bg-black/50 p-0.5">
          <button
            type="button"
            onClick={() => setMode('volume')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
              mode === 'volume'
                ? 'bg-surface-3 text-white'
                : 'text-ink-secondary'
            }`}
          >
            Woche
          </button>
          <button
            type="button"
            onClick={() => setMode('strength')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
              mode === 'strength'
                ? 'bg-surface-3 text-white'
                : 'text-ink-secondary'
            }`}
          >
            Kraft
          </button>
        </div>
      </div>

      {/* Minimalist Geometric Front & Back Silhouette */}
      <div className="rounded-[18px] bg-[#0B0B0D] px-3 py-3">
        <svg viewBox="0 0 280 210" className="w-full h-auto max-h-[210px]">
          {/* Labels */}
          <text
            x="70"
            y="12"
            textAnchor="middle"
            fill="#636366"
            fontSize="9"
            fontWeight="600"
          >
            Vorderseite
          </text>
          <text
            x="210"
            y="12"
            textAnchor="middle"
            fill="#636366"
            fontSize="9"
            fontWeight="600"
          >
            Rückseite
          </text>

          {/* ===== FRONT SILHOUETTE (center x = 70) ===== */}
          {/* Head & Neck */}
          <circle cx="70" cy="30" r="9.5" fill="#222226" />
          <rect x="65" y="40" width="10" height="7" rx="3" fill="#222226" />

          {/* Shoulders (Front Delts/Side Delts) */}
          <path
            d="M46 49 C40 50, 38 58, 41 65 L49 63 L52 49 Z"
            style={getStyle('shoulders')}
          />
          <path
            d="M94 49 C100 50, 102 58, 99 65 L91 63 L88 49 Z"
            style={getStyle('shoulders')}
          />

          {/* Chest (Upper & Mid Pecs) */}
          <path
            d="M52 49 L69 51 L69 68 L50 65 C49 58, 50 52, 52 49 Z"
            style={getStyle('chest')}
          />
          <path
            d="M88 49 L71 51 L71 68 L90 65 C91 58, 90 52, 88 49 Z"
            style={getStyle('chest')}
          />

          {/* Arms (Biceps & Forearms) */}
          <rect
            x="37"
            y="66"
            width="9.5"
            height="25"
            rx="4.5"
            style={getStyle('arms')}
          />
          <rect
            x="93.5"
            y="66"
            width="9.5"
            height="25"
            rx="4.5"
            style={getStyle('arms')}
          />
          <rect x="35" y="93" width="8" height="22" rx="4" fill="#222226" />
          <rect x="97" y="93" width="8" height="22" rx="4" fill="#222226" />

          {/* Core / Abs */}
          <rect
            x="55"
            y="70"
            width="14"
            height="10"
            rx="2.5"
            style={getStyle('calves_abs')}
          />
          <rect
            x="71"
            y="70"
            width="14"
            height="10"
            rx="2.5"
            style={getStyle('calves_abs')}
          />
          <rect
            x="56"
            y="82"
            width="13"
            height="10"
            rx="2.5"
            style={getStyle('calves_abs')}
          />
          <rect
            x="71"
            y="82"
            width="13"
            height="10"
            rx="2.5"
            style={getStyle('calves_abs')}
          />
          <rect
            x="58"
            y="94"
            width="11"
            height="9"
            rx="2.5"
            style={getStyle('calves_abs')}
          />
          <rect
            x="71"
            y="94"
            width="11"
            height="9"
            rx="2.5"
            style={getStyle('calves_abs')}
          />

          {/* Pelvis */}
          <path d="M53 105 L87 105 L83 116 L57 116 Z" fill="#222226" />

          {/* Legs Front (Quads & Adductors) */}
          <path
            d="M52 118 L68 118 L66 156 L54 156 C51 142, 50 130, 52 118 Z"
            style={getStyle('legs_glutes')}
          />
          <path
            d="M88 118 L72 118 L74 156 L86 156 C89 142, 90 130, 88 118 Z"
            style={getStyle('legs_glutes')}
          />

          {/* Knees */}
          <rect x="54" y="158" width="11" height="7" rx="3" fill="#222226" />
          <rect x="75" y="158" width="11" height="7" rx="3" fill="#222226" />

          {/* Shins / Calves Front */}
          <path
            d="M54 167 L65 167 L63 196 L56 196 Z"
            style={getStyle('calves_abs')}
          />
          <path
            d="M75 167 L86 167 L84 196 L77 196 Z"
            style={getStyle('calves_abs')}
          />

          {/* ===== BACK SILHOUETTE (center x = 210) ===== */}
          {/* Head & Neck */}
          <circle cx="210" cy="30" r="9.5" fill="#222226" />
          <rect x="205" y="40" width="10" height="7" rx="3" fill="#222226" />

          {/* Rear & Side Delts */}
          <path
            d="M186 49 C180 50, 178 58, 181 65 L189 63 L192 49 Z"
            style={getStyle('shoulders')}
          />
          <path
            d="M234 49 C240 50, 242 58, 239 65 L231 63 L228 49 Z"
            style={getStyle('shoulders')}
          />

          {/* V-Taper Back (Traps, Upper Back & Lats) */}
          <path
            d="M193 48 L209 48 L209 73 L190 67 C189 59, 190 52, 193 48 Z"
            style={getStyle('back')}
          />
          <path
            d="M227 48 L211 48 L211 73 L230 67 C231 59, 230 52, 227 48 Z"
            style={getStyle('back')}
          />
          <path
            d="M191 69 L209 75 L209 98 L197 96 Z"
            style={getStyle('back')}
          />
          <path
            d="M229 69 L211 75 L211 98 L223 96 Z"
            style={getStyle('back')}
          />

          {/* Triceps & Forearms */}
          <rect
            x="177"
            y="66"
            width="9.5"
            height="25"
            rx="4.5"
            style={getStyle('arms')}
          />
          <rect
            x="233.5"
            y="66"
            width="9.5"
            height="25"
            rx="4.5"
            style={getStyle('arms')}
          />
          <rect x="175" y="93" width="8" height="22" rx="4" fill="#222226" />
          <rect x="237" y="93" width="8" height="22" rx="4" fill="#222226" />

          {/* Lower Back */}
          <rect x="198" y="99" width="24" height="6" rx="2" fill="#222226" />

          {/* Glutes */}
          <path
            d="M193 107 L209 107 L209 124 L192 122 C190 116, 191 110, 193 107 Z"
            style={getStyle('legs_glutes')}
          />
          <path
            d="M227 107 L211 107 L211 124 L228 122 C230 116, 229 110, 227 107 Z"
            style={getStyle('legs_glutes')}
          />

          {/* Hamstrings */}
          <path
            d="M192 126 L208 126 L206 157 L194 157 Z"
            style={getStyle('legs_glutes')}
          />
          <path
            d="M228 126 L212 126 L214 157 L226 157 Z"
            style={getStyle('legs_glutes')}
          />

          {/* Back of knees */}
          <rect x="195" y="159" width="11" height="6" rx="2" fill="#222226" />
          <rect x="214" y="159" width="11" height="6" rx="2" fill="#222226" />

          {/* Calves Back */}
          <path
            d="M194 167 L206 167 L204 196 L196 196 Z"
            style={getStyle('calves_abs')}
          />
          <path
            d="M214 167 L226 167 L224 196 L216 196 Z"
            style={getStyle('calves_abs')}
          />
        </svg>
      </div>

      {/* Compact Legend */}
      <div className="flex items-center justify-between text-[11px] text-ink-secondary px-1">
        {mode === 'volume' ? (
          <>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#3A2327]" />
              Offen
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent-amber" />
              Start
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent-blue" />
              Aufbau
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent-green" />
              Optimal
            </span>
          </>
        ) : (
          <>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8E8E93]" />
              Basis
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#0A84FF]" />
              Normal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#32ADE6]" />
              Fortg.
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#30D158]" />
              Stark
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FFD60A]" />
              Elite
            </span>
          </>
        )}
      </div>
    </section>
  );
};
