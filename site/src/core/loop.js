// Fixed-step accumulator + render interpolation (P.3 / P.5).
// Update runs at a constant rate; render receives an alpha in [0,1) for smoothing.
// Zero allocations after construction — everything lives in the closure.

const MAX_STEPS = 5; // spiral-of-death guard

export function createLoop({ fixedStep = 1 / 60, update, render, onError }) {
  let last = 0;
  let acc = 0;
  let rafId = 0;
  let running = false;
  let stepsThisSecond = 0;
  let secondMark = 0;
  let updateHz = 0;

  function fail(err) {
    stop();
    if (onError) onError(err);
    else throw err;
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);

    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25; // tab was backgrounded — don't fast-forward
    acc += dt;

    let steps = 0;
    while (acc >= fixedStep && steps < MAX_STEPS) {
      try {
        update(fixedStep);
      } catch (err) {
        return fail(err);
      }
      acc -= fixedStep;
      steps++;
      stepsThisSecond++;
    }
    if (steps === MAX_STEPS) acc = 0; // dropped time, resync

    if (now - secondMark >= 1000) {
      updateHz = stepsThisSecond;
      stepsThisSecond = 0;
      secondMark = now;
    }

    try {
      render(acc / fixedStep);
    } catch (err) {
      fail(err);
    }
  }

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      secondMark = last;
      acc = 0;
      rafId = requestAnimationFrame(frame);
    },
    stop,
    get running() {
      return running;
    },
    get updateHz() {
      return updateHz;
    },
  };
}
