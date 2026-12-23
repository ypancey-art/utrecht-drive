# Progress log

Read this first in a new session, together with `PLAN.md`.

## How to run
- `npm install` (once)
- `npm run dev` → open http://localhost:5173 (on a phone on the same Wi-Fi, use the "Network" URL Vite prints)
- `npm run fetch-map` rebuilds `public/data/overvecht.json` from the cached raw OSM data in `scripts/cache/` (git-ignored; downloads it if missing). `npm run fetch-map -- --refresh` forces a new download. Overpass servers are often flaky, and the script retries over 3 mirrors
- `npx tsc` type-checks; `npx vite build` builds to `dist/`

## Code layout
| Path | What |
|---|---|
| `scripts/fetch-osm.mjs` | Overpass API → compact JSON in metres (x = east, z = south). Centre 52.1108, 5.1215, box about 1.5 × 1.5 km |
| `src/art/` | **Visual only** (palette, map meshes, car mesh). Swap these for realistic art later |
| `src/game/scenery.ts` | Deterministic tree + street light placement (OSM trees, tree rows, scattered in woods/parks, kept off roads via `RoadGrid`) |
| `src/art/sceneryMeshes.ts` | Instanced low-poly trees (3 kinds) and street lights |
| `src/game/mapData.ts` | Map types, `loadMap`, `nearestRoad` (used for spawn + street name HUD) |
| `src/game/mapPhysics.ts` | Rapier colliders: ground, buildings (one trimesh of walls), map-edge walls |
| `src/game/car.ts` | Car physics on Rapier `DynamicRayCastVehicleController`. Forward = +x, right = +z. `CarStats` drives car differences/upgrades |
| `src/game/input.ts` | Keyboard (arrows/WASD, Space handbrake, R reset) + touch buttons |
| `src/i18n/index.ts` | NL/EN text. All player text must go through `t()` |
| `src/main.ts` | Boot, render loop, chase camera, HUD (speed, street name), auto-reset when flipped |

## Phase 1 (map prototype): status
Done (2026-11-14):
- [x] Vite + TypeScript + Three.js + Rapier project
- [x] OSM data downloaded (1350 roads, 6897 buildings, water, rails, parks, station)
- [x] Low-poly map: ground, parks, water, paths, rails, roads, extruded buildings, station marker
- [x] Drivable car (headless physics test passed: accelerates, 80 km/h cap, brakes, reverses, steers correctly, stops at walls)
- [x] Keyboard + touch controls, chase camera, speed + street name HUD, NL/EN switch
- [x] Checked in headless Chrome (screenshots)
- [ ] Checked on a real phone

Realism pass (2026-11-14):
- [x] Road widths from OSM `width` tag, else lanes × 3.25 m, one-way roads narrower. Lane count stored
- [x] Pavements along streets, dashed lane lines
- [x] Buildings: window texture (3.2 m bays, 3 m floors), separate roofs, heights by building type, OSM colours if tagged
- [x] Trees (923 OSM trees + rows + scattered in woods/parks) with trunk colliders; street lights on named roads
- [x] Sky dome (three Sky) + ACES tone mapping; car no longer creeps when stopped
- [x] Pushed to GitHub: git@github.com:ypancey-art/utrecht-drive.git (public)
- [x] GitHub Pages deploy on push to main → https://ypancey-art.github.io/utrecht-drive/ (needs Settings → Pages → Source: GitHub Actions)

Real-data pass (2026-11-14):
- [x] Buildings now from 3D BAG WFS (`BAG3D:lod12`): footprints, 70th-percentile roof height, eave/ridge for pitched roofs, floors, year built. 6772 buildings, 1940 pitched
- [x] Façade style by year built (`src/art/buildingMeshes.ts`): prewar brick, 1945-75 gallery flats / houses, 1976-95 brown brick, 1996+ modern. Canvas textures, one draw call per style
- [x] Gable roofs on 4-corner pitched buildings, gable ends on party walls (terraced rows), hipped roofs on other small pitched shapes
- [x] Trees from Utrecht tree register (7107 trees, species + planting year). Size = genus max height x growth curve by age (`src/game/scenery.ts`, `GENUS` table); columnar cultivars narrow
- [x] Railway: gravel bed, sleepers (instanced), two steel rails per track
- [x] Water: car sinks (kinematic, drifts, nose-down, fades), "Plons!" message, respawns on nearest road after 3 s. Not when on a road/bridge
- [x] Test URL: `?at=x,z,headingDeg` starts the car at a map position
- Street View can't be used (Google terms); façades are styled from 3D BAG year/height instead
- Tree WFS paging is broken on the ArcGIS server, so the script fetches in 4 x 4 tiles

Game loop, phases 2-5 (2026-11-14/15):
- [x] Start screen (grade + language), progress saved in localStorage (`src/game/progress.ts`)
- [x] Math gate (`src/ui/ui.ts`, `src/game/mathProblems.ts`): multiple choice, keys 1-4; wrong answer = new problem of same type; hint after 2 wrong in a row. Generators for groep 3 to VO 3
- [x] 8 missions on real streets (`src/game/missions.ts`), timer, arrow, coin rewards (small 3 problems/30, medium 4/50, race 5/80)
- [x] Cars: Kenney Car Kit (CC0) GLB models in `public/models/cars`, loaded by `src/art/carModels.ts`, sizes measured for physics. 6 cars + police. Paint = recolour body texel colour
- [x] Garage (`src/ui/garage.ts`): 3D preview, buy (coins + 6 problems), upgrades engine/tires/armour (coins + 3/4/5 problems), paint
- [x] Police (`src/game/police.ts`): crash meter from Rapier contact forces (points = force/(mass*30), max 30), stars at 40/70/90, units route along `RoadGraph` (A*), line of sight by raycast, escape after 10 s unseen, caught when close + slow 1.2 s -> pay 20/star or 2+stars bail problems
- [x] Sunken water + banks, bridge decks (+4 m) with railing colliders, kerbs, trees kept out of water/buildings
- [x] Test URL params: `?at=x,z,deg`, `?grade=g5`, `?wanted=2`, `?garage=sedan`
- [x] 3D building shapes: `npm run fetch-3d` (after fetch-map!) adds LoD2.2 meshes (public/data/buildings3d.bin), aerial roof colours (PDOK, needs macOS sips), church/mosque flags
- Façade colours: no open data exists; walls are styled by year built. Roof colours are real (aerial photo)

World detail (2026-11-15):
- [x] Cars: "Generic passenger car pack" by Comrade1280 (CC BY 4.0) `public/models/cars/car-pack.glb` (meshopt + webp). `src/art/carModels.ts` pulls each car out of the pack (nearest 4 wheels, PCA for direction, scale to length). Model id = "<node>|<length>|<flip>"
- [x] Railway on a 4.5 m dyke (`src/game/railway.ts`), OSM rail bridges = concrete decks with streets underneath (Brailledreef)
- [x] Road decks over water; ditch crossings are culverts (no railings); railings only on real bridges and never on another road
- [x] 41 playgrounds (`src/game/playgrounds.ts`, `src/art/playgroundMeshes.ts`), De Kinderdroom at (-741, 390)
- [x] Façade styles checked against Wikimedia Commons photos (Rode Flat, school Op Dreef, Tuindorpkerk): flat/flatBlue/flatWarm/panel/prewar/church
- [x] Traffic (`src/game/traffic.ts`): directed RoadGraph (one-way), right-hand lane offset, brake for cars ahead; headless test: 10 cars, 0 off-road samples
- [ ] Road tunnels (4 in OSM, incl. the 1992 wegtunnel at the station) and 15 cycle tunnels under the dreven: not built yet (needs a heightfield ground with cuts)
- [ ] Façade colours per building: needs Mapillary token (CC BY-SA street photos) or manual Street View look-ups for a few landmarks (Chrome extension)

Known gaps / next steps:
- Bridges and tunnels are flat (OSM `bridge`/`tunnel` ignored; tunnel roads are hidden)
- Water is not blocking. The canal may be missing if OSM stores it as a multipolygon relation (only ways are fetched)
- Bundle is ~4.9 MB (Rapier "compat" inlines its WASM). Later: switch to `@dimforge/rapier3d` + vite wasm plugin, or lazy-load
- Houses have flat roofs (no pitched roofs yet); car is still a simple box
- Mobile touch controls need rework (user will test later)
- Possible: Mapillary (CC BY-SA street photos, needs free API token) for façade colours

## Session 2026-11-15 (afternoon)
- [x] Railway dyke = one height grid (railway.ts): parallel tracks merged, openings + decks wherever a road/path crosses (Tiberdreef station tunnel opened). Test: scripts/cache/bridgetest.ts via `npx tsx` (not committed).
- [x] Bridge railings never block a joining path/street
- [x] Façade colours from Mapillary (scripts/fetch-facades.mjs, token in ~/.mapillary_token, NEVER commit it). 440 buildings; coverage is the limit
- [x] Cars ~45% faster; Offroad + Pickup; police faster
- [x] Accidents (hitting traffic or people) fill the meter fast; caught = mandatory fine (sums for the rest)
- [x] Sound + original music (src/audio/sound.ts, Web Audio, no files). Copyrighted songs (Billie Jean, Dance Monkey) NOT included, also not as MIDI
- [x] Pedestrians + cyclists on real paths (game/people.ts, art/peopleMeshes.ts); test: `?people`
- [ ] Mobile controls (deferred by user)
- [ ] Cycle tunnels under the dreven (not under the railway) still hidden
- [x] Street View looks per street (src/game/streetLooks.ts + styles row62/row02/timber/woodSlat). Done: Anna van Burendreef. Look by hand in Chrome, add a rule per building group (street + years).
- [x] Hedges + shrub/flower beds from OSM (scripts/fetch-greenery.mjs, run last); hedges are solid. Trees: lobed crowns, darker greens.
- Note: headless screenshots fail while the user's Chrome runs; use the Claude-in-Chrome tab on localhost:5173 instead.
- [x] Police: menu "Politieachtervolging", +1 star every 25 s free (max 3), escapes raise `heat` (more cars next time, up to 6), escape gives coins
- [x] Jump ramps (scripts/place-ramps.ts, run last; 10 water + 3 roof). Roofs are solid (LoD roof tris or flat cap). Sinking only when car y < 1.2. Vertical landing impacts don't count as crashes. Test: scripts/cache/ramptest.ts
- [x] Performance (measured on the user's MacBook, Intel Iris Plus 640, 2 cores): frame 116 ms -> 17 ms, startup ~29 s -> ~6 s.
  Static meshes split into 200 m tiles (src/art/tiles.ts), max 3 physics steps per frame, dynamic resolution
  (pixel ratio 0.75-1.5), shadows every other frame, smaller shadow map on weak devices, camera far 760 (sky follows camera),
  WaterMap + RoadGrid spatial index, faster dyke filter, kerb tops as one geometry, lighter tree/bush geometry.
  Startup timings print in the console ("startup ...").
- [x] Tests: `npm test` (node:test + tsx, tests/*.test.ts): maths, streets not blocked, water index, ramps (2 cars),
  traffic on road, people, police escalation, missions reachable, data sanity. Runs in CI before every deploy.
  Found+fixed: hedges on service roads, streets under buildings (wall opening 3.8 m), "same kind" problem retry.

## 2026-11-15
- Cyclists/walkers follow the path line exactly (`people.ts`, no steering → no orbiting waypoints). Bike graph prefers cycleways (RoadGraph edge weights: cycleway 1, streets 5) and spawns/goals only on cycleway nodes. Test: `cyclists ride along cycle paths and do not circle`.
- Toasts: small fading banner at the top; dropped pop-ups for extra police cars, hitting a person, mission start, checkpoints (a coin sound instead).
- Menu "🧮 Sommen voor munten": endless sums, 4 + grade index coins per right answer, 5× bonus every 5 in a row (`mathGate(..., onRight)`).
- Navigation arrow is an SVG arrow (index.html `#arrow .needle`).
- Car models: PCA can't tell front from back; wagon, SUV, offroad, sport (and police) needed flip=1 in the model id. Checked by rendering a lineup in the dev page.
- Premium cars (★ in garage, `premium: true`, not in traffic): Gran Turismo 900, Rally 4x4 1100, Monster Pickup 1300, Limousine 1500, Hypercar 2000; `problems` = sums to buy (8-12).
- Loops (`src/game/loops.ts`, `art/loopMeshes.ts`, `map.loops`): constant-pitch helix on a horizontal cylinder (r 7, sideways 8.5, width 6, walls 1.2) so a car driving straight follows it. Track colliders are frictionless (the car's underside touches on the tight curve; wheels use their own grip) and are ignored for the crash meter. Car max suspension force raised to mass*40 (Rapier default 6000 N bottoms out). Flip-respawn only when no wheel touches anything.
- place-ramps.ts now also places kickers (kind 'kick', steep 2-2.6 m ramp 6-12 m before a low flat roof; every candidate test-driven with the compact in the real physics world, final re-check with all ramps in place) and loops. Ramps must not stand on drivable streets (raster check). Result: 10 water, 8 roof, 3 kick ramps, 4 loops. `tests/world.ts` exports `buildWorld(map)`.
- City builder (menu "🏗️ Bouwen in de stad", `game/builder.ts`, `ui/builder.ts`): items cost 🪙 coins (sums) + ⚡ stunt points (driving) + sums. Items: ramp groups per map quarter (`ramp.build = rampsNW…`), extra loops (`loop.build`), tracks (`track.id`). `progress.built` lists what's built; `addBuilt(id)` in main adds meshes+physics at runtime; the arrow guides to `item.where`.
- ⚡ stunt points (`progress.points`): air time, roof landing, loops (upside down on wheels then upright), sustained >90 km/h. 🏁 `progress.topSpeed`. HUD `.counters`.
- Hot Wheels tracks (`scripts/place-tracks.ts`, run after place-ramps): ground → climb (≤13%) → straight through a tall building at 6.5 m (wall holes cut in mapPhysics `wallHole`, tunnel + dark openings in `art/loopMeshes.ts buildTrack`) → loop in the air → back down. Height profile lifts over roofs/streets/rail, smoothed so fast cars don't take off. Test-driven with compact and hypercar. Cars have CCD on (no tunnelling at 200 km/h). Trees and lamps near tracks are removed in placeScenery.
- place-tracks.ts also tries: a second drive-through building after the loop (chain; rarely fits Overvecht's slabs), a long elevated ride after the loop (kept if it fits, longest wins), cruising height 6.5 or 5.6 m. Now 3 tracks (Rubicondreef, Henriëttedreef, Naxosdreef), 250-360 m of track + loop each, all test-driven with the compact and the hypercar.

## 2026-11-15 (later)
- Ramps: curved "toe" (rampProfile/rampHulls in src/art/rampMeshes.ts): starts flat, bends up to the
  slope over 5 m; lip height/angle unchanged. Collider = convex slabs per profile segment.
  Slow straight-on climb failures (all cars × all ramps) went from 8 to 1 (2.6 m kicker at 30% throttle).
- Camera: ray up (ceiling) + ray car→camera against fixed, non-cylinder colliders; pulls in at
  once, eases back out (camPull in main.ts). Fixes camera inside railway bridges.
- Map edge: visible red/white barrier + see-through glowing screen (src/art/edgeWall.ts) at the
  invisible physics walls.
- Crashes with people: cartoon flight (people.ts hit()/fly(): arc, tumble, bounce, slide),
  cyclist's bike flies separately and lies on its side, dizzy stars, comic word bursts + star
  sparks (makeCrashFx), camera shake.
- People models: Kenney "Mini Characters" (CC0), 14 characters merged into
  public/models/people/people.glb (idle/walk/sit/fall clips shared, meshopt). Loader restores bone
  names (GLTFLoader makes them unique). Riders sit on the procedural bike (RIDER_X/Y).
  Falls back to the block people if loading fails.
- Note: Chrome-extension screenshots right after a page load sometimes show a flipped, stale
  frame; take a second screenshot.

## Minimap + jump tricks (2026-11-16)
- `src/ui/minimap.ts`: round minimap (bottom-left; top-right on touch), turns with the car. Streets/water/parks pre-drawn once to a 1500 px canvas. Ramps (orange wedge pointing to the lip), loops (orange ring) and built tracks (orange line + flag) in orange; the 6 nearest out-of-view ones show as dots on the rim. Built items are added via `addToMinimap(id)`.
- Air tricks: hold Space (handbrake) in the air + arrows: up/down = front/back flip, left/right = spin (`Car.airTrick`). Without Space a jump flies as before (tests unchanged). Touch: orange 🌀 button = handbrake.
- Jump bonuses on landing (`landJump` in main.ts): flip/roll +30 each, 360° spin +20 each, long (>25 m) +10, mega (>40 m) +20, high (>6 m) +10, perfect landing +10. Shown as a big orange combo text.
- Bike paths (OSM `cycleway`) are red asphalt (`palette.cycle` 0x7d3a33, own layer above footpaths; bike bridges too; reddish on the minimap). Colour checked against Mapillary photos of Overvecht fietspaden (scratch: scripts/cache/bikefetch.mjs, bikecolor.py).

## Underpasses, camera, railway stunts (2026-11-16)
- Camera keeps a fixed 9 m behind the car (only direction/height smoothed) — no more falling far behind at top speed.
- Bridges: an OSM-tagged bridge only gets a deck/railings near water, and path bridge pieces never lie on a street (fixed floating slabs/railings across Tiberdreef and Brailledreef).
- Railway dyke: gentle 1:3.2 grass slopes (drivable) wherever they stay clear of roads, water and buildings (steep 1:1.5 next to them); applied after the gap-closing filter.
- `scripts/place-rail-stunts.ts` (npm run place-rail-stunts): 4 ramps on top of the tracks (kind 'rail', `y` = RAIL_H) and a free Hot Wheels track "Spoorlus" (`free: true`, id railLoop) that leaves the tracks, goes round a building at ~(504,-63) with a loop behind it, and rejoins the tracks. Test-driven with compact + sport (the hypercar is too fast for its corners at full throttle). Ramp.y and Car.place(…, ground) added.

## Fewer trees, drive-through trees (2026-11-19)
- `placeScenery` thins trees by 30% (`thinOut`): lowest height x position-hash jitter (0.75-1.25) go first, so mostly small/young trees; big old trees stay. 4348 -> 3034 trees.
- Trees are also kept off standalone loops (`loopSections`) and off jump ramps incl. 12 m run-up and 15 m landing (`onRamp`).
- No tree trunk colliders any more (`buildMapPhysics` ignores its `trees` argument): player, traffic and police drive through trees. `buildTrees` returns a `TreeGroup`; `trees.update(dt, x, z, speed)` in main.ts makes a tree the player drives through sway (decaying tilt away from the car, ~2.5 s). Uses an 8 m grid of trees; instance slots are looked up once after `tileStatic` split the meshes.

## Play together + police (2026-11-19)
- [x] Multiplayer rooms (`src/net/room.ts`, `src/net/mqtt.ts`, `src/game/remotePlayers.ts`, `src/ui/together.ts`): menu → "Samen spelen". Host gets a 4-letter code, up to 8 players. Made-up nicknames only (adjective + animal, 🎲 for another one)
- Transport: public MQTT brokers over WSS (HiveMQ, fallback EMQX), own tiny MQTT 3.1.1 client (no library). Topics `utrecht-drive/v1/<CODE>/{room,info/<id>,p/<id>,s/<id>}`; `room` and `info` are retained and cleared by a last will on a lost connection. Poses 10 Hz, drawn 160 ms behind with interpolation
- WebRTC (PeerJS) was tried first: no TURN relay answered, so peers behind NAT (and even two tabs on one Mac) could not connect. The relay also hides players' IP addresses from each other
- Other cars: kinematic Rapier bodies (you can bump them), name tag sprite, coloured dots on the minimap, player list bottom-left. Stunt combos are shown to the others
- Keep-alive is 300 s: background tabs throttle timers and the broker dropped the host at 30 s
- Debug: `game.room()`, `game.remotes`; in-page test client: `const { Room } = await import('/src/net/room.ts')`
- [x] Police: only hitting people counts. Chase after a random 3-5 hits (`Police.addPersonHit`), one hit forgiven per 45 s. Wall/car crashes only make noise (armour upgrade no longer affects police)
## More stunts (2026-11-19)
- `scripts/place-extra-stunts.ts` (npm run place-extra-stunts, run LAST: place-ramps rewrites all ramps/loops): adds items with `extra: true` (it strips and re-places them, so it can run again). Ramps 35 -> 75, loops 6 -> 8 (all free, no `build`):
  +15 'jump' (street-side kickers on open grass 4-25 m from a street, 6 m/1.5 m or 7.5 m/2.1 m, land on grass), +5 ramp pairs ('gap' take-off 7 m/1.8 m, 10-14 m gap, 'land' landing ramp with yaw pointing back), +10 water, +5 roof, +2 loops (270,-378 and 526,-378). Kickers onto roofs: no new one survived the test drive.
  Every candidate is test-driven with compact + sport in the full world, then everything (old + new ramps, loops) is driven again in a fresh world; extras that break something are dropped. Roof ramps ignore trees in the raster (test drive decides; trees stop blocking soon).
- `tests/world.ts` exports `driveRamp`/`driveLoop`/`rampRunUp` (the test drives, shared by the tests and the script). New kinds: jump/gap must fly (>0.6 s air) and get 40/55 m past the ramp upright; 'land' is driven via its take-off.
- New stunt bonuses in `src/game/stunts.ts` (class `Stunts`; main.ts only has 4 hook lines: create, `landed()` in landJump, `loop()`, `update()` per frame): two wheels (one side's wheels only, roll 25-60°, >= 1 s), wheelie (rear wheels only, nose up 8-50°, >= 1 s), near miss (traffic car alongside within 1 m at > 40 km/h, no contact via `world.contactPair`), water jump (water under the flight, dry ends), gap jump (landed on a 'land' ramp), double/triple/combo jumps (next take-off within 4 s of a landing), loop combos (loops within 12 s). Texts NL+EN in i18n (trick*/stunt* keys). Unit tests: tests/stunts.test.ts.

## Security pass (2026-11-19)
Review found the static site clean (npm audit 0, no secrets in history, no innerHTML/eval) but the public MQTT relay open to anyone. Fixed:
- Room code is now 6 characters (crypto random) and a real key: PBKDF2(code) → hashed topic `utrecht-drive/v2/<hash>/` + AES-GCM for every payload. Without the code nobody can find, read or post into a room (wrong key → message ignored)
- No free text over the network: nicknames are 2 word numbers (`src/game/nicknames.ts`), stunts are points only (`stuntBy` text built locally)
- Limits: max 8 players (extra ids ignored), id format checked, poses bounded to the map (|x|,|z| < 1500, unit quaternion…), max 20 poses/s per player, payloads > 2 KB ignored, MQTT packets > 8 KB skipped without buffering (they used to close the room)
- Remote cars: a jump > 8 m teleports with the collider off for 0.5 s (no ramming), bodies parked when a player goes quiet, cloned materials disposed
- Progress from localStorage repaired field by field (`clean()` in progress.ts); `?grade/?wanted/?garage/?people` only in the dev server
- CSP meta tag in production builds (vite.config.ts); deploy workflow: no default permissions, build job read-only, actions pinned to commit SHAs, checkout without persisted credentials
- Tests: tests/security.test.ts. Manual: attacker with the topic but no key could not add players, show text, move cars or close the room

## Optimisation pass (2026-11-19)
- Benchmark (4 fixed spots, standing, pixel ratio 1, M-series Mac): avg frame 21–28 → 18–22 ms, p95 48–65 → ~34 ms. Median is vsync-bound (16.7 ms); the problem was hitches
- `src/art/lod.ts`: people hidden > 80 m (and no animation work), shadows only < 35 m; traffic cars hidden > 220 m, shadows only < 45 m. `viewer` is set from the camera each frame
- Car models (traffic, police, player, other players) now free their cloned materials when removed (traffic spawns/despawns all the time: was a slow leak)
- WaterMap: per-20 m-cell inside/outside cache for water polygons (the canal polygon has 596 corners). Startup: bridge segments 508 → 126 ms, map meshes 1317 → 845 ms. Finer startup marks in the console ("startup …")
- Build: three.js and Rapier in their own chunks, so a game update downloads ~66 KB gz instead of ~1.9 MB
- CSP fix: `connect-src` needs `blob: data:` (GLTFLoader fetches embedded textures via blob: URLs); without it cars/people had no textures
- Not done: Rapier "compat" inlines its WASM as base64 (4.3 MB chunk); switching to the non-compat package with a separate .wasm would save ~25% download

## Building tracks: Dakrace + more Hot Wheels tracks (2026-11-19)
- `scripts/place-building-tracks.ts` (`npm run place-building-tracks`, run after place-tracks / place-rail-stunts; ~30 min). Only touches tracks with id `bt-…` (re-runnable; `npm run place-building-tracks -- gap double` redoes only those kinds, `--dry` writes nothing). Backup of the JSON in `scripts/cache/overvecht.before-building-tracks.json`. place-tracks and place-rail-stunts now keep the other scripts' tracks.
- New tracks: **bt-roof1 "Dakrace"** (free, ~(50,-537), 746 m): from the grass by the canal a banked ramp climbs to 12.3 m, runs the whole length of the flat roof of the gallery flat at (144,-495) (3D BAG roof checked flat by raycasts; the deck lies 0.8 m above its highest point, so the roof itself is never driven on), leaves the roof, bends round the end of the neighbouring building, a loop at 12.3 m (top 26 m), then down. **bt-double "Dubbele looping"** (free, (-185,-290)): two loops in a row at 5.5 m. **bt-canal "Kanaalbrug"** (build, (-157,185)): loop at 7.5 m and a bridge over the water. **bt-gap "Gatensprong"** (build, (-367,-407)): kicker at 7 m, a 7 m gap to a downhill landing piece, a loop on the ground.
- Track data: path pieces can have `bank` (roll per point; ≤ 43°, twist ≤ 1.4°/m) and `over` (buildings the deck crosses: no posts drawn inside them). Height profiles smooth the grade (not the height), so crests are long enough that fast cars stay on. Ground ends are found by "connectors" (straight / up to two bends, no quick S-bends), joins by Dubins curves (R 15-24 m).
- Search rules: streets need 4.8 m headroom, cycle paths 2.4 m (footpaths may be crossed low: walkers have no physics), 0.6 m over any roof (3D BAG max height), never on the railway, keep-out round ramps (incl. run-up; fine above 9 m), loops (incl. their 55 m run-up) and other tracks. Loop posts never on streets/paths.
- Tests: `driveTrack` in tests/world.ts (shared with the script) drives every track with the compact at full throttle and the sport with `ease` (no gas above the speed the next 120 m of bends allow; at full throttle the 46 m/s sport cannot take the tighter new bends, nor Spoorlus). Strict: no dropping off, no rolling over outside loops, over the top of every loop. Steering look-ahead is now ≥ 9 m / 0.35 s. Loop lead-in posts only when the loop is up in the air (ground loops in tracks gave negative-height posts).
- Not done: a banked corkscrew ("Kurkentrekker", template in the script): no place left where both cars survive it. Only one roof track fits (Overvecht slabs stand in tight rows; most routes off a roof hit the next slab or a street at low height).

## Egg hunt, first version (2026-12-22)
- 30 eggs at fixed places (`src/game/eggs.ts`: 18 on streets, 8 at playgrounds/parks, 4 rare in the flight of free roof/jump ramps; egg id = list index, only add at the end). One egg at a time hatches on the car roof by driving (1/2/3 km, a flip = +300 m); 12 cosmetic animals (`src/art/eggMeshes.ts`), album in the menu (`src/ui/album.ts`), saved in progress
- Tests: `tests/eggs.test.ts` (rare eggs are test-driven with every car)
- Not done: other players don't see your animal; no minimap marks; eggs don't come back once found

## Scooter and motorbike; hypercar fix (2026-12-22)
- `scooter` (150 coins) and `motorbike` (700): same car physics with four wheel contacts set wide and long (much bigger than the visible bike), drawn in code (`src/art/bikeModel.ts`), leaning is visual only; not in traffic; egg/animal rides behind the rider. Both do all loops, tracks and free ramps, except the scooter on the roof kicker at -640,-176
- Hypercar was undrivable: front wheels lifted under power (no steering), flipped at speed. Pull per wheel capped (`MAX_PULL` in car.ts), steering eases off above 30 m/s, top speed 52. Guarded by `tests/handling.test.ts`

## People come out of buildings (2026-12-22)
- Popping was from new people being placed on any path node 15-140 m around the car. Now walkers step out of a building wall (`src/game/doors.ts`, found lazily) and go in again after a short trip; where there is no wall, and for all cyclists, spawning is only behind the car or beyond view. `tests/people.test.ts`

## Open bridges, twice as many ramps (2026-12-22)
- Bridge railings are gone (visuals and colliders)
- 65 -> 130 free ramps, added by `scripts/add-ramps.ts` without moving the old ones (`place-ramps.ts` re-rolls everything: don't run it). Each new one is test-driven with compact, sport and both bikes

## Sky tracks (2026-12-22)
- 3 race tracks high above the city (`src/game/skyTracks.ts`: geometry, unlock numbers, medal times; `src/ui/skyRace.ts`: start spots, countdown, finish). Open at 6 eggs + 3 animals, 14 + 6, 24 + 10; track meshes/physics only built once open
- Everyone races with the same top speed (30 m/s) and compact-like pull, so every car and bike finishes. Fall off: back to the last checkpoint
- `tests/sky.test.ts` drives all 3 with compact, hypercar, scooter and motorbike without falling. Dev: `?sky=1` (2, 3) starts a race at once

## City jobs and getaways (2026-12-22)
- Jobs (`src/game/jobs.ts` rules, `src/ui/activities.ts` screens/visuals, `src/art/jobMeshes.ts`): taxi, ambulance, fire engine, police shift. Endless, combo bonus, saved best (`jobBest`), one optional sum at the end to double. The vehicle is on loan (`loan` in main.ts, never saved)
- Police job: `src/game/runaway.ts` (stays on the streets, stops after being followed or bumped)
- Getaways (`src/game/getaways.ts`, `src/art/lootMeshes.ts`): 4 loots (1-3 stars), 4 spots, 5 hideouts; uses police.ts; caught = loot goes back, no fine
- One thing at a time: nothing new is offered during a mission, job, getaway, chase or sky race; no police for hitting people during a job
- Tests: tests/jobs, getaways, loans (runs the real controller with a pretend browser). Dev: `?job=taxi|ambulance|fire|police`, `?loot=1..4`
- Known: tests/agents "traffic drives on the streets" is random and now and then fails (3.7% off road, limit 3%); not caused by these changes

## Street life (2026-12-22)
- Street races: `src/game/streetRace.ts` (4 routes over real streets, opponents move along the route, no physics of their own), `src/ui/streetRace.ts`. Traffic is cleared during a race. Saved `raceBest`
- 15 secret stunt spots at existing free ramps (`src/game/spots.ts`, saved `spots`, count in the album)
- Smashables (`src/game/smash.ts`): no physics bodies, max 60 pieces in the air, never a crash for the police; come back > 90 m away
- City events (`src/game/events.ts`): ice cream van, ducks, lost dog, street party; only when nothing else is going on. Screens/visuals for spots, smashing and events: `src/ui/streetLife.ts`
- Tests: tests/streetRace, streetLife. Dev: `?race=1..4`, `?event=icecream|ducks|dog|party`

## Get out and walk (2026-12-22)
- E / button when standing still. `src/game/walker.ts` (character controller, sensor capsule; the flat ground is excluded from its sums or it sinks and sticks), `src/ui/onFoot.ts`, parked cars `src/game/parked.ts` (6 near you, 3 on touch)
- Borrowed cars use the job `loan` mechanism; "Roep mijn eigen auto" in the menu; R = back into the car. Walking is not saved: a reload starts in the car
- Other players: info has `foot: true` (new games draw a person; older ones show a car at walking pace)
- Tests: tests/walker

## Also
- Menu police chase: escaping now also needs 120 m distance from where it began. Traffic test is seeded

## Different houses (2026-12-23)
- 16 kinds of homes in `src/game/homes.ts` (only add at the end), chosen by the door's place (`homeAt`), same kind never within 40 m. Rooms: `LAYOUTS` in `interiors.ts`, shapes in `src/art/homeMeshes.ts`
- One game per home: rules in `src/game/homeGames.ts` (each has a `bot`, the tests finish them all), pictures and buttons in `src/ui/homePlay.ts`. Saved: `homes`, `homesPlayed`, `homesPrize`
- Dev: `?home=1..16`, `?shop=1..3`. Tests: `tests/homes.test.ts`
## People, bicycles and life on foot (2026-12-22)
- One button for whatever is nearest: `onFoot.provide(...)` (cars, bicycles, people, stalls, swings, doors)
- Talking and favours: `src/ui/talk.ts`, `src/game/favours.ts`, lines in `src/i18n/chat.ts`. Held people (`People.hold`) are never recycled
- Bicycles: `BICYCLE` in cars.ts (not in CARS: never in the garage or traffic), `src/game/cycling.ts`, parked ones `bikeSpots` in parked.ts
- Pie fight: `src/game/pies.ts`, `src/ui/pieFight.ts`. Room version in `src/game/party.ts` + `src/ui/partyGames.ts` (also tag, hide and seek; topic `g/<id>`, own clocks, older clients ignore it)
- 40 eggs; the last 10 are `foot: true` (walkers and cyclists only, `tests/walk.ts` proves they can be reached)
- Playgrounds: `src/ui/playFun.ts` (slides, swings, trampolines, 7 super trampolines onto roofs, listed in `SUPER`)
- Indoors: `src/game/interiors.ts` + `src/ui/indoors.ts` (own small scene, the city waits). 3 shops, clothes in `src/game/wardrobe.ts`
- Dev: `?talk`, `?bike`, `?pies`; in the console `game.house.enter({id:4,wall:[0,0],out:[0,0]})`
- Not tried by hand: any of this with real hands, a real phone or old laptop; room games over the real relay

## Zazzy city (2026-12-23)
- **Look**: `src/art/look.ts` holds sun, shade, sky, fog and the tone curve in one place (chosen: "toy"; "golden" went beige, "pop" went neon). `groundMeshes.ts` paints the ground per tile with patterns and baked city shadows, `facades.ts` draws the façade atlas per building style, water has a shader.
- **Extras**: `src/game/decor.ts` decides where flowers, gnomes, picnics, bunting, murals, shop names and landmarks go (off streets, paths and run-ups: `tests/decor.test.ts`), `src/art/decorMeshes.ts` builds them bit by bit after the start. Weak devices get about 60%.
- **People**: `src/game/characters.ts` lists who you can be (only ever add at the end: the position goes over the network) and makes the crowd; `src/art/toonPeople.ts` builds them (one skinned mesh, poses in code). The Kenney model is gone. All walking, running and cycling speeds are in `src/game/speeds.ts`.
- **Doors**: `Doorways` finds doors from footpaths and from pavements, at most one per 24 m. `src/art/doorMeshes.ts` draws doors, markers and the shop fronts. Every home street now has a door within 60 m (was 51% of spots). On foot the round map shows doors, bicycles, cake stalls, trampolines and people with "!".
- **Menus**: `src/ui/menu.ts` (tiles, start screen, characters, key overview), `src/ui/bigMap.ts`, looks in `src/theme.css` (positions stay in `style.css`). A button with class `esc` is what Escape does.
- **Keys**: one table in `src/game/keys.ts`, used by the code, the overview (F1 or ?) and the letters on the tiles. Add a key there; `tests/keys.test.ts` checks for clashes.

## Lively streets (2026-12-23)
- `src/game/pavements.ts`: people also walk on pavements (42% of street points had almost no footpath within 40 m). `People.want` = passers-by to keep within 40 m; `steer()` brings them from nearby doors or out of sight, `fill()` after a start or teleport. Cap still 40 (touch 20)
- Groups that always hang around: `src/game/gatherings.ts`. Pie fights: people run in along the paths, topped up to 6. Tests: `tests/crowd.test.ts`

## Real motorbikes (2026-12-23)
- `src/game/bike.ts` (`BikeRide`, `car.ride`) is the one truth for scooter, motorbike and bicycle; `src/art/bikeModel.ts` only draws it. Two tyres in one line; the hidden body is kept square on the surface and the bike leans over it by atan(v x turning / g), at most about 46 degrees (steering is limited to match; stunt tracks allow more, recognised by their friction 0)
- Landings are judged against the slope: more than 35 degrees of roll, 45 of pitch, 55 of skid (or a very hard drop or knock) = a real fall. Falling: body lies down and slides, the rider (`src/art/tumble.ts`) tumbles, after 1.8 s (bicycle 1.5 s) upright on a level, dry, free spot off the rails (`safeSpot`, `mapGround`). There is nothing in between
- Before: a box 1.4 m wide on four hidden wheels, and no rule at all for bad landings. It bounced back onto its wheels with the rider still on, or lay there until the 2 s reset for upside-down cars
- Tests: `tests/bikeRide.test.ts`, rides over the dyke in `tests/dyke.ts` (prints the share of clean landings)
- Not tried by hand: how it feels to a child, a real phone, falls in play-together over the real relay

## In progress / next
- PR for branch `more-people`
- Not tried by hand: how the races and walking feel to a child, play-together with someone on foot
