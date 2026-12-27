/**
 * Mobile-first WebGL Render-on-Demand & VRAM lifecycle helpers.
 * Designed to stay well beneath iOS WKWebView Jetsam memory limits (~150–200 MB P95)
 * and eliminate idle 60/120 Hz GPU & battery drain.
 */

export const MAX_WEBGL_PIXEL_RATIO = 2;

/** Hard-caps devicePixelRatio to <= 2 (prevents 3× 2.25×-pixel oversampling on iPhone Pro). */
export function clampWebGLPixelRatio(rawDpr: number | undefined, cap = MAX_WEBGL_PIXEL_RATIO): number {
  const safeDpr = typeof rawDpr === 'number' && Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  const safeCap = typeof cap === 'number' && Number.isFinite(cap) && cap > 0 ? Math.min(MAX_WEBGL_PIXEL_RATIO, cap) : MAX_WEBGL_PIXEL_RATIO;
  return Math.min(safeCap, safeDpr);
}

/**
 * Releases a detached Canvas 2D / WebGL backing buffer immediately on iOS WKWebView
 * instead of waiting for lazy JavaScript garbage collection.
 */
export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    /* ignore detached canvas errors */
  }
}

export interface RenderOnDemandOptions {
  /** Called once per scheduled frame; return `true` only if an active transition still needs another frame. */
  onFrame: () => boolean;
  scheduleFrame?: (cb: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
  isHidden?: () => boolean;
}

export interface RenderOnDemandController {
  /** Request a single render pass (coalesced; no-op when paused, hidden, lost, or disposed). */
  invalidate(): void;
  /** Pause/resume rendering (e.g., List view, off-screen IntersectionObserver, or active workout). */
  setPaused(paused: boolean): void;
  /** Handle `webglcontextlost`: cancels pending frames and blocks draws until restored. */
  handleContextLost(): void;
  /** Handle `webglcontextrestored`: clears lost state and renders one fresh frame if active. */
  handleContextRestored(): void;
  /** Handle `visibilitychange` / `pagehide` / `pageshow`. */
  handleVisibilityChange(hidden: boolean): void;
  /** Permanently stop all rendering and cancel any queued frame. */
  dispose(): void;
  /** Read-only snapshot for diagnostics & unit tests. */
  getState(): {
    disposed: boolean;
    paused: boolean;
    contextLost: boolean;
    hidden: boolean;
    scheduled: boolean;
    frameCount: number;
  };
}

export function createRenderOnDemandController(
  options: RenderOnDemandOptions,
): RenderOnDemandController {
  const schedule = options.scheduleFrame ?? ((cb) => requestAnimationFrame(cb));
  const cancel = options.cancelFrame ?? ((id) => cancelAnimationFrame(id));
  const checkHidden = options.isHidden ?? (() => typeof document !== 'undefined' && Boolean(document.hidden));

  let disposed = false;
  let paused = false;
  let contextLost = false;
  let hidden = checkHidden();
  let dirtyWhileInactive = false;
  let frameId = 0;
  let frameCount = 0;

  const cancelPending = () => {
    if (frameId) {
      cancel(frameId);
      frameId = 0;
    }
  };

  const canRender = () => !disposed && !paused && !contextLost && !hidden && !checkHidden();

  const tick: FrameRequestCallback = () => {
    frameId = 0;
    if (!canRender()) {
      dirtyWhileInactive = true;
      return;
    }
    dirtyWhileInactive = false;
    frameCount += 1;
    const needsNextFrame = options.onFrame();
    if (needsNextFrame && canRender() && !frameId) {
      frameId = schedule(tick);
    }
  };

  const invalidate = () => {
    if (disposed) return;
    if (!canRender()) {
      dirtyWhileInactive = true;
      return;
    }
    if (!frameId) {
      frameId = schedule(tick);
    }
  };

  return {
    invalidate,
    setPaused(nextPaused: boolean) {
      if (disposed || paused === nextPaused) return;
      paused = nextPaused;
      if (paused) {
        cancelPending();
        dirtyWhileInactive = true;
      } else if (dirtyWhileInactive) {
        invalidate();
      }
    },
    handleContextLost() {
      if (disposed) return;
      contextLost = true;
      dirtyWhileInactive = true;
      cancelPending();
    },
    handleContextRestored() {
      if (disposed) return;
      contextLost = false;
      invalidate();
    },
    handleVisibilityChange(nextHidden: boolean) {
      if (disposed) return;
      hidden = nextHidden;
      if (hidden) {
        cancelPending();
        dirtyWhileInactive = true;
      } else if (dirtyWhileInactive) {
        invalidate();
      }
    },
    dispose() {
      disposed = true;
      cancelPending();
    },
    getState() {
      return {
        disposed,
        paused,
        contextLost,
        hidden,
        scheduled: frameId !== 0,
        frameCount,
      };
    },
  };
}
