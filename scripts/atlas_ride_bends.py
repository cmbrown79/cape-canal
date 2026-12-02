"""Measure the compiled riding line with the atlas circuit bend survey."""
import json
from pathlib import Path

import numpy as np

from atlas_loops import corners, stations

ROOT = Path(__file__).resolve().parents[1]


def survey(ride):
    atlas = ride['atlas']
    points = np.asarray(atlas['line'], dtype=float)
    length = stations(points)[-1]
    # Circuit files describe one full lap. The angle at the timing line counts.
    bends = corners(points, atlas['kind'] == 'circuit')
    return {
        'turnsPerKm': round(1000 * len(bends) / length, 2),
        'turns': len(bends),
        'lineMeters': round(length, 2),
        'stationsM': [s for s, _ in bends],
    }


if __name__ == '__main__':
    rows = {}
    for path in sorted((ROOT / 'data/rides').glob('*.json')):
        ride = json.loads(path.read_text())
        if ride.get('atlas'):
            rows[ride['id']] = survey(ride)
    target = ROOT / 'data/atlas/ride-bends.json'
    target.write_text(json.dumps(rows, indent=2) + '\n')
    print({key: row['turnsPerKm'] for key, row in rows.items()})
