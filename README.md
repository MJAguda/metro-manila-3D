# Metro Manila 3D map

A detailed 3D map of the 17 cities and municipalities of Metro Manila, cut along their real borders. It is the base
for a city-building simulator about traffic and flooding. Game mechanics come later; this stage is the map only.

Live: https://mjaguda.github.io/metro-manila-3D/ (republished after every push to `main` that changes `public/`)

## Run it

```bash
python3 public/serve.py 8840
```

Open http://localhost:8840 for all 17 cities together, or pick one at the top left (`?city=marikina`).
The full map reads the same city folders side by side, so a change to one city shows up there after a reload.
Around and under the 3D city lies the flat OpenStreetMap, fetched live from openstreetmap.org while you look (`public/src/basemap.js`; follow their [tile rules](https://operations.osmfoundation.org/policies/tiles/)). Drag with the left mouse button to move the map, with the right one to turn and tilt it, and use the wheel to zoom. The map opens facing north; click the compass to turn back to north. In Walk, move the mouse to look, W A S D to walk,
Esc to leave.
Click a city or area name to go there.
It needs internet access, because three.js loads from jsdelivr.

## One folder per city

Everything that belongs to one city is in `public/cities/<city>/`:

| File | What it changes | After editing |
|---|---|---|
| `edits.py` | its buildings and roads: change, remove or add | `python3 tools/tiles.py <city>` |
| `look.js` | its colours, opening view and your own 3D objects | reload the page |
| `city.json` | its name and how many trees it gets | `python3 tools/tiles.py <city>` |
| `tiles/` | generated, never edit by hand | - |

To change a building: double-click it in the map, copy the line, paste it into that city's `edits.py`, change it, rebuild.
Building one city never touches another city's folder. A building belongs to the city its middle point is in.

The viewer draws three levels: 4 km pieces with painted roofs far away, 1 km blocks with simple buildings, and
detailed 250 m tiles close by.

**Shared by all cities:** `public/src/` (viewer) and `tools/` (data steps). A change there affects every city, and a
change in `tools/tiles.py` only shows up in the cities you rebuild.

## Rebuild the data

Packages live in `.pylibs/` (osmium, shapely, rasterio, numpy): run `export PYTHONPATH=.pylibs` first.

1. `python3 tools/extract.py` - reads the Philippines extract, about 3 minutes
2. `python3 tools/terrain.py` - estimates bare ground from the elevation tiles
3. `python3 tools/split.py` - cuts the data along the city borders. Keeps your city files
4. `python3 tools/tiles.py marikina` - builds one city, or `all`. Reload the page afterwards, not during
5. `python3 tools/rail.py` - railways, for the whole metro (needs the built cities). Rebuild the cities a line passes through
   when its stations change, because mapped station buildings are left out there
6. `python3 tools/routes.py` - bus and jeepney routes, their stops and road bans, for the whole metro. Run it after rebuilding roads
7. `python3 tools/graph.py` - all roads of the metro in one file (`public/cities/graph.json`) for trip times. Run it after rebuilding roads

Checks: `python3 tools/check.py borders` and `python3 tools/check.py isolation`.

## Real or estimated

- Real (OpenStreetMap): city borders, building outlines, streets, bridges, rivers, creeks and names.
- Estimated: most building heights and types, some road widths, bridge heights, and the terrain, which is cleaned from
  30 m data that also measures roofs and trees. Good for hills and valleys, not for street-level flood depth.
- Invented: wall and roof colours, shop signs, nearly all trees, electric poles, every vehicle.
- Borders on Manila Bay and Laguna de Bay run far out over the water. They are trimmed to 220 m from the shore.

## Landmarks and population

- `public/cities/<city>/landmarks.js` holds that city's landmarks, built with the shapes in `public/src/landmarks.js`. Outline
  and place are real; the shape is modelled by hand and approximate.
- `public/cities/population.json` holds the 2024 census per city (Proclamation 973, as of 1 July 2024). Typed numbers stay in
  that browser and change how many people walk in that city.

## Vehicle models

- `public/src/fleet.js` lists which models drive around, with their real length and width (also used for collisions) and how often
  each appears. To make one more common, raise its number.
- The numbers are units sold in the Philippines in 2025 where published: Toyota and Mitsubishi per model, and the Ford Everest. Ranger,
  Navara, Ertiga, City, both BYDs and all motorcycles are estimates. Sales are not the same as cars on the road, which are often older.
- `public/src/cars.js` (`SPEC`) and `public/src/figures.js` (`BIKES`) hold the shapes: sizes are real where found, wheelbases of some
  motorcycles are estimates, lamps, grilles and lines are approximate, and there are no badges.

## Railways

- Lines cross city borders, so they are one shared layer: `tools/rail.py` writes `public/cities/rail.json`, `public/src/rail.js`
  draws tracks, stations and trains. Each piece knows its city, so a city shown alone ends at its border.
- Real: tracks, station names and places, which lines run, size and colours of the trains. Estimated: heights, platforms,
  roofs, stairs, the timetable. MRT-7 and PNR have tracks but no trains, because neither carries passengers there now.

## Sources

| Data | Source | Licence |
|---|---|---|
| Streets, buildings, water, rail, borders | Geofabrik Philippines extract (OpenStreetMap) | ODbL, credit required |
| Elevation | Copernicus DEM GLO-30, tiles N14E120 and N14E121 | free, credit required |

`data/` holds downloads and work files and stays out of git. `prototype/` is the first Mandaluyong version.

## Traffic

- `tools/net.py` turns each city's roads into a connected network (`tiles/n_<I>_<J>.json`). Traffic lights stand where
  OpenStreetMap has them. To rebuild only the roads: `python3 tools/tiles.py --roads marikina` (or `all`).
- `public/src/traffic.js` moves the vehicles: they pick a route, keep their distance, change lanes, queue at red lights,
  give way and turn. `main.js` only draws them. Only roads near the camera are alive.
- Every vehicle is a solid box with a front axle that steers and a rear axle that follows. A move that would touch another
  vehicle is refused, so they brake, wait or back up instead of passing through each other.
- Nothing solid stands in a lane: `tools/tiles.py` cuts buildings and walls back to the road's edge and puts columns of
  flyovers and railways beside the lanes, or on both sides with a beam across. Check it with
  `node tools/check_solid.mjs 121.0537 14.5812` (longitude, latitude).
- People walk on sidewalks and cross at junctions. `tools/walks.py` finds those paths for each city (`w_<I>_<J>.json`) and also
  places the painted crossings; `public/src/walkers.js` moves the people; `public/src/figures.js` holds the models of people,
  motorcycles and tricycles, `public/src/cars.js` those of the other vehicles. How many people are out is an estimate: `RATE` in `walkers.js`, and `FOOT` by hour in `main.js`.
  Check it with `node tools/check_people.mjs 121.0537 14.5812`.
- Buses and jeepneys drive the routes mapped in OpenStreetMap (`public/cities/routes.json`). Many real jeepney routes are not
  mapped, and the number of vehicles per route is an estimate. At the end of a route they continue on another one from there.
- Road bans: motorcycles under 400 cc stay off expressways (and roads tagged so), tricycles stay off the national, circumferential
  and radial roads of MMDA Regulation 24-022 (`NO_TRICYCLES` in `tools/routes.py`). That 2% of motorcycles are 400 cc or more is a guess.
- Everyone else has a destination (`journey()` in `traffic.js`) and takes roads that bring them closer, around long queues.
- When vehicles block each other they sound the horn, steer around, back up or let one through (`unjam()`). On top of that,
  traffic enforcers (`public/src/enforcers.js`) watch big junctions, wave on drivers whose way is free, and lengthen or end a
  green light. They are rules inside the simulation, not an online AI service.
- Road rules come from Republic Act 4136 (sections 35 to 45, listed at the top of `traffic.js`): keep right, signal before
  turning or changing lanes, change lanes only into a safe gap, turn from the correct lane, yield to the right and to
  through roads. Speed limits are 20 to 40 km/h by road type, 60 on the big roads (an MMDA rule; 50 for buses).
- The panel at the left shows how many vehicles are on Metro Manila's roads, per kind; typed numbers stay in that browser.
  The defaults are estimates (sources in `estimate()` in `traffic.js`). The roads near the camera get their share of the
  total by lane length, from `public/cities/roads.json`; run `python3 tools/lanes.py` after rebuilding roads.
- **Now** follows the clock in Manila; Day, Sunset and Night use a weekday at 1 PM, 5:50 PM and 10 PM.
- Real: roads, one-way streets, lanes where mapped, light locations. Estimated: the hourly pattern, light timings, the mix
  of vehicles and every single vehicle. No public service shares the position of individual cars.
- Test it without the viewer (server running): `node tools/check_traffic.mjs 121.0244 14.5560 0.8 240`

**Live traffic (optional).** Get a TomTom developer key, save it as one line in `data/tomtom.key` (git ignores this file)
and choose Now. `public/serve.py` then asks TomTom for traffic tiles (speeds on nearly all through roads) and incidents
(accidents, closures, road works, jams), so the key never reaches the page. Roads are coloured by how fast they move compared
with a clear road, vehicles drive at the reported speeds, slow and jammed roads are already queued when you arrive, and closed
roads stay empty. The Live traffic button hides the colours. Speeds are renewed every 3 minutes, incidents every 20.
The number of vehicles in a queue is estimated from the speed: TomTom gives speeds, not counts. Small streets without data
keep the typical pattern. The server counts its requests in `data/tomtom.used.json` and stops before the free allowance ends.
The published page has no server and so no key. There, a visitor can paste their own TomTom key in the Live traffic panel
(`public/src/ownkey.js`): it stays in that browser, goes only to TomTom, and has its own request limits. Never put a key in this
repository or in the page. [TomTom's terms](https://docs.tomtom.com/legal/terms-and-conditions) (December 2026) limit the free
plan to your own testing and forbid serving saved answers to several people, so do not share one key's data with visitors.
Check: `node tools/check_live.mjs 121.0537 14.5812`.

**Trip time.** Choose two places (type a name or click the map) to see the quickest way by car, the time now and the time on clear
roads. `public/src/trip.js` finds the way, `tripmap.js` draws it. Roads without live data use estimated speeds for their size and
the hour, set at the top of `trip.js`. The Slowest main roads list averages live speeds over whole roads of 2 km or more.

**Number coding and truck ban.** `public/src/rules.js` holds the days, hours, plate digits and holidays. Cars and vans with a coded
plate stay away during coding hours; trucks stay off main roads during the ban, and off EDSA all day. Published truck ban hours
differ between sources, so check them with the MMDA. Dates of moved holidays are added by hand.

**Stops.** Buses and jeepneys pull over at mapped stops, jeepneys also just past corners. How long they wait is an estimate.

**Road works, closures and accidents.** `public/src/works.js` places cones, barriers and stopped cars where TomTom reports them.
The place is real; the number of cones or cars, and which lane, are invented.
Check rules, stops and road works: `node tools/check_rules.mjs 121.0509 14.5817`.
