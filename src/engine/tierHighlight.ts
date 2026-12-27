/** Temporary post-upgrade dashboard milestone expires after 72 hours or 2 follow-up workouts. */
export const TIER_HIGHLIGHT_TTL_MS = 72 * 60 * 60 * 1000;
export const TIER_HIGHLIGHT_MAX_FOLLOWUP_WORKOUTS = 2;

export type StoredTierHighlight = {
  tier: number;
  fromTier?: number;
  at: number;
  source: 'workout';
  dismissedAt?: number;
};

export function tierHighlightStorageKey(profile: string | number): string {
  return `atlas-prestige-highlight:${profile}`;
}

/**
 * Creates a new persisted milestone record ONLY for a genuine upward tier transition
 * (never on first start, downgrade, same tier, or re-triggering an already-seen tier).
 */
export function createTierHighlightRecord(params: {
  fromTier: number;
  toTier: number;
  now?: number;
  existing?: StoredTierHighlight | null;
}): StoredTierHighlight | null {
  const from = Math.round(params.fromTier);
  const to = Math.round(params.toTier);
  const now = params.now ?? Date.now();
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (to <= from || to < 1 || to > 4) return null;
  // Never re-show an already-dismissed or already-recorded tier; only a strictly higher tier opens anew.
  if (params.existing && params.existing.tier >= to) return null;
  return {
    tier: to,
    fromTier: Math.max(0, Math.min(3, from)),
    at: now,
    source: 'workout',
  };
}

/** Marks a stored milestone record as dismissed so it never returns after app restarts. */
export function dismissTierHighlightRecord(
  item: StoredTierHighlight,
  now: number = Date.now(),
): StoredTierHighlight {
  return { ...item, dismissedAt: now };
}

/** Counts completed workouts finished strictly after the milestone upgrade timestamp. */
export function countFollowUpWorkouts(
  logs: ReadonlyArray<{ finishedAt: number }>,
  milestoneAt: number,
): number {
  let count = 0;
  for (const log of logs) {
    if (log.finishedAt > milestoneAt) count += 1;
  }
  return count;
}

/**
 * Parses a persisted tier highlight record, preserving dismissed status for persistence
 * while rejecting malformed, sandbox, future-dated, or TTL-expired entries.
 */
export function parseTierHighlight(
  value: unknown,
  now: number = Date.now(),
): StoredTierHighlight | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<StoredTierHighlight>;
  if (
    item.source !== 'workout' ||
    typeof item.tier !== 'number' ||
    !Number.isInteger(item.tier) ||
    item.tier < 1 ||
    item.tier > 4 ||
    typeof item.at !== 'number' ||
    !Number.isFinite(item.at) ||
    item.at > now
  ) {
    return null;
  }
  const dismissedAt =
    typeof item.dismissedAt === 'number' && Number.isFinite(item.dismissedAt)
      ? item.dismissedAt
      : undefined;
  // Keep dismissed records parseable so restarts remember the dismissed tier;
  // active (non-dismissed) records expire once the 72h TTL has elapsed.
  if (dismissedAt === undefined && now - item.at >= TIER_HIGHLIGHT_TTL_MS) {
    return null;
  }
  const fromTier =
    typeof item.fromTier === 'number' &&
    Number.isInteger(item.fromTier) &&
    item.fromTier >= 0 &&
    item.fromTier < item.tier
      ? item.fromTier
      : undefined;
  return {
    tier: item.tier,
    ...(fromTier !== undefined ? { fromTier } : {}),
    at: item.at,
    source: 'workout',
    ...(dismissedAt !== undefined ? { dismissedAt } : {}),
  };
}

/**
 * Determines whether the temporary tier milestone card should be displayed right now.
 * Hidden in preview mode, on tier mismatch/downgrade, once dismissed, after 72h,
 * or once 2 follow-up workouts have been completed.
 */
export function visibleTierHighlight(
  item: StoredTierHighlight | null,
  actualTier: number,
  preview: boolean,
  options?: { now?: number; followUpWorkouts?: number },
): StoredTierHighlight | null {
  if (preview || !item) return null;
  if (item.dismissedAt !== undefined) return null;
  if (item.tier !== actualTier) return null;
  if (options?.now !== undefined && options.now - item.at >= TIER_HIGHLIGHT_TTL_MS) {
    return null;
  }
  if ((options?.followUpWorkouts ?? 0) >= TIER_HIGHLIGHT_MAX_FOLLOWUP_WORKOUTS) {
    return null;
  }
  return item;
}
