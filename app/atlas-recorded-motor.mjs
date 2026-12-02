// app/loop.js
var clamp = (n, min, max) => Math.max(min, Math.min(max, n));
var angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
var paths = new WeakMap;
function raceMeters(rider, circuit) {
  if (rider.atlasCursor)
    return rider.atlasCursor.raceM;
  const lap = rider.loop;
  if (!lap || !circuit)
    return rider.s;
  let path = paths.get(circuit);
  if (!path) {
    let total = 0;
    const legs = circuit.gates.map((b, i, gates) => {
      const a = gates[(i + gates.length - 1) % gates.length], dx = b.x - a.x, ds = b.s - a.s;
      const length = Math.hypot(dx, ds), start = total;
      total += length;
      return { a, start, length, ux: dx / length, us: ds / length };
    });
    path = { legs, total };
    paths.set(circuit, path);
  }
  if (rider.finished)
    return circuit.laps * path.total;
  const leg = path.legs[lap.index];
  const along = (rider.x - leg.a.x) * leg.ux + (rider.s - leg.a.s) * leg.us;
  return Math.floor(lap.passed / path.legs.length) * path.total + leg.start + clamp(along, 0, leg.length);
}
function newLap(circuit) {
  return {
    lap: 1,
    laps: circuit.laps,
    passed: 0,
    index: 0,
    next: circuit.gates[0],
    lastGate: circuit.gates.at(-1),
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    progress: 0,
    distance: 0,
    missed: false,
    returning: false
  };
}
function checkGate(rider, oldX, oldS, circuit, time, dt, event, point = rider) {
  const lap = rider.loop;
  if (rider.finished)
    return;
  const g = lap.next, dx = point.x - g.x, ds = point.s - g.s;
  const before = (oldX - g.x) * g.nx + (oldS - g.s) * g.ns, after = dx * g.nx + ds * g.ns;
  if (before <= 0 && after >= 0 && after > before) {
    const f = -before / (after - before);
    const x = oldX + (point.x - oldX) * f - g.x, s = oldS + (point.s - oldS) * f - g.s;
    if (Math.abs(x * g.ns - s * g.nx) <= g.width / 2 - 0.4) {
      const at = time - dt + dt * f;
      lap.passed++;
      lap.missed = false;
      event("circuit-gate", rider, { gate: g.name, lap: lap.lap });
      lap.lastGate = g;
      lap.index = (lap.index + 1) % circuit.gates.length;
      if (lap.index === 0) {
        lap.lastLap = at - lap.lapStart;
        lap.bestLap = Math.min(lap.bestLap ?? Infinity, lap.lastLap);
        event("lap", rider, { lap: lap.lap, split: lap.lastLap });
        lap.lapStart = at;
        if (lap.lap === lap.laps) {
          rider.finishTime = at;
          rider.finished = true;
          lap.progress = 1;
          lap.distance = 0;
          return;
        }
        lap.lap++;
      }
      lap.next = circuit.gates[lap.index];
    } else
      lap.missed = true;
  }
  const { lastGate: a, next: b } = lap;
  lap.distance = Math.hypot(rider.x - b.x, rider.s - b.s);
  const ax = b.x - a.x, as = b.s - a.s;
  const part = clamp(((rider.x - a.x) * ax + (rider.s - a.s) * as) / (ax * ax + as * as), 0, 0.99);
  lap.progress = (lap.passed + part) / (lap.laps * circuit.gates.length);
}
function turnHull(rider, steer, carve, dt, turnRateMultiplier = 1) {
  const turning = clamp(rider.speed / 11, 0, 1);
  const rate = (1.18 + 1.38 / (1 + rider.speed * 0.036)) * (carve ? 1.48 : 1) * turning * turnRateMultiplier;
  rider.heading = angleDifference(rider.heading + steer * rate * dt, 0);
  return rider.heading;
}
function circuitPilot(rider) {
  const g = rider.loop.next, dx = g.x - rider.x, ds = g.s - rider.s;
  const d = Math.hypot(dx, ds), behind = dx * g.nx + ds * g.ns;
  const offset = rider.loop.missed && behind < 2 ? -10 : 2.4;
  const bearing = Math.atan2(dx + g.nx * offset, ds + g.ns * offset);
  const steer = clamp(angleDifference(bearing, rider.heading) * 1.9, -1, 1);
  const pace = g.turn === "line" ? 64 : g.entry ? clamp(19 + (d - 4) * 1, 19, 64) : 21;
  return { steer, carve: Math.abs(steer) > 0.24, pace };
}
function returnBow(rider, input, dt) {
  const gate = rider.loop.next;
  const bearing = Math.atan2(gate.x - rider.x, gate.s - rider.s);
  const error = angleDifference(bearing, rider.heading);
  const turn = Math.abs(error) > 0.38 ? clamp(error * 1.65, -1.9, 1.9) : (input.steer || 0) * 0.85;
  rider.heading = angleDifference(rider.heading + turn * dt, 0);
  const limit = Math.abs(error) > 1 ? 2 : 22;
  if (rider.speed > limit)
    rider.speed = Math.max(limit, rider.speed - 95 * dt);
  return rider.heading;
}

// app/ramp-ride.js
var unit = (n) => Math.min(1, Math.max(0, n));
var lipWindow = 0.15;
var releaseWindow = 0.3;
var glidePower = 0.12;
var moveTime = { whip: 0.38, "can-can": 0.44, "one-hander": 0.36, superman: 0.82 };
function bevel(deck, x) {
  const margin = deck.width / 2 - Math.abs(x - deck.x);
  return 1 - 0.09 * unit(1 - margin / Math.min(0.54, deck.width * 0.11)) ** 2;
}
function wedgeHeight(deck, s, x) {
  const u = unit((s - deck.s) / deck.length);
  return deck.height * u * (1 - 0.32 * (1 - u) ** 2) * bevel(deck, x);
}
function wedgeSlope(deck, s, x) {
  const u = unit((s - deck.s) / deck.length);
  return deck.height / deck.length * (1 - 0.32 * (1 - u) * (1 - 3 * u)) * bevel(deck, x);
}
function glidePanels(course, waterAt) {
  const panels = [];
  function place(id, x, s, nx, ns, width = 4.4, length = 5.6) {
    for (const along of [-length / 2, 0, length / 2])
      for (const across of [-width / 2, width / 2]) {
        const row = waterAt(course, s + along * ns - across * nx), px = x + along * nx + across * ns;
        if (!row || px < row.left || px > row.right)
          return;
      }
    panels.push({ kind: "glide", id: "glide-" + id, x, s, nx, ns, width, length });
  }
  if (course.circuit) {
    const gates = course.circuit.gates;
    gates.forEach((gate, i) => {
      if (!/ exit$/i.test(gate.name))
        return;
      const next = gates[(i + 1) % gates.length], dx = next.x - gate.x, ds = next.s - gate.s;
      const length = Math.hypot(dx, ds), nx = dx / length, ns = ds / length;
      place(gate.name.toLowerCase().replaceAll(" ", "-"), gate.x + nx * 10, gate.s + ns * 10, nx, ns);
    });
  } else {
    for (const ramp of course.raceDressing?.objects ?? []) {
      if (ramp.kind !== "ramp" || !ramp.required && course.crossing?.gapS)
        continue;
      const s = ramp.landingEnd + 8, water = waterAt(course, s), entry = waterAt(course, ramp.s);
      if (!water || !entry)
        continue;
      const next = ramp.required && course.raceDressing.objects.find((o) => o.kind === "buoy" && o.s > s);
      const offset = next ? (next.side === "left" ? -1 : 1) * Math.min(10, ramp.landingWidth * 0.35) : ramp.x - entry.center;
      place(ramp.id, water.center + offset, s, 0, 1, next ? 6.8 : 4.4, next ? 8.2 : 5.6);
    }
  }
  return panels;
}
function crossedPanel(p, oldX, oldS, rider) {
  const dx = oldX - p.x, ds = oldS - p.s;
  const a = dx * p.nx + ds * p.ns + p.length / 2;
  const b = (rider.x - p.x) * p.nx + (rider.s - p.s) * p.ns + p.length / 2;
  if (a > 0 || b <= 0 || b <= a)
    return false;
  const t = -a / (b - a);
  return Math.abs((dx + t * (rider.x - oldX)) * p.ns - (ds + t * (rider.s - oldS)) * p.nx) <= p.width / 2;
}
function newRampControls() {
  return {
    lipPress: -Infinity,
    lipGesture: null,
    released: -Infinity,
    throttle: false,
    steer: 0,
    glideEnd: 0,
    wobbleEnd: 0
  };
}
function sampleRampControls(rider, ctl, input, edges, now, deck) {
  const throttle = Number(input.throttle ?? 0) > 0.05;
  if (ctl.throttle && !throttle)
    ctl.released = now;
  if (throttle)
    ctl.released = -Infinity;
  ctl.throttle = throttle;
  if (edges.has("carve"))
    ctl.lipPress = now;
  const axis = Number(input.steer) || 0;
  const steer = Math.abs(axis) > 0.48 ? Math.sign(axis) : Math.abs(axis) < 0.24 ? 0 : ctl.steer;
  const tap = steer !== ctl.steer ? steer : 0;
  ctl.steer = steer;
  const bash = edges.has("bash"), kick = edges.has("kick");
  const tr = rider.trick;
  if (!tr) {
    const atLip = deck && deck.lipS - rider.s <= rider.speed * 0.44704 * lipWindow && armedAtLip(ctl, now);
    if (!atLip)
      ctl.lipGesture = null;
    else if (tap || bash || kick) {
      const prior = ctl.lipGesture;
      ctl.lipGesture = { tap: tap || prior?.tap, steer, bash: bash || prior?.bash, kick: kick || prior?.kick };
    }
    return;
  }
  if (tr.atLip && edges.has("carve") && now - tr.lipTime <= lipWindow + 0.000000001)
    tr.armed = true;
  if (tr.armed && (tap || bash || kick))
    beginMove(tr, now, tap, steer, bash, kick);
}
function beginMove(tr, now, tap, steer, bash, kick) {
  const secondStrike = now - tr.started <= 0.085 && (tr.kind === "one-hander" && kick || tr.kind === "can-can" && bash);
  const chord = bash && kick || secondStrike;
  const big = chord && tr.tier === "big";
  if (tr.kind && !(big && tr.kind !== "superman"))
    return;
  const kind = big ? "superman" : kick ? "can-can" : bash ? "one-hander" : "whip";
  Object.assign(tr, { kind, side: tap || steer || tr.side, started: now, duration: moveTime[kind], progress: 0 });
}
function armedAtLip(ctl, now) {
  return now - ctl.lipPress <= lipWindow + 0.000000001;
}
function startAerial(deck, ctl, now, expectedAir, atLip) {
  const tr = {
    objectId: deck.id,
    atLip,
    lipTime: now,
    armed: atLip && armedAtLip(ctl, now),
    tier: deck.required && expectedAir >= 1.08 ? "big" : "quick",
    kind: null,
    side: 1,
    started: now,
    duration: 0,
    progress: 0,
    completed: 0
  };
  const g = ctl.lipGesture;
  if (tr.armed && g)
    beginMove(tr, now, g.tap, g.steer, g.bash, g.kick);
  ctl.lipGesture = null;
  return tr;
}
function advanceAerial(rider, now) {
  const tr = rider.trick;
  if (!tr?.kind)
    return;
  tr.progress = unit((now - tr.started + 0.0000000001) / tr.duration);
  if (tr.progress < 1)
    return;
  tr.completed++;
  tr.kind = null;
}
function scoreLanding(rider, ctl, clean, now) {
  const tr = rider.trick, partial = tr?.kind ?? null, completed = tr?.completed ?? 0;
  const bonus = clean && !partial ? 0.6 + 0.36 * completed : 0;
  if (partial) {
    rider.wobbleTime = 0.55;
    ctl.wobbleEnd = now + 0.55;
  }
  rider.trick = null;
  return { partial, completed, bonus };
}
function passGlide(rider, ctl, panel, now, event) {
  const glass = now - ctl.released <= releaseWindow + 0.000000001;
  const duration = glass ? 1.1 : 0.55;
  ctl.released = -Infinity;
  ctl.glideEnd = now + duration;
  rider.glideTime = duration;
  rider.glassGlide = glass;
  event("glide", rider, { objectId: panel.id, glass, duration });
  return duration;
}
function advanceRampTimers(rider, ctl, now) {
  rider.glideTime = Math.max(0, ctl.glideEnd - now);
  if (!rider.glideTime)
    rider.glassGlide = false;
  rider.wobbleTime = Math.max(0, ctl.wobbleEnd - now);
}

// app/solid-contact.js
function sweepHull(solid, from, rider) {
  const parts = solid.gatorMotion?.parts;
  if (!parts)
    return sweepRectangle(solid, from, rider);
  if (!solid.active || Math.abs(rider.s - solid.s) > 7 + Math.abs(rider.s - from.s) || Math.abs(rider.x - solid.x) > 7 + Math.abs(rider.x - from.x))
    return null;
  let first = null;
  for (const part of parts) {
    const hit = sweepRectangle(part, from, rider);
    if (hit && (!first || hit.fraction < first.fraction || hit.fraction === first.fraction && hit.separation > first.separation)) {
      first = hit;
      first.tailTip = part.tailTip;
    }
  }
  return first;
}
function sweepRectangle(solid, from, rider) {
  const dx = rider.x - from.x, ds = rider.s - from.s;
  const x = from.x - solid.x, s = from.s - solid.s;
  if (Math.abs(s) > solid.length / 2 + solid.width / 2 + 2.6 + Math.abs(ds) || Math.abs(x) > solid.width / 2 + solid.length / 2 + 2.6 + Math.abs(dx))
    return null;
  const bearing = solid.yaw || 0, ux = Math.cos(bearing), us = -Math.sin(bearing);
  const rx = Math.cos(rider.heading), rs = -Math.sin(rider.heading);
  const axes = [[ux, us], [-us, ux], [rx, rs], [-rs, rx]];
  let enter = 0, exit = 1, hitNormal, closest, penetration = Infinity;
  for (const [ax, as] of axes) {
    const extent = solid.width / 2 * Math.abs(ax * ux + as * us) + solid.length / 2 * Math.abs(-ax * us + as * ux) + 0.72 * Math.abs(ax * rx + as * rs) + 1.6 * Math.abs(-ax * rs + as * rx);
    const start = x * ax + s * as, travel = dx * ax + ds * as;
    const overlap = extent - Math.abs(start);
    if (overlap < penetration) {
      const sign = Math.sign(start) || -Math.sign(travel) || 1;
      penetration = overlap;
      closest = [sign * ax, sign * as];
    }
    if (Math.abs(travel) < 0.000000001) {
      if (overlap < 0)
        return null;
      continue;
    }
    const a = (-extent - start) / travel, b = (extent - start) / travel;
    const near = Math.min(a, b);
    if (near > enter) {
      enter = near;
      hitNormal = [-Math.sign(travel) * ax, -Math.sign(travel) * as];
    }
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit)
      return null;
  }
  const [nx, ns] = hitNormal || closest;
  const inward = Math.min(0, dx * nx + ds * ns), depth = enter === 0 ? Math.max(0, penetration) : 0;
  const correction = depth + 0.002 - (1 - enter) * inward;
  return {
    x: rider.x + nx * correction,
    s: rider.s + ns * correction,
    nx,
    ns,
    fraction: enter,
    separation: correction,
    incidence: -inward / (Math.hypot(dx, ds) || 1)
  };
}

// app/atlas-navigation.js
var clamp2 = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
var tile = 32;
function measuredPath(line) {
  const legs = [];
  let length = 0;
  for (let i = 1;i < line.length; i++) {
    const [x, s] = line[i - 1], dx = line[i][0] - x, ds = line[i][1] - s;
    const size = Math.hypot(dx, ds);
    if (!size)
      continue;
    legs.push({ x, s, ux: dx / size, us: ds / size, start: length, end: length + size });
    length += size;
  }
  if (!length)
    throw new Error("Atlas route has no traversable length");
  return { legs, length };
}
function legAt(path, m) {
  let a = 0, b = path.legs.length - 1;
  while (a < b) {
    const i = a + b >> 1;
    if (path.legs[i].end < m)
      a = i + 1;
    else
      b = i;
  }
  return a;
}
function project(path, x, s, lo = 0, hi = path.length) {
  let best;
  for (let i = legAt(path, lo);i < path.legs.length; i++) {
    const leg = path.legs[i];
    if (leg.start > hi)
      break;
    const dx = x - leg.x, ds = s - leg.s;
    const m = clamp2(leg.start + dx * leg.ux + ds * leg.us, Math.max(leg.start, lo), Math.min(leg.end, hi));
    const along = m - leg.start, dist = Math.hypot(dx - leg.ux * along, ds - leg.us * along);
    if (!best || dist < best.dist)
      best = { i, m, dist, lateral: dx * leg.us - ds * leg.ux };
  }
  return best;
}
function waterIndex(water) {
  const rows = new Map, cache = new Map, edges = [];
  for (const poly of water) {
    const buckets = new Map;
    for (const ring of poly.rings)
      for (let i = 0, j = ring.length - 1;i < ring.length; j = i++) {
        const [x, s] = ring[j], [ex, es] = ring[i];
        if (s === es && x === ex)
          continue;
        const edge = { x, s, dx: ex - x, ds: es - s };
        edges.push(edge);
        for (let k = Math.floor(Math.min(s, es) / tile);k <= Math.floor(Math.max(s, es) / tile); k++) {
          if (!buckets.has(k))
            buckets.set(k, []);
          buckets.get(k).push(edge);
        }
      }
    for (const [k, edges2] of buckets) {
      if (!rows.has(k))
        rows.set(k, []);
      rows.get(k).push({ edges: edges2, type: poly.type });
    }
  }
  function at(x, s) {
    const k = Math.floor(s / tile), ix = Math.floor(x / tile);
    let row = cache.get(k);
    if (!row)
      cache.set(k, row = new Map);
    if (row.has(ix) && row.get(ix) !== false)
      return row.get(ix);
    const first = !row.has(ix);
    let uniform = true, type = null;
    for (const poly of rows.get(k) ?? []) {
      let inside = false;
      for (const e of poly.edges) {
        if (first && uniform) {
          const cut = (t) => e.x + e.dx * clamp2((t - e.s) / e.ds, 0, 1);
          const a = e.ds ? cut(k * tile) : e.x, b = e.ds ? cut((k + 1) * tile) : e.x + e.dx;
          if (Math.min(a, b) <= (ix + 1) * tile && Math.max(a, b) >= ix * tile)
            uniform = false;
        }
        if (e.s > s !== e.s + e.ds > s && x < e.x + (s - e.s) * e.dx / e.ds)
          inside = !inside;
      }
      if (inside)
        type = poly.type;
    }
    if (first)
      row.set(ix, uniform ? type : false);
    return type;
  }
  function spanAt(x, s, heading) {
    if (!at(x, s))
      return 0;
    const ux = Math.cos(heading), us = -Math.sin(heading), hits = [];
    for (const e of edges) {
      const det = ux * e.ds - us * e.dx;
      if (Math.abs(det) < 0.0000000001)
        continue;
      const dx = e.x - x, ds = e.s - s, along = (dx * us - ds * ux) / det;
      if (along >= 0 && along <= 1)
        hits.push((dx * e.ds - ds * e.dx) / det);
    }
    hits.sort((a, b) => Math.abs(a) - Math.abs(b));
    let left, right;
    for (const d of hits) {
      if (d < 0 ? left !== undefined : right !== undefined)
        continue;
      const probe = d + Math.sign(d) * 0.025;
      if (at(x + ux * probe, s + us * probe))
        continue;
      if (d < 0)
        left = d;
      else
        right = d;
      if (left !== undefined && right !== undefined)
        return right - left;
    }
    return 0;
  }
  const neighbours = new Map;
  function nearbyEdges(x, s) {
    const ix = Math.floor(x / tile), k = Math.floor(s / tile);
    let strip = neighbours.get(k);
    if (!strip)
      neighbours.set(k, strip = new Map);
    let nearby = strip.get(ix);
    if (!nearby) {
      const xmin = ix * tile - 2, xmax = (ix + 1) * tile + 2;
      const smin = k * tile - 2, smax = (k + 1) * tile + 2;
      const found = new Set;
      for (let row = k - 1;row <= k + 1; row++)
        for (const poly of rows.get(row) ?? [])
          for (const e of poly.edges) {
            if (Math.max(e.x, e.x + e.dx) >= xmin && Math.min(e.x, e.x + e.dx) <= xmax && Math.max(e.s, e.s + e.ds) >= smin && Math.min(e.s, e.s + e.ds) <= smax)
              found.add(e);
          }
      strip.set(ix, nearby = [...found]);
    }
    return nearby;
  }
  function cutsHull(x, s, sn, cs) {
    for (const e of nearbyEdges(x, s)) {
      const dx = e.x - x, ds = e.s - s;
      const along = dx * sn + ds * cs, across = dx * cs - ds * sn;
      const da = e.dx * sn + e.ds * cs, db = e.dx * cs - e.ds * sn;
      let lo = 0, hi = 1;
      for (const [pos, d, extent] of [[along, da, 1.599], [across, db, 0.719]]) {
        if (Math.abs(d) < 0.000000000001) {
          if (Math.abs(pos) > extent) {
            hi = -1;
            break;
          }
          continue;
        }
        const a = (-extent - pos) / d, b = (extent - pos) / d;
        lo = Math.max(lo, Math.min(a, b));
        hi = Math.min(hi, Math.max(a, b));
      }
      if (hi <= lo)
        continue;
      const t = (lo + hi) / 2, px = e.x + t * e.dx, ps = e.s + t * e.ds;
      const epsilon = 0.0001 / Math.hypot(e.dx, e.ds);
      if (!at(px + epsilon * e.ds, ps - epsilon * e.dx) || !at(px - epsilon * e.ds, ps + epsilon * e.dx))
        return true;
    }
    return false;
  }
  return { at, spanAt, cutsHull, nearbyEdges };
}
function atlasRampGeometry(connector) {
  const length = connector.deckLength ?? 12;
  const span = Math.hypot(connector.to[0] - connector.from[0], connector.to[1] - connector.from[1]);
  const range = span + 5, time = range / 25;
  return { length, height: connector.height ?? Math.max(2.2, 6 * time * time / (1 + range / length)) };
}
function createAtlasNavigation(course) {
  const atlas = course.atlas, main = measuredPath(atlas.line), cut = atlas.shortcut;
  const shortcut = cut && measuredPath(cut.line);
  const distance = atlas.distanceM, laps = atlas.kind === "circuit" ? atlas.laps : 1;
  const paths2 = { main, shortcut };
  function routeM(branch, m) {
    return branch === "main" ? distance * m / main.length : cut.forkM + (cut.rejoinM - cut.forkM) * m / shortcut.length;
  }
  function pathM(branch, m) {
    return branch === "main" ? m * main.length / distance : (m - cut.forkM) * shortcut.length / (cut.rejoinM - cut.forkM);
  }
  function sample(m, branch = "main") {
    const path = paths2[branch], along = clamp2(pathM(branch, m), 0, path.length);
    const leg = path.legs[legAt(path, along)];
    return { x: leg.x + leg.ux * (along - leg.start), s: leg.s + leg.us * (along - leg.start), heading: Math.atan2(leg.ux, leg.us) };
  }
  const connectors = (atlas.connectors ?? []).map((c) => {
    const dx = c.to[0] - c.from[0], ds = c.to[1] - c.from[1], span = Math.hypot(dx, ds);
    if (!span || !(c.width > 1.44))
      throw new Error("Invalid atlas connector " + c.id);
    const ux = dx / span, us = ds / span;
    const m = routeM(c.branch, project(paths2[c.branch], ...c.from).m);
    const { length, height } = atlasRampGeometry(c);
    return {
      ...c,
      ux,
      us,
      span,
      entryM: m,
      heading: Math.atan2(ux, us),
      deckLength: length,
      profile: { x: 0, s: -length, length, width: c.width, height }
    };
  });
  const decks = [...connectors];
  function setDressing(objects) {
    decks.length = connectors.length;
    for (const o of objects) {
      if (o.kind !== "ramp")
        continue;
      decks.push({
        id: o.id,
        placement: o,
        from: [o.x, o.s + o.length],
        ux: 0,
        us: 1,
        heading: 0,
        width: o.width,
        deckLength: o.length,
        profile: { x: 0, s: -o.length, length: o.length, width: o.width, height: o.height }
      });
    }
  }
  setDressing(course.raceDressing?.objects ?? []);
  function local(deck, x, s) {
    const dx = x - deck.from[0], ds = s - deck.from[1];
    return { along: dx * deck.ux + ds * deck.us, across: dx * deck.us - ds * deck.ux };
  }
  function rampWall(r, oldX, oldS, support) {
    for (const d of decks) {
      if (d === support || d.placement?.active === false)
        continue;
      const p = local(d, r.x, r.s), half = d.width / 2;
      if (p.along < -d.deckLength - 2 || p.along > 2 || Math.abs(p.across) > half + 2)
        continue;
      const old = local(d, oldX, oldS);
      if (old.along <= -d.deckLength && p.along > old.along && Math.abs(p.across) <= half && Math.cos(r.heading - d.heading) > 0.35)
        continue;
      const level = Math.max(0, r.y) + 0.25;
      if (wedgeHeight(d.profile, 0, half) <= level)
        continue;
      let low = -d.deckLength, high = 0;
      for (let i = 0;i < 12; i++) {
        const mid = (low + high) / 2;
        if (wedgeHeight(d.profile, mid, half) <= level)
          low = mid;
        else
          high = mid;
      }
      const solid = {
        x: d.from[0] + high * 0.5 * d.ux,
        s: d.from[1] + high * 0.5 * d.us,
        yaw: d.heading,
        width: d.width,
        length: -high
      };
      const hit = sweepHull(solid, { x: oldX, s: oldS }, r);
      if (hit) {
        return { x: hit.x - 0.0019999 * hit.nx, s: hit.s - 0.0019999 * hit.ns, objectId: d.id };
      }
    }
    return null;
  }
  function locateOnConnector(r, deck) {
    const c = r.atlasCursor, path = paths2[deck.branch], lip = pathM(deck.branch, deck.entryM);
    const p = project(path, r.x, r.s, Math.max(0, lip - 110), Math.min(path.length, lip + deck.span));
    c.branch = deck.branch;
    c.segmentIndex = p.i;
    c.routeM = routeM(deck.branch, p.m);
    c.lateralM = p.lateral;
  }
  function retryPose(deck, retained, optional) {
    const normal = optional ? 38 : 26, rolling = optional ? 17 : 24;
    const slow = 1 - Math.min(1, retained / rolling) ** 2;
    const back = Math.round(normal + (68 - normal) * slow);
    let pose = null;
    for (let m = deck.deckLength;m <= back; m++) {
      const x = deck.from[0] - m * deck.ux, s = deck.from[1] - m * deck.us;
      if (!fits(x, s, deck.heading))
        break;
      pose = { x, s, heading: deck.heading };
    }
    return pose;
  }
  const corridorMasks = connectors.map((c) => {
    const dx = c.us * c.width / 2, ds = -c.ux * c.width / 2;
    const [x, s] = c.from, [toX, toS] = c.to;
    return { type: null, rings: [[[x + dx, s + ds], [toX + dx, toS + ds], [toX - dx, toS - ds], [x - dx, s - ds]]] };
  });
  const obstructions = (atlas.obstructions ?? []).map(({ rings }) => ({ type: null, rings }));
  const berths = (atlas.structures ?? []).filter((o) => o.kind === "berth" && o.outline?.length >= 3).map((o) => ({ type: null, rings: [o.outline] }));
  const { at: wetAt, spanAt, cutsHull, nearbyEdges } = waterIndex([...atlas.water, ...corridorMasks, ...obstructions, ...berths]);
  function fits(x, s, heading) {
    if (!wetAt(x, s))
      return false;
    const fx = Math.sin(heading) * 1.6, fs = Math.cos(heading) * 1.6;
    const rx = Math.cos(heading) * 0.72, rs = -Math.sin(heading) * 0.72;
    return !!(wetAt(x + fx + rx, s + fs + rs) && wetAt(x + fx - rx, s + fs - rs) && wetAt(x - fx + rx, s - fs + rs) && wetAt(x - fx - rx, s - fs - rs)) && !cutsHull(x, s, Math.sin(heading), Math.cos(heading));
  }
  function init(r, rival) {
    const start = course.circuit.start;
    const m = routeM("main", project(main, start.x, start.s, 0, Math.min(main.length, 100)).m);
    const h = start.heading ?? sample(m).heading, sn = Math.sin(h), cs = Math.cos(h);
    for (const [ahead, right] of rival ? [[1.1, 2.15], [1.1, -2.15], [-3.6, 0], [3.6, 0]] : [[0, 0]]) {
      const x = start.x + ahead * sn + right * cs, s = start.s + ahead * cs - right * sn;
      if (!fits(x, s, h))
        continue;
      Object.assign(r, { x, s, heading: h });
      const p = project(main, x, s, 0, Math.min(main.length, 100));
      const station = routeM("main", p.m);
      r.atlasCursor = {
        branch: "main",
        segmentIndex: p.i,
        routeM: station,
        raceM: station,
        lateralM: p.lateral,
        lap: 1,
        waterType: wetAt(x, s),
        splitTimes: [],
        clearedConnectors: [],
        pendingGates: [],
        flightId: null,
        lastWet: { x, s, heading: h }
      };
      r.loop.laps = laps;
      r.loop.lastGate = start;
      r.loop.distance = Math.hypot(r.x - r.loop.next.x, r.s - r.loop.next.s);
      r.loop.progress = r.atlasCursor.raceM / (distance * laps);
      return;
    }
    throw new Error("Atlas grid does not fit surveyed water: " + course.name);
  }
  function updatePosition(r) {
    const c = r.atlasCursor;
    let branch = c.branch, path = paths2[branch], m = clamp2(pathM(branch, c.routeM), 0, path.length);
    const near = (p2, at) => project(p2, r.x, r.s, Math.max(0, at - 36), Math.min(p2.length, at + 36));
    let p = near(path, m);
    if (cut && branch === "main" && Math.abs(c.routeM - cut.forkM) < 32) {
      const other = near(shortcut, 0);
      if (other.m > 1 && other.dist + 0.35 < p.dist) {
        branch = "shortcut";
        p = other;
      }
    } else if (branch === "shortcut" && m < 24 && !c.clearedConnectors.length) {
      const other = near(main, pathM("main", cut.forkM));
      if (other.dist + 0.6 < p.dist) {
        branch = "main";
        p = other;
      }
    } else if (branch === "shortcut" && shortcut.length - m < 32) {
      const other = near(main, pathM("main", cut.rejoinM));
      const passed = connectors.filter((d) => d.branch === "shortcut").every((d) => c.clearedConnectors.includes(d.id));
      if (passed && routeM("main", other.m) >= cut.rejoinM - 0.25 && other.dist <= p.dist + 0.15) {
        c.usedShortcut = true;
        branch = "main";
        p = other;
      }
    }
    c.branch = branch;
    c.segmentIndex = p.i;
    c.routeM = routeM(branch, p.m);
    c.lateralM = p.lateral;
    c.raceM = (c.lap - 1) * distance + c.routeM;
    const type = wetAt(r.x, r.s);
    if (type)
      c.waterType = type;
  }
  function contain(r, oldX, oldS, wetDeck) {
    const c = r.atlasCursor;
    c.rampWallId = null;
    if ((r.airborne || r.surface === "ramp") && !wetDeck)
      return false;
    const wall = rampWall(r, oldX, oldS, wetDeck);
    if (wall) {
      r.x = wall.x;
      r.s = wall.s;
      c.rampWallId = wall.objectId;
    }
    if (!fits(r.x, r.s, r.heading)) {
      const dx = r.x - oldX, ds = r.s - oldS, safe = c.lastWet;
      const travel = Math.hypot(dx, ds), sn = Math.sin(r.heading), cs = Math.cos(r.heading);
      let slide = null, leastLoss = Infinity;
      for (const e of nearbyEdges(r.x, r.s)) {
        const length = Math.hypot(e.dx, e.ds), tx = e.dx / length, ts = e.ds / length;
        const u = (r.x - e.x) * tx + (r.s - e.s) * ts;
        if (u < -1.8 || u > length + 1.8)
          continue;
        const along = clamp2(u, 0, length), ex = e.x + along * tx, es = e.s + along * ts;
        if (Math.hypot(r.x - ex, r.s - es) > 1.8)
          continue;
        const side = Math.sign((oldX - e.x) * ts - (oldS - e.s) * tx) || 1;
        const nx = side * ts, ns = -side * tx;
        if (!wetAt(ex + nx * 0.01, es + ns * 0.01) || wetAt(ex - nx * 0.01, es - ns * 0.01))
          continue;
        const tangent = dx * tx + ds * ts;
        const support = 1.6 * Math.abs(nx * sn + ns * cs) + 0.72 * Math.abs(nx * cs - ns * sn);
        const clearance = (oldX - e.x) * nx + (oldS - e.s) * ns;
        const normal = Math.max(dx * nx + ds * ns, support + 0.0001 - clearance);
        if (normal > travel + 1.8 * Math.abs(angleDifference(r.heading, safe.heading)) + 0.004)
          continue;
        const x = oldX + tangent * tx + normal * nx, s = oldS + tangent * ts + normal * ns;
        const loss = Math.hypot(x - r.x, s - r.s);
        if (loss < leastLoss && fits(x, s, r.heading) && !rampWall({ x, s, heading: r.heading, y: r.y }, oldX, oldS, wetDeck)) {
          slide = { x, s };
          leastLoss = loss;
        }
      }
      if (slide)
        Object.assign(r, slide);
      else if (fits(oldX, oldS, r.heading)) {
        r.x = oldX;
        r.s = oldS;
      } else
        Object.assign(r, safe);
      Object.assign(safe, { x: r.x, s: r.s, heading: r.heading });
      return true;
    }
    Object.assign(c.lastWet, { x: r.x, s: r.s, heading: r.heading });
    return !!wall;
  }
  const gates = course.circuit.gates;
  const gateM = gates.map((g, i) => g.routeM ?? (i === gates.length - 1 ? distance : routeM("main", project(main, g.x, g.s).m)));
  function score(r, oldX, oldS, time, dt, event) {
    const c = r.atlasCursor, previousRaceM = c.raceM, lap = r.loop;
    updatePosition(r);
    const station = c.routeM;
    if (!r.airborne && c.pendingGates.length) {
      for (const hit of c.pendingGates)
        if (c.clearedConnectors.includes(hit.id))
          checkGate(r, hit.oldX, hit.oldS, course.circuit, hit.time, dt, event, hit);
      c.pendingGates = [];
    }
    const cutComplete = c.branch === "shortcut" && connectors.every((d) => d.branch !== "shortcut" || c.clearedConnectors.includes(d.id));
    if (cutComplete)
      while (gateM[lap.index] > cut.forkM && gateM[lap.index] < cut.rejoinM - 0.25 && station >= gateM[lap.index]) {
        lap.lastGate = lap.next;
        lap.passed++;
        lap.next = gates[++lap.index];
        event("circuit-gate", r, { gate: lap.lastGate.name, lap: lap.lap, branch: "shortcut" });
      }
    const index = lap.index + c.pendingGates.length;
    if (index < gates.length && !r.finished) {
      const gm = gateM[index], g = gates[index];
      const needed = connectors.filter((d) => d.branch === "main" && d.required && d.entryM < gm && !c.clearedConnectors.includes(d.id) && !(c.usedShortcut && d.entryM > cut.forkM && d.entryM < cut.rejoinM));
      if (Math.abs(station - gm) <= Math.max(8, Math.min(65, g.width))) {
        if (!needed.length && index === lap.index)
          checkGate(r, oldX, oldS, course.circuit, time, dt, event);
        else if (r.airborne && needed.length === 1 && needed[0].id === c.flightId) {
          const before = (oldX - g.x) * g.nx + (oldS - g.s) * g.ns, after = (r.x - g.x) * g.nx + (r.s - g.s) * g.ns;
          if (before <= 0 && after >= 0 && after > before) {
            const t = -before / (after - before);
            const across = (oldX + (r.x - oldX) * t - g.x) * g.ns - (oldS + (r.s - oldS) * t - g.s) * g.nx;
            if (Math.abs(across) <= g.width / 2 - 0.4)
              c.pendingGates.push({ id: c.flightId, oldX, oldS, x: r.x, s: r.s, time });
          }
        }
      }
    }
    if (lap.lap !== c.lap) {
      c.lap = lap.lap;
      c.routeM = 0;
      c.segmentIndex = 0;
      c.branch = "main";
      c.clearedConnectors = [];
      c.usedShortcut = false;
    }
    if (r.finished)
      c.routeM = distance;
    c.raceM = (c.lap - 1) * distance + c.routeM;
    const earned = c.branch === "shortcut" ? c.routeM : Math.min(c.routeM, gateM[lap.index]);
    if (!r.finished)
      c.raceM = (c.lap - 1) * distance + earned;
    lap.progress = r.finished ? 1 : Math.min(0.999999, c.raceM / (distance * laps));
    for (const split of atlas.splitM ?? []) {
      const m = typeof split === "number" ? split : split.m ?? split.stationM;
      const total = (c.lap - 1) * distance + m;
      if (previousRaceM < total && c.raceM >= total && !c.splitTimes.some((v) => v.lap === c.lap && v.stationM === m)) {
        const at = time - dt + dt * clamp2((total - previousRaceM) / (c.raceM - previousRaceM), 0, 1);
        c.splitTimes.push({ lap: c.lap, stationM: m, time: at });
        event("atlas-split", r, { stationM: m, split: at, lap: c.lap });
      }
    }
    lap.distance = r.finished ? 0 : Math.hypot(lap.next.x - r.x, lap.next.s - r.s);
  }
  function pilot(r) {
    const c = r.atlasCursor;
    const look = clamp2(5 + r.speed * 0.13, 6, 17);
    let target = sample(c.routeM + look, c.branch);
    let far = sample(c.routeM + look + 20, c.branch);
    if (c.routeM + look >= distance && c.branch === "main") {
      const end = sample(distance);
      target = { x: end.x + 6 * Math.sin(end.heading), s: end.s + 6 * Math.cos(end.heading) };
    }
    for (const d of connectors) {
      if (d.branch !== c.branch || c.clearedConnectors.includes(d.id))
        continue;
      const q = local(d, r.x, r.s);
      if (q.along < -55 || q.along > d.span + 5 || Math.abs(q.across) > 24)
        continue;
      target = { x: d.from[0] + (q.along + look) * d.ux, s: d.from[1] + (q.along + look) * d.us };
      far = { ...target, heading: d.heading };
      break;
    }
    if (r.loop.missed && !r.airborne && c.branch === "main") {
      const gate = r.loop.next;
      const along = (r.x - gate.x) * gate.nx + (r.s - gate.s) * gate.ns;
      const across = (r.x - gate.x) * gate.ns - (r.s - gate.s) * gate.nx;
      const behind = along > 0 || Math.abs(across) > gate.width * 0.39;
      const aim = behind ? -9 : 5;
      target = { x: gate.x + gate.nx * aim, s: gate.s + gate.ns * aim };
      far = { heading: Math.atan2(gate.nx, gate.ns) };
    }
    const heading = Math.atan2(target.x - r.x, target.s - r.s);
    const delta = angleDifference(heading, r.heading);
    const bend = Math.max(Math.abs(delta), Math.abs(angleDifference(far.heading, heading)));
    return {
      steer: clamp2(delta * 2.8, -1, 1),
      carve: Math.abs(delta) > 0.29,
      pace: clamp2((c.waterType === "FRESH" ? 78 : 85) - 40 * bend, 19, c.waterType === "FRESH" ? 78 : 85)
    };
  }
  return { sample, wetAt, spanAt, fits, init, contain, score, pilot, connectors, decks, setDressing, local, locateOnConnector, retryPose, rampWall };
}
// data/book.json
var book_default = {
  operator: "Moretti Motel",
  register: "CASH ONLY · NO REFUNDS",
  board: [
    { id: "chains", name: "Chains", odds: 2 },
    { id: "gasparilla", name: "Pirate", odds: 3 },
    { id: "gator", name: "Gator", odds: 8 }
  ],
  unlistedOdds: 4,
  courtesy: { heldItems: 1, superFractionOfFullBar: 0.3, emptyTabEntries: 1 },
  escrow: { enabled: false, currency: "doubloons", stakes: [], pot: 0, cut: null, payouts: [] }
};

// app/race-combat.js
var strokeSeconds = {
  mick: 0.46,
  chains: 0.62,
  snowbird: 0.31,
  gasparilla: 0.46,
  cafecito: 0.76,
  couple: 0.46,
  influencer: 0.55,
  ipadkid: 0.44,
  pickleball: 0.31,
  realtor: 0.62,
  charter: 0.56,
  euro: 0.55,
  springbreaker: 0.46
};
function signatureContactAge(model, kind = "bash") {
  return kind === "kick" ? 0.19 : (strokeSeconds[model] ?? strokeSeconds.euro) * 0.5;
}
function strikeRange(attacker, target) {
  const dx = target.x - attacker.x, ds = target.s - attacker.s;
  const sn = Math.sin(attacker.heading), cs = Math.cos(attacker.heading);
  const across = dx * cs - ds * sn;
  return {
    side: Math.sign(across) || 1,
    across: Math.abs(across),
    close: !attacker.finished && !target.finished && !attacker.airborne && !target.airborne && Math.hypot(dx, ds) <= 3.2 && Math.abs(dx * sn + ds * cs) < 2 && Math.abs(target.y - attacker.y) < 1.25
  };
}
function resetCombat(rider) {
  Object.assign(rider, { strikeImmuneUntil: 0, wobbleUntil: 0, wobbleDuration: 0, wobbleSide: 0, shoulderBoostUntil: 0 });
}
function takeCombatHit(actor, victim, side, time, stink) {
  const duration = stink ? 1.5 : 1;
  const actorEntryMPH = actor.speed, targetEntryMPH = victim.speed;
  if (!stink)
    actor.speed *= 0.92;
  victim.speed *= 0.35;
  victim.wobbleUntil = time + duration;
  victim.wobbleDuration = duration;
  victim.wobbleSide = side;
  victim.strikeImmuneUntil = time + 1.5;
  return {
    actorEntryMPH,
    actorExitMPH: actor.speed,
    targetEntryMPH,
    targetExitMPH: victim.speed,
    wobbleSeconds: duration,
    immunitySeconds: 1.5
  };
}
function combatYaw(rider, time) {
  const remaining = rider.wobbleUntil - time;
  if (remaining <= 0)
    return 0;
  const phase = 1 - remaining / rider.wobbleDuration;
  return rider.wobbleSide * 0.66 * (1 - phase) ** 1.4 * Math.sin(phase * 3.5 * Math.PI);
}
function shoulderContact(player, rival, normal, time) {
  if (Math.min(player.speed, rival.speed) < 30 || Math.cos(player.heading - rival.heading) < 0.84)
    return false;
  if ([player, rival].some((r) => r.finished || r.airborne || r.surface === "ramp" || r.wobbleUntil > time))
    return false;
  const dx = rival.x - player.x, ds = rival.s - player.s;
  return [player, rival].every((r) => {
    const sn = Math.sin(r.heading), cs = Math.cos(r.heading);
    return Math.abs(normal.nx * cs - normal.ns * sn) > 0.85 && Math.abs(dx * sn + ds * cs) < 1.35;
  });
}

// app/race-pickups.js
var kinds = ["cafecito", "citrus", "stink"];
var labels = { cafecito: "Cafecito", doble: "Cafecito doble", citrus: "Citrus Cell", stink: "Skunk Ape Stink Bomb" };
var isPickup = (kind) => kinds.includes(kind);
var purseFactor = (rider) => 1 + 0.005 * (rider.doubloons || 0);
var contexts = new WeakMap;
var revealM = 105;
function expandPickupLines(objects, waterAt) {
  const out = [];
  for (const o of objects) {
    if (!isPickup(o.kind) || !o.formation) {
      out.push(o);
      continue;
    }
    const dir = o.direction || 1, weed = o.formation === "weed-line";
    const spacing = weed ? 1 : o.wingSpacing ?? 4;
    const add = (placement, offset) => {
      const water = waterAt(placement.s);
      if (!water)
        throw new Error("Dry pickup placement " + placement.id);
      placement.x = Math.max(water.left + 1.5, Math.min(water.right - 1.5, o.x + offset));
      out.push(placement);
    };
    for (const wing of [0, -1, 1]) {
      const base = wing === 0 ? o.kind : kinds[(kinds.indexOf(o.kind) + (wing < 0 ? 1 : 2)) % 3];
      add({
        ...o,
        id: wing ? o.id + (wing < 0 ? "-port" : "-starboard") : o.id,
        kind: base,
        baseKind: base,
        group: o.id,
        wing,
        s: o.s + dir * (weed ? wing * 6 : Math.abs(wing) * 2.6)
      }, wing * spacing);
    }
    for (let i = 0;i < 5; i++) {
      const s = o.s + dir * (8 + i * 3.6);
      const water = waterAt(s);
      if (!water)
        throw new Error("Dry doubloon placement " + o.id);
      add({ id: o.id + "-gold-" + i, kind: "doubloon", s, width: 0.72, length: 0.72 }, (water.center - o.x) * i / 4);
    }
  }
  return out;
}
function roll(id, cycle) {
  let hash = 2166136261;
  for (const c of id + "/" + cycle)
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ hash >>> 16, 73244475);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
}
function reveal(state, o, ctx) {
  const a = state, b = state.rival;
  const da = Math.hypot(a.s - o.s, a.x - o.x), db = Math.hypot(b.s - o.s, b.x - o.x);
  if (Math.min(da, db) > revealM)
    return;
  o.revealed = true;
  if (!o.group)
    return;
  const gap = raceMeters(a, ctx.course.circuit) - raceMeters(b, ctx.course.circuit);
  const weight = Math.min(1, Math.max(0, (Math.abs(gap) - 7) / 55));
  const trailer = gap < 0 ? a : b;
  const leader = trailer === a ? b : a;
  const recoveryWing = Math.sign(trailer.x - leader.x) || -1;
  const target = o.wing === recoveryWing ? trailer : da < db ? a : b;
  const n = roll(o.id, o.cycle || 0);
  o.kind = o.baseKind;
  if (n < weight * 0.85)
    o.kind = target === trailer ? "cafecito" : roll(o.id + "front", o.cycle || 0) < 0.5 ? "stink" : "citrus";
}
function resetPickups(state, course, waterAt, wetAt) {
  const ctx = { course, waterAt, wetAt, serial: 0, objects: state.objects.filter((o) => isPickup(o.kind) || o.kind === "doubloon") };
  contexts.set(state, ctx);
  for (const r of [state, state.rival])
    Object.assign(r, { held: null, doubloons: 0, pickupTarget: null, hasPickedUp: false, heldAt: 0 });
  for (const o of ctx.objects)
    if (isPickup(o.kind)) {
      o.revealed = false;
      reveal(state, o, ctx);
    }
}
function spillDoubloons(state, rider, event, count = 3) {
  const ctx = contexts.get(state), lost = Math.min(rider.doubloons, Math.max(0, Math.floor(count)));
  if (!lost)
    return 0;
  const ids = [];
  const heading = rider.heading;
  for (let i = 0;i < lost; i++) {
    const side = (i - (lost - 1) / 2) * 1.8, back = 3.3 + Math.abs(side) * 0.35;
    let s = rider.s - back * Math.cos(heading) - side * Math.sin(heading);
    let x = rider.x - back * Math.sin(heading) + side * Math.cos(heading);
    if (ctx.wetAt) {
      if (!ctx.wetAt(x, s)) {
        x = rider.x;
        s = rider.s;
      }
      if (!ctx.wetAt(x, s))
        continue;
    } else {
      if (!ctx.waterAt(s))
        s = rider.s;
      if (!ctx.waterAt(s)) {
        const edges = ctx.course.crossing?.gapS;
        if (edges)
          s = Math.abs(s - edges[0]) < Math.abs(s - edges[1]) ? edges[0] - 4 : edges[1] + 4;
      }
      const banks = ctx.waterAt(s);
      if (!banks)
        continue;
      x = Math.max(banks.left + 0.6, Math.min(banks.right - 0.6, x));
    }
    const o = {
      kind: "doubloon",
      id: "spilled-gold-" + ctx.serial++,
      x,
      s,
      width: 0.72,
      length: 0.72,
      active: true,
      spillTime: state.time,
      fromX: rider.x,
      fromS: rider.s,
      fromY: rider.y,
      readyAt: state.time + 0.38
    };
    state.objects.push(o);
    ctx.objects.push(o);
    ids.push(o.id);
  }
  rider.doubloons -= ids.length;
  if (ids.length)
    event("doubloon-spill", rider, { item: "doubloon", count: ids.length, purse: rider.doubloons, objectIds: ids });
  return ids.length;
}
function stepPickups(state, playerFrom, rivalFrom, event) {
  const ctx = contexts.get(state);
  const racers = [state, state.rival], from = [playerFrom, rivalFrom];
  const nearest = [null, null], ranges = [5.01, 5.01], contacts = [];
  for (const o of ctx.objects) {
    const gold = o.kind === "doubloon";
    if (!o.active && o.respawnAt <= state.time + 0.000000001) {
      o.active = true;
      o.cycle = (o.cycle || 0) + 1;
      o.respawnTime = state.time;
      delete o.respawnAt;
      if (!gold) {
        o.revealed = false;
        reveal(state, o, ctx);
        event("pickup-respawn", racers[o.lastCollector], { item: o.kind, objectId: o.id, x: o.x, s: o.s });
      }
    }
    if (!o.active || o.readyAt > state.time)
      continue;
    if (!gold && !o.revealed)
      reveal(state, o, ctx);
    for (let i = 0;i < 2; i++) {
      const r = racers[i];
      if (r.airborne || r.finished || r.surface === "tow" || gold && r.doubloons >= 10)
        continue;
      const ds = o.s - r.s, dx = o.x - r.x;
      if (Math.abs(ds) > 6 + Math.abs(r.s - from[i].s) || Math.abs(dx) > 6 + Math.abs(r.x - from[i].x))
        continue;
      const d = Math.hypot(dx, ds);
      if (!gold && d <= 5 && d < ranges[i] && dx * Math.sin(r.heading) + ds * Math.cos(r.heading) >= 0) {
        nearest[i] = o;
        ranges[i] = d;
      }
      const hit = sweepHull(o, from[i], r);
      if (hit)
        contacts.push({ fraction: hit.fraction, o, i });
    }
  }
  for (let i = 0;i < 2; i++) {
    const o = nearest[i], r = racers[i];
    if (o && o.id !== r.pickupTarget)
      event("pickup-approach", r, { item: o.kind, objectId: o.id, distance: ranges[i] });
    r.pickupTarget = o?.id ?? null;
  }
  contacts.sort((a, b) => a.fraction - b.fraction);
  for (const { o, i } of contacts) {
    const r = racers[i];
    if (!o.active)
      continue;
    if (o.kind === "doubloon") {
      if (r.doubloons >= 10)
        continue;
      r.doubloons++;
      event("doubloon", r, { item: "doubloon", objectId: o.id, purse: r.doubloons, spilled: o.spillTime !== undefined });
      if (state.loop && o.spillTime === undefined)
        o.respawnAt = state.time + 3;
    } else {
      const old = r.held, coffee = old === "cafecito" || old === "doble";
      const item = o.kind === "cafecito" && coffee ? "doble" : o.kind;
      const discarded = old && old !== item && !(coffee && item === "doble") ? old : null;
      r.held = item;
      r.heldAt = state.time;
      event("pickup", r, { item, sourceItem: o.kind, objectId: o.id, discarded, first: !r.hasPickedUp }, i ? "" : labels[item]);
      r.hasPickedUp = true;
      o.respawnAt = state.time + 3;
    }
    o.active = false;
    o.lastCollector = i;
  }
}

// app/wet-structures.js
var commercialGrade = 1.38;
function footprint(frame, id, kind, x, z, width, length, topY) {
  const cos = Math.cos(frame.yaw), sin = Math.sin(frame.yaw);
  return {
    id,
    kind,
    x: frame.x + x * cos + z * sin,
    s: -frame.z + x * sin - z * cos,
    width,
    length,
    yaw: -frame.yaw,
    topY
  };
}
function commercialBerths(course) {
  const berths = [];
  for (const [side, z, len, depth, style] of course.commercial?.layout?.docks ?? []) {
    const ring = course.polygons[0], hits = [];
    for (let j = 1;j < ring.length; j++) {
      const a = ring[j - 1], b = ring[j];
      if (a[1] > z !== b[1] > z)
        hits.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]));
    }
    if (hits.length < 2)
      continue;
    const x = side > 0 ? Math.max(...hits) : Math.min(...hits), yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    const id = course.id + "-berth-" + (side > 0 ? "east" : "west") + "-" + -z;
    berths.push({ id, frame: { x, z, yaw }, len, depth, style });
  }
  return berths;
}
function commercialBerthParts({ frame: f, len, depth, style }, draw, rect) {
  const deck = style === "lift" ? 1.12 : depth;
  const box = (label, kind, x, y, z, w2, h, d, color, top = y + h / 2) => {
    draw?.box(f, x, y, z, w2, h, d, color);
    if (label)
      rect?.(label, kind, x, z, w2, d, commercialGrade + top);
  };
  const pile = (label, kind, x, z, bottom, top, r, color, outlineRadius = r) => {
    draw?.pipe(f, [x, bottom, z], [x, top, z], r, color);
    if (label)
      rect?.(label, kind, x, z, 2 * outlineRadius, 2 * outlineRadius, commercialGrade + top);
  };
  box("deck", "dock", 0, -0.67, deck * 0.46, len, 0.26, deck + 0.32, 8091236, -0.49 + 0.115 / 2);
  if (draw) {
    const boards = Math.ceil(len / 0.34);
    for (let i = 0;i < boards; i++)
      draw.box(f, (i + 0.5) * len / boards - len / 2, -0.49, deck * 0.46, len / boards - 0.019, 0.115, deck + 0.31, [11839114, 10984580, 12168592, 11510667][i % 4]);
  }
  box("fascia", "dock", 0, -0.67, deck + 0.03, len + 0.13, 0.21, 0.14, 9537396);
  for (const a of [-1, 1]) {
    const x = a * (len / 2 - 0.24), collarRadius = 0.151;
    for (const [i, z] of [deck - 0.11, style === "lift" ? depth - 0.18 : 0.04].entries()) {
      pile(null, null, x, z, -2.1, 0.29, 0.14, 7564631);
      pile(null, null, x, z, -1.42, -1.14, collarRadius, 4607807);
      pile("pile-" + a + "-" + i, "piling", x, z, 0.28, 0.363, 0.15, 11576974, collarRadius);
    }
  }
  if (style !== "lift") {
    box("cleat", "dock", len * 0.29, -0.37, deck * 0.62, 0.35, 0.11, 0.09, 6778732);
    return;
  }
  const mid = (deck + depth) * 0.5, w = Math.max(0.95, Math.min(1.92, depth - deck - 0.26)), l = Math.min(6.1, len - 0.85);
  box("cradle", "lift", 0, -0.8, mid, l * 0.88, 0.34, w * 0.72, 8490118);
  box("hull", "lifted-boat", 0, -0.55, mid, l, 0.29, w, 14409424);
  box("rubrail", "lifted-boat", 0, -0.505, mid + w * 0.5, l * 0.84, 0.104, 0.05, 4418944);
  box("gunwale", "lifted-boat", 0, -0.36, mid, l * 0.84, 0.14, w * 0.9, 15131602);
  box("windscreen", "lifted-boat", -l * 0.15, -0.2, mid, l * 0.4, 0.26, w * 0.7, 5469307);
  box("motor", "lifted-boat", -l * 0.42, -0.42, mid, 0.4, 0.51, 0.54, 4740693);
  for (const a of [-1, 1]) {
    const x = a * len * 0.34;
    pile("guide-" + a, "lift", x, depth - 0.19, -0.69, 1.3, 0.089, 10200991);
    draw?.pipe(f, [x, 1.3, depth - 0.19], [x, 1.3, deck - 0.17], 0.086, 12108211);
    box("winch-" + a, "lift", x, 1.18, deck - 0.11, 0.3, 0.28, 0.34, 7831157);
  }
}
function bankX(rows, s, key) {
  const i = rows.findIndex((row) => row.s >= s);
  if (i <= 0)
    return (i === 0 ? rows[0] : rows.at(-1))[key];
  const a = rows[i - 1], b = rows[i];
  return a[key] + (b[key] - a[key]) * (s - a.s) / (b.s - a.s);
}
function eurekaLandings(course) {
  if (course.commercial || !Number.isFinite(course.crossingS) || !/fresh|eureka|^fw/i.test(course.waterType || course.basin || course.name || ""))
    return null;
  const rows = course.sections.filter((r) => Number.isFinite(r.left) && Number.isFinite(r.right) && r.right - r.left > 1);
  if (!rows.length)
    return null;
  const eastS = Math.min(rows.at(-1).s, Math.max(rows[0].s, course.crossingS + 185)), westS = eastS - 39;
  const eastX = bankX(rows, eastS, "right") + 0.35, westX = bankX(rows, westS, "left") + 0.35;
  const beaconX = bankX(rows, eastS + 7, "left") + 0.55, parts = [];
  function add(id, kind, x, s, y, width, height, length, color) {
    parts.push({ id: "eureka-" + id, fixtureId: "eureka-" + id.split("-")[0], kind, x, s, width, length, topY: y + height / 2, y, height, color });
  }
  add("east-deck", "dock", eastX + 0.63, eastS, 1.04, 4.4, 0.24, 4.72, 9467732);
  for (const dx of [-1.32, 2.42])
    for (const dz of [-2.12, 2.12]) {
      add("east-pile-" + dx + "-" + dz, "piling", eastX + dx, eastS - dz, 1.29, 0.135, 3.95, 0.135, 9140834);
      add("east-cap-" + dx + "-" + dz, "piling", eastX + dx, eastS - dz, 3.06, 0.18, 0.1, 0.18, 12957597);
    }
  add("west-deck", "dock", westX, westS, 1.04, 1.7, 0.2, 4.4, 7955276);
  for (const dz of [-1.8, 1.8]) {
    add("west-pile-" + dz, "piling", westX + 0.6, westS - dz, 1.34, 0.19, 3.2, 0.19, 6642509);
    add("west-lamp-" + dz, "housing", westX + 0.6, westS - dz, 3.02, 0.28, 0.36, 0.28, 16760959);
  }
  for (const dz of [-2, 2]) {
    add("beacon-pile-" + dz, "piling", beaconX, eastS + 7 - dz, 1.12, 0.21, 3.04, 0.21, 8549456);
    add("beacon-lamp-" + dz, "housing", beaconX, eastS + 7 - dz, 2.82, 0.23, 0.36, 0.23, 6413779);
  }
  return { eastX, eastS, westX, westS, beaconX, parts };
}
function finishSpan(course, o) {
  if (o.width > 3)
    return o.width;
  const rows = course?.sections;
  if (!rows?.length)
    return 16;
  const row = rows.find((r) => r.s >= o.s) ?? rows.at(-1);
  return Math.max(4, row.right - row.left - 1.8);
}
var finishProfile = [
  [1.1, 0.14, 0.39, 2634297],
  [0.83, 0.44, 0.35, 15184463],
  [0.17, 2.25, 4.15, 7505031],
  [0.22, 4.38, 0.14, 16772816]
];
function permanentWaterSolids(course) {
  const solids = eurekaLandings(course)?.parts ?? [];
  for (const berth of commercialBerths(course)) {
    commercialBerthParts(berth, null, (label, kind, ...dims) => {
      solids.push({ ...footprint(berth.frame, berth.id + "-" + label, kind, ...dims), fixtureId: berth.id });
    });
  }
  for (const o of course.raceDressing?.objects ?? [])
    if (o.kind === "finish") {
      const half = finishSpan(course, o) / 2;
      for (const side of [-1, 1])
        for (const [i, [diameter, y, h]] of finishProfile.entries()) {
          solids.push({
            id: o.id + "-base-" + side + "-" + i,
            fixtureId: o.id,
            kind: i < 2 ? "finish-float" : "finish-pylon",
            x: o.x + side * half,
            s: o.s,
            width: diameter,
            length: diameter,
            topY: y + h / 2
          });
        }
    }
  return solids;
}
function settleWaterStructureContact(solids, rider, bankLimit) {
  for (let pass = 0;pass < 12; pass++) {
    let moved = false;
    for (const o of solids) {
      if (!o.fixtureId)
        continue;
      const top = o.topY ?? (o.kind === "lift" ? 3.45 : 1.23);
      if (rider.airborne && rider.y - 0.25 > top)
        continue;
      const hit = sweepHull(o, rider, rider);
      if (!hit)
        continue;
      rider.x = hit.x;
      rider.s = hit.s;
      rider.x = bankLimit(rider);
      const missing = (hit.x - rider.x) * hit.nx;
      if (missing > 0 && Math.abs(hit.ns) > 0.001) {
        rider.s += Math.max(-0.2, Math.min(0.2, missing / hit.ns));
        rider.x = bankLimit(rider);
      }
      moved = true;
    }
    if (!moved)
      return;
  }
}

// app/gator-slide.js
var yaw = -0.3;
function gatorSlide(course, animal) {
  const rows = course.sections;
  const end = rows.findIndex((row) => row.s >= animal.s);
  if (end < 0)
    return null;
  const b = rows[end], a = rows[Math.max(0, end - 1)];
  if (!Number.isFinite(a.left) || !Number.isFinite(b.left))
    return null;
  const f = (animal.s - a.s) / (b.s - a.s || 1);
  return {
    x: a.left + f * (b.left - a.left),
    z: -animal.s,
    yaw,
    dx: Math.cos(yaw),
    dz: -Math.sin(yaw)
  };
}

// app/gator-motion.js
var mix = (a, b, f) => a + (b - a) * f;
function smooth(x, a, b) {
  const f = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
}
var spine = [[-2.96, -0.43], [-2.43, -0.47], [-1.95, -0.35], [-1.34, -0.13], [-0.71, -0.02], [0.69, 0], [1.31, 0], [2.32, 0]];
var beam = [0.14, 0.27, 0.44, 0.71, 0.91, 0.8, 0.56];
var legStations = [-0.82, 0.64];
function gatorFlex(x) {
  const f = smooth(-x, 0.52, 2.96);
  return {
    curlX: 1.04 * f * f,
    curlY: 0.48 * Math.sin(Math.PI * f),
    curlZ: 0.93 * f * f - 0.31 * Math.sin(Math.PI * f),
    wave: smooth(-x, 0.22, 2.96)
  };
}
var flex = spine.map(([x]) => gatorFlex(x));
function mountGator(course, animal, swimX) {
  const bank = gatorSlide(course, animal);
  animal.homeX = animal.x;
  animal.gatorMotion = {
    station: animal.s,
    bank: bank ?? { x: animal.x, z: -animal.s, yaw: 0, dx: 1, dz: 0 },
    swimX,
    firstPass: course.circuit ? { player: -Infinity, rival: -Infinity } : null,
    points: spine.map(() => ({ x: 0, s: 0 })),
    parts: [
      ...beam.map((_, i) => ({ x: 0, s: 0, width: 0, length: 0, yaw: 0, tailTip: spine[i + 1][0] <= -1.34 })),
      ...legStations.map(() => ({ x: 0, s: 0, width: 0.22, length: 1.71, yaw: 0 }))
    ]
  };
  advanceGator(animal, -Infinity, -Infinity, 0);
}
function advanceGator(animal, playerS, rivalS, time) {
  const pose = animal.gatorMotion, bank = pose.bank;
  if (pose.firstPass) {
    playerS = pose.firstPass.player = Math.max(pose.firstPass.player, playerS);
    rivalS = pose.firstPass.rival = Math.max(pose.firstPass.rival, rivalS);
  }
  pose.leadStation = Math.max(playerS, rivalS);
  const range = pose.station - pose.leadStation;
  const push = 1 - smooth(range + 5.2, 7, 26), release = 1 - smooth(range, 0, 15.5);
  const advance = smooth(55 - range, 0, 55);
  const warning = smooth(Math.sqrt(advance), 0.012, 0.19) * (1 - smooth(push, 0.62, 0.91)) * (1 - smooth(release, 0.025, 0.3));
  const dive = smooth(Math.min(playerS, rivalS) - pose.station, 4, 15);
  const along = -2.15 + 3.33 * push;
  const x = mix(bank.x + bank.dx * along, mix(animal.homeX, pose.swimX, advance), release);
  const z = mix(bank.z + bank.dz * along, -pose.station, release);
  const yaw2 = mix(bank.yaw, 0.08, release), cs = Math.cos(yaw2), sn = Math.sin(yaw2);
  const coil = warning * (1 - release) + 0.94 * push * Math.sin(Math.PI * release);
  const stroke = time * 4.6 + pose.station * 0.11, amplitude = 0.025 + 0.58 * release + 0.12 * Math.sin(push * Math.PI);
  Object.assign(pose, { x, z, yaw: yaw2, push, release, warning, dive, coil, stroke, amplitude });
  animal.x = x;
  animal.s = -z;
  animal.yaw = -yaw2;
  animal.active = dive < 1;
  for (let i = 0;i < spine.length; i++) {
    const [ax, az] = spine[i];
    const { curlX, curlZ, wave } = flex[i];
    const localX = ax + curlX * coil;
    const localZ = az + curlZ * coil + 0.57 * wave * amplitude * Math.sin(ax * 1.65 + stroke);
    const point = pose.points[i];
    point.x = x + localX * cs + localZ * sn;
    point.s = -z + localX * sn - localZ * cs;
    if (i === 0)
      continue;
    const prev = pose.points[i - 1], dx = point.x - prev.x, ds = point.s - prev.s;
    const part = pose.parts[i - 1];
    part.x = (prev.x + point.x) * 0.5;
    part.s = (prev.s + point.s) * 0.5;
    part.width = Math.hypot(dx, ds);
    part.length = beam[i - 1] * (animal.length / 1.35);
    part.yaw = -Math.atan2(ds, dx);
  }
  for (let i = 0;i < legStations.length; i++) {
    const localX = legStations[i] + 0.075, leg = pose.parts[beam.length + i];
    leg.x = x + localX * cs;
    leg.s = -z + localX * sn;
    leg.yaw = -yaw2;
  }
}

// app/crossing-collision.js
var clamp3 = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
function crossingStructure(course) {
  const gap = course.crossing?.gapS;
  if (!gap)
    return null;
  const originX = course.crossing.x ?? 0, mid = (gap[0] + gap[1]) / 2, half = (gap[1] - gap[0]) / 2;
  const edges = ["south", "north"].map((side) => course.approaches?.find((a) => a.side === side)?.crossingEdge);
  function face(x, side) {
    const edge = edges[side];
    if (!edge)
      return gap[side];
    const [a, b] = edge;
    const f = clamp3((x - a[0]) / (b[0] - a[0] || 1), 0, 1);
    const station = -(a[1] + (b[1] - a[1]) * f);
    return side ? Math.max(mid + half, station) : Math.min(mid - half, station);
  }
  function top(x, s) {
    const local = x - originX, d = Math.abs(local), south = face(x, 0), north = face(x, 1);
    const turf = 1.82 * clamp3((local - 4) / 0.38, 0, 1) * clamp3((8.42 - local) / 3.68, 0, 1);
    if (s < south - 0.42 || s > north + turf + 0.42)
      return -Infinity;
    const shoulder = 1.34 * clamp3((d - 4) / 0.19, 0, 1) * clamp3((23 - d) / 6, 0, 1);
    const lane = Math.min(7.3, half * 1.3) / 2;
    const rim = (s < mid ? mid - south : north + turf - mid) + 0.12;
    const h = Math.max(0.71, 0.637 + shoulder * clamp3((Math.abs(mid - s) - lane) / ((rim - lane) * 0.72), 0, 1));
    const atSouth = Math.abs(s - south) <= 0.18, atNorth = Math.abs(s - north) <= 0.18;
    const start = local < 0 ? 4.9 : atNorth ? 7.5 : 4.052;
    return (atSouth || atNorth) && d >= start - 0.05 && d <= 16.5 ? Math.max(h, 3.16) : h;
  }
  function hullTop(rider) {
    if (rider.s < gap[0] - 3 || rider.s > gap[1] + 5)
      return -Infinity;
    let height = -Infinity;
    const dx = Math.sin(rider.heading), ds = Math.cos(rider.heading);
    for (const ahead of [-1.6, -0.8, 0, 0.8, 1.6])
      for (const side of [-0.72, 0, 0.72]) {
        const x = rider.x + ahead * dx + side * ds, s = rider.s + ahead * ds - side * dx;
        height = Math.max(height, top(x, s) - ahead * Math.sin(rider.pitch));
      }
    return height;
  }
  return { hullTop, near: gap[0] - 80, far: gap[1] + 6 };
}

// app/ramp-guide-contact.js
var guideFloatRadius = 0.165;
function guidedHullX(ramp, rider, halfBeam, halfLength, x = rider.x) {
  if (!ramp?.guide || rider.airborne)
    return x;
  const start = ramp.guide.startS, end = ramp.s;
  if (rider.s < start - halfLength - halfBeam || rider.s > end + halfLength + halfBeam)
    return x;
  const cs = Math.cos(rider.heading), sn = Math.sin(rider.heading);
  const reach = halfLength * Math.abs(cs) + halfBeam * Math.abs(sn);
  if (rider.s + reach < start || rider.s - reach > end)
    return x;
  const slope = (ramp.width / 2 - ramp.guide.halfWidth) / (end - start);
  const padding = guideFloatRadius * Math.hypot(1, slope);
  let left = -Infinity, right = Infinity;
  function constrain(dx, s) {
    const width = ramp.guide.halfWidth + (s - start) * slope - padding;
    left = Math.max(left, ramp.x - width - dx);
    right = Math.min(right, ramp.x + width - dx);
  }
  function edge(dx, s, vx, vs) {
    if (s >= start && s <= end)
      constrain(dx, s);
    for (const cap of [start, end]) {
      if (s < cap && s + vs > cap || s > cap && s + vs < cap)
        constrain(dx + vx * (cap - s) / vs, cap);
    }
  }
  const bowX = halfLength * sn, bowS = halfLength * cs, beamX = halfBeam * cs, beamS = -halfBeam * sn;
  for (const sign of [-1, 1]) {
    edge(sign * (bowX + beamX), rider.s + sign * (bowS + beamS), -2 * sign * beamX, -2 * sign * beamS);
    edge(sign * (bowX - beamX), rider.s + sign * (bowS - beamS), -2 * sign * bowX, -2 * sign * bowS);
  }
  return Math.max(left, Math.min(right, x));
}

// app/waves.js
var swell = [
  { amplitude: 0.16, kx: 0.2, kz: -0.015, omega: 5.52, phase: 0.45 },
  { amplitude: 0.045, kx: -0.31, kz: -0.205, omega: 1.92, phase: -1.1 },
  { amplitude: 0.023, kx: 0.43, kz: 0.073, omega: -2.07, phase: 2.15 }
];
function waveHeight(x, z, time) {
  let height = 0;
  for (const { amplitude, kx, kz, omega, phase } of swell) {
    height += amplitude * Math.sin(kx * x + kz * z + omega * time + phase);
  }
  const first = 0.066 * x + 0.029 * z + time * 0.22, second = -0.113 * x + 0.043 * z - time * 0.31;
  return height * (0.96 + 0.16 * Math.sin(first) + 0.11 * Math.sin(second));
}
var swellGLSL = `
vec3 sampleSwell(vec2 p, float t) {
  vec3 sampleValue = vec3(0.);
  ${swell.map(({ amplitude, kx, kz, omega, phase }) => `{
    vec2 k = vec2(${kx}, ${kz});
    float angle = dot(k,p) + (${omega})*t + (${phase});
    sampleValue += ${amplitude}*vec3(sin(angle), k*cos(angle));
  }`).join(`
  `)}
  vec2 windA=vec2(.066,.029),windB=vec2(-.113,.043);
  float a=dot(windA,p)+t*.22,b=dot(windB,p)-t*.31;
  float amplitude=.96+.16*sin(a)+.11*sin(b);
  vec2 gradient=.16*cos(a)*windA+.11*cos(b)*windB;
  return vec3(sampleValue.x*amplitude,sampleValue.yz*amplitude+sampleValue.x*gradient);
}`;

// app/race-wake.js
var tracks = new WeakMap;
var capacity = 128;
var wakeLifetime = 3.8;
function wakeShoulder(distanceM) {
  return 1.45 + 0.095 * Math.min(74, Math.max(0, distanceM));
}
function hullWake(rider) {
  return tracks.get(rider) ?? tracks.get(Object.getPrototypeOf(rider));
}
function record(rider, time) {
  if (!rider)
    return;
  let track = tracks.get(rider);
  if (!track) {
    track = { points: Array.from({ length: capacity }, () => ({})), head: -1, size: 0, now: time };
    tracks.set(rider, track);
  }
  track.now = time;
  const last = track.points[track.head];
  const wet = !rider.finished && !rider.airborne && rider.surface !== "air" && rider.surface !== "tow" && rider.surface !== "ramp" && rider.surface !== "recovery" && rider.speed > 1;
  if (last && wet === last.wet && !!rider.glassGlide === last.glass && time - last.t < 0.066 && Math.hypot(rider.x - last.x, rider.s - last.s) < 1.6)
    return;
  track.head = (track.head + 1) % capacity;
  track.size = Math.min(track.size + 1, capacity);
  Object.assign(track.points[track.head], {
    x: rider.x,
    y: rider.y ?? 0,
    s: rider.s,
    h: rider.heading ?? 0,
    t: time,
    wet,
    glass: !!rider.glassGlide,
    speed: rider.speed,
    lean: rider.lean ?? 0,
    heat: rider.cafeHeat ?? 0
  });
}
function recordRaceWakes(state) {
  record(state, state.waveTime);
  record(state.rival, state.waveTime);
}
function resetRaceWakes(state) {
  tracks.delete(state);
  tracks.delete(state.rival);
  recordRaceWakes(state);
}
function sampleWakeAt(leader, x, s) {
  const track = tracks.get(leader);
  if (!track || track.size < 2)
    return null;
  let b = track.points[track.head], best = Infinity, from, to, fraction;
  for (let i = 1;i < track.size; i++) {
    const a = track.points[(track.head - i + capacity) % capacity];
    if (track.now - a.t > wakeLifetime)
      break;
    const dx = b.x - a.x, ds = b.s - a.s, length2 = dx * dx + ds * ds;
    if (a.wet && b.wet && length2 > 0.00001 && length2 < 16) {
      const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (s - a.s) * ds) / length2));
      const px = a.x + f * dx, ps = a.s + f * ds, d = (x - px) ** 2 + (s - ps) ** 2;
      if (d < best) {
        best = d;
        from = a;
        to = b;
        fraction = f;
      }
    }
    b = a;
  }
  if (!from)
    return null;
  const at = (key) => from[key] + fraction * (to[key] - from[key]);
  return {
    x: at("x"),
    s: at("s"),
    heading: Math.atan2(to.x - from.x, to.s - from.s),
    age: track.now - at("t"),
    speed: at("speed"),
    lean: at("lean"),
    heat: at("heat")
  };
}
var samplesPerWidth = 128;
var gaussianTable = Float64Array.from({ length: 5 * samplesPerWidth + 1 }, (_, i) => Math.exp(-((i / samplesPerWidth) ** 2)));
function gaussian(distance) {
  const u = Math.abs(distance) * samplesPerWidth;
  if (u >= gaussianTable.length - 1)
    return 0;
  const i = Math.floor(u), lo = gaussianTable[i];
  return lo + (gaussianTable[i + 1] - lo) * (u - i);
}
function wakeHeightAcross(offset, shoulder, armWidth, wash, strength, lean = 0) {
  const lateral = Math.abs(offset), gap = lateral - shoulder;
  const ridge = 0.167 * gaussian(gap / armWidth) - 0.071 * gaussian((gap + 0.79) / Math.sqrt(0.63)) + 0.04 * gaussian((gap - 1.17) / Math.sqrt(0.42));
  return strength * (ridge * (1 + 0.37 * lean * Math.sign(offset)) - wash * gaussian(lateral / Math.sqrt(1.35)));
}
function otherHullWakeHeight(leader, x, s) {
  if (!leader || Math.abs(leader.s - s) > 155 || Math.abs(leader.x - x) > 42)
    return 0;
  const p = sampleWakeAt(leader, x, s);
  if (!p || p.age > wakeLifetime)
    return 0;
  const nx = Math.cos(p.heading), ns = -Math.sin(p.heading);
  const dx = x - p.x, ds = s - p.s, offset = dx * nx + ds * ns;
  if (Math.abs(-dx * ns + ds * nx) > 1.25)
    return 0;
  const distance = Math.hypot(leader.x - p.x, leader.s - p.s), shoulder = wakeShoulder(distance);
  if (Math.abs(offset) > shoulder + 1.7)
    return 0;
  const fade = Math.max(0, 1 - p.age / wakeLifetime);
  const strength = Math.min(1.3, Math.max(0.06, (p.speed - 1) / 68)) * fade * (1 + 0.28 * p.heat);
  const wash = Math.exp(-distance * 0.11) * (0.11 + 0.045 * Math.cos(distance * 2.1));
  return wakeHeightAcross(offset, shoulder, 0.45 + 0.3 * (1 - fade), wash, strength, p.lean);
}

// app/steering.js
var rad = Math.PI / 180;
var limit = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
var approach = (x, target, step) => x + limit(target - x, -step, step);
var pedal = (value) => limit(Number(value) || 0, 0, 1);
var hopHeightM = 0.2;
var hopDuration = 0.32;
var hopSnap = 12 * rad;
function newSteering(heading, dt) {
  return {
    velocity: heading,
    travelYaw: 0,
    yaw: 0,
    pivotSpeed: null,
    scrubMPH: 0,
    hopAt: -Infinity,
    rollQueue: new Float64Array(Math.round(0.08 / dt)),
    rollIndex: 0
  };
}
function carveArc(side, steer) {
  return side * (0.8 + 0.4 * side * steer);
}
function updateSteering(st, helm, { steer, snap, pivot, grip }, axis, fresh, circuit, dt) {
  const side = st.carveSide;
  const astern = st.reverseSpeed || 0;
  const way = limit((astern || st.speed) / (astern ? 6 : 18), 0, 1);
  const authority = way * grip * (st.airborne ? 0.4 : 1);
  const load = side ? carveArc(side, steer) : steer;
  const speedFactor = 1.22 - 0.0036 * limit(st.speed, 0, 130);
  const turnRate = speedFactor * st.turnRateMultiplier * authority;
  if (astern) {
    const change = -steer * way * st.turnRateMultiplier * 0.78 * dt;
    helm.yaw = angleDifference(st.heading + change, axis);
    if (!circuit)
      helm.yaw = limit(helm.yaw, -0.95, 0.95);
    st.heading = angleDifference(axis + helm.yaw, 0);
  } else if (circuit || pivot) {
    const rate = pivot ? Math.sign(steer) * 90 * rad : load * turnRate * (side ? 2.8 : 1.85);
    st.heading = angleDifference(st.heading + snap + rate * dt, 0);
    helm.yaw = angleDifference(st.heading, axis);
  } else {
    const loose = st.id === "ipadkid", precise = st.id === "euro";
    const wander = loose && !load ? 0.045 * Math.sin(st.waveTime * 1.15) : 0;
    const target = side ? load * 0.97 : (steer + wander) * 0.63;
    const centering = loose ? 0.72 : precise ? 3.4 : 1.95;
    const throwRate = 1.24 + 6.56 * steer ** 4;
    const rate = load ? (side ? 2.3 : throwRate) * turnRate : centering;
    helm.yaw = approach(helm.yaw + snap, target * way, rate * dt);
    st.heading = angleDifference(axis + helm.yaw, 0);
  }
  const tracking = st.id === "ipadkid" ? 0.47 : st.id === "euro" ? 1.9 : 1;
  const tau = (side ? 0.28 : 0.16) * (fresh ? 1 : 0.61);
  const slip = side && !circuit && !pivot ? helm.yaw * (fresh ? 0.28 : 0.17) : 0;
  if (!circuit && !pivot)
    helm.velocity = axis + helm.travelYaw;
  helm.velocity = angleDifference(helm.velocity + angleDifference(st.heading - slip, helm.velocity) * -Math.expm1(-dt * grip * tracking / tau), 0);
  helm.travelYaw = angleDifference(helm.velocity, axis);
  st.velocityHeading = helm.velocity;
  st.steeringLock = steer;
  const roll2 = limit(load * turnRate, -1, 1);
  st.lean += ((pivot ? Math.sign(steer) : roll2) - st.lean) * -Math.expm1(-dt / 0.023);
  st.hullLean = helm.rollQueue[helm.rollIndex];
  helm.rollQueue[helm.rollIndex] = st.lean;
  helm.rollIndex = (helm.rollIndex + 1) % helm.rollQueue.length;
  return st.velocityHeading;
}
function hopHeight(age) {
  const phase = limit(age / hopDuration, 0, 1);
  return 4 * hopHeightM * phase * (1 - phase);
}

// app/drag.js
var clamp4 = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
var dry = (r) => r.finished || r.airborne || ["air", "tow", "ramp", "recovery"].includes(r.surface);
function opposingLegs(a, b) {
  if (a.index === b.index)
    return false;
  const dx = a.next.x - a.lastGate.x, ds = a.next.s - a.lastGate.s;
  return dx * (b.next.x - b.lastGate.x) + ds * (b.next.s - b.lastGate.s) < 0;
}
function followerState() {
  return { draft: 0, side: 0, armed: false, exitTime: 0, cutTime: 0, slingTime: 0, spent: 0 };
}
function createDrag(circuit = null) {
  const player = followerState(), rival = followerState();
  const wake = {
    zone: "clear",
    leader: "rival",
    x: 0,
    s: 0,
    heading: 0,
    speed: 0,
    trailX: 0,
    trailS: 0,
    shoulderM: 0,
    side: 0,
    intensity: 0,
    normalX: 1,
    normalS: 0,
    offsetM: 0
  };
  const state = {
    rev: 0,
    window: [0.62, 0.82],
    launch: "neutral",
    gapM: 0,
    wake,
    draft: 0,
    slingReady: false,
    slingTime: 0,
    rivalDraft: 0,
    rivalAction: "race",
    stagedLaunch: "neutral"
  };
  let committed = false, pressedAt = null;
  function prepare(dt, input, remaining) {
    if (committed || !(dt > 0 && Number.isFinite(dt)) || !(remaining > 0))
      return;
    const pressed = Number(input.throttle) > 0.12;
    if (!pressed)
      pressedAt = null;
    else if (pressedAt === null)
      pressedAt = remaining;
    const afterTwo = pressed && pressedAt <= 2.001 && pressedAt >= 1.47;
    state.stagedLaunch = !pressed ? "neutral" : pressedAt > 2.001 ? "bog" : afterTwo ? "clean" : "neutral";
    const target = pressed ? afterTwo ? 0.75 : state.stagedLaunch === "bog" ? 1 : 0.52 : 0;
    const change = Math.min(dt, remaining) * (pressed ? 2.5 : 1.65);
    state.rev += clamp4(target - state.rev, -change, change);
  }
  function currentWake(race) {
    state.gapM = raceMeters(race.rival, circuit) - raceMeters(race, circuit);
    const lead = state.gapM >= 0 ? race.rival : race, follower = lead === race ? race.rival : race;
    Object.assign(wake, {
      leader: lead === race ? "player" : "rival",
      x: lead.x,
      s: lead.s,
      heading: lead.heading,
      speed: lead.speed,
      trailX: lead.x,
      trailS: lead.s,
      normalX: Math.cos(lead.heading),
      normalS: -Math.sin(lead.heading),
      zone: "clear",
      intensity: 0,
      side: 0,
      shoulderM: 0,
      offsetM: 0
    });
    const gap = Math.abs(state.gapM);
    if (gap < 2.4 || gap > 74 || dry(follower) || dry(lead) || lead.speed < 20)
      return;
    if (circuit && (lead.loop.returning || follower.loop.returning || opposingLegs(lead.loop, follower.loop) || Math.cos(lead.heading - follower.heading) <= 0))
      return;
    const hit = sampleWakeAt(lead, follower.x, follower.s);
    if (!hit || hit.age > 3.45 || hit.speed < 18)
      return;
    if (circuit && Math.cos(follower.heading - hit.heading) <= 0)
      return;
    const nx = Math.cos(hit.heading), ns = -Math.sin(hit.heading);
    const dx = follower.x - hit.x, ds = follower.s - hit.s;
    if (Math.abs(-dx * ns + ds * nx) > 2.1)
      return;
    const offset = dx * nx + ds * ns, dist = Math.abs(offset);
    const width = wakeShoulder(gap), band = 0.92 + 0.38 * gap / 74;
    const inner = width - band, outer = width + band;
    const zone = dist < inner ? "rough" : dist <= outer ? "shoulder" : "clear";
    const strength = clamp4((hit.speed - 18) / 38, 0, 1) * clamp4((75 - gap) / 17, 0, 1);
    Object.assign(wake, {
      trailX: hit.x,
      trailS: hit.s,
      normalX: nx,
      normalS: ns,
      offsetM: offset,
      shoulderM: width,
      side: Math.sign(offset),
      zone,
      intensity: zone === "rough" ? strength * (1 - 0.35 * dist / inner) : zone === "shoulder" ? strength * (1 - 0.36 * Math.abs(dist - width) / band) : 0
    });
  }
  function begin(race, event) {
    if (dry(race) && (player.draft || player.slingTime || player.armed)) {
      Object.assign(player, followerState());
      state.draft = state.slingTime = 0;
      state.slingReady = false;
    }
    if (dry(race.rival) && (rival.draft || rival.slingTime || rival.armed)) {
      Object.assign(rival, followerState());
      state.rivalDraft = 0;
    }
    if (!circuit && !committed) {
      committed = true;
      state.launch = state.stagedLaunch || "neutral";
      event("drag-launch", race, { result: state.launch, rev: state.rev }, state.launch === "clean" ? "Clean launch" : state.launch === "bog" ? "Bogged launch" : "");
    }
  }
  function response(race, rider, input, dt, event) {
    const human = rider === race, f = human ? player : rival;
    f.slingTime = Math.max(0, f.slingTime - dt);
    f.spent = Math.max(0, f.spent - dt);
    const follows = wake.leader === "rival" === human;
    const zone = follows ? wake.zone : "clear", wet = !dry(rider);
    const powered = input.throttle && !input.brake && wet;
    f.cutTime = Math.max(0, f.cutTime - dt);
    if (powered && zone === "shoulder" && wake.intensity > 0.27 && !f.spent) {
      if (f.side !== wake.side) {
        f.draft = 0;
        f.armed = false;
        f.cutTime = 0;
      }
      f.side = wake.side;
      f.draft = Math.min(1, f.draft + dt * (0.74 + 0.34 * wake.intensity));
      f.armed ||= f.draft >= 1;
      if (f.armed && input.steer * f.side > 0.13)
        f.cutTime = 0.18;
      f.exitTime = 0.3;
    } else {
      const slidingOut = Math.sin((rider.velocityHeading ?? rider.heading) - wake.heading) * f.side > 0.03;
      const outward = follows && wake.shoulderM > 0 && wake.side === f.side && Math.abs(wake.offsetM) > wake.shoulderM && (input.steer * f.side > 0.13 || f.cutTime > 0 && slidingOut);
      if (powered && zone === "clear" && f.armed && f.exitTime > 0 && outward) {
        f.slingTime = 1.75;
        f.spent = 2.55;
        f.armed = false;
        f.draft = 0;
        event("slingshot", rider, { side: f.side, duration: f.slingTime }, human ? "Slingshot" : "");
      }
      f.exitTime = Math.max(0, f.exitTime - dt);
      if (!follows || zone === "rough" || !powered || !f.exitTime)
        f.armed = false;
      f.draft = Math.max(0, f.draft - dt * (zone === "rough" ? 2.4 : 1.5));
    }
    if (human) {
      state.draft = f.draft;
      state.slingReady = f.armed;
      state.slingTime = f.slingTime;
    } else
      state.rivalDraft = f.draft;
    const rough = zone === "rough" ? wake.intensity : 0;
    const shoulder = zone === "shoulder" ? wake.intensity : 0;
    const launch = human && race.time < (state.launch === "bog" ? 1.005 : 1.4) ? state.launch : "neutral";
    const treePlume = launch === "clean" ? 1.45 : launch === "bog" ? 0.16 : 0.54;
    rider.launchPlume = !circuit && powered && race.time < 1.15 ? treePlume * (1 - race.time / 1.15) ** 0.6 : 0;
    const thrust = (launch === "bog" ? 0.28 : launch === "clean" ? 1.61 : 1) * (1 - 0.42 * rough);
    const slingPower = 0.22 * clamp4(f.slingTime / 0.5, 0, 1);
    return { thrust, efficiency: 1 - 0.175 * rough, slingPower, extra: shoulder * 8 + (f.slingTime > 0 ? 28 : 0) };
  }
  function rivalPlan(race, banks, deck) {
    const r = race.rival, progress = r.s - race.startS;
    const cell = Math.floor((progress + 87) / 213), phase = (progress + 87) % 213;
    const show = cell % 2 === 0, action = !deck && phase >= 152 && phase < (show ? 197 : 185) ? show ? "showboat" : "wide" : "race";
    const width = banks.width, drift = Math.sin(progress * 0.019) * 0.53;
    let lane = banks.center + 0.58 + drift, efficiency = 1;
    if (action !== "race") {
      const t = (phase - 152) / (show ? 45 : 33);
      lane += Math.sin(Math.PI * t) * Math.min(width * 0.19, show ? 4.4 : 6.1) * (show ? 1 : -1);
      efficiency = show ? 0.7 : 0.79;
    } else if (wake.leader === "player" && wake.shoulderM > 0) {
      const side = rival.side || (r.x < wake.trailX ? -1 : 1);
      lane = wake.trailX + side * (wake.shoulderM + (rival.armed ? 2.9 : 0.03)) * wake.normalX;
    }
    if (!deck) {
      const hazard = race.objects.find((o) => o.active && (o.kind === "gator" || o.kind === "obstacle") && o.s - r.s >= -o.length / 2 - 2 && o.s - r.s < (action === "showboat" ? 15 : 27) && Math.abs(lane - o.x) < o.width / 2 + 1.9);
      if (hazard) {
        const away = Math.sign(banks.center - hazard.x) || 1;
        lane = hazard.x + away * (hazard.width / 2 + 2.5);
      }
    }
    return { action, lane: clamp4(lane, banks.left + 0.85, banks.right - 0.85), efficiency };
  }
  return { state, prepare, begin, response, rivalPlan, currentWake };
}

// data/roster.json
var roster_default = [
  {
    id: "mick",
    turnRateMultiplier: 1.15,
    name: "Mullet Mick",
    role: "racer",
    ski: "Bait Run",
    perk: "+2.5 top speed",
    story: "Mick delivers live shiners before the first charter leaves. He knows where the weeds catch an intake and which dock has a hose. Catch him on the way home and he'll race you for the bait money.",
    color: "#447ca6",
    film: null,
    strike: "Fishing gaff",
    kick: "Kick"
  },
  {
    id: "chains",
    turnRateMultiplier: 0.91,
    name: "Big Chains",
    role: "racer",
    ski: "Parade Float",
    perk: "SUPER fills 30% faster",
    story: "He left New York with two gold chains and bought the Cape house with the longest seawall. Every December his boat wins something in the light parade. This year he brought the spare lights for his ski.",
    color: "#f3ad31",
    film: null,
    strike: "Chain swing",
    kick: "Kick"
  },
  {
    id: "snowbird",
    turnRateMultiplier: 0.96,
    name: "The Snowbird",
    role: "racer",
    ski: "Sight Unseen",
    perk: "25% less hull damage",
    story: "She bought her waterfront lot over dinner up north. The salesman drew a Gulf view on the napkin. She's still got the napkin, and she'll gladly show it to anyone who tries to charge her for a rental scratch.",
    color: "#d098df",
    film: null,
    strike: "Cane strike",
    kick: "Kick"
  },
  {
    id: "gasparilla",
    turnRateMultiplier: 0.97,
    name: "Captain Gasparilla",
    role: "racer",
    ski: "Brochure Queen",
    perk: "Hits 25% harder",
    story: "A hotel brochure gave the Cape's favorite festival pirate a past. The Captain keeps a folded copy inside his coat for autograph seekers. On the starting line he prefers his own introduction. “Never existed. Still faster than you.”",
    color: "#9263c9",
    film: null,
    strike: "Plastic souvenir cutlass",
    kick: "Kick"
  },
  {
    id: "cafecito",
    turnRateMultiplier: 1,
    name: "El Cafecito",
    role: "racer",
    ski: "Doble Colada",
    perk: "Strongest cafecito surge",
    story: "He can pour a colada through a ventanita without spilling a drop. On race day he keeps the pot strapped beside the throttle. The little paper cups never make it past the first buoy.",
    color: "#e69e46",
    strike: "Cafecito pot",
    kick: "Chancleta",
    film: null
  },
  {
    id: "couple",
    turnRateMultiplier: 0.85,
    name: "The Couple",
    role: "racer",
    ski: "Two of a Kind",
    perk: "Slow launch · planted tandem",
    story: "He takes the front seat. She calls the buoys from the back and waves a pool noodle at anyone trying to pass. Give her a straightaway and the whole rear seat becomes a dance floor.",
    color: "#ee7973",
    strike: "Pool noodle",
    kick: "Kick",
    film: null
  },
  {
    id: "influencer",
    turnRateMultiplier: 1.02,
    name: "The Influencer",
    role: "racer",
    ski: "Going Live",
    perk: "Captures rival wipeouts",
    story: "The little red light on his chest comes on before the engine does. He keeps a selfie stick within reach and saves a clip every time somebody else goes over.",
    color: "#83c8f2",
    strike: "Selfie stick",
    kick: "Kick",
    film: null
  },
  {
    id: "ipadkid",
    turnRateMultiplier: 1.03,
    name: "The iPad Kid",
    role: "racer",
    ski: "Screen Time",
    perk: "One-handed drift",
    story: "One hand on the bars, one hand on the tablet. By the time the video finishes loading, the ski has drifted halfway across the channel.",
    color: "#abc15e",
    strike: "Padded tablet case",
    kick: "Kick",
    film: null
  },
  {
    id: "pickleball",
    turnRateMultiplier: 1.09,
    name: "The Pickleball Pro",
    role: "racer",
    ski: "Match Point",
    perk: "League-final focus",
    story: "The visor stays on from warm-up to weigh-in. She calls the first buoy “serve” and keeps score even on the ride home.",
    color: "#47c1ad",
    strike: "Pickleball paddle",
    kick: "Kick",
    film: null
  },
  {
    id: "realtor",
    turnRateMultiplier: 0.98,
    name: "The Realtor",
    role: "racer",
    ski: "Waterfront Listing",
    perk: "Pitches lots mid-race",
    story: "He can give a listing presentation on either side of a hairpin. That red SOLD sign has seen more canal frontage than any of his clients.",
    color: "#ed775d",
    strike: "SOLD sign",
    kick: "Kick",
    film: null
  },
  {
    id: "charter",
    turnRateMultiplier: 1.07,
    name: "The Charter Captain",
    role: "racer",
    ski: "First Light",
    perk: "Reads shortcut approaches",
    story: "At dawn she watches the weed line and the V a mullet leaves on still water. When the racing channel opens up, she already knows which side to take.",
    color: "#e4b272",
    strike: "Cast fishing rod",
    kick: "Kick",
    film: null
  },
  {
    id: "euro",
    turnRateMultiplier: 1.1,
    name: "The Euro",
    role: "racer",
    ski: "Millimeter",
    perk: "Precision line",
    story: "Hans and Greta share one ski and one torque wrench. Whoever races tightens the steering stop; whoever stays ashore folds the beach umbrella. On the water, the umbrella stays within reach.",
    color: "#79a6cf",
    strike: "Rolled beach umbrella",
    kick: "Kick",
    film: null,
    variants: [
      {
        id: "hans",
        name: "Hans",
        modelId: "euro-hans"
      },
      {
        id: "greta",
        name: "Greta",
        modelId: "euro-greta"
      }
    ]
  },
  {
    id: "springbreaker",
    turnRateMultiplier: 0.94,
    name: "The Spring Breaker",
    role: "racer",
    ski: "Rental No. 8",
    perk: "Rental speed governor",
    story: "The wristband is still wet. So is the paper map tucked into the rental vest. Nobody mentioned the speed governor when they handed over the keys.",
    color: "#e897be",
    strike: "Foam cooler lid",
    kick: "Kick",
    film: null
  },
  {
    id: "moretti",
    name: "Sheriff Sal “The Law” Moretti",
    role: "nonracer",
    ski: null,
    perk: null,
    story: "Put a ski through a pool screen and Sal arrives with a tow line, a citation and a deputy on camera. Five seconds of press conference later you're back on the canal. The courtesy contribution and the race odds are posted at the Moretti Motel.",
    color: "#344d75",
    film: null
  }
];

// app/roster.js
var roster = roster_default;
function resolveRider(id, variant) {
  const person = roster.find((entry) => entry.id === id) ?? roster[0];
  const style = person.variants?.find((option) => option.id === variant) ?? person.variants?.[0];
  return { person, variant: style?.id ?? null, modelId: style?.modelId ?? person.id };
}

// app/race.js
var FIXED_STEP = 1 / 120;
var H = FIXED_STEP;
var MPH = 0.44704;
var HALF_HULL = 0.72;
var SKI_LENGTH = 3.2;
var GRAVITY = 12;
var SHORT_LANDING_SETTLE = 1.8;
var ACTIONS = ["bash", "kick", "item", "super", "carve"];
var clamp5 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
var mix2 = (a, b, t) => a + (b - a) * t;
var follow = (value, target, rate) => mix2(value, target, 1 - Math.exp(-rate * H));
var approach2 = (value, target, amount) => value + clamp5(target - value, -amount, amount);
var wet = (r) => Number.isFinite(r.left) && Number.isFinite(r.right);
function interpolate(rows, s) {
  let l = 0, r = rows.length - 1;
  while (r - l > 1) {
    const m = l + r >> 1;
    if (rows[m].s <= s)
      l = m;
    else
      r = m;
  }
  const a = rows[l], b = rows[r];
  const t = clamp5((s - a.s) / (b.s - a.s || 1), 0, 1);
  if (t < 1 && !wet(a) || t > 0 && !wet(b))
    return null;
  const left = mix2(a.left, b.left, t), right = mix2(a.right, b.right, t);
  return { left, right, center: (left + right) / 2, width: right - left };
}
function raceChannelAt(course, s) {
  const gap = course.crossing?.gapS;
  if (s < 0 || s > course.length || gap && s > gap[0] && s < gap[1])
    return null;
  return interpolate(course.sections, s);
}
function raceProgress(course, s, startS = 0) {
  return clamp5((s - startS) / (course.length - startS), 0, 1);
}
function createRaceObjects(course) {
  const placements = course.raceDressing?.objects ?? [];
  if (course.atlas)
    return placements.map((o) => ({ ...o, ...o.group && { baseKind: o.baseKind ?? o.kind }, active: true }));
  return expandPickupLines(placements, (s) => raceChannelAt(course, s)).concat(glidePanels(course, raceChannelAt)).map((placement) => {
    const obj = { ...placement, active: true };
    if (obj.kind === "ramp") {
      obj.lipS = obj.s + obj.length;
      obj.laneOffset = obj.x - raceChannelAt(course, obj.s).center;
    }
    if (obj.kind === "gator")
      mountGator(course, obj, (raceChannelAt(course, obj.s)?.center ?? obj.x) - 2.5);
    return obj;
  }).sort((a, b) => a.s - b.s);
}
function hullWave(x, s, t, fresh) {
  if (fresh)
    return waveHeight(x, -s, t);
  return 0.22 * Math.sin(5.2 * t - 0.045 * s + 0.13 * x) + 0.045 * Math.sin(6.9 * t + 0.083 * s - 0.2 * x);
}
function waterSupport(depth, stiffness, entryVelocity, damping) {
  return depth > 0 ? Math.max(0, stiffness * depth + damping * entryVelocity) : 0;
}
function contains(o, s, x) {
  return Math.abs(s - o.s) <= o.length / 2 && Math.abs(o.x - x) <= o.width / 2 + HALF_HULL;
}
function crosses(s, next, line) {
  return s <= line && next >= line && next > s;
}
function raceChoice(id, variant) {
  const choice = resolveRider(id, variant);
  if (choice.person.id === id && choice.person.role === "racer")
    return choice;
  for (const slot of roster) {
    const model = slot.variants?.find((v) => v.modelId === id);
    if (model && slot.role === "racer")
      return resolveRider(slot.id, model.id);
  }
  return resolveRider("mick");
}
function strikeMotion(id, kind = "bash") {
  if (kind === "kick")
    return { reach: SKI_LENGTH, recovery: id === "cafecito" ? 0.6 : 0.75, push: id === "cafecito" ? 6.5 : 5.5 };
  const motion = { reach: 2.8, recovery: 0.47, push: 4 };
  switch (id) {
    case "charter":
    case "influencer":
    case "euro":
      return { ...motion, reach: SKI_LENGTH, recovery: 0.58 };
    case "chains":
    case "realtor":
      return { ...motion, reach: 3.05, recovery: 0.7, push: 6 };
    case "snowbird":
    case "pickleball":
      return { ...motion, reach: 2.55, recovery: 0.32 };
    case "cafecito":
    case "ipadkid":
    case "springbreaker":
      return { ...motion, reach: 2.35, push: id === "cafecito" ? 5 : 3 };
    case "couple":
      return { ...motion, reach: SKI_LENGTH, push: 2.8 };
    default:
      return motion;
  }
}
function createRace(course, riderId = "mick", { start, variant: requestedVariant, rivalOnCamera } = {}) {
  if (!course?.sections?.length || !(course.length > 0))
    throw new TypeError("Race needs surveyed course sections and a positive length");
  const { person, variant, modelId } = raceChoice(riderId, requestedVariant);
  const id = person.id;
  const swing = strikeMotion(id);
  const kick = strikeMotion(id, "kick");
  const rivalId = id === "gasparilla" ? "mick" : "gasparilla";
  const rivalName = rivalId === "mick" ? "Mick" : "Pirate";
  const rivalPerson = raceChoice(rivalId).person;
  const nav = course.atlas && createAtlasNavigation(course);
  const fresh = course.waterType === "FRESH";
  const baseCap = fresh ? 78 : 85;
  const governor = id === "springbreaker" ? baseCap * 0.9 : Infinity;
  const topSpeed = Math.min(governor, baseCap + (id === "mick" ? 2.5 : 0));
  const cafeDuration = id === "cafecito" ? 2.75 : 2.4;
  let burnDuration = cafeDuration, burnStrength = 1;
  const pushResponse = id === "couple" ? 0.3 : 1;
  const gap = course.crossing?.gapS;
  const crossing = crossingStructure(course);
  const pools = (course.commercial?.layout?.pools ?? []).map(([x, z, width, length], i) => ({ id: course.id + "-pool-" + (i + 1), x, s: -z, width, length, waterY: commercialGrade + 0.245 }));
  const rideRows = course.sections.filter((row) => wet(row) && row.right - row.left > 2 * HALF_HULL);
  if (!rideRows.length)
    throw new TypeError("Course has no rideable sections");
  const banks = (s) => interpolate(rideRows, s);
  const north = start === "crossing" && course.approaches?.find((a) => a.side === "north");
  const circuit = course.mode === "loop" ? course.circuit : null;
  const startS = circuit ? circuit.start.s : north ? north.wetRangeS[0] + 8 : 0;
  function tangent(s) {
    const lo = Math.max(0, s - 14), hi = Math.min(course.length, s + 14);
    return Math.atan2(banks(hi).center - banks(lo).center, hi - lo);
  }
  function freshAt(rider) {
    return nav ? rider.atlasCursor.waterType === "FRESH" : fresh;
  }
  function atlasTopSpeed(rider) {
    const cap = freshAt(rider) ? 78 : 85;
    return rider.id === "springbreaker" ? cap * 0.9 : cap + (rider.id === "mick" ? 2.5 : 0);
  }
  const state = {};
  let drag, slipstream;
  let ticks, waveTicks, started, remainder, heldActions, edges, helm;
  let player, rivalHull, solids, ramps, requiredRamp, panels, rampLines, gators, impacts, strikeReady, aiStrikeReady, bankSide, boosts;
  let previousCarve, messageUntil, cloudSerial, cafeEndTick, nextFlavor, flavorCount, passing;
  let nextAiStrike, shoulderLatched;
  function newHull() {
    return {
      hp: 3,
      vy: 0,
      pitchRate: 0,
      bowWater: null,
      sternWater: null,
      rampControls: newRampControls(),
      lastSolid: null,
      deck: null,
      launch: null,
      crossingPath: [],
      tow: null,
      airtime: 0,
      launchPitch: 0,
      invincible: 0,
      recover: 0,
      push: 0,
      pushS: 0,
      pendingStrike: null,
      combatYaw: 0
    };
  }
  function reset() {
    drag = course.mode === "drag" ? createDrag() : null;
    slipstream = drag ?? (circuit ? createDrag(circuit) : null);
    const grid = banks(startS);
    const rivalS = Math.min(startS + 1.1, course.length);
    Object.assign(state, {
      id,
      variant,
      modelId,
      turnRateMultiplier: person.turnRateMultiplier,
      startS,
      s: startS,
      x: grid.center,
      y: 0,
      speed: 0,
      reverseSpeed: 0,
      topSpeed,
      heading: tangent(startS),
      lean: 0,
      pitch: 0,
      airborne: false,
      charge: 0,
      superTime: 0,
      carveTier: 0,
      boostTime: 0,
      held: null,
      rings: 3,
      score: 0,
      time: 0,
      waveTime: 0,
      cafeHeat: 0,
      cafeTime: 0,
      filmedWipeouts: 0,
      shortcutHint: null,
      tauntTime: 0,
      inReach: false,
      actionReady: { strike: false, kick: false, item: false, super: false },
      finished: false,
      finishTime: null,
      place: null,
      progress: 0,
      width: grid.width,
      surface: "water",
      objects: createRaceObjects(course),
      events: [],
      message: "",
      extraction: null,
      rival: {
        id: rivalId,
        turnRateMultiplier: rivalPerson.turnRateMultiplier,
        s: rivalS,
        x: banks(rivalS).center + Math.min(2.2, grid.width / 4),
        y: 0,
        speed: 0,
        heading: tangent(startS),
        lean: 0,
        pitch: 0,
        airborne: false,
        rings: 3,
        finished: false,
        finishTime: null
      }
    });
    if (circuit) {
      state.x = circuit.start.x;
      state.rival.x = state.x + 2.15;
      state.heading = state.rival.heading = circuit.start.heading;
      for (const rider of [state, state.rival]) {
        rider.loop = newLap(circuit);
        rider.loop.distance = Math.hypot(rider.x - rider.loop.next.x, rider.s - rider.loop.next.s);
      }
    }
    if (nav) {
      nav.setDressing(state.objects);
      nav.init(state, false);
      nav.init(state.rival, true);
      state.topSpeed = atlasTopSpeed(state);
      state.rival.topSpeed = atlasTopSpeed(state.rival);
      state.startS = state.s;
      state.width = nav.spanAt(state.x, state.s, state.heading);
    }
    state.y = hullWave(state.x, state.s, 0, freshAt(state));
    state.rival.y = hullWave(state.rival.x, state.rival.s, 0, freshAt(state.rival));
    started = false;
    ticks = waveTicks = remainder = 0;
    helm = newSteering(state.heading, H);
    Object.assign(state, {
      steeringLock: 0,
      hullLean: 0,
      velocityHeading: state.heading,
      carveSide: 0,
      carveCharge: 0,
      carveHopHeight: 0,
      carveBoostTime: 0
    });
    strikeReady = messageUntil = cloudSerial = bankSide = cafeEndTick = flavorCount = 0;
    nextFlavor = 3;
    aiStrikeReady = 5;
    nextAiStrike = "bash";
    shoulderLatched = false;
    resetCombat(state);
    resetCombat(state.rival);
    passing = null;
    boosts = new Map;
    previousCarve = false;
    heldActions = new Set;
    edges = new Set;
    player = newHull();
    rivalHull = newHull();
    solids = [...state.objects.filter((o) => ["post", "obstacle", "gator"].includes(o.kind)), ...course.residentialSolids || [], ...nav ? [] : permanentWaterSolids(course), ...circuit ? course.circuitSolids ?? [] : []];
    for (const rider of [state, state.rival])
      Object.assign(rider, { trick: null, wobbleTime: 0, glideTime: 0, glassGlide: false });
    panels = state.objects.filter((o) => o.kind === "glide");
    ramps = nav ? [] : state.objects.filter((o) => o.kind === "ramp");
    requiredRamp = ramps.find((o) => o.required);
    for (const ramp of ramps)
      solids.push({
        id: ramp.id,
        kind: "ramp",
        ramp,
        x: ramp.x,
        s: ramp.s + ramp.length / 2,
        width: ramp.width,
        length: ramp.length,
        topY: ramp.height
      });
    rampLines = id === "charter" ? ramps.map(navigableLine).filter(Boolean) : [];
    gators = state.objects.filter((o) => o.kind === "gator");
    impacts = new Set;
    state.drag = drag?.state ?? null;
    state.slipstream = slipstream?.state ?? null;
    state.launchPlume = state.rival.launchPlume = 0;
    state.rival.assist = 0;
    resetPickups(state, course, (s) => raceChannelAt(course, s), nav?.wetAt);
    Object.assign(state.rival, { cafeHeat: 0, cafeTime: 0, charge: 0, superTime: 0 });
    burnDuration = cafeDuration;
    burnStrength = 1;
    updateActions();
    resetRaceWakes(state);
    slipstream?.currentWake(state);
    return state;
  }
  function event(kind, rider, data = {}, message = "") {
    state.events.push({
      kind,
      time: state.time,
      s: rider.s,
      x: rider.x,
      y: rider.y,
      actor: rider === state ? "player" : "rival",
      ...data
    });
    if (data.hit && ["bash", "kick", "stink-hit"].includes(kind)) {
      spillDoubloons(state, data.target === "player" ? state : state.rival, event, kind === "bash" ? 2 : 3);
    }
    if (message) {
      state.message = message;
      messageUntil = state.time + 1.65;
    }
  }
  function charge(amount) {
    if (!state.superTime)
      state.charge = Math.min(1, state.charge + amount * (id === "chains" ? 1.3 : 1));
  }
  function boost(seconds, power) {
    boosts.set(power, Math.max(boosts.get(power) || 0, state.time + seconds));
    state.boostTime = Math.max(state.boostTime, seconds);
  }
  function breakCarve() {
    state.carveCharge = state.carveSide = state.carveTier = 0;
  }
  function damage(rider, hull, amount, hitGrace = 0.8) {
    if (hull.invincible > 0 || hull.recover > 0)
      return;
    hull.hp = Math.max(0, hull.hp - amount * (rider.id === "snowbird" ? 0.75 : 1));
    rider.rings = Math.ceil(hull.hp);
    hull.invincible = hitGrace;
    if (!rider.rings) {
      hull.recover = 1.1;
      event("beached", rider, {}, rider === state ? "Tow back to the race" : rivalName + " beached");
      if (id === "influencer" && rider === state.rival) {
        state.filmedWipeouts++;
        event("filmed-wipeout", state, { target: "rival", targetId: rider.id, count: state.filmedWipeouts }, "Livestream saved · " + rivalName + " wiped out");
      }
    }
  }
  function tickHull(rider, hull) {
    rider.heading -= hull.combatYaw;
    hull.combatYaw = rider.finished || hull.tow ? 0 : combatYaw(rider, state.time) * (rider === state ? pushResponse : 1);
    hull.invincible = Math.max(0, hull.invincible - H);
    hull.push = follow(hull.push, 0, 4.5);
    if (nav)
      hull.pushS = follow(hull.pushS, 0, 4.5);
    if (hull.recover > 0) {
      hull.recover = Math.max(0, hull.recover - H);
      if (!hull.recover) {
        hull.hp = rider.rings = 3;
        hull.invincible = 1.5;
        event("recovery", rider, {}, rider === state ? "Back on the water" : "");
      }
    }
  }
  function carve(input, steer) {
    let snap = 0;
    if (!input.carve) {
      const tier = state.carveTier;
      if (previousCarve && tier) {
        const duration = [0, 0.6, 1.7, 2.6][tier];
        state.carveBoostTime = Math.max(state.carveBoostTime, duration);
        boost(duration, [0, 0.08, 0.12, 0.15][tier]);
        event("carve-boost", state, { tier }, "Carve boost " + tier);
        state.score += 50 * tier;
      }
      breakCarve();
    } else if (player.recover) {
      breakCarve();
    } else if (!state.airborne && !player.deck) {
      if (!state.carveSide && !previousCarve && state.time - helm.hopAt >= hopDuration && state.speed >= 15 && Math.abs(steer) >= 0.12) {
        state.carveSide = Math.sign(steer);
        helm.hopAt = state.time;
        snap = state.carveSide * hopSnap;
        state.speed *= 0.985;
        event("carve-hop", state, { side: state.carveSide, heading: state.heading, heightM: hopHeightM, duration: hopDuration, snapRad: snap });
      }
      if (state.carveSide && !pedal(input.brake) && state.speed >= 15) {
        const rate = 0.5 + 0.75 * Math.max(0, state.carveSide * steer);
        state.carveCharge = Math.min(2.7, state.carveCharge + H * rate);
        const tier = Math.floor((state.carveCharge + 0.000000001) / 0.9);
        if (tier > state.carveTier)
          event("carve-tier", state, { tier, side: state.carveSide });
        state.carveTier = tier;
      }
    }
    previousCarve = !!input.carve && (previousCarve || state.carveSide !== 0);
    return snap;
  }
  function updateActions() {
    const { rival, actionReady: ready } = state;
    const range = strikeRange(state, rival);
    state.inReach = range.close;
    const canAct = !state.finished && !player.recover;
    const canHit = canAct && !state.airborne && range.close && !player.pendingStrike && state.time >= strikeReady && !player.tow && !rivalHull.tow && !rivalHull.invincible && !rivalHull.recover && state.wobbleUntil <= state.time && rival.strikeImmuneUntil <= state.time;
    ready.strike = canHit && range.across <= swing.reach;
    ready.kick = canHit && range.across <= kick.reach;
    ready.item = canAct && !!state.held;
    ready.super = canAct && state.charge >= 1 && !state.superTime;
  }
  function windUp(actor, hull, target, kind) {
    const model = actor.modelId ?? actor.id;
    const rosterEntry = actor === state ? person : rivalPerson;
    const side = strikeRange(actor, target).side;
    hull.pendingStrike = {
      action: kind,
      side,
      startedAt: state.time,
      contactAt: state.time + signatureContactAge(model, kind),
      actorId: actor.id,
      modelId: model,
      targetId: target.id,
      target: target === state ? "player" : "rival",
      label: kind === "kick" ? rosterEntry.kick : rosterEntry.strike,
      signature: rosterEntry.strike
    };
    event("strike-windup", actor, hull.pendingStrike);
  }
  function contactPose(rider) {
    const { x, s, y, heading, lean, pitch } = rider;
    return { x, s, y, heading, lean, pitch };
  }
  function sideImpulse(hull, amount, heading) {
    hull.push += amount * Math.cos(heading);
    if (nav)
      hull.pushS -= amount * Math.sin(heading);
  }
  function resolveStrike(actor, hull, target, targetHull) {
    const swing2 = hull.pendingStrike;
    if (!swing2 || state.time + 0.000000001 < swing2.contactAt)
      return;
    hull.pendingStrike = null;
    const { action: kind, ...data } = swing2;
    const range = strikeRange(actor, target), motion = strikeMotion(actor.id, kind);
    const immune = target.strikeImmuneUntil > state.time + 0.000000001 || targetHull.invincible > 0 || targetHull.recover > 0;
    const hit = !actor.airborne && !target.airborne && range.close && range.across <= motion.reach && range.side === swing2.side && !immune && !hull.tow && !targetHull.tow && !hull.recover && actor.wobbleUntil <= state.time;
    if (!hit) {
      event(kind, actor, { ...data, hit: false, reason: immune ? "immune" : "miss" });
      return;
    }
    const speeds = takeCombatHit(actor, target, swing2.side, state.time, false);
    data.actorPose = contactPose(actor);
    data.targetPose = contactPose(target);
    event(kind, actor, { ...data, hit: true, ...speeds }, swing2.label + " landed");
    const power = actor.id === "gasparilla" ? 1.25 : 1;
    sideImpulse(targetHull, swing2.side * motion.push * power * (target === state ? pushResponse : 1), actor.heading);
    damage(target, targetHull, power, 0);
    if (actor === state.rival)
      nextAiStrike = kind === "bash" ? "kick" : "bash";
    if (actor === state) {
      state.score += kind === "kick" ? 250 : 225;
      charge(0.09);
    }
  }
  function spendItem(rider) {
    const item = rider.held, human = rider === state;
    rider.held = null;
    if (item === "cafecito" || item === "doble") {
      const duration = (human ? cafeDuration : 2.4) * (item === "doble" ? 1.5 : 1);
      if (human) {
        burnDuration = duration;
        burnStrength = item === "doble" ? 1.55 : 1;
        cafeEndTick = ticks + Math.round(duration / H);
        state.boostTime = Math.max(state.boostTime, duration);
      } else {
        rider.burnDuration = duration;
        rider.burnStrength = item === "doble" ? 1.55 : 1;
      }
      rider.cafeTime = duration;
      rider.cafeHeat = 1;
    } else if (item === "citrus") {
      if (human)
        charge(0.45);
      else
        rider.charge = Math.min(1, rider.charge + 0.45);
    } else if (item === "stink") {
      state.objects.push({
        id: "cloud-" + cloudSerial++,
        kind: "stink",
        deployed: true,
        owner: human ? "player" : "rival",
        x: rider.x - 5.5 * Math.sin(rider.heading),
        s: Math.max(0, rider.s - 5.5 * Math.cos(rider.heading)),
        width: 6,
        length: 7,
        active: true,
        expires: state.time + 4
      });
    }
    event("item", rider, { item }, human ? { cafecito: "Cafecito boost", doble: "Cafecito doble", citrus: "Citrus charge", stink: "Stink bomb away" }[item] : "");
  }
  function useActions() {
    updateActions();
    const ready = state.actionReady;
    if (edges.has("super") && ready.super) {
      state.charge = 0;
      state.superTime = 7;
      event("super", state, { duration: 7 }, "SUPER");
    }
    if (edges.has("item") && ready.item)
      spendItem(state);
    const strike = edges.has("bash") ? "bash" : edges.has("kick") ? "kick" : null;
    if (!strike || state.time < strikeReady || player.pendingStrike || player.recover || player.tow || state.airborne || player.rampControls.lipGesture || state.wobbleUntil > state.time)
      return;
    strikeReady = state.time + strikeMotion(id, strike).recovery;
    windUp(state, player, state.rival, strike);
  }
  function checkGlides(rider, hull, oldX, oldS) {
    if (rider.airborne || rider.finished || hull.tow || hull.recover || hull.deck)
      return;
    for (const panel of panels) {
      if (!crossedPanel(panel, oldX, oldS, rider))
        continue;
      const duration = passGlide(rider, hull.rampControls, panel, state.time, event);
      if (rider === state)
        boost(duration, glidePower);
    }
  }
  function applyLanding(rider, hull, short) {
    const deck = hull.launch;
    const flat = Math.abs(rider.pitch) < 0.018 || rider.pitch > 0 || rider.pitch < -Math.PI / 12;
    const landingX = banks(rider.s).center + deck.laneOffset;
    const aligned = Math.abs(rider.x - landingX) <= deck.landingWidth / 2 && rider.s <= deck.landingEnd;
    const award = scoreLanding(rider, hull.rampControls, !short && !flat && aligned, state.time);
    const clean = award.bonus > 0;
    const result = award.partial ? "wobble" : clean ? "clean" : short ? "short" : "flat";
    rider.airborne = false;
    rider.speed *= award.partial ? 0.84 : clean ? 0.99 : 0.7;
    rider.y = hullWave(rider.x, rider.s, state.waveTime, fresh);
    hull.launch = null;
    hull.vy = fresh ? hull.vy * 0.3 : 0;
    if (rider === state && clean) {
      boost(award.bonus, 0.1);
      charge(0.1);
      state.score += 175;
    }
    event("landing", rider, { result, clean, objectId: deck.id, ...award }, rider === state ? result[0].toUpperCase() + result.slice(1) + " landing" : "");
  }
  const mountableToeHeight = 0.28;
  function supportOnDeck(rider, hull, deck) {
    hull.deck = deck;
    hull.bowWater = hull.sternWater = null;
    hull.pitchRate = 0;
    const slope = wedgeSlope(deck, rider.s, rider.x);
    rider.y = wedgeHeight(deck, rider.s, rider.x);
    rider.pitch = Math.atan(slope);
    rider.surface = "ramp";
    return slope;
  }
  function rideHeight(rider, hull, oldS, input) {
    rider.surface = "water";
    if (rider.airborne && hull.launch) {
      hull.airtime += H;
      advanceAerial(rider, state.time);
      rider.y += hull.vy * H - 0.5 * GRAVITY * H * H;
      hull.vy -= GRAVITY * H;
      const target = input.brake ? 0.1 : input.carve && !rider.trick?.armed ? 0 : -0.14;
      rider.pitch = mix2(hull.launchPitch, target, clamp5(-hull.vy / 4.2, 0, 1));
      const road = crossing && crossing.hullTop(rider) > -Infinity;
      const surface = hullWave(rider.x, rider.s, state.waveTime, fresh);
      if (!road && hull.vy < 0 && rider.y <= surface)
        applyLanding(rider, hull, rider.s < hull.launch.landingStart);
      if (rider.airborne)
        rider.surface = "air";
      return;
    }
    if (hull.deck && rider.s < hull.deck.s)
      hull.deck = null;
    if (!hull.deck && rider.s > oldS) {
      for (const deck2 of ramps) {
        if (rider.s >= deck2.s && rider.s < deck2.lipS && Math.abs(rider.x - deck2.x) <= deck2.width / 2 && (crosses(oldS, rider.s, deck2.s) || wedgeHeight(deck2, rider.s, rider.x) <= mountableToeHeight)) {
          hull.deck = deck2;
          break;
        }
      }
    }
    const deck = hull.deck;
    if (deck) {
      const slope = supportOnDeck(rider, hull, deck);
      if (rider.s >= deck.lipS || Math.abs(rider.x - deck.x) > deck.width / 2 + 0.2) {
        hull.deck = null;
        hull.launch = deck;
        hull.airtime = 0;
        hull.launchPitch = rider.pitch = input.brake ? 0.32 : input.carve ? 0.17 : 0.26;
        const trim = input.brake ? 1.35 : input.carve && !armedAtLip(hull.rampControls, state.time) ? 0.72 : 1.02;
        hull.vy = rider.speed * MPH * slope * trim;
        const expectedAir = (hull.vy + Math.sqrt(hull.vy ** 2 + 2 * GRAVITY * rider.y)) / GRAVITY;
        rider.trick = startAerial(deck, hull.rampControls, state.time, expectedAir, rider.s >= deck.lipS);
        rider.airborne = true;
        event("launch", rider, { objectId: deck.id });
      }
      rider.surface = rider.airborne ? "air" : "ramp";
      return;
    }
    floatHull(rider, hull, input);
  }
  function atlasBank(rider, hull, oldX, oldS) {
    const deck = hull.deck ?? hull.launch;
    const clipped = nav.contain(rider, oldX, oldS, deck?.placement && deck);
    if (hull.deck?.placement) {
      const face = hull.deck.placement;
      rider.y = wedgeHeight(face, rider.s, rider.x);
      rider.pitch = Math.atan(wedgeSlope(face, rider.s, rider.x));
    }
    const objectId = rider.atlasCursor.rampWallId;
    const contact = clipped && (objectId ?? true);
    if (clipped) {
      const dx = rider.x - oldX, ds = rider.s - oldS, travel = Math.hypot(dx, ds);
      const forward = dx * Math.sin(rider.heading) + ds * Math.cos(rider.heading);
      rider.speed = forward > travel * 0.05 ? Math.min(rider.speed, travel / (MPH * H)) : 0;
      if (rider.speed > 0.05) {
        rider.velocityHeading = Math.atan2(dx, ds);
        if (rider === state && !state.reverseSpeed)
          helm.velocity = rider.velocityHeading;
      }
      if (contact !== hull.atlasContact)
        event("glance", rider, objectId == null ? { obstacle: "bank" } : { obstacle: "ramp", objectId });
    }
    hull.atlasContact = contact;
  }
  function landingThrust(hull) {
    if (!(hull.settleUntil > state.time))
      return 1;
    return 1 - 0.8 * (hull.settleUntil - state.time) / SHORT_LANDING_SETTLE;
  }
  function atlasRideHeight(rider, hull, oldX, oldS, input) {
    const cursor = rider.atlasCursor;
    let deck = hull.launch ?? hull.deck;
    if (!deck) {
      for (const d of nav.decks) {
        if (d.placement?.active === false)
          continue;
        const p2 = nav.local(d, rider.x, rider.s);
        if (p2.along < -d.deckLength || p2.along >= 0)
          continue;
        const old2 = nav.local(d, oldX, oldS), forward2 = p2.along - old2.along;
        const yaw2 = rider.heading - d.heading, half2 = d.width / 2;
        if (forward2 <= 0 || Math.cos(yaw2) < 0.35)
          continue;
        if (Math.abs(p2.across) > half2) {
          const reach = HALF_HULL * Math.abs(Math.cos(yaw2)) + SKI_LENGTH / 2 * Math.abs(Math.sin(yaw2));
          const atLip = p2.across - p2.along * (p2.across - old2.across) / forward2;
          if (Math.abs(p2.across) > half2 + reach || Math.abs(atLip) > half2)
            continue;
        }
        if (old2.along > -d.deckLength && wedgeHeight(d.profile, p2.along, p2.across) > Math.max(0, rider.y) + HALF_HULL)
          continue;
        hull.deck = deck = d;
        if (!d.placement && cursor.branch !== d.branch)
          nav.locateOnConnector(rider, d);
        break;
      }
    }
    if (!deck) {
      rider.surface = "water";
      floatHull(rider, hull, input);
      return;
    }
    const p = nav.local(deck, rider.x, rider.s);
    if (hull.launch) {
      advanceAerial(rider, state.time);
      rider.y += hull.vy * H - 0.5 * GRAVITY * H * H;
      hull.vy -= GRAVITY * H;
      rider.pitch = clamp5(Math.atan2(hull.vy, Math.max(6, rider.speed * MPH)) * 0.6, -0.24, 0.38);
      rider.surface = "air";
      if (hull.vy >= 0 || rider.y > hullWave(rider.x, rider.s, state.waveTime, freshAt(rider)))
        return;
      const wet2 = deck.placement;
      const short = wet2 && rider.s < (wet2.landingStart ?? -Infinity);
      const inZone = wet2 ? rider.trick?.atLip && !short && rider.s <= (wet2.landingEnd ?? Infinity) && Math.abs(p.across) <= (wet2.landingWidth ?? Infinity) / 2 : p.along >= deck.span;
      const cleanWater = inZone && nav.fits(rider.x, rider.s, rider.heading);
      const award = scoreLanding(rider, hull.rampControls, cleanWater, state.time);
      if (cleanWater) {
        if (!wet2 && !cursor.clearedConnectors.includes(deck.id))
          cursor.clearedConnectors.push(deck.id);
        if (rider === state && award.bonus) {
          boost(award.bonus, 0.1);
          charge(0.1);
          state.score += 175;
        }
        rider.speed *= award.partial ? 0.84 : 0.99;
      } else if (wet2) {
        rider.speed *= award.partial ? 0.84 : 0.7;
      } else {
        const optional = deck.branch === "shortcut" && !deck.required;
        rider.speed *= optional ? 0.54 : 0.72;
        Object.assign(rider, nav.retryPose(deck, rider.speed, optional) ?? cursor.lastWet);
        if (optional)
          hull.settleUntil = state.time + SHORT_LANDING_SETTLE;
        hull.relocatedAt = state.time;
        nav.locateOnConnector(rider, deck);
        if (rider === state)
          helm.velocity = rider.velocityHeading = rider.heading;
        event("recovery", rider, { site: "connector", objectId: deck.id });
      }
      if (!wet2) {
        cursor.flightId = null;
        if (!cleanWater)
          cursor.pendingGates = [];
      }
      rider.airborne = false;
      rider.surface = "water";
      rider.pitch = 0;
      rider.y = hullWave(rider.x, rider.s, state.waveTime, freshAt(rider));
      hull.vy = hull.pitchRate = 0;
      hull.bowWater = hull.sternWater = hull.launch = null;
      let result = "short";
      if (award.partial && (wet2 || cleanWater))
        result = "wobble";
      else if (cleanWater)
        result = "clean";
      else if (wet2 && !short)
        result = "flat";
      const notice = {
        clean: "Clean landing",
        flat: "Flat landing",
        wobble: "Wobbly landing",
        short: wet2 ? "Short landing" : "Short jump · take another run"
      }[result];
      event("landing", rider, { objectId: deck.id, clean: result === "clean", result, ...award }, rider === state ? notice : "");
      return;
    }
    const old = nav.local(deck, oldX, oldS), half = deck.width / 2;
    const travel = p.along - old.along;
    const across = p.along >= 0 && travel > 0 ? old.across - old.along * (p.across - old.across) / travel : p.across;
    const enteringSide = p.along < 0 && Math.abs(old.across) > half && Math.abs(p.across) < Math.abs(old.across);
    const leftSide = Math.abs(across) > half && !enteringSide;
    if (deck.placement && leftSide && Math.abs(old.across) <= half && rider.y > mountableToeHeight) {
      hull.deck = null;
      hull.launch = deck;
      hull.vy = 0;
      rider.airborne = true;
      rider.surface = "air";
      return;
    }
    const behindToe = p.along < -deck.deckLength - (deck.placement ? 0 : 0.1);
    if (leftSide || behindToe || deck.placement?.active === false) {
      hull.deck = null;
      rider.surface = "water";
      floatHull(rider, hull, input);
      return;
    }
    rider.surface = "ramp";
    rider.y = wedgeHeight(deck.profile, p.along, p.across);
    rider.pitch = Math.atan(wedgeSlope(deck.profile, p.along, p.across));
    hull.bowWater = hull.sternWater = null;
    hull.pitchRate = 0;
    if (p.along < 0)
      return;
    hull.deck = null;
    hull.launch = deck;
    rider.airborne = true;
    rider.surface = "air";
    if (!deck.placement)
      cursor.flightId = deck.id;
    const forward = Math.max(0, rider.speed * MPH * Math.cos(rider.heading - deck.heading));
    hull.vy = forward * Math.tan(rider.pitch);
    const duration = (hull.vy + Math.sqrt(hull.vy ** 2 + 2 * GRAVITY * rider.y)) / GRAVITY;
    rider.trick = startAerial(deck, hull.rampControls, state.time, duration, true);
    event("launch", rider, deck.placement ? { objectId: deck.id } : { objectId: deck.id, branch: deck.branch });
  }
  function floatHull(rider, hull, input) {
    const t = state.waveTime;
    if (!freshAt(rider)) {
      hull.bowWater = hull.sternWater = null;
      const damp = input.carve ? 0.5 : 1;
      const wave = hullWave(rider.x, rider.s, t, false);
      rider.y = wave * damp;
      const dx2 = nav ? 1.4 * Math.sin(rider.heading) : 0, ds2 = nav ? 1.4 * Math.cos(rider.heading) : 1.4;
      rider.pitch = damp * (hullWave(rider.x + dx2, rider.s + ds2, t, false) - wave) / 1.4;
      return;
    }
    const arm = SKI_LENGTH * 0.36;
    const dx = arm * Math.sin(rider.heading), ds = arm * Math.cos(rider.heading);
    const other = rider === state ? state.rival : state;
    const ridesWake = drag || circuit;
    const bow = waveHeight(rider.x + dx, -rider.s - ds, t) + (ridesWake ? otherHullWakeHeight(other, rider.x + dx, rider.s + ds) : 0);
    const stern = waveHeight(rider.x - dx, -rider.s + ds, t) + (ridesWake ? otherHullWakeHeight(other, rider.x - dx, rider.s - ds) : 0);
    const bowVelocity = hull.bowWater === null ? 0 : (bow - hull.bowWater) / H;
    const sternVelocity = hull.sternWater === null ? 0 : (stern - hull.sternWater) / H;
    hull.bowWater = bow;
    hull.sternWater = stern;
    const crouch = !!input.carve;
    const plane = clamp5(rider.speed / (nav ? 78 : baseCap), 0, 1);
    const thrust = input.throttle || rider === state.rival ? plane : 0;
    const stiffness = crouch ? 46 : 108 + 26 * thrust;
    const damping = crouch ? 20 : 13;
    const draft = crouch ? -0.082 : -0.029;
    const trim = 0.027 * thrust - (crouch ? 0.015 : 0);
    const equilibrium = draft + 0.018 * thrust;
    const lever = arm * Math.cos(rider.pitch);
    const tilt = arm * Math.sin(rider.pitch);
    const stillDepth = GRAVITY / stiffness + equilibrium - rider.y;
    const pitchError = arm * trim - tilt;
    const pitchVelocity = lever * hull.pitchRate;
    const entrainment = crouch ? 0.42 : 0.65;
    const front = waterSupport(stillDepth + bow + pitchError, stiffness, entrainment * bowVelocity - hull.vy - pitchVelocity, damping);
    const rear = waterSupport(stillDepth + stern - pitchError, stiffness, entrainment * sternVelocity - hull.vy + pitchVelocity, damping);
    hull.vy += ((front + rear) * 0.5 - GRAVITY) * H;
    hull.pitchRate += (front - rear) * 0.5 * lever / (arm * arm * 0.82) * H;
    rider.y += hull.vy * H;
    rider.pitch += hull.pitchRate * H;
  }
  function steerPlayer(input, controls) {
    if (state.loop?.returning && !state.reverseSpeed) {
      const angle = returnBow(state, input, H);
      helm.velocity = state.velocityHeading = angle;
      return angle;
    }
    return updateSteering(state, helm, controls, circuit ? 0 : tangent(state.s), freshAt(state), !!circuit, H);
  }
  function bankLimit(rider) {
    const cs = Math.cos(rider.heading), sn = Math.sin(rider.heading);
    let left = -Infinity, right = Infinity;
    for (const ahead of [-SKI_LENGTH / 2, SKI_LENGTH / 2])
      for (const lateral of [-HALF_HULL, HALF_HULL]) {
        const dx = ahead * sn + lateral * cs, ds = ahead * cs - lateral * sn;
        const bank = banks(clamp5(rider.s + ds, 0, course.length));
        left = Math.max(left, bank.left - dx);
        right = Math.min(right, bank.right - dx);
      }
    return clamp5(rider.x, left + 0.001, right - 0.001);
  }
  function contactLimit(rider) {
    if (nav)
      return rider.x;
    return guidedHullX(requiredRamp, rider, HALF_HULL, SKI_LENGTH / 2, bankLimit(rider));
  }
  function bankContact(angle) {
    const b = banks(state.s);
    const limit2 = bankLimit(state);
    const side = Math.sign(state.x - limit2);
    if (side && enterPoolFlight(state, player, angle))
      return;
    if (side && side !== bankSide && !state.airborne) {
      const incident = circuit ? Math.asin(Math.abs(Math.sin(angle - tangent(state.s)))) : Math.abs(angle - tangent(state.s));
      const kind = incident > Math.PI / 6 ? "head-on" : incident > 0.18 ? "glance" : "scrape";
      const retained = kind === "head-on" ? 0.82 : kind === "glance" ? 0.9 : 0.95;
      if (fresh)
        player.vy += Math.min(2.4, state.speed * MPH * Math.sin(incident) * 0.13);
      state.speed *= retained;
      if (kind === "head-on")
        breakCarve();
      event(kind, state, { obstacle: "bank", side, retained }, kind === "head-on" ? "Bank slide" : "");
    }
    if (side) {
      state.x = limit2;
      if (!circuit && side * helm.travelYaw > 0)
        helm.travelYaw *= 0.55;
    }
    if (side || Math.min(state.x - b.left, b.right - state.x) > HALF_HULL + 0.35)
      bankSide = side;
  }
  function rememberCrossing(rider, hull) {
    const path = hull.crossingPath;
    const nearRoad = crossing && rider.s >= crossing.near && rider.s <= crossing.far;
    if (!nearRoad && !pools.length) {
      path.length = 0;
      return;
    }
    if (!nearRoad && !rider.airborne && !hull.deck)
      path.length = 0;
    const last = path.at(-1);
    if (!last || Math.hypot(rider.s - last.s, rider.x - last.x) > 0.05 || rider.airborne && Math.abs(rider.y - last.y) > 0.05) {
      path.push({ s: rider.s, x: rider.x, y: rider.y, pitch: rider.pitch, heading: rider.heading, airborne: rider.airborne });
    }
  }
  function enterPoolFlight(rider, hull, angle) {
    if (!rider.airborne || !hull.launch || !pools.length)
      return false;
    const vx = rider.speed * MPH * Math.sin(angle) + hull.push, vs = rider.speed * MPH * Math.cos(angle);
    const y = rider.y + hull.vy * H - 0.5 * GRAVITY * H * H, vy = hull.vy - GRAVITY * H;
    for (const pool of pools) {
      if (y < pool.waterY || Math.abs(rider.s - pool.s) > 65)
        continue;
      const time = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * (y - pool.waterY))) / GRAVITY;
      const x = rider.x + vx * time, s = rider.s + vs * time;
      if (Math.abs(x - pool.x) > pool.width / 2 || Math.abs(s - pool.s) > pool.length / 2)
        continue;
      hull.poolFlight = { pool, vx, vs };
      return true;
    }
    return false;
  }
  function beginExtraction(rider, hull, site, objectId) {
    const path = hull.crossingPath;
    if (site === "road") {
      const ramp = ramps.find((o) => o.required) || ramps.find((o) => o.s < gap[0] && o.landingStart >= gap[1]);
      const safeRunUp = (ramp?.s ?? gap[0] - 16) - 45;
      const index = path.findLastIndex((p) => !p.airborne && p.s <= safeRunUp);
      if (index > 0)
        path.splice(0, index);
    }
    const safe = path[0] ?? rider;
    let length = 0, from = rider;
    for (let i = path.length - 1;i >= 0; i--) {
      const to = path[i];
      length += Math.hypot(to.s - from.s, to.x - from.x, to.y - from.y);
      from = to;
    }
    const item = rider.held ?? null, superTaken = Math.min(rider.charge ?? 0, book_default.courtesy.superFractionOfFullBar);
    const tab = !item && !superTaken ? book_default.courtesy.emptyTabEntries : 0;
    rider.held = null;
    if (superTaken)
      rider.charge -= superTaken;
    const incident = (hull.citations ?? 0) + 1;
    hull.citations = incident;
    rider.extraction = { incident, site, objectId, item, superTaken, tab, started: state.time, safeS: safe.s, safeX: safe.x };
    hull.tow = { speed: length / 1.68, hold: 0.52 };
    hull.deck = hull.launch = hull.poolFlight = null;
    rider.speed = 0;
    rider.surface = "tow";
    damage(rider, hull, 1);
    if (!rider.rings)
      hull.recover = 0;
    rider.trick = null;
    if (rider === state) {
      state.reverseSpeed = 0;
      breakCarve();
    }
    event("head-on", rider, { obstacle: site === "road" ? "crossing" : "pool", objectId });
    event("official-citation", rider, { ...rider.extraction });
  }
  function towCrossing(rider, hull) {
    if (hull.poolFlight) {
      const { pool, vx, vs } = hull.poolFlight;
      rememberCrossing(rider, hull);
      const step2 = Math.min(H, (hull.vy + Math.sqrt(hull.vy * hull.vy + 2 * GRAVITY * Math.max(0, rider.y - pool.waterY))) / GRAVITY);
      rider.x += vx * step2;
      rider.s += vs * step2;
      rider.y += hull.vy * step2 - 0.5 * GRAVITY * step2 * step2;
      hull.vy -= GRAVITY * step2;
      if (step2 < H || rider.y <= pool.waterY) {
        rider.y = pool.waterY;
        beginExtraction(rider, hull, "pool", pool.id);
      }
      return true;
    }
    const tow = hull.tow;
    if (!tow)
      return false;
    rider.surface = "tow";
    rider.speed = 0;
    if ((tow.hold -= H) > 0)
      return true;
    const path = hull.crossingPath;
    let distance = tow.speed * H;
    while (path.length) {
      const p = path.at(-1), length = Math.hypot(p.s - rider.s, p.x - rider.x, p.y - rider.y);
      const t = length === 0 ? 1 : Math.min(1, distance / length);
      for (const key of ["s", "x", "y", "pitch", "heading"])
        rider[key] = mix2(rider[key], p[key], t);
      rider.airborne = p.airborne;
      distance = Math.max(0, distance - length * t);
      if (t < 1)
        break;
      path.pop();
    }
    if (!path.length) {
      const citation = rider.extraction;
      if (!rider.rings)
        hull.hp = rider.rings = 3;
      hull.tow = rider.extraction = null;
      hull.invincible = 0.65;
      hull.vy = hull.pitchRate = hull.push = 0;
      hull.bowWater = hull.sternWater = null;
      rider.airborne = false;
      rider.surface = "water";
      rider.pitch = 0;
      rider.heading = tangent(rider.s);
      rider.speed = 23;
      rider.y = hullWave(rider.x, rider.s, state.waveTime, fresh);
      if (rider === state) {
        helm = newSteering(rider.heading, H);
        state.carveHopHeight = state.hullLean = state.lean = 0;
        state.velocityHeading = rider.heading;
      }
      event("recovery", rider, {
        obstacle: citation.site === "road" ? "crossing" : "pool",
        site: citation.site,
        incident: citation.incident,
        safeS: citation.safeS,
        heading: rider.heading,
        speed: rider.speed,
        elapsed: state.time - citation.started
      }, rider === state ? "Moretti · Back in the canal" : "");
    }
    return true;
  }
  function crossingContact(rider, hull, oldS) {
    if (!crossing || hull.tow || rider.y - 0.13 >= crossing.hullTop(rider))
      return;
    const previous = hull.crossingPath.at(-1);
    if (previous)
      Object.assign(rider, previous);
    else
      rider.s = oldS;
    beginExtraction(rider, hull, "road", "crossing");
  }
  function guideRamp(rider) {
    const edge = guidedHullX(requiredRamp, rider, HALF_HULL, SKI_LENGTH / 2);
    if (edge !== rider.x) {
      const side = Math.sign(rider.x - edge);
      if (rider === state && !circuit && side * helm.travelYaw > 0)
        helm.travelYaw *= 0.75;
      rider.x = edge;
    }
  }
  function advance(rider, distance) {
    if (circuit) {
      rider.s += distance;
      return;
    }
    const remaining = course.length - rider.s;
    if (distance > 0 && distance >= remaining && rider.finishTime === null) {
      rider.finishTime = state.time - H + H * remaining / distance;
    }
    rider.s = Math.min(course.length, rider.s + distance);
  }
  function solidContact(rider, hull, oldX, oldS) {
    if (hull.tow)
      return;
    const from = { x: oldX, s: oldS };
    let touched = null;
    for (const o of solids) {
      if (o.active === false || rider.airborne && rider.y - 0.25 > (o.topY ?? (o.kind === "lift" ? 3.45 : o.kind === "dock" ? 1.23 : 0.7)))
        continue;
      if (o.ramp) {
        const deck = o.ramp;
        if (hull.deck === deck || hull.launch === deck)
          continue;
        const nearX = clamp5(deck.x, Math.min(oldX, rider.x) - HALF_HULL, Math.max(oldX, rider.x) + HALF_HULL);
        const upper = wedgeHeight(deck, Math.max(oldS, rider.s) + 1.6, nearX);
        if (upper < 0.33 || rider.y - 0.12 >= upper)
          continue;
        const half = deck.width / 2, outside = Math.abs(oldX - deck.x) - half;
        if (!rider.airborne && !hull.deck && outside > 0 && rider.s > oldS && rider.s < deck.lipS) {
          const side2 = Math.sign(oldX - deck.x), inward = (oldX - rider.x) * side2;
          if (inward > 0) {
            const fraction = Math.min(1, outside / inward);
            const edgeS = mix2(oldS, rider.s, fraction);
            if (wedgeHeight(deck, edgeS, deck.x + side2 * half) <= mountableToeHeight) {
              if (inward >= outside && rider.s >= deck.s)
                supportOnDeck(rider, hull, deck);
              continue;
            }
          }
        }
      }
      const hit = sweepHull(o, from, rider);
      if (!hit)
        continue;
      if (o.kind === "post") {
        o.active = false;
        rider.speed *= 0.85;
        if (rider === state)
          state.score += 75;
        event("post", rider, { objectId: o.id }, rider === state ? "Post broken" : "");
        continue;
      }
      const b = nav ? null : banks(hit.s);
      const away = Math.sign(rider.x - o.x) || (nav ? 1 : Math.sign(b.center - o.x)) || 1;
      const tangent2 = !hit.tailTip && (o.kind === "gator" || o.kind === "obstacle") && Math.abs(hit.ns) > 0.55 ? Math.sign(hit.ns) * away * Math.min(4.4, 0.14 * rider.speed) * H : 0;
      rider.x = nav ? hit.x + tangent2 * hit.ns : clamp5(hit.x + tangent2 * hit.ns, b.left + HALF_HULL, b.right - HALF_HULL);
      rider.s = hit.s - tangent2 * hit.nx;
      if (hull.lastSolid === o.id && hull.solidUntil > state.time) {
        touched = o.id;
        continue;
      }
      const glance = hit.incidence < 0.5 || hit.tailTip === true, side = Math.sign(rider.x - o.x) || Math.sign(-o.x) || 1;
      rider.speed *= glance ? 0.84 : 0.62;
      if (!hit.tailTip)
        hull.push += side * (glance ? 3 : 5) * (o.kind === "gator" ? 0.64 : 1) * (rider === state ? pushResponse : 1);
      if (!glance) {
        damage(rider, hull, 1);
        if (rider === state)
          breakCarve();
      }
      event(glance ? "glance" : "head-on", rider, { obstacle: o.kind, objectId: o.id }, rider === state ? glance ? "Glancing hit" : "Hull hit" : "");
      touched = o.id;
    }
    if (touched) {
      rider.x = contactLimit(rider);
      settleWaterStructureContact(solids, rider, contactLimit);
      hull.lastSolid = touched;
      hull.solidUntil = state.time + 0.25;
    }
  }
  function drivePlayer(input) {
    state.carveBoostTime = Math.max(0, state.carveBoostTime - H);
    const previous = { oldS: state.s, oldX: state.x };
    if (towCrossing(state, player))
      return previous;
    rememberCrossing(state, player);
    const steer = clamp5(Number(input.steer) || 0, -1, 1);
    const zone = !state.airborne && state.objects.find((o) => o.active && (o.kind === "weeds" || o.kind === "slick") && contains(o, state.s, state.x));
    const brake = pedal(input.brake);
    const snap = carve(input, steer);
    const reverse = pedal(input.reverse);
    const hardOver = !state.airborne && !player.deck && !player.recover && brake >= 0.8 && Math.abs(steer) >= 0.95;
    if (!hardOver)
      helm.pivotStartedAt = null;
    else
      helm.pivotStartedAt ??= state.time;
    const brakingToReverse = reverse && !pedal(input.throttle);
    const pivot = hardOver && !(brakingToReverse && (state.speed < 5 || state.time - helm.pivotStartedAt >= 1));
    const ordinaryBoost = Math.max(state.superTime > 0 ? 0.1 : 0, ...boosts.keys());
    const heat = state.cafeHeat * burnStrength;
    const power = Math.max(ordinaryBoost, heat * (id === "cafecito" ? 0.48 : 0.32));
    const waterLine = slipstream?.response(state, state, input, H, event);
    const ratedSpeed = nav ? state.topSpeed : topSpeed;
    const rentalLimit = nav && id === "springbreaker" ? ratedSpeed : governor;
    const cap = purseFactor(state) * Math.min(rentalLimit, ratedSpeed * (1 + Math.max(power, waterLine?.slingPower ?? 0))) * (zone?.kind === "weeds" ? 0.95 : 1) * (waterLine?.efficiency ?? 1);
    const throttle = Math.max(pedal(input.throttle), power > 0 ? 1 : 0);
    const scrub = !state.carveSide && !state.airborne && state.speed > 0.8 * ratedSpeed ? clamp5((Math.abs(steer) - 0.78) / 0.22, 0, 1) : 0;
    const friction = state.speed * 0.015 * scrub;
    helm.scrubMPH = clamp5(helm.scrubMPH + H * (friction - 8 * (1 - scrub)), 0, ratedSpeed * 0.08);
    if (!pivot)
      helm.pivotSpeed = null;
    if (pivot) {
      helm.pivotSpeed ??= state.speed;
      state.speed = approach2(state.speed, Math.min(state.speed, 0.45 * helm.pivotSpeed), H * helm.pivotSpeed);
    } else if (brake || player.recover)
      state.speed = approach2(state.speed, player.recover ? Math.min(24, state.speed) : 0, H * 36 * (player.recover ? 1 : brake));
    else if (throttle && !state.reverseSpeed) {
      const launch = id === "couple" ? 0.62 + 0.38 * clamp5(state.speed / 50, 0, 1) : 1;
      const thrust = Math.max(6, 24.3 - 0.225 * state.speed) * launch * (zone?.kind === "weeds" ? 0.8 : 1);
      const extraThrust = Math.max(65 * ordinaryBoost, heat * (id === "cafecito" ? 108 : 68));
      const pull = (thrust * (waterLine?.thrust ?? 1) + extraThrust + (waterLine?.extra ?? 0)) * landingThrust(player);
      const limit2 = cap - helm.scrubMPH;
      const accel = state.speed > limit2 ? heat ? 24 : 12 : Math.max(0, throttle * pull - friction);
      state.speed = approach2(state.speed, limit2, H * accel);
    } else
      state.speed = approach2(state.speed, 0, H * (2.3 + state.speed * 0.065 + friction));
    const astern = !state.speed && !player.recover && !state.airborne && !pivot && !pedal(input.throttle) ? 6 * reverse : 0;
    state.reverseSpeed = state.speed || player.recover || state.airborne ? 0 : approach2(state.reverseSpeed, astern, H * (astern ? 9 : 18));
    const angle = steerPlayer(input, { steer, snap, pivot, grip: zone?.kind === "slick" ? 0.6 : 1 }) + player.combatYaw;
    state.heading += player.combatYaw;
    let { s: oldS, x: oldX } = state;
    const travelSpeed = state.speed - state.reverseSpeed;
    const northStep = H * (travelSpeed * MPH * Math.cos(angle) + player.pushS);
    advance(state, nav ? northStep : Math.max(-state.s, northStep));
    state.x += H * (travelSpeed * MPH * Math.sin(angle) + player.push);
    if (!nav)
      bankContact(angle);
    guideRamp(state);
    state.y -= state.carveHopHeight;
    if (nav)
      atlasRideHeight(state, player, oldX, oldS, input);
    else
      rideHeight(state, player, oldS, input);
    if (player.relocatedAt === state.time) {
      oldX = state.x;
      oldS = state.s;
    }
    if (player.deck || state.airborne)
      helm.hopAt = -Infinity;
    state.carveHopHeight = hopHeight(state.time - helm.hopAt);
    state.y += state.carveHopHeight;
    state.surface = state.airborne ? "air" : player.deck ? "ramp" : zone?.kind || "water";
    solidContact(state, player, oldX, oldS);
    crossingContact(state, player, oldS);
    const dx = state.x - oldX, ds = state.s - oldS;
    if (!player.tow && Math.hypot(dx, ds) > 0.0001)
      state.velocityHeading = Math.atan2(dx, ds);
    return { oldS, oldX };
  }
  function separateSkis(oldX, oldS, oldHeading, rivalX, rivalS, rivalHeading) {
    const r = state.rival;
    if (nav && r.finished)
      return;
    if (shoulderLatched && !sweepHull({ x: r.x, s: r.s, yaw: r.heading, width: 1.72, length: 3.5 }, state, state))
      shoulderLatched = false;
    if (Math.abs(r.s - state.s) > 5 || Math.abs(r.x - state.x) > 4 || Math.abs(r.y - state.y) > 0.76 || player.tow || rivalHull.tow)
      return;
    const shape = { x: r.x, s: r.s, yaw: r.heading, width: HALF_HULL * 2, length: SKI_LENGTH };
    const relativeStart = { x: oldX + r.x - rivalX, s: oldS + r.s - rivalS };
    const contact = sweepHull(shape, relativeStart, state);
    if (!contact)
      return;
    if (!shoulderLatched && !player.pendingStrike && !rivalHull.pendingStrike && !player.recover && !rivalHull.recover && shoulderContact(state, r, contact, state.time)) {
      state.shoulderBoostUntil = r.shoulderBoostUntil = state.time + 0.3;
      boost(0.3, 0.09);
      event("shoulder-boost", state, { target: "rival", duration: 0.3 });
    }
    shoulderLatched = true;
    const weight = r.finished ? 1 : id === "couple" ? 0.23 : 0.5;
    const dx = contact.x - state.x, ds = contact.s - state.s;
    state.s = clamp5(state.s + ds * weight, 0, course.length);
    r.s = clamp5(r.s - ds * (1 - weight), 0, course.length);
    state.x += dx * weight;
    r.x -= dx * (1 - weight);
    const px = state.x, rx = r.x;
    state.x = contactLimit(state);
    r.x = contactLimit(r);
    const pClip = px - state.x, rClip = rx - r.x;
    if (pClip) {
      r.x -= pClip;
      r.x = contactLimit(r);
    }
    if (rClip) {
      state.x -= rClip;
      state.x = contactLimit(state);
    }
    if (ds < -0.003 && state.speed > r.speed + 1)
      state.speed = approach2(state.speed, r.speed, H * 38);
    if (ds > 0.003 && r.speed > state.speed + 1)
      r.speed = approach2(r.speed, state.speed, H * 38);
    solidContact(state, player, oldX, oldS);
    solidContact(r, rivalHull, rivalX, rivalS);
    crossingContact(state, player, oldS);
    crossingContact(r, rivalHull, rivalS);
    if (player.tow || rivalHull.tow)
      return;
    const playerBehind = (state.s - r.s) * Math.cos(state.heading) + (state.x - r.x) * Math.sin(state.heading) < 0;
    for (let attempt = 0;attempt < 4; attempt++) {
      shape.x = r.x;
      shape.s = r.s;
      const overlap = sweepHull(shape, state, state);
      if (!overlap)
        return;
      const movePlayer = r.finished || attempt % 2 === 0 === playerBehind;
      const boat = movePlayer ? state : r, hull = movePlayer ? player : rivalHull;
      const { x: fromX, s: fromS } = boat;
      const sign = movePlayer ? 1 : -1;
      boat.x += sign * (overlap.x - state.x);
      boat.s = clamp5(boat.s + sign * (overlap.s - state.s), 0, course.length);
      boat.x = contactLimit(boat);
      solidContact(boat, hull, fromX, fromS);
      crossingContact(boat, hull, fromS);
      if (hull.tow)
        return;
    }
    shape.x = r.x;
    shape.s = r.s;
    if (sweepHull(shape, state, state)) {
      Object.assign(state, { x: oldX, s: oldS, heading: oldHeading });
      Object.assign(r, { x: rivalX, s: rivalS, heading: rivalHeading });
    }
  }
  function passBlockingHull(r, axis) {
    const oncoming = circuit && Math.cos(state.heading - r.heading) < -0.65;
    if (r.airborne || state.airborne || player.tow || !passing && state.speed > 14 && !oncoming) {
      passing = null;
      return null;
    }
    const bearing = passing?.bearing ?? (circuit ? r.heading : axis);
    const fx = Math.sin(bearing), fs = Math.cos(bearing);
    const dx = state.x - r.x, ds = state.s - r.s;
    const ahead = dx * fx + ds * fs, across = dx * fs - ds * fx;
    const closingSpeed = r.speed + (oncoming ? state.speed : 0);
    const reach = SKI_LENGTH + 0.95 * closingSpeed * MPH;
    if (ahead < (passing ? -SKI_LENGTH - 1 : 0.5) || ahead > reach + (passing ? 6 : 0) || Math.abs(across) > (passing ? 8 : 2.7)) {
      passing = null;
      return null;
    }
    const skew = state.heading - bearing;
    const laneWidth = HALF_HULL * (1 + Math.abs(Math.cos(skew))) + SKI_LENGTH / 2 * Math.abs(Math.sin(skew)) + 1.05;
    if (!passing) {
      const preferred = Math.sign(-across) || Math.sign(nav ? -state.atlasCursor.lateralM : (banks(state.s).center - state.x) * fs) || 1;
      for (const side of [preferred, -preferred]) {
        const x = state.x + side * laneWidth * fs, s = state.s - side * laneWidth * fx;
        const entry = { x: x - SKI_LENGTH * fx, s: s - SKI_LENGTH * fs };
        const exit = { x: x + SKI_LENGTH * fx, s: s + SKI_LENGTH * fs, heading: bearing };
        const beam2 = HALF_HULL * Math.abs(fs) + SKI_LENGTH / 2 * Math.abs(fx) + 0.35;
        if (![entry, exit].every((p) => {
          if (nav)
            return nav.fits(p.x, p.s, bearing);
          const bank = raceChannelAt(course, p.s);
          return bank && p.x - beam2 >= bank.left && p.x + beam2 <= bank.right;
        }))
          continue;
        if (solids.some((o) => o.active !== false && sweepHull(o, entry, exit)))
          continue;
        passing = { bearing, side };
        break;
      }
      if (!passing)
        return null;
    }
    const lateral = across + passing.side * laneWidth;
    const look = clamp5(ahead - SKI_LENGTH, 2, 9);
    return clamp5(angleDifference(bearing + Math.atan2(lateral, look), r.heading) * 1.9, -1, 1);
  }
  function driveRival() {
    const r = state.rival;
    const gapM = raceMeters(state, circuit) - raceMeters(r, circuit);
    r.assist = rivalOnCamera?.(r) === false ? Math.sign(gapM) * 0.05 * clamp5((Math.abs(gapM) - 30) / 65, 0, 1) : 0;
    if (r.finished || towCrossing(r, rivalHull))
      return;
    rememberCrossing(r, rivalHull);
    r.cafeTime = Math.max(0, r.cafeTime - H);
    r.cafeHeat = r.cafeTime / (r.burnDuration || 2.4);
    r.superTime = Math.max(0, r.superTime - H);
    if (r.held && state.time - r.heldAt >= 1.65 && !r.airborne && !rivalHull.recover && (r.held !== "stink" || Math.hypot(state.s - r.s, state.x - r.x) < 35))
      spendItem(r);
    if (r.charge >= 1 && !r.superTime) {
      r.charge = 0;
      r.superTime = 7;
      event("super", r, { duration: 7 });
    }
    const rivalPower = Math.max(r.cafeHeat * (r.burnStrength || 1) * 0.32, r.superTime > 0 ? 0.1 : 0);
    let { s: oldS, x: oldX } = r;
    const b = nav ? null : banks(r.s), axis = nav ? nav.sample(r.atlasCursor.routeM, r.atlasCursor.branch).heading : tangent(r.s);
    const passSteer = passBlockingHull(r, axis);
    const near = !r.finished && passSteer === null && (nav ? Math.hypot(state.s - r.s, state.x - r.x) : Math.abs(state.s - r.s)) < 4.5 && !state.airborne && !r.airborne;
    const liningUp = near && state.time >= aiStrikeReady - 1 && state.speed > 16 && !rivalHull.recover;
    const shoulder = r.shoulderBoostUntil > state.time ? 0.09 : 0;
    if (circuit) {
      const input = nav ? nav.pilot(r) : circuitPilot(r);
      if (passSteer !== null) {
        input.steer = passSteer;
        input.carve = Math.abs(input.steer) > 0.24;
      }
      const waterLine = slipstream.response(state, r, { throttle: !rivalHull.recover, steer: input.steer }, H, event);
      const cap = purseFactor(r) * (1 + Math.max(rivalPower, waterLine.slingPower));
      const pace = input.pace * (r.glideTime > 0 ? 1 + glidePower : 1) * cap * (1 + shoulder) * (1 + r.assist) * waterLine.efficiency * (rivalHull.recover ? 0.66 : 1);
      const thrust = (Math.max(6, 24.1 - r.speed * 0.225) + 65 * (shoulder + rivalPower)) * waterLine.thrust + waterLine.extra;
      r.speed = approach2(r.speed, pace, H * (r.speed > pace ? 36 : thrust * landingThrust(rivalHull)));
      if (r.loop.returning)
        returnBow(r, input, H);
      else
        turnHull(r, input.steer, input.carve, H, r.turnRateMultiplier);
      r.heading += rivalHull.combatYaw;
      r.lean = follow(r.lean, input.steer, 12);
      const nextX = r.x + H * (r.speed * MPH * Math.sin(r.heading) + rivalHull.push);
      r.x = nav ? nextX : clamp5(nextX, b.left + HALF_HULL, b.right - HALF_HULL);
      advance(r, H * (r.speed * MPH * Math.cos(r.heading) + rivalHull.pushS));
    } else {
      const deck = ramps.find((o) => r.s >= o.s - 35 && r.s <= o.lipS + 3);
      const lane = b.center + Math.min(2.1, b.width / 4);
      const plan = drag?.rivalPlan(state, b, deck);
      const targetX = deck ? deck.x : liningUp ? state.x : plan?.lane ?? lane;
      if (plan && plan.action !== state.drag.rivalAction) {
        state.drag.rivalAction = plan.action;
        if (plan.action !== "race")
          event("rival-opening", r, { action: plan.action });
      }
      const waterLine = drag?.response(state, r, { throttle: !rivalHull.recover, steer: passSteer ?? Math.sign(targetX - r.x) }, H, event);
      const dragCap = purseFactor(r) * (1 + Math.max(rivalPower, waterLine?.slingPower ?? 0));
      const pace = rivalHull.recover ? 22 : (r.glideTime > 0 ? 1 + glidePower : 1) * dragCap * (baseCap + (rivalId === "mick" ? 2.5 : 0) - 1.2) * (1 + shoulder) * (plan?.efficiency ?? 1) * (waterLine?.efficiency ?? 1) * (1 + r.assist);
      const motor = Math.max(6, 24.1 - r.speed * 0.225) + 65 * (shoulder + rivalPower);
      r.speed = approach2(r.speed, pace, H * (plan && r.speed > pace ? 19 : motor * (waterLine?.thrust ?? 1) + (waterLine?.extra ?? 0)));
      const speed = r.speed * MPH;
      let vx, forward;
      if (passSteer !== null) {
        const heading = turnHull(r, passSteer, Math.abs(passSteer) > 0.24, H);
        vx = speed * Math.sin(heading);
        forward = speed * Math.cos(heading);
      } else {
        const steeringVelocity = speed * Math.sin(axis) + clamp5(2.5 * (targetX - r.x), -5, 5);
        vx = drag ? clamp5(steeringVelocity, -0.76 * speed, 0.76 * speed) : steeringVelocity;
        forward = drag ? Math.sqrt(Math.max(0, speed ** 2 - vx ** 2)) : speed * Math.cos(axis);
        r.heading = Math.atan2(vx + rivalHull.push, Math.max(1, forward));
      }
      if (rivalHull.combatYaw) {
        const cs = Math.cos(rivalHull.combatYaw), sn = Math.sin(rivalHull.combatYaw);
        [vx, forward] = [vx * cs + forward * sn, forward * cs - vx * sn];
        r.heading += rivalHull.combatYaw;
      }
      r.x = clamp5(r.x + H * (vx + rivalHull.push), b.left + HALF_HULL, b.right - HALF_HULL);
      advance(r, H * forward);
    }
    if (!nav && r.x !== bankLimit(r) && !enterPoolFlight(r, rivalHull, r.heading))
      r.x = bankLimit(r);
    guideRamp(r);
    if (nav)
      atlasRideHeight(r, rivalHull, oldX, oldS, {});
    else
      rideHeight(r, rivalHull, oldS, {});
    if (rivalHull.relocatedAt === state.time) {
      oldX = r.x;
      oldS = r.s;
    }
    solidContact(r, rivalHull, oldX, oldS);
    crossingContact(r, rivalHull, oldS);
    if (liningUp && state.time >= aiStrikeReady && !rivalHull.pendingStrike && !rivalHull.tow && !player.tow && r.wobbleUntil <= state.time && strikeRange(r, state).close) {
      windUp(r, rivalHull, state, nextAiStrike);
      aiStrikeReady = state.time + 0.95;
    }
  }
  function scoreCircuit(rider, oldX, oldS) {
    if (nav) {
      const passed2 = rider.loop.passed;
      nav.score(rider, oldX, oldS, state.time, H, event);
      rider.topSpeed = atlasTopSpeed(rider);
      if (rider === state && rider.loop.passed > passed2) {
        charge(0.12);
        state.score += 50;
      }
      return;
    }
    const [south, north2] = circuit.limits;
    if (!rider.loop.returning && (rider.s < south || rider.s > north2)) {
      rider.loop.returning = true;
      event("off-course", rider, { gate: rider.loop.next.name }, rider === state ? "Outside circuit · Turn back" : "");
    }
    if (rider.loop.returning) {
      rider.loop.distance = Math.hypot(rider.x - rider.loop.next.x, rider.s - rider.loop.next.s);
      if (rider.s > south + 3 && rider.s < north2 - 3)
        rider.loop.returning = false;
      return;
    }
    const passed = rider.loop.passed;
    checkGate(rider, oldX, oldS, circuit, state.time, H, event);
    if (rider === state && rider.loop.passed > passed) {
      charge(0.12);
      state.score += 50;
    }
  }
  function objects(oldS, oldX) {
    for (const o of state.objects) {
      if (!o.active)
        continue;
      if (o.deployed) {
        if (state.time >= o.expires)
          o.active = false;
        else {
          const actor = o.owner === "rival" ? state.rival : state, victim = actor === state ? state.rival : state;
          const hull = victim === state ? player : rivalHull;
          if (!victim.finished && !victim.airborne && !hull.tow && contains(o, victim.s, victim.x)) {
            o.active = false;
            if (victim.strikeImmuneUntil <= state.time + 0.000000001 && !hull.invincible && !hull.recover) {
              const side = Math.sign((victim.x - o.x) * Math.cos(victim.heading) - (victim.s - o.s) * Math.sin(victim.heading)) || 1;
              const speeds = takeCombatHit(actor, victim, side, state.time, true);
              sideImpulse(hull, side * 8 * (victim === state ? pushResponse : 1), victim.heading);
              if (actor === state)
                state.score += 125;
              event("stink-hit", actor, {
                hit: true,
                target: victim === state ? "player" : "rival",
                targetId: victim.id,
                actorId: actor.id,
                modelId: actor.modelId ?? actor.id,
                signature: "Stink Bomb",
                label: "Stink Bomb",
                targetPose: contactPose(victim),
                side,
                objectId: o.id,
                ...speeds
              }, "Direct stink hit");
              damage(victim, hull, 1, 0);
            }
          }
        }
        continue;
      }
      if (o.kind === "buoy" && crosses(oldS, state.s, o.s) && !impacts.has(o.id)) {
        impacts.add(o.id);
        const x = mix2(oldX, state.x, (o.s - oldS) / (state.s - oldS));
        const correct = (o.side === "left" ? o.x - x : x - o.x) > HALF_HULL;
        if (correct) {
          charge(0.2);
          state.score += 50;
          if (!drag && state.rival.s - state.s > 150)
            boost(3, 0.03);
        } else
          state.charge = Math.max(0, state.charge - 0.2);
        event("buoy", state, { correct, side: o.side, objectId: o.id }, correct ? "Buoy cleared" : "Missed buoy");
        continue;
      }
    }
  }
  function navigableLine(deck) {
    const landingS = (deck.landingStart + deck.landingEnd) / 2;
    if (!(deck.width >= 2 * HALF_HULL && deck.height > 0 && deck.lipS < landingS && deck.landingWidth >= 2 * HALF_HULL && landingS <= course.length))
      return null;
    const entry = raceChannelAt(course, deck.s), landing = raceChannelAt(course, landingS);
    if (!entry || !landing)
      return null;
    const landingX = banks(landingS).center + deck.laneOffset;
    if (deck.x - HALF_HULL < entry.left || deck.x + HALF_HULL > entry.right || landingX - HALF_HULL < landing.left || landingX + HALF_HULL > landing.right)
      return null;
    return { objectId: deck.id, kind: "ramp", s: deck.s, x: deck.x, landingS, landingX };
  }
  function updateShortcut() {
    const line = !state.finished && !state.airborne && !player.recover && rampLines.find((line2) => line2.s > state.s && line2.s - state.s <= 100);
    if (!line) {
      state.shortcutHint = null;
      return;
    }
    const dx = line.x - state.x;
    const side = Math.abs(dx) < 1 ? "ahead" : dx < 0 ? "left" : "right";
    const distance = line.s - state.s;
    const text = "Ramp " + side + " · " + Math.ceil(distance) + " m";
    const firstSight = state.shortcutHint?.objectId !== line.objectId;
    state.shortcutHint = { ...line, distance, side, text };
    if (firstSight)
      event("shortcut-hint", state, {
        objectId: line.objectId,
        entryS: line.s,
        entryX: line.x,
        landingS: line.landingS,
        landingX: line.landingX,
        distance,
        side,
        text
      }, text);
  }
  function riderFlavor() {
    if (id === "charter")
      updateShortcut();
    if (state.finished || player.recover || state.time < nextFlavor || state.speed < 28)
      return;
    if (id === "realtor" && !state.rival.finished && !rivalHull.recover && Math.hypot(state.rival.s - state.s, state.rival.x - state.x) <= 12) {
      const lines = [
        "See that canal lot? I can get you a showing after the finish.",
        "Waterfront frontage! Wave if you want the listing."
      ];
      const text = lines[flavorCount++ % lines.length];
      event("dialogue", state, { speaker: id, target: "rival", text }, text);
      nextFlavor = state.time + 14;
    } else if (id === "couple" && !state.airborne && !player.deck && Math.abs(state.lean) < 0.18) {
      state.tauntTime = 1.4;
      event("taunt", state, { emote: "twerk", seat: "rear", duration: state.tauntTime });
      nextFlavor = state.time + 14;
    }
  }
  function tick(input) {
    state.time = ++ticks * H;
    slipstream?.begin(state, event);
    advanceRampTimers(state, player.rampControls, state.time);
    advanceRampTimers(state.rival, rivalHull.rampControls, state.time);
    tickHull(state, player);
    tickHull(state.rival, rivalHull);
    if (state.time >= messageUntil)
      state.message = "";
    state.superTime = Math.max(0, state.superTime - H);
    state.tauntTime = Math.max(0, state.tauntTime - H);
    state.cafeTime = Math.max(0, cafeEndTick - ticks) * H;
    state.cafeHeat = clamp5(state.cafeTime / burnDuration, 0, 1);
    for (const [power, end] of boosts)
      if (end <= state.time)
        boosts.delete(power);
    state.boostTime = Math.max(state.cafeTime, Math.max(state.time, ...boosts.values()) - state.time);
    const controlDeck = nav && player.deck ? { lipS: state.s - nav.local(player.deck, state.x, state.s).along } : player.deck;
    sampleRampControls(state, player.rampControls, input, edges, state.time, controlDeck);
    if (edges.size)
      useActions();
    edges.clear();
    for (const animal of gators)
      advanceGator(animal, state.s, state.rival.s, state.waveTime);
    const r = state.rival, rivalHeading = r.heading, oldHeading = state.heading;
    let { x: rivalX, s: rivalS } = r;
    const { oldS, oldX } = drivePlayer(input);
    driveRival();
    if (rivalHull.relocatedAt === state.time) {
      rivalX = r.x;
      rivalS = r.s;
    }
    separateSkis(oldX, oldS, oldHeading, rivalX, rivalS, rivalHeading);
    if (nav) {
      atlasBank(state, player, oldX, oldS);
      if (!r.finished)
        atlasBank(r, rivalHull, rivalX, rivalS);
    }
    if (state.reverseSpeed) {
      const asternM = (oldX - state.x) * Math.sin(state.heading) + (oldS - state.s) * Math.cos(state.heading);
      if (asternM < 0.00001)
        state.reverseSpeed = 0;
    }
    resolveStrike(state, player, r, rivalHull);
    resolveStrike(r, rivalHull, state, player);
    checkGlides(state, player, oldX, oldS);
    checkGlides(r, rivalHull, rivalX, rivalS);
    if (!r.finished) {
      if (circuit)
        scoreCircuit(r, rivalX, rivalS);
      else if (r.s >= course.length) {
        r.finished = true;
        r.finishTime ??= state.time;
      } else
        r.finishTime = null;
    }
    objects(oldS, oldX);
    stepPickups(state, { x: oldX, s: oldS }, { x: rivalX, s: rivalS }, event);
    if (circuit)
      scoreCircuit(state, oldX, oldS);
    state.progress = circuit ? state.loop.progress : raceProgress(course, state.s, startS);
    if (!nav)
      state.width = raceChannelAt(course, state.s)?.width ?? 0;
    else if (ticks % 60 === 0) {
      const c = state.atlasCursor;
      state.width = nav.wetAt(state.x, state.s) ? nav.spanAt(state.x, state.s, nav.sample(c.routeM, c.branch).heading) : 0;
    }
    if (circuit ? state.finished : state.s >= course.length) {
      state.finished = true;
      state.finishTime ??= state.time;
      state.place = state.rival.finished && state.rival.finishTime < state.finishTime ? 2 : 1;
      event("finish", state, { place: state.place }, state.place === 1 ? "First across" : "Second across");
    } else if (!circuit)
      state.finishTime = null;
    updateActions();
    riderFlavor();
    recordRaceWakes(state);
    slipstream?.currentWake(state);
  }
  function step(dt, input = {}) {
    if (!Number.isFinite(dt) || dt < 0 || state.finished)
      return state;
    if (!started) {
      started = true;
      remainder = 0;
    }
    for (const action of ACTIONS) {
      if (input[action]) {
        if (!heldActions.has(action))
          edges.add(action);
        heldActions.add(action);
      } else
        heldActions.delete(action);
    }
    return integrate(dt, input);
  }
  function idle(dt) {
    if (started || !Number.isFinite(dt) || dt < 0)
      return state;
    return integrate(dt);
  }
  function integrate(dt, input) {
    remainder += dt;
    const count = Math.floor((remainder + 0.000000000001) / H);
    remainder = Math.max(0, remainder - count * H);
    for (let i = 0;i < count && !state.finished; i++) {
      state.waveTime = ++waveTicks * H;
      if (started)
        tick(input);
      else {
        floatHull(state, player, {});
        floatHull(state.rival, rivalHull, {});
      }
    }
    return state;
  }
  reset();
  function prepareLaunch(dt, input = {}, remaining = 0) {
    if (!started)
      drag?.prepare(dt, input, remaining);
  }
  return { state, step, idle, reset, prepareLaunch };
}
export {
  hullWake,
  createRace
};
