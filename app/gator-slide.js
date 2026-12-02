// The snout points across the west toe and slightly downstream. Track coordinates
// are metres along (+u) and across (+v) the same slide used by the animal pose.
const yaw = -.30;
export function gatorSlide(course, animal) {
  const rows = course.sections;
  const end = rows.findIndex(row => row.s >= animal.s);
  if (end < 0) return null;
  const b = rows[end], a = rows[Math.max(0, end - 1)];
  if (!Number.isFinite(a.left) || !Number.isFinite(b.left)) return null;
  const f = (animal.s - a.s) / (b.s - a.s || 1);
  return {x: a.left + f * (b.left - a.left), z: -animal.s, yaw,
    dx: Math.cos(yaw), dz: -Math.sin(yaw)};
}

export function gatorSlideAt(course) {
  const slides = (course.raceDressing?.objects ?? []).filter(o => o.kind === 'gator')
    .map(o => gatorSlide(course, o)).filter(Boolean);
  return (x, z, pad = false, radius = 0) => {
    let weight = 0;
    for (const slide of slides) {
      const dx = x - slide.x, dz = z - slide.z;
      const u = dx * slide.dx + dz * slide.dz;
      const v = dz * slide.dx - dx * slide.dz;
      // A resting pelvis is 2.15 m uphill. Its tapering tail curls toward
      // v=-.43. The submerged snout parts floating leaves on its way out.
      const start = -5.11, end = pad ? 9 : .15;
      if (u < start - radius || u > end + radius) continue;
      const along = Math.max(start, Math.min(end, u));
      const tail = Math.min(1, Math.max(0, (-along - 2.75) / 2.36));
      const halfWidth = (pad ? .88 : .64) * (1 - .94 * tail);
      const distance = Math.hypot(u - along, v + .43 * tail);
      weight = Math.max(weight, Math.min(1, Math.max(0, (halfWidth + radius - distance) / .17)));
    }
    return weight;
  };
}
