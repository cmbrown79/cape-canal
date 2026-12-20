import {OrthographicCamera} from '../vendor/three.module.js';

export function closeHarbourFlags(course, state) {
  if (course.id !== 'harbour') return false;
  const required = course.circuit.gates.length * course.circuit.laps;
  const field = state.rivals ?? [state.rival];
  const atFlags = ski => ski.finished && Number.isFinite(ski.finishTime) &&
    ski.loop.passed === required && !ski.airborne && ski.surface === 'water';
  return atFlags(state) && field.some(r => atFlags(r) && Math.abs(state.finishTime-r.finishTime)<=.1) &&
    state.place === 1+field.filter(r => r.finished && r.finishTime<state.finishTime).length;
}

// The result is already classified and modal. Only its visual presentation
// waits for the photograph. All skis retain their resolved motor poses.
export function showHarbourFinishPhoto(pit, gate, aspect, onEnd) {
  const height = Math.max(24, (gate.width + 6) / aspect);
  const width = height * aspect;
  const camera = new OrthographicCamera(-width/2, width/2, height/2, -height/2, .1, 150);
  camera.position.set(gate.x - 2*gate.nx, 27, -gate.s + 2*gate.ns);
  camera.up.set(gate.nx, 0, -gate.ns);
  camera.lookAt(gate.x, 0, -gate.s);
  camera.updateMatrixWorld(true);

  const style = document.createElement('style');
  style.textContent = `
    #pit[data-photograph], #pit[data-photograph]::backdrop { opacity: 0 !important; transition: none !important }
    #track:has(#pit[data-photograph]) > :not(#water, dialog, script) { visibility: hidden }
  `;
  document.head.append(style);
  pit.dataset.photograph = '';
  const listeners = new AbortController();
  const capture = {capture:true, signal:listeners.signal};
  function end() {
    listeners.abort();
    delete pit.dataset.photograph;
    style.remove();
    onEnd();
  }
  // A key keeps its normal menu action. A tap only dismisses the photo,
  // since the menu control underneath that tap was still invisible.
  window.addEventListener('keydown', end, capture);
  pit.addEventListener('pointerdown', event => event.preventDefault(), capture);
  pit.addEventListener('click', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    end();
  }, capture);
  pit.addEventListener('focusin', end, capture);
  pit.addEventListener('close', end, capture);
  window.addEventListener('pagehide', end, capture);
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(); }, capture);

  let started = false, displayedAt;
  return {
    end,
    cameraForFrame() {
      if (!started) {
        started = true;
        // The first GPU draw can be expensive. Count the hold from the end
        // of that render task, on the presentation clock.
        queueMicrotask(() => { displayedAt = performance.now(); });
      }
      if (pit.open && (displayedAt === undefined || performance.now() - displayedAt < 900)) return camera;
      end();
      return null;
    }
  };
}
