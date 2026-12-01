# Kinetic

A sports map style for [MapLibre GL JS](https://maplibre.org/), designed from scratch on MapTiler
vector tiles (OpenMapTiles schema), with a year of my own rides, runs and hikes from Strava on top.

**Live demo:** https://marcelorigoto1.github.io/sport-map/

The whole map is one style file, [`styles/kinetic.json`](styles/kinetic.json), including the activities
layer. Patterns and icons are drawn in code ([`js/symbols.js`](js/symbols.js)).

## Design intent

Most basemaps treat sport as background detail. Kinetic flips that: the base is quiet and desaturated,
and everything you can play, run, ride or swim on is the brightest thing on the map.

| Decision | Why |
|---|---|
| **Neutral base**: warm grey paper, white roads with pale casings, muted greens | Leaves the full colour range for sport data. Roads stay legible but never compete with activities. |
| **Pitches with mown-grass stripes**, white edge lines from z15 | The stripe pattern says "pitch" faster than a flat green and separates pitches from parks. |
| **Running tracks in terracotta with lanes** | The real surface colour; lanes appear only when the track is wide enough to show them. |
| **Pools in bright cyan** with a white edge | Distinct from lakes and rivers, which stay a soft blue. |
| **Cycleways in strong blue** with a white casing | The network a rider looks for first. |
| **Activities coloured by sport** (ride, run, hike, football) with a soft glow | A `match` expression on `sport`; the glow keeps thin tracks visible at low zoom. |
| **One icon system**: coloured disc, white glyph, 24-unit grid | Sport POIs (centres, gyms, pools, pitches, stadiums, ice rinks, golf, bike shops) read as a family. |

## Data-driven styling

- `match` on `sport` for activity colour; on `subclass` / `class` for POI icons
- `feature-state` (`hover`) to widen and brighten the activity under the cursor
- `interpolate` on zoom for every line width; nested `match` inside it so each road class grows at its own rate
- `symbol-sort-key` so stadiums and sports centres win label collisions over smaller facilities
- Filters set at runtime (`setFilter`) for the chapter (Salzburg / Olomouc) and sport toggles

## From route frequency to tracks

Many activities repeat the same routes, so at city scale Kinetic draws **each path once**, coloured
by how often it was used, then crossfades to the individual tracks:

| Zoom | Shown |
|---|---|
| up to 12 | Frequency lines: a path used once is drawn in the sport's **normal colour**, darker where 2 or 3 activities overlap, darkest at 4+ |
| 12 to 13.5 | Crossfade between the frequency lines and the individual tracks |
| 13.5+ | **Individual tracks**, coloured by sport, with hover and details on click |

The frequency is computed ahead of time by `build_activities.py`, not on the fly:

1. Each (already trimmed) track is sampled every 10 m and snapped to a 35 m grid.
2. A cell's `count` is the number of distinct activities **of the same sport** that passed through it.
3. Counts are median-smoothed along each track, so a street that is only crossed does not turn dark.
4. Tracks are walked in date order; cells not drawn yet become lines, split where the count changes,
   and simplified with Douglas-Peucker (4 m).

The result: 877 km of activities become 405 km of unique paths. In the style, `line-color` is a
`match` on sport with an `interpolate` on `count` inside, and `line-sort-key` puts the most-used paths
on top.

An earlier version used one heatmap per sport. It was dropped: MapLibre renders heatmaps at a
quarter of the screen resolution (thin tracks turned pixelated), and four heatmap layers made the map
slow, especially over 3D terrain. Precomputed vector lines are sharp at any zoom and cheap to draw.

## 3D

The **3D terrain** button turns on MapLibre terrain (MapTiler terrain-RGB, ×1.4), a sky and fog that
fade with zoom, and `fill-extrusion` buildings shaded by height. Activities are plain line layers, so
they drape over the relief on their own: the Untersberg hike climbs 1,372 m up the mountain face.
A quiet grey hillshade stays on in both modes; in 3D it works as baked lighting and makes slopes
readable. Buildings are drawn under the activity layers, so tracks are never hidden behind them.

## Privacy

Activities come from my Strava account. Before anything is published,
[`build_activities.py`](build_activities.py) decodes each track and removes the **first and last 300 m**,
since start and end points usually reveal where someone lives. The raw export stays in `data/raw/`,
which is git-ignored.

```bash
python build_activities.py   # data/raw/strava_activities.json -> data/activities.geojson
```

## Run locally

```bash
python -m http.server 8000
# open http://localhost:8000
```

The MapTiler key in `js/app.js` is restricted to this site's domains and `localhost`. The style file
holds no key: `transformRequest` appends it to every MapTiler request.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) ·
Tiles and fonts © [MapTiler](https://www.maptiler.com/copyright/) ·
Activities, style, symbols and demo © Marcelo Rigoto.
