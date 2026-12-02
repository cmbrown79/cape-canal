"""Periodic gravity-capillary and fine capillary slopes for a 6.4 m water tile.

R/G and B/A each contain the x/z derivatives of one random height field.
The PNG's top row maps to positive world z in the repeating Three texture.
"""
from pathlib import Path

import numpy as np
from PIL import Image


def slope_pair(rng, n, sigma_x, sigma_z):
    k = np.fft.fftfreq(n, d=6.4/n)
    kx, kz = k[None, :], -k[:, None]
    # Filter the height spectrum before differentiation. Using one scale for
    # both derivatives preserves the wind field's long cross-wind crests.
    height = np.fft.fft2(rng.standard_normal((n, n)))
    height *= np.exp(-.25*((kx/sigma_x)**2 + (kz/sigma_z)**2))
    slopes = np.stack([np.fft.ifft2(1j*k*height).real for k in (kx, kz)], axis=-1)
    return slopes / (2.75 * slopes.std(axis=(0, 1)).max())


def main():
    rng = np.random.default_rng(2113)
    wind = slope_pair(rng, 512, 1.30, 3.55)
    # The fine glints have short, scattered tips even along a wind crest.
    fine = slope_pair(rng, 512, 8.5, 9.0)
    packed = np.rint(127.5 + 127*np.clip(np.concatenate([wind, fine], axis=-1), -.98, .98))
    path = Path(__file__).resolve().parents[1] / 'data/ripple-slopes.png'
    Image.fromarray(packed.astype(np.uint8)).save(path)


if __name__ == '__main__':
    main()
