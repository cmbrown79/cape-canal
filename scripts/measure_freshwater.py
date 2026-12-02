"""Compare pinned crossing captures with the two owner photos on a 1056 x 1408 grid.

Usage: python3 scripts/measure_freshwater.py r11 r12:bridge
Use r12 for E1/E2.png or r12:bridge for E1/E2-bridge.png.
Ranges are wavelengths in pixels. H/O/V count horizontal, oblique and vertical
crests (the wave vector is perpendicular to the crest). Width and length are
full widths at half maximum of the central autocorrelation lobe, in pixels.
Calm tiles have local RMS at or below the photo's 25th percentile for that
ROI. Report total calm coverage and its largest connected patch as % of tiles.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SIZE = (1056, 1408)
# Water common to both frames. Avoid the rails, their supports, shore and decks.
PATCHES = {
    'E1': {
        'far silver': (.39, .393, .57, .444),
        'mid silver': (.34, .475, .58, .540),
        'near silver': (.34, .585, .59, .650),
    },
    'E2': {
        'above rail': (.47, .483, .61, .540),
        'between rails': (.45, .610, .79, .703),
        'below rail': (.46, .788, .77, .875),
    },
}
LUMA = (.2126, .7152, .0722)


def luminance(path):
    with Image.open(path) as image:
        rgb = image.convert('RGB').resize(SIZE, Image.Resampling.LANCZOS)
    return np.asarray(rgb) @ LUMA


def detrend(patch):
    # Subtract a best-fit plane so the change in reflection with eye angle
    # doesn't register as a ripple or make a smooth patch look turbulent.
    y, x = np.ogrid[:patch.shape[0], :patch.shape[1]]
    x = x - x.mean()
    y = y - y.mean()
    return (patch - patch.mean()
            - x * (patch * x).sum() / ((x*x).sum() * patch.shape[0])
            - y * (patch * y).sum() / ((y*y).sum() * patch.shape[1]))


def correlation_size(power, fx, fy):
    # Inverse Fourier transform evaluated along each ray at subpixel lags.
    # Find each direction's first crossing, excluding unrelated neighbouring crests.
    angles = np.radians(np.arange(0, 180, 3))
    lag = np.arange(.125, 32.01, .125)
    # Zero-padding the band-limited power interpolates its autocorrelation.
    h, w = power.shape
    step = 4
    spectrum = np.zeros((h*step, w*step))
    spectrum[np.ix_((fy[:, 0]*h).round().astype(int) % (h*step),
                    (fx[0]*w).round().astype(int) % (w*step))] = power
    acf = np.fft.ifft2(spectrum).real
    acf /= acf[0, 0]
    x = np.cos(angles)[:, None] * lag * step
    y = np.sin(angles)[:, None] * lag * step
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x-ix, y-iy
    sampled = ((1-v)*((1-u)*acf[iy, ix] + u*acf[iy, ix+1])
               + v*((1-u)*acf[iy+1, ix] + u*acf[iy+1, ix+1]))
    widths = []
    for row in sampled:
        hits = np.flatnonzero(row <= .5)
        if hits.size:
            i = hits[0]
            before = row[i-1] if i else 1.
            widths.append(2*(lag[i] - .125*(.5-row[i])/(before-row[i])))
        else:
            widths.append(np.inf)  # unresolved at a 32 px one-sided lag
    return np.min(widths), np.max(widths)


def analyze(patch):
    h, w = patch.shape
    window = np.hanning(h)[:, None] * np.hanning(w)
    power = abs(np.fft.fft2(detrend(patch) * window))**2
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None, :]
    radial = np.hypot(fx, fy)
    # A circular Nyquist cutoff gives all crest orientations equal support.
    mask = (radial >= 1/64) & (radial <= .5)
    power *= mask
    total = power.sum()
    if total == 0:
        raise ValueError('uniform ROI has no measurable texture')
    power /= total
    bands = [2, 4, 8, 16, 32, 64]
    radial_power = [power[(radial >= 1/hi) & (radial < 1/lo)].sum()
                    for lo, hi in zip(bands, bands[1:])]
    radial_power[0] += power[radial == .5].sum()
    # Percent in +/-22.5 degree axial sectors. Both oblique sectors are combined.
    angle = np.degrees(np.arctan2(abs(fx), abs(fy)))
    horizontal = power[angle <= 22.5].sum()
    vertical = power[angle >= 67.5].sum()
    local_rms = np.array([[detrend(patch[y:y+16, x:x+16]).std() for x in range(0, w-15, 16)]
                          for y in range(0, h-15, 16)])
    return (np.quantile(patch, [.1, .5, .9]), np.quantile(local_rms, [.1, .5, .9]),
            correlation_size(power, fx, fy), np.array(radial_power)*100,
            np.array([horizontal, 1-horizontal-vertical, vertical])*100, local_rms)


def calm_coverage(rms, threshold):
    calm = set(zip(*np.nonzero(rms <= threshold)))
    count, largest = len(calm), 0
    while calm:
        stack = [calm.pop()]
        size = 0
        while stack:
            y, x = stack.pop()
            size += 1
            neighbors = calm.intersection(((y-1, x), (y+1, x), (y, x-1), (y, x+1)))
            calm.difference_update(neighbors)
            stack.extend(neighbors)
        largest = max(largest, size)
    return 100 * np.array([count, largest]) / rms.size


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rounds', nargs='*', default=['r11'], help='round names, optionally suffixed :bridge')
    args = parser.parse_args()
    errors = {name: [] for name in args.rounds}
    print('shot/ROI         source       luma p10/50/90  16px RMS p10/50/90  '
          'ACF W×L px  2–4/4–8/8–16/16–32/32–64 %  H/O/V %    calm total/largest %')
    for shot, direction in [('E1', 'north'), ('E2', 'south')]:
        paths = [('photo', ROOT / f'references/ground-truth/eureka-canal-{direction}.jpg')]
        for name in args.rounds:
            folder, _, variant = name.partition(':')
            if variant not in ('', 'bridge'):
                parser.error(f'unknown capture variant {variant!r}')
            filename = f'{shot}-bridge.png' if variant else f'{shot}.png'
            paths.append((name, ROOT / 'cook/captures' / folder / filename))
        images = [(name, luminance(path)) for name, path in paths]
        for location, box in PATCHES[shot].items():
            left, top, right, bottom = np.rint(np.tile(SIZE, 2)*box).astype(int)
            for name, frame in images:
                lum, rms, axes, bands, sector, tiles = analyze(frame[top:bottom, left:right])
                if name == 'photo':
                    threshold = np.quantile(tiles, .25)
                    ref_bands, ref_sector, ref_rms = bands, sector, rms
                else:
                    errors[name].append([abs(bands-ref_bands).sum()/2, abs(sector-ref_sector).sum()/2,
                                         abs(rms-ref_rms).mean()])
                calm = calm_coverage(tiles, threshold)
                values = ['/'.join(fmt % v for v in seq) for seq, fmt in
                          [(lum, '%.0f'), (rms, '%.1f'), (axes, '%.1f'), (bands, '%.0f'),
                           (sector, '%.0f'), (calm, '%.0f')]]
                print(f'{shot} {location:13} {name:12} {values[0]:15} {values[1]:19} '
                      f'{values[2]:11} {values[3]:26} {values[4]:10} {values[5]}')
    print('Equal-ROI mean error vs photos: radial and directional total variation (percentage points),'
          ' local RMS quantile MAE (luma levels)')
    for name, rows in errors.items():
        print(f"{name:12} " + ' / '.join(f'{v:.1f}' for v in np.mean(rows, axis=0)))


if __name__ == '__main__':
    main()
