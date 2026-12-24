# El Sobrante Drive

Drive around a 3D reconstruction of El Sobrante, California and the hills around it, in your browser.
About 4 x 4 miles, built from public map, lidar and aerial data.

**[Open the simulator](https://brainwagon.github.io/el-sobrante-drive/)** (needs a computer with a reasonable graphics card; the first load is about 50 MB, and more loads as you drive)

![Driving in El Sobrante](screenshot.jpg)

To run it offline, download the repository and open `index.html` in Chrome or Firefox. No server is needed.

## Controls

| Key | Action |
|---|---|
| W A S D / arrows | Drive (Space: handbrake). A gamepad also works, and touch screens get on-screen buttons |
| C | Chase, driver or hood camera; drag to look, scroll to zoom |
| M | Map: click to go there, or search for an address, street or place |
| G | Auto-drive |
| F | Drone (W A S D, Q/E for height, Shift for speed, drag to look) |
| H / R | Back to the start / back to the nearest road |
| L / P | House numbers / place labels |
| [ and ] | Earlier / later in the day (or use the slider) |
| B | Fog |
| N / U | Mute / hide the display |

Your position and time of day are remembered in your browser. Add `?start=1` to the address to begin at the start point,
or `?q=0.8` to shorten the detail distance (default 1.35) on a slower computer.
`?post=0` turns off contact shading and glow, which also helps a slow graphics card.

## What is real and what is made up

**Measured:** ground elevation, street layout, names and speed limits (where OpenStreetMap has them),
building positions, heights and roof shapes, tree positions and heights, water, ground photo,
roof colours, house numbers, mapped stop signs, traffic signals and parking lots.

**Estimated:** road widths (from imagery and lidar), sidewalks, dirt-trail width, lane markings, tree species,
ground type (lawn, dry grass, soil, paving; from colour and infrared photos), raised medians, and some parking lots.

**Invented:** wall colours, trim, stone bases, porch lights, windows, curtains, doors, garages, driveways, chimneys, fences,
street lights, power poles, parked cars, parking bays, traffic, signal timing, shrubs along walls, mailboxes, hydrants, bins,
road cracks, fallen leaves, hawks, and all sounds. House fronts do not show what any real house looks like.

The lidar is from 2018 and the photos are newer, so recent construction may be missing or mismatched.
This is not for navigation.

## Sources and licences

- The code (`index.html`, `sim.js` and `work/`) is under the [MIT License](LICENSE). It does not cover the data in `data/`, which has the terms below.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), and [Overture Maps Foundation](https://overturemaps.org).
  The map data in `data/world.js` is derived from these and is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- Elevation and lidar: USGS 3D Elevation Program (survey CA NoCAL Wildfires B5b 2018). Aerial photos: USGS / USDA NAIP. Both are public domain.
- [three.js](https://threejs.org) (MIT licence) is bundled into `sim.js`.

## Rebuilding

The simulator source is `work/src/`. To rebuild `sim.js`, from `work/`:

    npm install
    npx esbuild src/main.js --bundle --minify --format=iife --outfile=../sim.js

The data pipeline is Python (numpy, OpenCV, shapely, pyproj and others). Run from `work/`, in this order:
`fetch_img.py`, `fetch2.py`, `naip.py 20240520`, `hier.py`, `lidar.py` (downloads) -> `a_terrain.py` -> `b_roads.py` ->
`c_mesh.py` -> `d_build.py` -> `e_trees.py` -> `g_img.py` -> `ground.py` -> `c_mesh.py` again -> `f_pack.py`.
The OpenStreetMap and Overture extracts it reads (`dl/osm/`, `dl/ov/`) are not included, and neither are the scripts that fetched them.

Built with Claude Code.
