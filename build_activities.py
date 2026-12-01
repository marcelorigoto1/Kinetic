"""
Turns raw Strava activities into the public GeoJSON used by the map.

Input : data/raw/strava_activities.json  (NOT committed: see .gitignore)
Output: data/activities.geojson           (lines, safe to publish)
        data/activity_paths.geojson      (each path drawn once, with how many activities used it)

Privacy: the first and last TRIM_M metres of every track are removed, because
start and end points usually reveal where the athlete lives.
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "data", "raw", "strava_activities.json")
OUT = os.path.join(HERE, "data", "activities.geojson")
OUT_PATHS = os.path.join(HERE, "data", "activity_paths.geojson")
TRIM_M = 300
CELL_M = 35      # two tracks closer than this count as the same path
STEP_M = 10      # sampling step along each track when counting
SMOOTH = 5       # median window (cells): ignores a single crossing street
SIMPLIFY_M = 4   # Douglas-Peucker tolerance for the output lines

SPORT_GROUP = {
    "Ride": "ride", "MountainBikeRide": "ride", "GravelRide": "ride", "EBikeRide": "ride",
    "Run": "run", "TrailRun": "run",
    "Hike": "hike", "Walk": "hike",
    "Soccer": "football",
}

REGIONS = {
    "salzburg": (12.8, 47.45, 13.3, 47.98),
    "olomouc": (16.95, 49.4, 17.5, 49.8),
}


def decode_polyline(s):
    """Google encoded polyline -> [(lat, lng), ...]"""
    coords, index, lat, lng = [], 0, 0, 0
    while index < len(s):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(s[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += delta
            else:
                lng += delta
        coords.append((lat / 1e5, lng / 1e5))
    return coords


def haversine(a, b):
    r = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def trim(points, metres):
    """Drop `metres` of track from the start and from the end."""
    def cut_front(pts):
        walked = 0
        for i in range(1, len(pts)):
            walked += haversine(pts[i - 1], pts[i])
            if walked >= metres:
                return pts[i:]
        return []
    front = cut_front(points)
    return cut_front(front[::-1])[::-1]


def sample(points, step):
    """Points every `step` metres along a track."""
    out, carry = [points[0]], 0.0
    for a, b in zip(points, points[1:]):
        seg = haversine(a, b)
        pos = step - carry
        while pos <= seg:
            t = pos / seg
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            pos += step
        carry = (carry + seg) % step
    return out


def to_xy(lat, lng, lat0):
    """Local equirectangular metres, good enough within one city."""
    return lng * 111320 * math.cos(math.radians(lat0)), lat * 110540


def simplify(points, tol):
    """Douglas-Peucker on (lat, lng) points, tolerance in metres."""
    if len(points) < 3:
        return points
    lat0 = points[0][0]
    xy = [to_xy(lat, lng, lat0) for lat, lng in points]
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = xy[a], xy[b]
        dx, dy = x2 - x1, y2 - y1
        norm = math.hypot(dx, dy) or 1e-9
        best, idx = 0, None
        for i in range(a + 1, b):
            d = abs(dy * (xy[i][0] - x1) - dx * (xy[i][1] - y1)) / norm
            if d > best:
                best, idx = d, i
        if idx is not None and best > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]


def frequency_paths(features):
    """
    Draw every path once, tagged with how many activities of the same sport used it.

    Each track is sampled every STEP_M and snapped to a CELL_M grid. A cell's count is the number of
    distinct activities (same sport) passing through it; counts are median-smoothed along each track
    so a street that is merely crossed does not light up. Tracks are then walked in date order and
    every cell not yet drawn becomes part of a line, split wherever the count changes.
    """
    lat0 = 48.5
    key = lambda lat, lng: tuple(int(math.floor(v / CELL_M)) for v in to_xy(lat, lng, lat0))
    tracks, users, centre = [], {}, {}
    for f in features:
        sport = f["properties"]["sport"]
        pts = sample([(lat, lng) for lng, lat in f["geometry"]["coordinates"]], STEP_M)
        cells = []
        for lat, lng in pts:
            c = key(lat, lng)
            acc = centre.setdefault(c, [0.0, 0.0, 0])
            acc[0] += lat; acc[1] += lng; acc[2] += 1
            if not cells or cells[-1] != c:
                cells.append(c)
        for c in set(cells):
            users.setdefault((sport, c), set()).add(f["properties"]["id"])
        tracks.append((f, sport, cells))

    out, drawn = [], set()
    for f, sport, cells in tracks:
        raw = [len(users[(sport, c)]) for c in cells]
        h = SMOOTH // 2
        counts = [sorted(raw[max(0, i - h):i + h + 1])[len(raw[max(0, i - h):i + h + 1]) // 2] for i in range(len(raw))]

        def emit(run, n):
            if len(run) >= 2:
                pts = [(centre[c][0] / centre[c][2], centre[c][1] / centre[c][2]) for c in run]
                out.append({"type": "Feature",
                            "properties": {"sport": sport, "region": f["properties"]["region"], "count": n},
                            "geometry": {"type": "LineString",
                                         "coordinates": [[round(lng, 5), round(lat, 5)] for lat, lng in simplify(pts, SIMPLIFY_M)]}})

        run, run_n = [], None
        for c, n in zip(cells, counts):
            if (sport, c) in drawn:
                if run:
                    emit(run + [c], run_n)   # close the gap onto the path already drawn
                run, run_n = [], None
                continue
            if run and n != run_n:
                emit(run + [c], run_n)       # share the boundary cell so the line stays continuous
                run = [run[-1]]
            run.append(c)
            run_n = n
            drawn.add((sport, c))
        if run:
            emit(run, run_n)
    return out


def region_of(points):
    lat = sum(p[0] for p in points) / len(points)
    lng = sum(p[1] for p in points) / len(points)
    for name, (w, s, e, n) in REGIONS.items():
        if w <= lng <= e and s <= lat <= n:
            return name
    return "other"


def main():
    raw = json.load(open(RAW, encoding="utf-8"))
    features, problems = [], []

    for a in raw:
        pts = decode_polyline(a["polyline"])
        # Sanity check: a transcription error in the polyline shows up as a huge jump.
        jumps = [haversine(pts[i - 1], pts[i]) for i in range(1, len(pts))]
        if jumps and max(jumps) > 5000:
            problems.append(f'{a["id"]} {a["name"]}: jump of {max(jumps) / 1000:.1f} km')
        kept = trim(pts, TRIM_M)
        if len(kept) < 2:
            problems.append(f'{a["id"]} {a["name"]}: too short after trimming')
            continue
        features.append({
            "type": "Feature",
            "properties": {
                "id": a["id"],
                "name": a["name"],
                "sport": SPORT_GROUP.get(a["sport"], "other"),
                "strava_type": a["sport"],
                "date": a["start"][:10],
                "distance_km": round(a["distance"] / 1000, 1),
                "moving_min": round(a["moving_time"] / 60),
                "elevation_m": round(a["elevation_gain"]),
                "region": region_of(pts),
            },
            "geometry": {"type": "LineString", "coordinates": [[round(lng, 5), round(lat, 5)] for lat, lng in kept]},
        })

    features.sort(key=lambda f: f["properties"]["date"])
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": features}, f, ensure_ascii=False, separators=(",", ":"))

    by = {}
    for f in features:
        k = (f["properties"]["region"], f["properties"]["sport"])
        by.setdefault(k, [0, 0])
        by[k][0] += 1
        by[k][1] += f["properties"]["distance_km"]
    paths = frequency_paths(features)
    with open(OUT_PATHS, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": paths}, f, separators=(",", ":"))
    hist = {}
    for p_ in paths:
        n = min(p_["properties"]["count"], 4)
        hist[n] = hist.get(n, 0) + 1
    print(f"{len(paths)} frequency paths written to {os.path.relpath(OUT_PATHS, HERE)} "
          f"(segments by count: {', '.join(f'{k}{"+" if k == 4 else ""}: {v}' for k, v in sorted(hist.items()))})")

    print(f"{len(features)} activities written to {os.path.relpath(OUT, HERE)} (trimmed {TRIM_M} m at each end)")
    for (reg, sport), (n, km) in sorted(by.items()):
        print(f"  {reg:9} {sport:9} {n:3} activities  {km:7.1f} km")
    print("\n".join(["Problems:"] + problems) if problems else "No problems found.")


if __name__ == "__main__":
    main()
