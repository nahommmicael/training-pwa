export function keyboardInset(layoutHeight: number, visibleHeight: number, native?: number) {
  const height = native ?? (layoutHeight - visibleHeight);
  if (!Number.isFinite(height) || (native === undefined && height < 90)) return 0;
  return Math.min(layoutHeight, Math.max(0, Math.round(height)));
}

// Preserve context for fields already visible. Allow space for a label and the caret.
export function focusDelta(top: number, bottom: number, fieldTop: number, fieldBottom: number) {
  if (bottom <= top || (fieldTop >= top + 32 && fieldBottom <= bottom - 16)) return 0;
  return Math.round(fieldTop - Math.max(top, (top + bottom - (fieldBottom - fieldTop)) / 2));
}
