"""Bake the Gulf cloud layer with NumPy and Pillow. Distances are in kilometres.

The RGB panorama stores opacity and opacity-weighted daylight / grazing-light
scattering. Zenith is at the top, north is at the centre. No reference pixels
enter the bake. Run python3 scripts/bake_sky.py to regenerate the shipped map.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
PERIOD = 28.0
GRID = 512
BASE = 0.68
DZ = 0.055
LEVELS = 72
DAY = (-0.47, 0.75, -0.34)
DUSK = (-0.13, 0.115, -1.0)

# Cubic-interpolated 3-D value noise with an exactly periodic horizontal domain.
LATTICE = np.random.default_rng(4122).uniform(-1, 1, (64, 128, 128)).astype('f')


def smooth(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def noise(x, z, h, nx, nz, nh, seed):
    def axis(q, n, offset, limit):
        i = np.floor(q).astype(np.int32)
        f = smooth(q-i).astype('f')
        return (i % n + offset) % limit, ((i+1) % n + offset) % limit, f

    x0, x1, fx = axis(x*(nx/PERIOD), nx, 19*seed, 128)
    z0, z1, fz = axis(z*(nz/PERIOD), nz, 11*seed, 128)
    y0, y1, fy = axis(h*nh, 64, 7*seed, 64)

    def plane(y):
        a = LATTICE[y, z0, x0]*(1-fx) + LATTICE[y, z0, x1]*fx
        b = LATTICE[y, z1, x0]*(1-fx) + LATTICE[y, z1, x1]*fx
        return a*(1-fz) + b*fz

    return plane(y0)*(1-fy) + plane(y1)*fy


def density_volume():
    axis = np.arange(GRID, dtype='f')*(PERIOD/GRID) - PERIOD/2
    x, z = np.meshgrid(axis, axis)
    # The wind bends the streets. The tops of isolated updrafts spread downwind
    # against the inversion; the surrounding broken layer stays much shallower.
    warp = noise(x, z, .61, 6, 6, 1, 3)
    xw = x + warp*.78
    zw = z + noise(x, z, .37, 7, 7, 1, 6)*.87
    belt = noise(xw, zw, .49, 5, 9, 1, 18)
    patch = noise(xw, zw, .16, 13, 17, 1, 7)
    streets = noise(xw, zw, .85, 17, 33, 1, 10)
    coverage = .43*belt + .30*patch + .38*streets

    def cell(cx, cz, rx, rz):
        dx = (x-cx+PERIOD/2) % PERIOD - PERIOD/2
        dz = (z-cz+PERIOD/2) % PERIOD - PERIOD/2
        return np.exp(-((dx/rx)**2 + (dz/rz)**2))

    uplift = np.maximum.reduce([cell(-4.6, -7.1, 2.8, 1.9),
                                cell(6.1, 4.5, 2.4, 2.6),
                                cell(-8.2, 6.5, 2.6, 2.0)])
    cap = np.maximum(cell(-3.1, -7.3, 4.3, 1.7), cell(7.3, 4.4, 3.5, 1.9))
    # A drier slot ahead of the sea-breeze front opens the blue lane seen
    # from the north crossing. Farther south the shallow layer is more broken.
    coverage -= .55*cell(-.8, -7.9, 4.9, 4.2) + .11
    bottom = 1.04 + .18*warp + .12*belt
    crown = bottom + .37 + 1.02*coverage + .26*patch + 2.25*uplift
    volume = np.empty((LEVELS, GRID, GRID), dtype='f')
    for i in range(LEVELS):
        h = np.float32(BASE + i*DZ)
        shear = np.maximum(h-2.4, 0)
        u = xw - .37*shear
        v = zw + .09*shear
        # Low octaves carve cavities through the deck; folded higher octaves
        # cut smaller lobes and semi-transparent shreds from the illuminated rim.
        body = noise(u, v, h, 21, 19, 1.04, 4)
        curl = noise(u+.34*body, v-.25*body, h, 43, 47, 2.34, 13)
        fine = noise(u+.18*curl, v+.14*body, h, 94, 87, 5.2, 8)
        grain = noise(u, v, h, 174, 182, 9.3, 5)
        # Fold the low-frequency field and warp two ridged octaves into its
        # slopes. This breaks up the slab even where it is optically thick.
        texture = (.32*body + .34*curl + .26*(.28-abs(fine)) +
                   .20*fine + .135*grain)
        interior = np.minimum((h-bottom)*2.25+.10, (crown-h)*1.25)
        form = np.minimum(coverage + .46*uplift - .12, interior)
        # Flat, torn shelf merging into the convective core at high altitude.
        shelf = np.minimum(cap*.95-.48, .32-abs(h-3.08-.18*warp)*1.72)
        density = np.maximum(form+texture, shelf+.66*texture)
        volume[i] = np.maximum(density, 0)**1.25*17.5
    return volume


def shifted(plane, dx, dz):
    """Bilinear sample one periodic slab in the direction of the incident light."""
    ix, iz = int(np.floor(dx)), int(np.floor(dz))
    fx, fz = dx-ix, dz-iz
    a = np.roll(plane, (-iz, -ix), axis=(0, 1))
    b = a*(1-fx) + np.roll(a, -1, axis=1)*fx
    return b*(1-fz) + np.roll(b, -1, axis=0)*fz


def lighting(density, sun):
    sx, sy, sz = sun / np.linalg.norm(sun)
    dx, dz = np.array([sx, sz])*DZ*GRID/(PERIOD*sy)
    path = DZ/sy
    optical = np.zeros_like(density[0])
    # A second vertical path models diffuse skylight reaching shelf undersides.
    overhead = np.zeros_like(optical)
    result = np.empty_like(density)
    for i in reversed(range(LEVELS)):
        rho = density[i]
        incident = shifted(optical, dx, dz)
        depth = incident + .5*path*rho
        ambient = np.exp(-.80*(overhead + .5*DZ*rho))
        result[i] = .69*np.exp(-1.7*depth) + .21*ambient + .10*np.exp(-.29*depth)
        optical = incident + path*rho
        overhead += DZ*rho
    return result


def edge_turbulence():
    """A nested 2.8-km tile resolves scallops below the large grid's voxel size."""
    size = 192
    period = PERIOD/10
    axis = np.arange(size, dtype='f')*period/size
    x, z = np.meshgrid(axis, axis)
    relief = np.empty((LEVELS, size, size), dtype='f')
    u, v = 10*x, 10*z
    for i in range(LEVELS):
        h = BASE + i*DZ
        # Repeat the small domain exactly. Offsetting by its own periodic noise
        # breaks the lattice alignment of the upper octaves.
        broad = noise(u, v, h, 8, 10, 3.8, 33)
        a = noise(u + 1.2*broad, v-.72*broad, h, 17, 19, 6.3, 29)
        b = noise(u - .53*a, v+.40*a, h, 35, 41, 9.2, 32)
        fine = noise(u, v, h, 72, 68, 13.6, 31)
        relief[i] = .95*broad + .77*a + .38*b + .19*fine
    grain_lights = []
    for sun in (DAY, DUSK):
        sx, sy, sz = sun/np.linalg.norm(sun)
        # Estimate incident-light changes across the eroded surface in a short
        # cone. Large-scale self-shadowing is already in the parent volume.
        travel = .085
        shift_x, shift_z = sx*travel*size/period, sz*travel*size/period
        dy = sy*travel/DZ
        fringe = np.empty_like(relief)
        for i, here in enumerate(relief):
            level = min(i+dy, LEVELS-1)
            j = int(level)
            above = relief[j]*(1-(level-j)) + relief[min(j+1, LEVELS-1)]*(level-j)
            fringe[i] = here-shifted(above, shift_x, shift_z)
        grain_lights.append(fringe)
    return size, relief, grain_lights


def footprint(x, z, size):
    """Reuse the same four periodic neighbours for density and both light paths."""
    ix, iz = np.floor(x).astype('i'), np.floor(z).astype('i')
    fx, fz = (x-ix).astype('f'), (z-iz).astype('f')
    a = (iz % size)*size
    b = ((iz+1) % size)*size
    ix, jx = ix % size, (ix+1) % size
    ai, aj, bi, bj = a+ix, a+jx, b+ix, b+jx

    def sample(plane):
        p = plane.ravel()
        return ((p[ai]*(1-fx) + p[aj]*fx)*(1-fz) +
                (p[bi]*(1-fx) + p[bj]*fx)*fz)
    return sample


def panorama(width):
    density = density_volume()
    lights = (lighting(density, DAY), lighting(density, DUSK))
    detail_size, relief, grain_lights = edge_turbulence()
    height = width//4
    phi = ((np.arange(width, dtype='f')+.5)/width-.5)*2*np.pi
    az_x, az_z = np.sin(phi), -np.cos(phi)
    theta = (.5-(np.arange(height, dtype='f')+.5)/(height*2))*np.pi
    elev, slope = np.sin(theta), 1/np.tan(theta)
    trans = np.ones((height, width), dtype='f')
    values = [np.zeros_like(trans), np.zeros_like(trans)]
    # Let high, almost vertical rays coalesce to one midpoint sample. Near
    # the horizon take five continuous trilinear samples through every slab.
    grazing = smooth((.78-elev)/.47)
    axis = (np.arange(GRID, dtype='f')-GRID/2)*PERIOD/GRID
    grid_radius = np.hypot(axis, axis[:, None])
    for i in range(LEVELS-1):
        occupied = (density[i] > 0) | (density[i+1] > 0)
        if not occupied.any():
            continue
        near = max(0., grid_radius[occupied].min()-2*PERIOD/GRID)
        for substep in range(5):
            t = (substep+.5)/5
            weight = grazing*.2 + (1-grazing)*(substep == 2)
            alt = BASE+(i+t)*DZ
            distance, radius = alt/elev, alt*slope
            visible = np.flatnonzero((distance < 48) & (radius >= near) & (weight > 0))
            if not visible.size:
                continue

            def slice_at(volume):
                return (1-t)*volume[i] + t*volume[i+1]

            rho_plane = slice_at(density)
            lit_planes = [slice_at(v) for v in lights]
            edge_plane = slice_at(relief)
            rim_planes = [slice_at(v) for v in grain_lights]
            haze = smooth((48-distance)/30)
            path = DZ*weight*haze/elev
            last = visible[-1]+1
            for row in range(visible[0], last, 32):
                band = slice(row, min(row+32, last))
                x = GRID/2 + radius[band,None]*az_x*(GRID/PERIOD)
                z = GRID/2 + radius[band,None]*az_z*(GRID/PERIOD)
                rho = footprint(x, z, GRID)(rho_plane)
                y, col = np.nonzero((rho > .001) & (trans[band] > .001))
                if not len(y):
                    continue
                rho, x, z = rho[y,col], x[y,col], z[y,col]
                y += row
                sample = footprint(x, z, GRID)
                scale = 10*detail_size/GRID
                small = footprint(x*scale, z*scale, detail_size)
                influence = np.minimum(rho*3.5, 1)*np.exp(-distance[y]*.075)
                rho = np.maximum(0, np.sqrt(rho) + 1.20*small(edge_plane)*influence)**2
                intercept = trans[y,col]*(-np.expm1(-rho*path[y]))
                for value, light, rim in zip(values, lit_planes, rim_planes):
                    lit = sample(light)
                    lit += small(rim)*influence*(.10+.14*lit)
                    value[y,col] += intercept*np.clip(lit, 0, 1)
                trans[y,col] -= intercept
    rgb = np.stack((1-trans, *values), axis=2)
    return Image.fromarray(np.rint(np.clip(rgb, 0, 1)*255).astype('uint8'))


def upper_bank(size=1024):
    """Tiling optical depth and daylight for a high field of broken cloudlets."""
    rng = np.random.default_rng(211303)
    v, u = np.mgrid[:size, :size].astype('f') / size
    x, z = u*PERIOD, v*PERIOD

    def field(nx, nz, index):
        return noise(x, z, .6 + index*.37, nx, nz, 1, index)

    # Unequal rounded turrets cluster within broad bands. Their perimeters
    # erode together, so the gaps persist across both cloud size scales.
    groups = .51 + .26*field(4, 3, 1) + .19*field(7, 9, 2)
    depth = np.zeros_like(u)
    for _ in range(580):
        cx, cz = rng.random(2)
        activity = groups[int(cz*size), int(cx*size)]
        if rng.random() > activity*1.25:
            continue
        rx = rng.uniform(.009, .045)*(.65+activity)
        rz = rx*rng.uniform(.65, 1.1)
        ix, iz = int(cx*size), int(cz*size)
        dx = np.arange(-int(rx*size*1.8), int(rx*size*1.8)+1)
        dz = np.arange(-int(rz*size*1.8), int(rz*size*1.8)+1)
        q = (dx/(size*rx))**2 + (dz[:, None]/(size*rz))**2
        area = np.ix_((iz+dz)%size, (ix+dx)%size)
        depth[area] += rng.uniform(.46, 1.12)*np.exp(-q*1.38)
    # Shear the tufts into the wind. Warp the optical field before carving it
    # so that even shallow edges follow a connected, scalloped contour.
    drift = field(13, 17, 3)
    eddy = field(42, 38, 4)
    ix = ((u + .013*drift + .0035*eddy)*size).astype(int) % size
    iz = ((v - .008*drift + .002*eddy)*size).astype(int) % size
    grain = .22*eddy+.14*field(81, 95, 5)+.065*field(153, 169, 6)
    relief = np.maximum(0, depth[iz, ix] - .27 + grain)
    return relief


def upper_panorama(width=3072):
    """Resolve the broken altocumulus and the northern shelf as a sunlit volume."""
    seed = upper_bank()
    size = 960
    extent = 14.0
    steps = 40
    dz = .013
    base = .94
    axis = (np.arange(size,dtype='f')/size-.5)*extent
    x,z = np.meshgrid(axis,axis)
    u = (.92*x+.392*z)*.19
    v = (-.392*x+.92*z)*.23
    def tile(a,b):
        return footprint(a*seed.shape[0],b*seed.shape[0],seed.shape[0])(seed)
    broad = tile(u+.07,v+.19)
    grain = tile(u*2.3+.57,v*2.3+.31)
    fine = tile(u*5.1+.93,v*5.1+.87)
    # The near edge of a shelf crosses the north-facing view. Small lobes grow
    # in the same layer on its open side. Southward the deck breaks into tufts.
    shelf = smooth((z+4.08-.22*x+.15*grain+.06*fine)/.42)*smooth((-z-1.28)/.65)
    crown = np.minimum(.39,.035+.15*broad+.058*grain+.022*fine+.22*shelf)
    bottom = 1.035+.024*broad-.043*grain-.014*fine-.03*shelf
    mass = broad+.41*grain+.12*fine+.84*shelf-.32
    density = np.empty((steps,size,size),dtype='f')
    for i in range(steps):
        h = base+i*dz
        low = (h-bottom)/.072
        high = (bottom+crown-h)/.105
        # Height-dependent erosion rounds the tops; bright backlit crenellations
        # at the shelf edge come from the same density as the shaded underside.
        flecks = tile(u*6.8+.34+h*.38,v*6.8+.41-h*.23)
        vapour = np.minimum(np.minimum(low,high),mass) + .24*(flecks-.56)
        density[i] = 16.0*np.maximum(vapour,0)**1.32
    sx,sy,sz = np.array(DAY)/np.linalg.norm(DAY)
    overhead = np.zeros_like(x)
    shadow = np.zeros_like(x)
    lit = np.empty_like(density)
    for i in reversed(range(steps)):
        rho = density[i]
        incoming = shifted(shadow,sx/sy*dz*size/extent,sz/sy*dz*size/extent)
        sunpath = incoming+.5*dz/sy*rho
        ambient = overhead+.5*dz*rho
        lit[i] = .63*np.exp(-1.28*sunpath)+.24*np.exp(-.66*ambient)+.13*np.exp(-.22*sunpath)
        shadow = incoming+dz/sy*rho
        overhead += dz*rho
    height = width//4
    az = ((np.arange(width,dtype='f')+.5)/width-.5)*2*np.pi
    angle = (.5-(np.arange(height,dtype='f')+.5)/height*.5)*np.pi
    sine = np.sin(angle)
    trans = np.ones((height,width),dtype='f')
    light = np.zeros_like(trans)
    # Integrate along each eye ray. Separate samples through the base, sunward
    # edge and crown remove the flat cutout contour of a textured cloud plane.
    for i in range(steps):
        h = base+i*dz
        active = np.flatnonzero(h/np.tan(angle)<6.8)
        for row in range(0,active[-1]+1,48):
            rr=slice(row,min(active[-1]+1,row+48))
            radius = (h/np.tan(angle[rr]))[:,None]
            at=footprint(size/2+radius*np.sin(az)*size/extent,
                         size/2-radius*np.cos(az)*size/extent,size)
            extinction=at(density[i])*dz/sine[rr,None]
            absorb=trans[rr]*(-np.expm1(-extinction))
            light[rr]+=absorb*at(lit[i])
            trans[rr]-=absorb
    rgb = np.stack([1-trans,light,np.zeros_like(light)],axis=2)
    return Image.fromarray(np.rint(np.clip(rgb,0,1)*255).astype('uint8'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--width', type=int, default=4096, help='360-degree panorama width')
    parser.add_argument('--upper', action='store_true', help='only bake the high cloudlet field')
    args = parser.parse_args()
    if args.upper:
        upper_panorama().save(ROOT/'data/gulf-upper.png', optimize=True)
        raise SystemExit(0)
    if args.width < 64 or args.width % 4:
        parser.error('width must be a multiple of four, at least 64')
    panorama(args.width).save(ROOT/'data/gulf-clouds.png', optimize=True)
