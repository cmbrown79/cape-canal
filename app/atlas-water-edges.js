// GIS intersections create extra vertices along a shoreline scan row. The
// water shader displaces each submitted vertex. Both sides of a shared edge
// therefore need exactly the same horizontal knots, including across tile LODs.
const wetKinds = ['FRESH', 'SALT'];
const opposite = {west:'east', east:'west', south:'north', north:'south'};
const empty = Object.freeze([]);

function addKnot(lines, at, value) {
  let line = lines.get(at);
  if (!line) lines.set(at, line = new Set());
  line.add(value);
}

function firstAbove(sorted, value) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function vertex(mesh, x, z, margin) {
  const i = mesh.pos.length / 3;
  mesh.pos.push(x, 0, z);
  if (mesh.margin.length) mesh.margin.push(margin);
  return i;
}

// Follow the winding of the original edge. Bank distance is a shading
// attribute. A split never moves a surveyed vertex or extends the wet footprint.
function splitEdge(mesh, a, b, rows, columns) {
  const {pos, margin} = mesh;
  const ax = pos[3*a], az = pos[3*a+2], bx = pos[3*b], bz = pos[3*b+2];
  const horizontal = az === bz;
  if (!horizontal && ax !== bx) return;
  const start = horizontal ? ax : az, end = horizontal ? bx : bz;
  const cuts = horizontal ? rows.get(az) : columns.get(ax);
  if (!cuts || start === end) return;
  const high = Math.max(start, end), first = firstAbove(cuts, Math.min(start,end));
  if (first === cuts.length || cuts[first] >= high) return;
  const ids = [];
  for (let i = first; i < cuts.length && cuts[i] < high; i++) {
    const at = cuts[i], t = (at-start)/(end-start);
    const bank = margin.length ? margin[a] + t*(margin[b]-margin[a]) : 0;
    ids.push(vertex(mesh, horizontal ? at : ax, horizontal ? az : at, bank));
  }
  if (end < start) ids.reverse();
  return ids;
}

function splitTriangle(mesh, a, b, c, rows, columns) {
  const {pos, idx, margin} = mesh;
  const ax = pos[3*a], az = pos[3*a+2], bx = pos[3*b], bz = pos[3*b+2];
  const cx = pos[3*c], cz = pos[3*c+2];
  // The shoreline clipper can collapse a triangle at an exact corner.
  if ((bx-ax)*(cz-az) === (bz-az)*(cx-ax)) return;
  const ab = splitEdge(mesh,a,b,rows,columns);
  const bc = splitEdge(mesh,b,c,rows,columns);
  const ca = splitEdge(mesh,c,a,rows,columns);
  if (!ab && !bc && !ca) { idx.push(a,b,c); return; }
  if (!(ab && bc || bc && ca || ca && ab)) {
    let prev = ab ? a : bc ? b : c;
    const apex = ab ? c : bc ? a : b;
    for (const next of ab ?? bc ?? ca) {
      idx.push(prev,next,apex);
      prev = next;
    }
    idx.push(prev, ab ? b : bc ? c : a, apex);
    return;
  }
  const bank = margin.length ? (margin[a]+margin[b]+margin[c])/3 : 0;
  const center = vertex(mesh,(ax+bx+cx)/3,(az+bz+cz)/3,bank);
  const ring = [a,...(ab??empty),b,...(bc??empty),c,...(ca??empty)];
  for (let i=0; i<ring.length; i++) idx.push(ring[i],ring[(i+1)%ring.length],center);
}

function touchesBorder(pos, a, b, bounds) {
  const ax=pos[3*a], bx=pos[3*b], az=pos[3*a+2], bz=pos[3*b+2];
  return ax===bx && (ax===bounds.west || ax===bounds.east) ||
    az===bz && (az===-bounds.south || az===-bounds.north);
}

function fitBorder(base, rows, columns) {
  if (!rows.size && !columns.size || !base.border.length) return base;
  const fitted = {pos:base.pos.slice(), margin:base.margin.slice(), idx:base.interior.slice()};
  const {border} = base;
  for (let i=0; i<border.length; i+=3)
    splitTriangle(fitted,border[i],border[i+1],border[i+2],rows,columns);
  return fitted;
}

// The offshore generator emits the same two indexed triangles for each cell
// of an open grid. Its interior already meets, whatever the wake height.
// Every tile of this resolution can share the same partition of those indices.
const gridFaces = new Map();
function* fitRegularGrid(kind, source, bounds) {
  const n = source.gridSegments;
  let faces = gridFaces.get(n);
  if (!faces) {
    const border = [], interior = [];
    for (let row = 0; row < n; row++) {
      if (row && row % 8 === 0) yield;
      for (let col = 0; col < n; col++) {
        const i = 6 * (row * n + col);
        const first = row === 0 || col === 0 ? border : interior;
        const second = row === n-1 || col === n-1 ? border : interior;
        first.push(source.idx[i], source.idx[i+1], source.idx[i+2]);
        second.push(source.idx[i+3], source.idx[i+4], source.idx[i+5]);
      }
    }
    faces = {border, interior};
    gridFaces.set(n, faces);
  }
  const pos = Array.from(source.pos, Math.fround);
  const base = {...faces, pos, idx:source.idx, margin:source.margin ?? empty};
  const x = [], station = [];
  for (let i = 0; i <= n; i++) {
    // The general knot registry stores both signs of zero as +0.
    x.push(pos[i*3] + 0);
    station.push(-(pos[i*(n+1)*3+2] + 0));
  }
  return waterFit({west:station, east:station, south:x, north:x}, new Map([[kind,base]]), bounds);
}

export function* prepareAtlasWater(buckets, ix, iz, tileSize) {
  const bounds = {west:ix*tileSize,east:(ix+1)*tileSize,south:iz*tileSize,north:(iz+1)*tileSize};
  for (const kind of wetKinds) {
    const source=buckets[kind];
    if (source?.gridSegments) return yield* fitRegularGrid(kind,source,bounds);
  }
  const rows = new Map(), columns = new Map(), bases = new Map();
  for (const kind of wetKinds) {
    const source = buckets[kind];
    if (!source?.idx.length) continue;
    // Match the precision of the vertices that WebGL actually receives.
    const base = {pos:Array.from(source.pos,Math.fround), margin:Array.from(source.margin??empty),
      idx:[], interior:[], border:[]};
    bases.set(kind,base);
    for (let i=0; i<base.pos.length; i+=3) {
      if (i && i%2304===0) yield;
      const x=base.pos[i],z=base.pos[i+2];
      addKnot(rows,z,x); addKnot(columns,x,z);
    }
  }
  for (const lines of [rows,columns]) {
    let done=0;
    for (const [at,values] of lines) {
      lines.set(at,Array.from(values).sort((a,b)=>a-b));
      if (++done%256===0) yield;
    }
  }
  for (const [kind,base] of bases) {
    const source=buckets[kind].idx;
    for (let i=0; i<source.length; i+=3) {
      if (i && i%768===0) yield;
      splitTriangle(base,source[i],source[i+1],source[i+2],rows,columns);
    }
    for (let i=0; i<base.idx.length; i+=3) {
      if (i && i%2304===0) yield;
      const a=base.idx[i],b=base.idx[i+1],c=base.idx[i+2];
      const border=touchesBorder(base.pos,a,b,bounds)||touchesBorder(base.pos,b,c,bounds)||touchesBorder(base.pos,c,a,bounds);
      (border?base.border:base.interior).push(a,b,c);
    }
  }
  const stationLine = x => (columns.get(x)??empty).map(z=>-z).reverse();
  const profiles={west:stationLine(bounds.west),east:stationLine(bounds.east),
    south:rows.get(-bounds.south)??empty,north:rows.get(-bounds.north)??empty};
  return waterFit(profiles,bases,bounds);
}

function waterFit(profiles,bases,bounds) {
  const own={}, seen={}, extras={};
  for (const side of Object.keys(profiles)) own[side]=new Set(profiles[side]);
  let first=true;
  return {profiles,fit(neighbors={}) {
    let changed=first;
    first=false;
    const across=new Map(),along=new Map();
    for (const side of Object.keys(profiles)) {
      const next=neighbors[side]?.profiles[opposite[side]]??empty;
      if (next!==seen[side]) {
        const needed=next.filter(n=>!own[side].has(n));
        const old=extras[side]??empty;
        if (needed.length!==old.length || needed.some((v,i)=>v!==old[i])) changed=true;
        extras[side]=needed;
        seen[side]=next;
      }
      const values=extras[side];
      if (!values?.length) continue;
      if (side==='west'||side==='east') along.set(bounds[side],values.map(n=>-n).reverse());
      else across.set(-bounds[side],values);
    }
    const meshes=new Map();
    if (changed) for (const [kind,base] of bases) meshes.set(kind,fitBorder(base,across,along));
    return meshes;
  }};
}
