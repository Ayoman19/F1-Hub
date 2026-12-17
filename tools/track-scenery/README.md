# Track scenery

Builds `src/main/resources/static/tracks/scenery/<id>.json`: the real surroundings of each circuit
(forests, grass, water, beaches, buildings, grandstands, car parks, piers, roads, other circuits, fairground
wheels and rollercoasters) from OpenStreetMap, in the race game's world coordinates. The race page loads the
file with the circuit and draws it.

**The look is a cartoon, not a map.** The data only says *where* things are; the game draws them in flat bold
colours to match the cars: natural shapes are rounded off (Chaikin, `rounded()` in `race-scenery.js`), every
shape gets a soft outline, woods become a dense canopy of overlapping cartoon trees, grandstands are striped
and full of fans, car parks are full of cars, boats are moored stern-to along piers and marina quays, beaches
get umbrellas. Per-circuit colours (ground, trees, pines/palms, accent trees, grandstands, roofs) live in
`THEMES` near the top of `race.js`; named landmark buildings are styled by `LANDMARKS` in `race-scenery.js`.
So `convert.js` simplifies natural shapes hard (2.5 m): the rounding hides the steps and keeps files small.

Data: © OpenStreetMap contributors (ODbL), circuit outlines from
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (CC BY 4.0). Both are credited on the race page.

## Steps

Run from this folder with Node 18+ (uses the built-in `fetch`). `TRACKS` is the game's track folder:
`../../src/main/resources/static/tracks`.

1. **Outlines**: download `f1-circuits.geojson` from the f1-circuits repo into this folder:
   `curl -LO https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson`
2. **Fit**: `node fit.js TRACKS` fits each game circuit onto its real outline (a rigid fit; errors are
   1-7 m except Yas Marina at ~12 m, whose layout changed) and writes `fits.json`.
3. **Download**: `node fetch.js TRACKS [id,id]` queries the Overpass API around each circuit and caches
   the raw answers in `raw/`. Land use, water, piers, attractions and big roads come from a box 800 m around
   the circuit; buildings, pools and small streets only from within 480 m of the track. It rotates through public mirrors
   when one is busy; re-run it to fill in any that failed.
4. **Coastlines** (coastal circuits only): `node fetch-coast.js TRACKS` downloads the coastline lines into
   `raw/<id>.coast.json`. OSM has no sea polygons, so `sea.js` rebuilds the water from them (land is on the
   left of a coastline) and closes it along the edge of the area.
5. **Trees**: `node fetch-trees.js TRACKS` downloads individually mapped trees and tree rows within
   480 m of the track into `raw/<id>.trees.json`.
6. **Convert**: `node convert.js TRACKS [id,id]` classifies, simplifies and writes the scenery files.
7. **Look**: `node preview.js OUTDIR [id,id] [--zoom 4] [--views overview,0,0.5,X:Y]` serves the static site,
   opens the race page in headless Chrome and saves screenshots: the whole circuit, points round the lap
   (fractions) or world coordinates. `FPS=1` also prints the frame rate at each view.

## Layout updates

The game's centrelines are older than some circuits' current layouts. `node splice-layout.js TRACKS id out.json`
keeps the game's points wherever they lie within 9 m of the f1-circuits outline and splices in a smoothed
spline of the outline elsewhere, with widths blended across the gap. Used for Yas Marina (2021), Barcelona
(2021 Turn 10, 2023 no chicane), Albert Park (2022) and Zandvoort (2020). After a splice, check the corner
names in race.js (`CORNERS`), since the detected corner count can change, and re-run `convert.js`.

`raw/` and `f1-circuits.geojson` are downloads and aren't committed.
