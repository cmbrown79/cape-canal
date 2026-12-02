import assert from 'node:assert/strict';
import {prepareAtlasWater} from '../app/atlas-water-edges.js';

const size = 8;
const bankAt = (x, station) => 1 + x + station / 2;

function rectangle(bucket, x0, s0, x1, s1) {
  const offset = bucket.pos.length / 3;
  for (const [x, station] of [[x0,s0], [x1,s0], [x1,s1], [x0,s1]]) {
    bucket.pos.push(x, 0, -station);
    if (bucket.margin) bucket.margin.push(bankAt(x, station));
  }
  bucket.idx.push(offset, offset+1, offset+3, offset+1, offset+2, offset+3);
}

function compile(ix, iz, rectangles) {
  const buckets = {FRESH:{pos:[], idx:[], margin:[]}, SALT:{pos:[], idx:[]}};
  for (const [kind, ...bounds] of rectangles) rectangle(buckets[kind], ...bounds);
  return prepare(buckets, ix, iz);
}

function prepare(buckets, ix, iz) {
  const job = prepareAtlasWater(buckets, ix, iz, size);
  let step;
  do { step = job.next(); } while (!step.done);
  return step.value;
}

// Count only edges used by faces. An unreferenced knot would still leak on the GPU.
function intervals(mesh, axis, line) {
  const coords = (index, axis) => axis === 'x' ? mesh.pos[index*3] : -mesh.pos[index*3+2];
  const other = axis === 'x' ? 's' : 'x';
  const result = new Set();
  for (let i=0; i<mesh.idx.length; i+=3) for (let j=0; j<3; j++) {
    const a = mesh.idx[i+j], b = mesh.idx[i+(j+1)%3];
    if (coords(a,axis) !== line || coords(b,axis) !== line) continue;
    const u = coords(a,other), v = coords(b,other);
    result.add([Math.min(u,v), Math.max(u,v)].join(','));
  }
  return [...result].sort();
}

function verifySurface(mesh, expectedArea, fresh) {
  let area = 0;
  for (let i=0; i<mesh.idx.length; i+=3) {
    const [a,b,c] = mesh.idx.slice(i,i+3).map(index => index*3);
    const winding = (mesh.pos[b]-mesh.pos[a])*(mesh.pos[c+2]-mesh.pos[a+2])
      - (mesh.pos[b+2]-mesh.pos[a+2])*(mesh.pos[c]-mesh.pos[a]);
    assert(winding < 0, 'Wet face wound backward or collapsed');
    area -= winding / 2;
  }
  assert(Math.abs(area - expectedArea) < 1e-10);
  if (fresh) {
    assert.equal(mesh.margin.length, mesh.pos.length/3);
    mesh.margin.forEach((bank,i) => {
      assert(Math.abs(bank - bankAt(mesh.pos[3*i],-mesh.pos[3*i+2])) < 1e-10);
    });
  } else assert.equal(mesh.margin.length, 0);
}

const west = compile(0,0,[
  ['FRESH',0,0,4,2], ['FRESH',0,2,4,4], ['FRESH',0,4,4,8],
  ['SALT',4,0,8,8]
]);
const east = compile(1,0,[['SALT',8,1,16,3], ['SALT',8,3,16,7]]);
const north = compile(0,1,[['FRESH',1,8,3,16], ['FRESH',3,8,6,16]]);
const alone = west.fit();
const fitted = west.fit({east, north});
verifySurface(fitted.get('FRESH'),32,true);
verifySurface(fitted.get('SALT'),32,false);
assert.deepEqual(intervals(fitted.get('FRESH'),'x',4), ['0,2','2,4','4,8']);
assert.deepEqual(intervals(fitted.get('SALT'),'x',4), ['0,2','2,4','4,8']);
assert.deepEqual(intervals(fitted.get('SALT'),'x',8), ['0,1','1,3','3,7','7,8']);
assert.deepEqual(intervals(fitted.get('SALT'),'s',8), ['4,6','6,8']);
assert.deepEqual(intervals(fitted.get('FRESH'),'s',8), ['0,1','1,3','3,4']);
const adjacentEast = east.fit({west}).get('SALT');
verifySurface(adjacentEast,48,false);
assert.deepEqual(intervals(adjacentEast,'x',8), ['1,3','3,7']);
const adjacentNorth = north.fit({south:west}).get('FRESH');
verifySurface(adjacentNorth,40,true);
assert.deepEqual(intervals(adjacentNorth,'s',8), ['1,3','3,4','4,6']);
assert.equal(west.fit({east,north}).size, 0);

const refined = compile(1,0,[['SALT',8,1,16,2], ['SALT',8,2,16,3], ['SALT',8,3,16,7]]);
assert.deepEqual(intervals(west.fit({east:refined,north}).get('SALT'),'x',8),
  ['0,1','1,2','2,3','3,7','7,8']);
const isolated = west.fit();
assert.deepEqual(isolated, alone);
assert.equal(west.fit().size,0);
assert.deepEqual(west.fit({east,north}),fitted);
assert.equal(compile(0,0,[]).fit({east,north}).size,0);
// The open-ocean producer shares grid vertices. Its cached face partition
// must produce exactly what the irregular shoreline pass would have emitted.
for (const kind of ['SALT','FRESH']) {
  const n = 4, bucket = {pos:[], idx:[], margin:[]};
  for (let j=0; j<=n; j++) for (let i=0; i<=n; i++) {
    const x=i*size/n, station=j*size/n;
    bucket.pos.push(x,0,-station);
    if (kind==='FRESH') bucket.margin.push(bankAt(x,station));
    if (!i || !j) continue;
    const v=j*(n+1)+i;
    bucket.idx.push(v-n-2,v-n-1,v-1,v-n-1,v,v-1);
  }
  const generic = prepare({[kind]:bucket},0,0);
  const regular = prepare({[kind]:{...bucket,gridSegments:n}},0,0);
  assert.deepEqual(regular.profiles,generic.profiles);
  for (const neighbors of [{},{east,north},{north},{east:refined,north},{}]) {
    const expected = generic.fit(neighbors);
    const actual = regular.fit(neighbors);
    assert.deepEqual(actual,expected);
    if (actual.has(kind)) verifySurface(actual.get(kind),size*size,kind==='FRESH');
  }
}
console.log('Fresh/salt joins, corner splits, partial shore, bank distances, refinement, eviction and regular open water passed.');
