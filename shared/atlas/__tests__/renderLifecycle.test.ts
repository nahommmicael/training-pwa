import { describe, expect, it, vi } from 'vitest';
import {
  MAX_WEBGL_PIXEL_RATIO,
  clampWebGLPixelRatio,
  createRenderOnDemandController,
  releaseCanvasMemory,
} from '../renderLifecycle';

describe('WebGL Render-on-Demand & VRAM Lifecycle', () => {
  it('hard-caps devicePixelRatio to <= 2 even on 3x iPhone Pro displays', () => {
    expect(MAX_WEBGL_PIXEL_RATIO).toBe(2);
    expect(clampWebGLPixelRatio(3)).toBe(2);
    expect(clampWebGLPixelRatio(2)).toBe(2);
    expect(clampWebGLPixelRatio(1.5)).toBe(1.5);
    expect(clampWebGLPixelRatio(3, 1.25)).toBe(1.25);
    expect(clampWebGLPixelRatio(3, 4)).toBe(2);
    expect(clampWebGLPixelRatio(undefined)).toBe(1);
    expect(clampWebGLPixelRatio(NaN)).toBe(1);
  });

  it('renders strictly on demand and stops rAF immediately once settled (zero idle 60fps loop)', () => {
    let nextId = 1;
    const queue = new Map<number, FrameRequestCallback>();
    let stepsRemaining = 2;

    const ctrl = createRenderOnDemandController({
      isHidden: () => false,
      scheduleFrame: (cb) => {
        const id = nextId++;
        queue.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        queue.delete(id);
      },
      onFrame: () => {
        stepsRemaining -= 1;
        return stepsRemaining > 0;
      },
    });

    // Coalesces multiple rapid invalidations into 1 single rAF
    ctrl.invalidate();
    ctrl.invalidate();
    ctrl.invalidate();
    expect(queue.size).toBe(1);
    expect(ctrl.getState().scheduled).toBe(true);

    // Frame 1: returns true (still transitioning) -> schedules frame 2
    const [id1, cb1] = [...queue.entries()][0];
    queue.delete(id1);
    cb1(16);
    expect(ctrl.getState().frameCount).toBe(1);
    expect(queue.size).toBe(1);

    // Frame 2: returns false (settled) -> ZERO rAF scheduled (idle 0 FPS!)
    const [id2, cb2] = [...queue.entries()][0];
    queue.delete(id2);
    cb2(32);
    expect(ctrl.getState().frameCount).toBe(2);
    expect(queue.size).toBe(0);
    expect(ctrl.getState().scheduled).toBe(false);
  });

  it('pauses cleanly in List/off-screen/background/context-loss and resumes with 1 frame on restore', () => {
    let nextId = 1;
    let hidden = false;
    const queue = new Map<number, FrameRequestCallback>();
    const onFrame = vi.fn(() => false);

    const ctrl = createRenderOnDemandController({
      isHidden: () => hidden,
      scheduleFrame: (cb) => {
        const id = nextId++;
        queue.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        queue.delete(id);
      },
      onFrame,
    });

    // Pause cancels pending frame and suppresses draws while paused
    ctrl.invalidate();
    expect(queue.size).toBe(1);
    ctrl.setPaused(true);
    expect(queue.size).toBe(0);
    ctrl.invalidate();
    expect(queue.size).toBe(0);

    // Resume schedules 1 fresh frame because invalidation happened while paused
    ctrl.setPaused(false);
    expect(queue.size).toBe(1);
    const [id1, cb1] = [...queue.entries()][0];
    queue.delete(id1);
    cb1(16);
    expect(onFrame).toHaveBeenCalledTimes(1);

    // Background visibility change blocks renders until visible again
    hidden = true;
    ctrl.handleVisibilityChange(true);
    ctrl.invalidate();
    expect(queue.size).toBe(0);
    hidden = false;
    ctrl.handleVisibilityChange(false);
    expect(queue.size).toBe(1);

    // WebGL context lost cancels pending frame; context restored schedules clean redraw
    ctrl.handleContextLost();
    expect(queue.size).toBe(0);
    expect(ctrl.getState().contextLost).toBe(true);
    ctrl.handleContextRestored();
    expect(ctrl.getState().contextLost).toBe(false);
    expect(queue.size).toBe(1);

    // Dispose permanently cancels rAF and ignores future invalidations
    ctrl.dispose();
    expect(queue.size).toBe(0);
    expect(ctrl.getState().disposed).toBe(true);
    ctrl.invalidate();
    expect(queue.size).toBe(0);
  });

  it('zeroes detached canvas dimensions to release WKWebView backing store memory immediately', () => {
    const fakeCanvas = { width: 1080, height: 1920 } as unknown as HTMLCanvasElement;
    releaseCanvasMemory(fakeCanvas);
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);
    expect(() => releaseCanvasMemory(null)).not.toThrow();
  });
});
