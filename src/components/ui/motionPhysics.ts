export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export function rubberBand(distance: number, dimension: number) {
  return (distance * dimension * 0.55) / (dimension + 0.55 * Math.abs(distance));
}

export function projectedSegment(position: number, velocity: number, count: number) {
  return clamp(Math.round(position + clamp(velocity * 0.12, -0.75, 0.75)), 0, count - 1);
}

export function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Display-synchronised spring, with bounded integration steps for slow frames. */
export function createSpring(render: (value: number) => void, initial = 0) {
  let value = initial;
  let velocity = 0;
  let frame = 0;
  let target = initial;
  let last = 0;
  let completion: (() => void) | undefined;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    completion = undefined;
  }
  function tick(now: number) {
    const elapsed = Math.min(0.048, Math.max(0.001, (now - last) / 1000));
    last = now;
    const steps = Math.ceil(elapsed / 0.008);
    const dt = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      velocity += ((target - value) * 420 - velocity * 39) * dt;
      value += velocity * dt;
    }
    if (Math.abs(target - value) < 0.001 && Math.abs(velocity) < 0.015) {
      value = target;
      velocity = 0;
      frame = 0;
      render(value);
      const done = completion;
      completion = undefined;
      done?.();
      return;
    }
    render(value);
    frame = requestAnimationFrame(tick);
  }
  return {
    get value() {
      return value;
    },
    stop,
    set(next: number) {
      stop();
      value = next;
      velocity = 0;
      render(value);
    },
    to(next: number, initialVelocity?: number, done?: () => void) {
      target = next;
      if (initialVelocity !== undefined) velocity = initialVelocity;
      completion = done;
      if (reducedMotion()) {
        stop();
        value = next;
        velocity = 0;
        render(value);
        done?.();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
  };
}
