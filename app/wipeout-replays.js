import { Vector3 } from '../vendor/three.module.js';
import { resolveRider } from './roster.js';
import { stamp } from './ride-hud.js';

const fps = 12, leadIn = 1, followThrough = 1.1, maxClips = 2;
// Thirty cells cover both sides of the impact, including a forced impact frame.
const columns = 5, capacity = 30;

class ReplayFrames {
  constructor(source) {
    const scale = Math.min(1, 352 / Math.max(source.width, source.height),
      198 / Math.min(source.width, source.height));
    this.width = Math.max(1, Math.floor(source.width * scale));
    this.height = Math.max(1, Math.floor(source.height * scale));
    this.sheet = document.createElement('canvas');
    this.sheet.width = columns * this.width;
    this.sheet.height = (capacity / columns) * this.height;
    this.pen = this.sheet.getContext('2d', { alpha: false });
    this.frames = [];
    this.next = 0;
  }

  capture(source, time) {
    const x = (this.next % columns) * this.width;
    const y = Math.floor(this.next / columns) * this.height;
    // The player can rotate the screen during a clip. Keep the full camera view.
    const scale = Math.min(this.width / source.width, this.height / source.height);
    const w = source.width * scale, h = source.height * scale;
    this.pen.fillRect(x, y, this.width, this.height);
    this.pen.drawImage(source, x + (this.width - w) / 2, y + (this.height - h) / 2, w, h);
    if (this.frames.length === capacity) this.frames.shift();
    this.frames.push({ x, y, time });
    this.next = (this.next + 1) % capacity;
  }

  show(pen, frame) {
    if (pen.canvas.width !== this.width) pen.canvas.width = this.width;
    if (pen.canvas.height !== this.height) pen.canvas.height = this.height;
    pen.drawImage(this.sheet, frame.x, frame.y, this.width, this.height, 0, 0, this.width, this.height);
  }

  release() {
    this.sheet.width = this.sheet.height = 0;
  }
}

export function createWipeoutReplays(source, camera, panel) {
  const screen = panel.querySelector('canvas'), picker = panel.querySelector('select');
  const play = panel.querySelector('button'), target = new Vector3();
  const clips = [];
  let pen, rolling, impact, seenCount = 0, lastSample = -Infinity;
  let playingSince = null, shownFrame = null, available = true;

  function stop() {
    playingSince = null;
    shownFrame = null;
    play.textContent = 'Play replay';
  }

  function clear() {
    rolling?.release();
    rolling = impact = null;
    for (const clip of clips) clip.reel.release();
    clips.length = 0;
    picker.replaceChildren();
    panel.hidden = true;
    screen.width = screen.height = 0;
    stop();
  }

  function disable() {
    available = false;
    clear();
  }

  function save() {
    const frames = rolling.frames.filter(f => f.time >= impact.time - leadIn && f.time <= impact.time + followThrough + 1 / fps);
    if (frames.includes(impact.poster) && frames.length >= 3 && frames.at(-1).time - frames[0].time >= .25) {
      rolling.frames = frames;
      if (clips.length === maxClips) {
        clips.pop().reel.release();
        picker.lastElementChild.remove();
      }
      clips.unshift({ reel: rolling, poster: impact.poster });
      const name = resolveRider(impact.targetId).person.name;
      picker.prepend(new Option(name + ' · ' + stamp(impact.time), String(impact.count)));
      picker.selectedIndex = 0;
      stop();
    } else rolling.release();
    rolling = impact = null;
  }

  function record(state, inPit) {
    const t = state.time, rival = state.rival;
    let triggered = false;
    if (state.filmedWipeouts !== seenCount) {
      seenCount = state.filmedWipeouts;
      const event = state.events.findLast(e => e.kind === 'filmed-wipeout' && e.target === 'rival' && e.count === seenCount);
      if (event && t - event.time <= followThrough && rival.rings === 0) {
        impact = { ...event, poster: null };
        triggered = true;
      }
    }
    // Arm on the rival's last hull ring. Other riders and ordinary cruising do no copies.
    if (!impact && rival.rings !== 1) return;
    if ((triggered || t - lastSample >= 1 / fps - 1e-6) && source.width && source.height) {
      rolling ??= new ReplayFrames(source);
      if (!rolling.pen || rolling.pen.isContextLost?.()) return disable();
      rolling.capture(source, t);
      lastSample = t;
      if (impact && !impact.poster && rival.rings === 0) {
        target.set(rival.x, rival.y + 1, -rival.s).project(camera);
        if (Math.abs(target.x) <= 1 && Math.abs(target.y) <= 1 && Math.abs(target.z) <= 1) {
          impact.poster = rolling.frames.at(-1);
        }
      }
    }
    if (impact && rolling && (inPit || state.finished || t >= impact.time + followThrough)) save();
  }

  function display(inPit, ms) {
    if (!inPit || document.hidden || !clips.length) {
      if (!panel.hidden) { panel.hidden = true; stop(); }
      return;
    }
    const { reel, poster } = clips[picker.selectedIndex];
    const frames = reel.frames;
    let frame = poster;
    if (playingSince !== null) {
      const time = frames[0].time + (ms - playingSince) / 1000;
      frame = frames.findLast(f => f.time <= time) ?? frames[0];
      if (time >= frames.at(-1).time + 1 / fps) stop();
    }
    if (frame !== shownFrame) {
      pen ??= screen.getContext('2d', { alpha: false });
      if (!pen || pen.isContextLost?.()) return disable();
      reel.show(pen, frame);
      shownFrame = frame;
    }
    panel.hidden = false;
  }

  picker.onchange = stop;
  play.onclick = () => {
    if (playingSince !== null) return stop();
    playingSince = performance.now();
    play.textContent = 'Stop replay';
  };
  source.addEventListener('webglcontextlost', disable);
  return {
    frame(state, inPit, ms) {
      if (!available) return;
      try {
        record(state, inPit);
        display(inPit, ms);
      } catch { disable(); } // An unavailable canvas must never interrupt the ride.
    },
    dispose() {
      source.removeEventListener('webglcontextlost', disable);
      picker.onchange = play.onclick = null;
      clear();
    }
  };
}
