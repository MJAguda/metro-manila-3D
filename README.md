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
Around and under the 3D city lies the flat OpenStreetMap, fetched live from openstreetmap.org while you look (`public/src/map/basemap.js`; follow their [tile rules](https://operations.osmfoundation.org/policies/tiles/)). Drag with the left mouse button to move the map, with the right one to turn and tilt it, and use the wheel to zoom. The map opens facing north; click the compass to turn back to north. In Walk, move the mouse to look, W A S D to walk,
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

## How the code is organized

Plain JavaScript modules, no build step: what is in `public/` is what gets published. One folder per part, so a change to one part
stays in its folder:

| Folder in `public/src/` | What is in it |
|---|---|
| `main.js` | starts the map and connects the parts; clicks on the map and the drawing loop |
| `core/` | maths and constants everybody uses |
| `map/` | cities, ground, buildings, landmarks, railways, materials, the flat map around it |
| `traffic/` | vehicles and how they drive, enforcers, road rules, road works, live speeds |
| `people/` | people on foot |
| `weather/` | rain and floods |
| `trip/` | trip time and the slowest roads |
| `search/` | finding places by name, for the search box and Trip time |
| `panels/` | clock, vehicle count, census, building card |
| `view/` | camera, light, names on the map, sound, and `state.js` with the few things several parts change |

- Working something out and drawing it are separate files: `traffic.js` and `vehicles.js`, `rain.js` and `rainview.js`, `trip.js` and
  `tripmap.js`. The first kind runs without a browser, so the checks can test it.
- No circles: if A imports B, B does not import A. `main.js` passes in what a part needs from another one.
- After a change run `node --expose-internals tools/check_code.mjs`. It finds undeclared names, wrong imports, leftovers and circles.

Resources: `public/index.html` (the page), `public/styles.css`, `public/cities/<city>/` (one city), `public/metro/` (shared by the
whole metro: roads, routes, railways, population, floods). Raw downloads and keys stay in `data/`, which is not in git.

## Rebuild the data

Packages live in `.pylibs/` (osmium, shapely, rasterio, numpy): run `export PYTHONPATH=.pylibs` first.

1. `python3 tools/extract.py` - reads the Philippines extract, about 3 minutes
2. `python3 tools/terrain.py` - estimates bare ground from the elevation tiles
3. `python3 tools/split.py` - cuts the data along the city borders. Keeps your city files
4. `python3 tools/tiles.py marikina` - builds one city, or `all`. Reload the page afterwards, not during
5. `python3 tools/rail.py` - railways, for the whole metro (needs the built cities). Rebuild the cities a line passes through
   when its stations change, because mapped station buildings are left out there
6. `python3 tools/routes.py` - bus and jeepney routes, their stops and road bans, for the whole metro. Run it after rebuilding roads
7. `python3 tools/graph.py` - all roads of the metro in one file (`public/metro/graph.json`) for trip times. Run it after rebuilding roads

Checks: `python3 tools/check.py borders` and `python3 tools/check.py isolation`.

## Real or estimated

- Real (OpenStreetMap): city borders, building outlines, streets, bridges, rivers, creeks and names.
- Estimated: most building heights and types, some road widths, bridge heights, and the terrain, which is cleaned from
  30 m data that also measures roofs and trees. Good for hills and valleys, not for flood depth, which comes from UP NOAH.
- Bridges: `raise_roads` in `tools/tiles.py` lifts a bridge only where a road, a railway or a lower bridge passes below, and lets the height
  fall off along the connected roads, so roads that meet always share one height. Real heights are not in the data.
  Where a narrow bridge meets a wider one, it widens over its last stretch: a deck's width is then two numbers, `[start, end]`.
- Invented: wall and roof colours, shop signs, nearly all trees, electric poles, every vehicle.
- Borders on Manila Bay and Laguna de Bay run far out over the water. They are trimmed to 220 m from the shore.

## Landmarks and population

- `public/cities/<city>/landmarks.js` holds that city's landmarks, built with the shapes in `public/src/map/landmarks.js`. Outline
  and place are real; the shape is modelled by hand and approximate.
- `public/metro/population.json` holds the 2024 census per city (Proclamation 973, as of 1 July 2024). Typed numbers stay in
  that browser and change how many people walk in that city.

## Vehicle models

- `public/src/traffic/fleet.js` lists which models drive around, with their real length and width (also used for collisions) and how often
  each appears. To make one more common, raise its number.
- The numbers are units sold in the Philippines in 2025 where published: Toyota and Mitsubishi per model, and the Ford Everest. Ranger,
  Navara, Ertiga, City, both BYDs and all motorcycles are estimates. Sales are not the same as cars on the road, which are often older.
- Up close, cars and motorcycles have smooth, curved bodies. `public/src/traffic/smooth.js` builds them from curves and paints windows, lamps and
  door lines by code onto a texture; `models.js` holds the curves and paint of each car, `service.js` those of the government vehicles, and
  `public/src/people/bikes.js` the panels and wheels of the motorcycles. Shapes follow photos by eye; no photo is used and there are no badges.
- Jeepneys, buses, L300s and all trucks are free models that we repainted, stripped of brand names and simplified. They are in `public/vehicles/`
  (5 MB, each loaded when the first one comes near); `kits.js` loads them and says where their lamps, plates, wheels and seats are. Until
  then, and if loading fails, the simple shapes of `cars.js` are drawn.
- Jeepneys and L300s carry passengers: realistic ones near the camera, simple ones farther away (`seatCrowd` in `people/riders.js`). How full they are is invented.
- Government and service vehicles (police, barangay, ambulance, rescue, fire, garbage, tow) carry plain words only, no official seals or unit
  names. How often they appear is an estimate (`fleet.js`, and `SERVICE` in `traffic.js`). They need no plate check and may use roads closed to
  trucks, but otherwise drive like everyone else.
- `public/src/traffic/cars.js` (`SPEC`) and `public/src/people/figures.js` (`BIKES`) hold the shapes: sizes are real where found, wheelbases of some
  motorcycles are estimates, lamps, grilles and lines are approximate, and there are no badges.

## Railways

- Lines cross city borders, so they are one shared layer: `tools/rail.py` writes `public/metro/rail.json`, `public/src/map/rail.js`
  draws tracks, stations and trains. Each piece knows its city, so a city shown alone ends at its border.
- Real: tracks, station names and places, which lines run, size and colours of the trains. Estimated: heights, platforms,
  roofs, stairs, the timetable. MRT-7 and PNR have tracks but no trains, because neither carries passengers there now.

## Sources

| Data | Source | Licence |
|---|---|---|
| Streets, buildings, water, rail, borders | Geofabrik Philippines extract (OpenStreetMap) | ODbL, credit required |
| Elevation | Copernicus DEM GLO-30, tiles N14E120 and N14E121 | free, credit required |
| Flood depth | UP NOAH flood hazard maps for Metro Manila, 5, 25 and 100-year rain | ODbL, credit required |
| People close to the camera | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars, changed | MIT, licence text in `public/people/LICENSE.txt` |
| Jeepney, bus, L300, box truck, wing van, dump, garbage, fire and tow truck | six free models from Sketchfab, changed | CC BY 4.0, credit required: `public/vehicles/LICENSE.txt` and the line at the bottom of the map |

`data/` holds downloads and work files and stays out of git. `prototype/` is the first Mandaluyong version.

## Traffic

- `tools/net.py` turns each city's roads into a connected network (`tiles/n_<I>_<J>.json`). Traffic lights stand where
  OpenStreetMap has them. To rebuild only the roads: `python3 tools/tiles.py --roads marikina` (or `all`).
- `public/src/traffic/traffic.js` moves the vehicles: they pick a route, keep their distance, change lanes, queue at red lights,
  give way and turn. `main.js` only draws them. Only roads near the camera are alive.
- Every vehicle is a solid box with a front axle that steers and a rear axle that follows. A move that would touch another
  vehicle is refused, so they brake, wait or back up instead of passing through each other.
- Nothing solid stands in a lane: `tools/tiles.py` cuts buildings and walls back to the road's edge and puts columns of
  flyovers and railways beside the lanes, or on both sides with a beam across. Check it with
  `node tools/check_solid.mjs 121.0537 14.5812` (longitude, latitude).
- People walk on sidewalks and cross at junctions. `tools/walks.py` finds those paths for each city (`w_<I>_<J>.json`) and also
  places the painted crossings; `public/src/people/walkers.js` moves the people; `public/src/people/figures.js` holds the models of people,
  motorcycles and tricycles, `public/src/traffic/cars.js` those of the other vehicles. How many people are out is an estimate: `RATE` in `walkers.js`, and `FOOT` by hour in `panels/clock.js`.
  Check it with `node tools/check_people.mjs 121.0537 14.5812`.
- Buses and jeepneys drive the routes mapped in OpenStreetMap (`public/metro/routes.json`). Many real jeepney routes are not
  mapped, and the number of vehicles per route is an estimate. At the end of a route they continue on another one from there.
- Road bans: motorcycles under 400 cc stay off expressways (and roads tagged so), tricycles stay off the national, circumferential
  and radial roads of MMDA Regulation 24-022 (`NO_TRICYCLES` in `tools/routes.py`). That 2% of motorcycles are 400 cc or more is a guess.
- Everyone else has a destination (`journey()` in `traffic.js`) and takes roads that bring them closer, around long queues.
- When vehicles block each other they sound the horn, steer around, back up or let one through (`unjam()`). On top of that,
  traffic enforcers (`public/src/traffic/enforcers.js`) watch big junctions, wave on drivers whose way is free, and lengthen or end a
  green light. They are rules inside the simulation, not an online AI service.
- Road rules come from Republic Act 4136 (sections 35 to 45, listed at the top of `traffic.js`): keep right, signal before
  turning or changing lanes, change lanes only into a safe gap, turn from the correct lane, yield to the right and to
  through roads. Speed limits are 20 to 40 km/h by road type, 60 on the big roads (an MMDA rule; 50 for buses).
- The panel at the left shows how many vehicles are on Metro Manila's roads, per kind; typed numbers stay in that browser.
  The defaults are estimates (sources in `estimate()` in `traffic.js`). The roads near the camera get their share of the
  total by lane length, from `public/metro/roads.json`; run `python3 tools/lanes.py` after rebuilding roads.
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
(`public/src/traffic/ownkey.js`): it stays in that browser, goes only to TomTom, and has its own request limits. Never put a key in this
repository or in the page. [TomTom's terms](https://docs.tomtom.com/legal/terms-and-conditions) (December 2026) limit the free
plan to your own testing and forbid serving saved answers to several people, so do not share one key's data with visitors.
Check: `node tools/check_live.mjs 121.0537 14.5812`.

**Trip time.** Choose two places (type a name or click the map) to see the quickest way by car, the time now and the time on clear
roads. While you type in From or To, it suggests matching places and up to three landmarks near the best match
(`public/src/search/places.js`); small typing mistakes are fine. `public/src/trip/trip.js` finds the way, `tripmap.js` draws it. Roads without live data use estimated speeds for their size and
the hour, set at the top of `trip.js`. The Slowest main roads list averages live speeds over whole roads of 2 km or more.

**Rain.** `public/src/weather/rain.js` reads the rain for each city every 15 minutes from [Open-Meteo](https://open-meteo.com/) and
`rainview.js` draws it: drops, wet ground, grey light and sound, plus fewer people on foot. No key is needed, so it also works on
the published page. The numbers come from the UK Met Office's global model (through
Open-Meteo), not from rain gauges: of seven models tried it came closest to PAGASA's gauge in two storms of August 2026, and still
showed only a quarter to half of the rain. Open-Meteo is free for non-commercial use, asks for the credit shown in the panel
(CC BY-SA 4.0 for this model), and sees the visitor's IP address like any website.

**Floods.** `tools/flood.py` turns UP NOAH's flood hazard maps into depth pictures (`public/metro/flood/`), `public/src/weather/flood.js` knows
how deep the water is anywhere, and `floodview.js` draws it. Vehicles slow down in shallow water; cars and motorcycles stay out
from 13 inches, everyone from 26, the depths at which the MMDA calls roads impassable. Bridges stay dry. Trip time ignores floods.

- 5, 25 and 100-year: NOAH's maps as they are. They give three levels (up to 0.5 m, 1.5 m, deeper); depths in between are ours.
  Where a bigger storm showed less water than a smaller one, the larger of the two is used.
- Like Aug 2026: the 5-year map with depths corrected by street corners the MMDA and the cities reported in August 2026.
  `python3 tools/check_flood.py -v` shows the test: water at 36 of 38 reported corners, half of the depths within 6 inches
  on corners the correction was not fitted on. The 5-year map also has water at 51% of ordinary corners, so it floods too much.
- Live: an estimate from the last 24 hours of rain in the weather model, from 50 mm on (`risk()` in `flood.js`). It can miss
  sudden downpours, and knows nothing about drains, pumps, tides, dams or rivers rising upstream. Never use it for safety.

To rebuild: put the three Metro Manila files from [NOAH's downloads](https://noah.up.edu.ph/) unzipped in `data/raw/noah/5`, `25` and
`100`, then run `python3 tools/flood.py` and `python3 tools/check_flood.py --write` (needs scipy and Pillow). The files in
`public/metro/flood/` are derived from NOAH's data and are under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) as well.
Check traffic in a flood: `node tools/check_flood.mjs 121.0104 14.6243 august`.

**Number coding and truck ban.** `public/src/traffic/rules.js` holds the days, hours, plate digits and holidays. Cars and vans with a coded
plate stay away during coding hours; trucks stay off main roads during the ban, and off EDSA all day. Published truck ban hours
differ between sources, so check them with the MMDA. Dates of moved holidays are added by hand.

**People.** Within about 40 m of the camera people are realistic: 11 bodies in `public/people/` (4 MB, loaded one by one when someone comes
near). `public/src/people/real.js` loads them and works out their walk, `bodies.js` holds sizes, joints and colours. Farther away, and for
all shadows, the simple figures of `figures.js` stand in, in the same clothes. Prints and logo-like marks were removed. `riders.js`
puts the same people on motorcycles and tricycles, with helmets. Traffic enforcers and passengers inside vehicles are still simple figures.

**Stops.** Buses and jeepneys pull over at mapped stops, jeepneys also just past corners. How long they wait is an estimate.

**Road works, closures and accidents.** `public/src/traffic/works.js` places cones, barriers and stopped cars where TomTom reports them.
The place is real; the number of cones or cars, and which lane, are invented.
Check rules, stops and road works: `node tools/check_rules.mjs 121.0509 14.5817`.
