#!/usr/bin/env python3
"""Rebuild data/{gator,eureka}.json from the vendored City of Cape Coral canal layer.

Run python3 scripts/extract_courses.py from the checkout. Only the standard library
is required. Station s is axial distance in metres. Each bank pair is a cut of a
source exterior at z=-s. A road gap has no bank pair. See each file's mapping.
Edit data/authoring/eureka-race-dressing.json for race placements and
eureka-reaches.json for bank scenery. Adjacent water is visual context only.
"""
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path("gis/godseye_cape_coral_canals.geojson")
# Reviewed vertex indices below refer to this ordering of the two city features.
GEOMETRY_HASHES = {
    2113: "ad92245e603f42426839302f2f4f858acb5b7812a72ba8835dc068616697fcc7",
    2682: "fdebd621a787772b7f94904b063ad3f66c07705d95966fdf2ceb498f6aabbbcd",
}


def metres(value):
    return round(value, 5) or 0.0


def midpoint(a, b):
    return [(v + w) / 2 for v, w in zip(a, b)]


class Frame:
    """WGS84 local linear projection, rotated to put forward along -Z."""

    def __init__(self, origin, aim):
        self.lon, self.lat = origin
        phi = math.radians(self.lat)
        f = 1 / 298.257223563
        e2 = f * (2 - f)
        w = math.sqrt(1 - e2 * math.sin(phi) ** 2)
        self.east_scale = math.radians(6378137.0 * math.cos(phi) / w)
        self.north_scale = math.radians(6378137.0 * (1 - e2) / w**3)
        east = (aim[0] - self.lon) * self.east_scale
        north = (aim[1] - self.lat) * self.north_scale
        self.bearing = math.atan2(east, north)
        self.sin, self.cos = math.sin(self.bearing), math.cos(self.bearing)

    def local(self, point):
        e = (point[0] - self.lon) * self.east_scale
        n = (point[1] - self.lat) * self.north_scale
        return [metres(e * self.cos - n * self.sin), metres(-e * self.sin - n * self.cos)]

    def metadata(self):
        return {
            "method": "Local linear WGS84 ellipsoid at origin latitude, rotated in the horizontal plane",
            "sourceCrs": "OGC:CRS84", "sourceOrder": ["longitude", "latitude"],
            "metresPerDegreeLon": self.east_scale, "metresPerDegreeLat": self.north_scale,
            "forwardBearingDegTrue": math.degrees(self.bearing) % 360,
            "forwardEN": [self.sin, self.cos], "rightEN": [self.cos, -self.sin],
        }


def exterior(feature, part):
    geom = feature["geometry"]
    polygons = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    rings = polygons[part]
    if len(rings) != 1 or rings[0][0] != rings[0][-1]:
        raise ValueError(f"Expected one closed exterior in {feature['id']} part {part}")
    return rings[0]


def water_slice(ring, s):
    """Intersect a closed ring with a horizontal line, including its boundary."""
    z = -s
    crossings = []
    intervals = []
    for (x0, z0), (x1, z1) in zip(ring, ring[1:]):
        if z0 == z:
            intervals.append((x0, x0))
        if z0 == z1 == z:
            intervals.append((min(x0, x1), max(x0, x1)))
        elif min(z0, z1) <= z < max(z0, z1):
            x = x0 + (x1 - x0) * (z - z0) / (z1 - z0)
            crossings.append(metres(x))
    crossings.sort()
    if len(crossings) % 2:
        raise ValueError(f"Unpaired waterline intersection at station {s}")
    intervals.extend(zip(crossings[::2], crossings[1::2]))
    merged = []
    for left, right in sorted(intervals):
        if merged and left <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], right)
        else:
            merged.append([left, right])
    return merged


def sample_sections(rings, length, landmarks, gap):
    # Include every bank vertex so interpolation within a wet reach follows the
    # original edges even at side-canal mouths and the oblique ends of the water.
    knots = {0.0, length, 20.0, 50.0}
    knots.update(-z for ring in rings for _, z in ring if 0 < -z < length)
    knots.update(point["s"] for point in landmarks if 0 < point["s"] < length)
    knots = sorted(knots)
    stations = [knots[0]]
    for a, b in zip(knots, knots[1:]):
        steps = math.ceil((b - a) / 8)
        stations.extend(metres(a + (b - a) * i / steps) for i in range(1, steps + 1))

    sections = []
    for s in stations:
        spans = [span for ring in rings for span in water_slice(ring, s)]
        dry = gap is not None and gap[0] < s < gap[1]
        if len(spans) != (0 if dry else 1):
            raise ValueError(f"Unexpected water topology at {s} m: {spans}")
        left, right = (None, None) if dry else spans[0]
        sections.append({"s": s, "left": left, "right": right})
    return sections


def joins(db, feature, parts, neighbours, frame):
    """A mouth must share two actual city vertices with the named neighbour."""
    own = {tuple(p) for i in parts for p in exterior(feature, i)}
    result = []
    for fid in neighbours:
        neighbour = db[fid]
        g = neighbour["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        other = {tuple(p) for poly in polys for ring in poly for p in ring}
        common = sorted(own & other)
        if len(common) != 2:
            raise ValueError(f"Expected two shared mouth endpoints at {fid}")
        mouth = [frame.local(p) for p in common]
        x, z = midpoint(*mouth)
        result.append({"kind": "canal junction", "name": neighbour["properties"]["NAME"],
                       "sourceId": fid, "s": metres(-z), "x": metres(x), "mouth": mouth})
    return result


def eureka_scenery(db, frame, landmarks, north, length):
    scenery = json.loads((ROOT / "data/authoring/eureka-reaches.json").read_text())
    starts = [region["startS"] for region in scenery["regions"]]
    if starts != sorted(set(starts)) or starts[0] != 0 or starts[-1] >= length:
        raise ValueError("Eureka scenery regions must partition the course in station order")
    for region in scenery["regions"]:
        for evidence in region["evidence"]:
            if evidence["source"] not in scenery["sources"]:
                raise ValueError(f"Missing source in {region['id']}")
    scenery["junctions"] = []
    for mark in landmarks:
        if mark["kind"] != "canal junction":
            continue
        feature = db[mark["sourceId"]]
        geom = feature["geometry"]
        parts = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        for part in range(len(parts)):
            ring = [frame.local(p) for p in exterior(feature, part)[:-1]]
            # Clockwise in XZ: the exterior is to the left of each directed edge.
            area = sum(a[0]*b[1] - a[1]*b[0] for a, b in zip(ring, ring[1:]+ring[:1]))
            if area > 0:
                ring.reverse()
            for i, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
                if sorted([a, b]) != sorted(mark["mouth"]):
                    continue
                # Open line for dry banks; closing it recovers the exact wet polygon.
                scenery["junctions"].append({"sourceId": feature["id"], "sourcePart": part,
                    "name": mark["name"], "bankPath": ring[i+1:] + ring[:i+1]})
        if sum(j["sourceId"] == feature["id"] for j in scenery["junctions"]) != 1:
            raise ValueError(f"Expected one adjacent polygon at {mark['name']}")
    scenery["northEndBank"] = [frame.local(p) for p in north[118:122]]
    return scenery


def build(db, metadata, fid):
    feature = db[fid]
    geometry = json.dumps(feature["geometry"], separators=(",", ":")).encode()
    digest = hashlib.sha256(geometry).hexdigest()
    if digest != GEOMETRY_HASHES[fid]:
        raise ValueError(f"City geometry changed for {fid}. Review the approach and frame anchors.")
    crossing = None
    gap = None
    approaches = []
    if fid == 2682:
        parts = [0]
        ring = exterior(feature, 0)
        # Opposing banks at the head of the long saltwater straight. Follow its
        # north bank west-southwest. The curved reach stays in its real position.
        start = midpoint(ring[12], ring[274])
        aim = [v + b - a for v, a, b in zip(start, ring[12], ring[36])]
        frame = Frame(start, aim)
        end = midpoint(ring[139], ring[140])  # western cap
        length = -frame.local(end)[1]
        landmarks = joins(db, feature, parts, [10425, 2420, 1842, 1933, 1932, 2390, 2162, 2402, 2572], frame)
        coverage = "From the long eastern straight to the western cap. The full saltwater polygon extends behind station zero."
    else:
        # The third city part lies immediately south of the photographed street
        # crossing. The first part continues north to its shared Montezuma mouth.
        parts = [0, 2]
        north, south = (exterior(feature, i) for i in parts)
        south_lip = midpoint(south[54], south[55])
        north_lip = midpoint(north[49], north[50])
        centre = midpoint(south_lip, north_lip)
        # Use matched opposite-bank vertices just inside the southern end cap.
        # The axis aims directly through the midpoint between the two crossing lips.
        start = midpoint(south[1], south[4])
        frame = Frame(start, centre)
        x, z = frame.local(centre)
        if abs(centre[1] - 26.7026) > 0.0001:
            raise ValueError("Crossing falls outside the E1/E2 reference latitude")
        crossing = {
            "name": "Eureka street crossing", "s": -z, "x": x, "z": z,
            "lon": centre[0], "lat": centre[1],
            "locationMethod": "Midpoint between the facing GIS end-cap midpoints at the shot-card latitude.",
            "shotCard": "direction/BAR_AND_FEEL_SPEC_v1.md §2.1",
            "cameraXYZ": [x, 3.5, z],
            "views": {
                "E1": {"bearingDegTrue": 0, "directionXZ": [-frame.sin, -frame.cos],
                       "reference": "references/ground-truth/eureka-canal-north.jpg"},
                "E2": {"bearingDegTrue": 180, "directionXZ": [frame.sin, frame.cos],
                       "reference": "references/ground-truth/eureka-canal-south.jpg"},
            },
        }
        # End on a full-width slice just inside the terminal oblique cap.
        length = metres(min(-frame.local(north[i])[1] for i in (118, 121)) - 1)
        landmarks = joins(db, feature, parts, [2534, 2735], frame)
        landmarks.append({"kind": "street crossing", "name": crossing["name"], "s": -z, "x": x})
        coverage = "Southern approach and the whole northern reach toward Montezuma. Part 1 lies beyond a second road south of this course."

    rings = [[frame.local(p) for p in exterior(feature, i)] for i in parts]
    if crossing is not None:
        gap = [max(-z for _, z in rings[1]), min(-z for _, z in rings[0])]
        if not gap[0] < crossing["s"] < gap[1]:
            raise ValueError("Crossing must lie between the two wet approaches")
        crossing["gapS"] = gap
        for label, part, ring_index, edge, limits in (
            ("south", 2, 1, [south[54], south[55]], [0.0, gap[0]]),
            ("north", 0, 0, [north[49], north[50]], [gap[1], length]),
        ):
            lip = [frame.local(p) for p in edge]
            approaches.append({"side": label, "sourcePart": part, "polygonIndex": ring_index,
                               "wetRangeS": limits, "crossingEdge": lip,
                               "edgeMidpointS": metres(-midpoint(*lip)[1])})

    landmarks.sort(key=lambda item: item["s"])
    sections = sample_sections(rings, length, landmarks, gap)
    attrs = feature["properties"]
    basin_field = "NAV_SYST" if fid == 2682 else "Basin"
    course = {
        "name": attrs["NAME"].title(), "basin": attrs[basin_field], "waterType": attrs["WATER_TYPE"],
        "length": length, "polygon": rings[0], "polygons": rings, "sections": sections,
        "origin": {"lon": frame.lon, "lat": frame.lat}, "projection": frame.metadata(),
        "crossingS": crossing["s"] if crossing else None, "crossing": crossing,
        "approaches": approaches, "landmarks": landmarks,
        "source": {"file": SOURCE.as_posix(), "url": metadata["source_url"],
                   "fetchedAt": metadata["fetched_at"], "objectId": fid,
                   "properties": attrs, "basinField": basin_field, "geometrySha256": digest,
                   "partIndices": parts, "coverage": coverage},
        "mapping": {
            "units": "metres", "axes": "X right, Y up, forward -Z. Water surface Y=0 is a local datum.",
            "station": "s=-z is distance projected onto the forward axis. length is the station span.",
            "placement": "At a wet station interpolate left and right X separately between adjacent wet sections. For lateral fraction u from 0 to 1, x=left+u*(right-left), z=-s.",
            "distance": "On a wet reach sum hypot(deltaX, deltaS) between successive positions for travelled distance. The crossing gap counts in axial stationing.",
            "surface": "Each entry in polygons is a separate closed exterior. polygon is polygons[0]. Null banks mark an empty intersection. End interpolation at each wet range.",
            "geography": "E=(lon-origin.lon)*metresPerDegreeLon, N=(lat-origin.lat)*metresPerDegreeLat. x=dot([E,N],rightEN), z=-dot([E,N],forwardEN). Inverse: [E,N]=x*rightEN-z*forwardEN.",
        },
    }
    if fid == 2113:
        course["scenery"] = eureka_scenery(db, frame, landmarks, north, length)
        course["scenery"]["sources"]["bankCover"] = "data/authoring/eureka-cover.json"
        survey = ROOT / "data/authoring/eureka-survey.json"
        if survey.is_file():
            course["shoreSurvey"] = json.loads(survey.read_text())
            regions = course["scenery"]["regions"]
            for i, region in enumerate(regions):
                first = region["startS"]
                last = regions[i+1]["startS"] if i+1 < len(regions) else math.nextafter(length, math.inf)
                samples = [row for row in course["shoreSurvey"]["bankSamples"] if first <= row["s"] < last]
                counts = {side: {use: sum(row[side] == use for row in samples)
                                 for use in ("residential", "vacant", "unclassified")}
                          for side in ("left", "right")}
                region["evidence"].append({"kind": "county survey", "confidence": "high", "source": "county",
                    "claim": "Counts of sampled frontage by bank. Transects follow irregular GIS stations.",
                    "sampleCounts": counts})
        docks = json.loads((ROOT / "data/authoring/eureka-residential-docks.json").read_text())["fixtures"]
        course["residentialSolids"] = [dict(solid,fixtureId=fixture["id"]) for fixture in docks for solid in fixture["solids"]]
        course["mode"] = "drag"
        course["raceDressing"] = json.loads((ROOT / "data/authoring/eureka-race-dressing.json").read_text())
    return course


def main():
    collection = json.loads((ROOT / SOURCE).read_text())
    db = {f["id"]: f for f in collection["features"]}
    courses = {name: build(db, collection["metadata"], fid)
               for name, fid in (("gator", 2682), ("eureka", 2113))}
    for name, course in courses.items():
        path = ROOT / "data" / (name + ".json")
        output = json.dumps(course, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
        if not path.exists() or path.read_text() != output:
            path.write_text(output)
        print(f"{name}: {course['length']:.2f} m, {len(course['sections'])} sections")


if __name__ == "__main__":
    main()
