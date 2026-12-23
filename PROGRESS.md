# Progress log

Read this first in a new session, together with `PLAN.md`. The current state comes first, the history is at the end (the full old notes are in git).

## How to run
- `npm install` (once), `npm run dev` → http://localhost:5173 (on a phone on the same Wi-Fi: the "Network" URL Vite prints)
- `npm test` (about 2 minutes), `npm run build` (type check + build to `dist/`)
- The map: `npm run fetch-map`, then `fetch-3d`, `fetch-facades` (token in `~/.mapillary_token`, NEVER commit it), `fetch-greenery`, from downloads cached in `scripts/cache/` (git-ignored)
- Don't run `place-ramps.ts` again: it places every ramp anew. `add-ramps.ts` and `place-extra-stunts.ts` only add

## Code layout
| Path | What |
|---|---|
| `src/main.ts` | Start-up, the loop, camera, HUD, ties everything together |
| `src/game/` | Rules and physics, no drawing. `makeWorld.ts` makes the Rapier world, `mapPhysics.ts` its colliders |
| `src/art/` | Only drawing. `look.ts` = sun, sky, fog; `tiles.ts` = 200 m tiles; `lod.ts` = what is hidden far away; `shadowMaterials.ts` = one shadow material per sort |
| `src/ui/` | Screens and activities. Positions in `src/style.css`, looks in `src/theme.css` |
| `src/net/` | Rooms: `room.ts` over the small MQTT client `mqtt.ts` |
| `src/i18n/` | All texts, Dutch and English, through `t()` |
| `tests/` | `world.ts` = the real city without a screen, `walk.ts` = a real walker, `broker.ts` = a pretend relay |

- x = east, z = south, in metres. A car's front = +x, its right = +z
- Dev only: `?at=x,z,deg`, `?grade=g5`, `?wanted=2`, `?garage=sedan`, `?people`, `?job=taxi`, `?loot=1..4`, `?race=1..4`, `?sky=1..3`, `?event=dog`, `?home=1..16`, `?shop=1..3`, `?talk`, `?bike`, `?pies`, `?fly=plane|heli|glider|tower`

## How it stays fast
Test machine: MacBook, 2 cores, Intel Iris Plus 640. What costs time is the number of draw calls (processor) and then the number of corners (graphics chip).
- Things that never move and have a plain colour go into one mesh per tile (`mergePlain`, `tileStatic`). One material per sort, shared. Corners shared too (an index)
- Moving things: hide them far away and switch their shadow off sooner (`lod.ts`). Never make a new geometry, material or WebGL renderer each time a screen opens: the garage did, and after about 16 visits the browser took the game's own picture away
- `makeWorld.ts` skips a search for torn soft bodies that Rapier does after every step (we have none). Ask the physics for a position once per step, not per use
- Start-up: map files, physics and cars load side by side; shaders are prepared behind the loading screen. Times are printed in the console ("startup ...")
- The physics is its own `.wasm` file in the published game (plugin in `vite.config.ts`)

Measured on 2026-12-23, before → after (built as published but with the test parameters on, frame limit off, builds in turns, averages of 2 rounds, other programs running):

| Spot | Processor ms per frame | Typical frame ms | Draw calls | Same on a phone-sized screen: processor ms |
|---|---|---|---|---|
| Houses (600,-244) | 15.9 → 11.6 | 21.6 → 17.6 | 756 → 466 | 9.4 → 6.7 |
| Canal (-150,-520) | 17.1 → 11.6 | 23.0 → 19.2 | 775 → 489 | 9.6 → 6.7 |
| Station (255,31) | 14.6 → 11.6 | 22.6 → 17.1 | 513 → 385 | 10.3 → 7.9 |
| Flats (240,-515) | 11.9 → 9.9 | 16.1 → 16.1 | 357 → 297 | 7.6 → 6.1 |
| Pie fight | 16.9 → 13.9 | 23.5 → 19.8 | 583 → 443 | 9.7 → 7.3 |
| Street race | 15.9 → 11.8 | 24.0 → 21.1 | 848 → 525 | 9.6 → 6.8 |
| Sky track | 17.8 → 12.6 | 26.0 → 20.7 | 779 → 511 | 10.2 → 7.7 |

- Start: 7.8 → 6.3 s the first time, 7.4 → 5.7 s after that. Physics download 1.67 → 1.23 MB. JavaScript memory about 53 → 46 MB
- 5 minutes of driving: memory levels off at 51 MB (was up to 59). Frames over 50 ms: 12 → 5 per 1000. Not zero: in the profiles the ones left stop at random places, which points to other programs taking the processor
- After about ten loads in one tab, one load takes much longer. The old version did that too

## In progress / next
- PR for branch `flying`
- Never tried: a real phone, Safari, and how it feels to a child
- Small things left: about 1 in 100 cat, ball or parcel places may be closed in; a message can briefly cover the race clock; on phones the talk panel lies over the map; on a computer the distance under the arrow touches the talk buttons during a party event

## The parts of the game
### The look of the city
- **Look**: `src/art/look.ts` holds sun, shade, sky, fog and the tone curve in one place (chosen: "toy"; "golden" went beige, "pop" went neon). `groundMeshes.ts` paints the ground per tile with patterns and baked city shadows, `facades.ts` draws the façade atlas per building style, water has a shader.
- **Extras**: `src/game/decor.ts` decides where flowers, gnomes, picnics, bunting, murals, shop names and landmarks go (off streets, paths and run-ups: `tests/decor.test.ts`), `src/art/decorMeshes.ts` builds them bit by bit after the start. Weak devices get about 60%.
- **People**: `src/game/characters.ts` lists who you can be (only ever add at the end: the position goes over the network) and makes the crowd; `src/art/toonPeople.ts` builds them (one skinned mesh, poses in code). The Kenney model is gone. All walking, running and cycling speeds are in `src/game/speeds.ts`.
- **Doors**: `Doorways` finds doors from footpaths and from pavements, at most one per 24 m. `src/art/doorMeshes.ts` draws doors, markers and the shop fronts. Every home street now has a door within 60 m (was 51% of spots). On foot the round map shows doors, bicycles, cake stalls, trampolines and people with "!".
- **Menus**: `src/ui/menu.ts` (tiles, start screen, characters, key overview), `src/ui/bigMap.ts`, looks in `src/theme.css` (positions stay in `style.css`). A button with class `esc` is what Escape does.
- **Keys**: one table in `src/game/keys.ts`, used by the code, the overview (F1 or ?) and the letters on the tiles. Add a key there; `tests/keys.test.ts` checks for clashes.

### Lively streets
- `src/game/pavements.ts`: people also walk on pavements (42% of street points had almost no footpath within 40 m). `People.want` = passers-by to keep within 40 m; `steer()` brings them from nearby doors or out of sight, `fill()` after a start or teleport. Cap still 40 (touch 20)
- Groups that always hang around: `src/game/gatherings.ts`. Pie fights: people run in along the paths, topped up to 6. Tests: `tests/crowd.test.ts`

### People, bicycles, life on foot
- One button for whatever is nearest: `onFoot.provide(...)` (cars, bicycles, people, stalls, swings, doors)
- Talking and favours: `src/ui/talk.ts`, `src/game/favours.ts`, lines in `src/i18n/chat.ts`. Held people (`People.hold`) are never recycled
- Bicycles: `BICYCLE` in cars.ts (not in CARS: never in the garage or traffic), `src/game/cycling.ts`, parked ones `bikeSpots` in parked.ts
- Pie fight: `src/game/pies.ts`, `src/ui/pieFight.ts`. Room version in `src/game/party.ts` + `src/ui/partyGames.ts` (also tag, hide and seek; topic `g/<id>`, own clocks, older clients ignore it)
- 40 eggs; the last 10 are `foot: true` (walkers and cyclists only, `tests/walk.ts` proves they can be reached)
- Playgrounds: `src/ui/playFun.ts` (slides, swings, trampolines, 7 super trampolines onto roofs, listed in `SUPER`)
- Indoors: `src/game/interiors.ts` + `src/ui/indoors.ts` (own small scene, the city waits). 3 shops, clothes in `src/game/wardrobe.ts`
- Dev: `?talk`, `?bike`, `?pies`; in the console `game.house.enter({id:4,wall:[0,0],out:[0,0]})`

### Get out and walk
- E / button when standing still. `src/game/walker.ts` (character controller, sensor capsule; the flat ground is excluded from its sums or it sinks and sticks), `src/ui/onFoot.ts`, parked cars `src/game/parked.ts` (6 near you, 3 on touch)
- Borrowed cars use the job `loan` mechanism; "Roep mijn eigen auto" in the menu; R = back into the car. Walking is not saved: a reload starts in the car
- Other players: info has `foot: true` (new games draw a person; older ones show a car at walking pace)
- Tests: tests/walker

### Flying
- `src/game/flight.ts` = how the three aircraft fly (own simple rules, no Rapier body: it only feels for walls and ground with rays and a ball). They level themselves; nobody touching anything flies level, climbs over houses (plane) and turns back 62 m before the edge. Ceiling 200 m. `Parachute` takes you over everything to `safeLanding` (dry footpath with a free walk to the streets)
- `src/game/flyPlaces.ts` = every place: runway (-590,422), helipads (100,70), (-252,-324), (612,-144), the highest building (60 m, at -493,505) with lift and ladder, warm air, ring courses, balloons, photo spots, pie targets, cat roofs. Runway, pads and targets are painted into the ground (`paintFlyPlaces`), so they cost no draw calls. Decorations stay away through `KEEP_CLEAR`
- `src/ui/flying.ts` = boarding, lift, ladder, crash, activities. While flying the walker is moved along by an `onFoot` script, so "one thing at a time", missions, police and rooms see someone on foot. An aircraft left behind goes home by itself
- Eggs: nothing is picked up in the air; walkers' eggs only after 25 m on foot since you got out; the 4 eggs above ramps never on foot
- High up (`viewer.y`, `air.height`): `specks` in `lod.ts` leaves out what would be under about 7 pixels (557 → 386 draw calls at 190 m, 13.5 → 9.7 ms processor time per frame, about the same as driving), small things hide sooner, people are cleared above 45 m, shadows stand still above 70 m, no new parked cars above 12 m
- On foot: falling more than 7 m opens a parachute (`walker.chute`); on every roof above 5 m the button offers one
- Rooms: `info.fly` 1 to 4 (plane, helicopter, glider, parachute) next to `foot: true`, speed in the pose is negative. Older versions ignore `fly` and show a person hanging in the air
- Saved: `flyBest`, `balloons`, `photos`, `cats`. Tests: `tests/flying.test.ts`, `flyPlaces.test.ts` (pilot in `tests/fly.ts`)

### Homes
- 16 kinds of homes in `src/game/homes.ts` (only add at the end), chosen by the door's place (`homeAt`), same kind never within 40 m. Rooms: `LAYOUTS` in `interiors.ts`, shapes in `src/art/homeMeshes.ts`
- One game per home: rules in `src/game/homeGames.ts` (each has a `bot`, the tests finish them all), pictures and buttons in `src/ui/homePlay.ts`. Saved: `homes`, `homesPlayed`, `homesPrize`
- Dev: `?home=1..16`, `?shop=1..3`. Tests: `tests/homes.test.ts`

### Motorbikes
- `src/game/bike.ts` (`BikeRide`, `car.ride`) is the one truth for scooter, motorbike and bicycle; `src/art/bikeModel.ts` only draws it. Two tyres in one line; the hidden body is kept square on the surface and the bike leans over it by atan(v x turning / g), at most about 46 degrees (steering is limited to match; stunt tracks allow more, recognised by their friction 0)
- Landings are judged against the slope: more than 35 degrees of roll, 45 of pitch, 55 of skid (or a very hard drop or knock) = a real fall. Falling: body lies down and slides, the rider (`src/art/tumble.ts`) tumbles, after 1.8 s (bicycle 1.5 s) upright on a level, dry, free spot off the rails (`safeSpot`, `mapGround`). There is nothing in between
- Before: a box 1.4 m wide on four hidden wheels, and no rule at all for bad landings. It bounced back onto its wheels with the rider still on, or lay there until the 2 s reset for upside-down cars
- Tests: `tests/bikeRide.test.ts`, rides over the dyke in `tests/dyke.ts` (prints the share of clean landings)

### City jobs and getaways
- Jobs (`src/game/jobs.ts` rules, `src/ui/activities.ts` screens/visuals, `src/art/jobMeshes.ts`): taxi, ambulance, fire engine, police shift. Endless, combo bonus, saved best (`jobBest`), one optional sum at the end to double. The vehicle is on loan (`loan` in main.ts, never saved)
- Police job: `src/game/runaway.ts` (stays on the streets, stops after being followed or bumped)
- Getaways (`src/game/getaways.ts`, `src/art/lootMeshes.ts`): 4 loots (1-3 stars), 4 spots, 5 hideouts; uses police.ts; caught = loot goes back, no fine
- One thing at a time: nothing new is offered during a mission, job, getaway, chase or sky race; no police for hitting people during a job
- Tests: tests/jobs, getaways, loans (runs the real controller with a pretend browser). Dev: `?job=taxi|ambulance|fire|police`, `?loot=1..4`

### Street life
- Street races: `src/game/streetRace.ts` (4 routes over real streets, opponents move along the route, no physics of their own), `src/ui/streetRace.ts`. Traffic is cleared during a race. Saved `raceBest`
- 15 secret stunt spots at existing free ramps (`src/game/spots.ts`, saved `spots`, count in the album)
- Smashables (`src/game/smash.ts`): no physics bodies, max 60 pieces in the air, never a crash for the police; come back > 90 m away
- City events (`src/game/events.ts`): ice cream van, ducks, lost dog, street party; only when nothing else is going on. Screens/visuals for spots, smashing and events: `src/ui/streetLife.ts`
- Tests: tests/streetRace, streetLife. Dev: `?race=1..4`, `?event=icecream|ducks|dog|party`

### Sky tracks
- 3 race tracks high above the city (`src/game/skyTracks.ts`: geometry, unlock numbers, medal times; `src/ui/skyRace.ts`: start spots, countdown, finish). Open at 6 eggs + 3 animals, 14 + 6, 24 + 10; track meshes/physics only built once open
- Everyone races with the same top speed (30 m/s) and compact-like pull, so every car and bike finishes. Fall off: back to the last checkpoint
- `tests/sky.test.ts` drives all 3 with compact, hypercar, scooter and motorbike without falling. Dev: `?sky=1` (2, 3) starts a race at once

### Eggs
- 30 eggs at fixed places (`src/game/eggs.ts`: 18 on streets, 8 at playgrounds/parks, 4 rare in the flight of free roof/jump ramps; egg id = list index, only add at the end). One egg at a time hatches on the car roof by driving (1/2/3 km, a flip = +300 m); 12 cosmetic animals (`src/art/eggMeshes.ts`), album in the menu (`src/ui/album.ts`), saved in progress
- Tests: `tests/eggs.test.ts` (rare eggs are test-driven with every car)
- Not done: other players don't see your animal; no minimap marks; eggs don't come back once found

### Play together
- [x] Multiplayer rooms (`src/net/room.ts`, `src/net/mqtt.ts`, `src/game/remotePlayers.ts`, `src/ui/together.ts`): menu → "Samen spelen". Host gets a 4-letter code, up to 8 players. Made-up nicknames only (adjective + animal, 🎲 for another one)
- Transport: public MQTT brokers over WSS (HiveMQ, fallback EMQX), own tiny MQTT 3.1.1 client (no library). Topics (see Security) `{room,info/<id>,p/<id>,s/<id>}`; `room` and `info` are retained and cleared by a last will on a lost connection. Poses 10 Hz, drawn 160 ms behind with interpolation
- WebRTC (PeerJS) was tried first: no TURN relay answered, so peers behind NAT (and even two tabs on one Mac) could not connect. The relay also hides players' IP addresses from each other
- Other cars: kinematic Rapier bodies (you can bump them), name tag sprite, coloured dots on the minimap, player list bottom-left. Stunt combos are shown to the others
- Keep-alive is 300 s: background tabs throttle timers and the broker dropped the host at 30 s
- [x] Police: only hitting people counts. Chase after a random 3-5 hits (`Police.addPersonHit`), one hit forgiven per 45 s. Wall/car crashes only make noise (armour upgrade no longer affects police)

### Security
Review found the static site clean (npm audit 0, no secrets in history, no innerHTML/eval) but the public MQTT relay open to anyone. Fixed:
- Room code is now 6 characters (crypto random) and a real key: PBKDF2(code) → hashed topic `utrecht-drive/v2/<hash>/` + AES-GCM for every payload. Without the code nobody can find, read or post into a room (wrong key → message ignored)
- No free text over the network: nicknames are 2 word numbers (`src/game/nicknames.ts`), stunts are points only (`stuntBy` text built locally)
- Limits: max 8 players (extra ids ignored), id format checked, poses bounded to the map (|x|,|z| < 1500, unit quaternion…), max 20 poses/s per player, payloads > 2 KB ignored, MQTT packets > 8 KB skipped without buffering (they used to close the room)
- Remote cars: a jump > 8 m teleports with the collider off for 0.5 s (no ramming), bodies parked when a player goes quiet, cloned materials disposed
- Progress from localStorage repaired field by field (`clean()` in progress.ts); `?grade/?wanted/?garage/?people` only in the dev server
- CSP meta tag in production builds (vite.config.ts); deploy workflow: no default permissions, build job read-only, actions pinned to commit SHAs, checkout without persisted credentials
- Tests: tests/security.test.ts. Manual: attacker with the topic but no key could not add players, show text, move cars or close the room

### Stunts and tracks
- `scripts/place-extra-stunts.ts` (npm run place-extra-stunts, run LAST: place-ramps rewrites all ramps/loops): adds items with `extra: true` (it strips and re-places them, so it can run again). Ramps 35 -> 75, loops 6 -> 8 (all free, no `build`):
  +15 'jump' (street-side kickers on open grass 4-25 m from a street, 6 m/1.5 m or 7.5 m/2.1 m, land on grass), +5 ramp pairs ('gap' take-off 7 m/1.8 m, 10-14 m gap, 'land' landing ramp with yaw pointing back), +10 water, +5 roof, +2 loops (270,-378 and 526,-378). Kickers onto roofs: no new one survived the test drive.
  Every candidate is test-driven with compact + sport in the full world, then everything (old + new ramps, loops) is driven again in a fresh world; extras that break something are dropped. Roof ramps ignore trees in the raster (test drive decides; trees stop blocking soon).
- `tests/world.ts` exports `driveRamp`/`driveLoop`/`rampRunUp` (the test drives, shared by the tests and the script). New kinds: jump/gap must fly (>0.6 s air) and get 40/55 m past the ramp upright; 'land' is driven via its take-off.
- New stunt bonuses in `src/game/stunts.ts` (class `Stunts`; main.ts only has 4 hook lines: create, `landed()` in landJump, `loop()`, `update()` per frame): two wheels (one side's wheels only, roll 25-60°, >= 1 s), wheelie (rear wheels only, nose up 8-50°, >= 1 s), near miss (traffic car alongside within 1 m at > 40 km/h, no contact via `world.contactPair`), water jump (water under the flight, dry ends), gap jump (landed on a 'land' ramp), double/triple/combo jumps (next take-off within 4 s of a landing), loop combos (loops within 12 s). Texts NL+EN in i18n (trick*/stunt* keys). Unit tests: tests/stunts.test.ts.
- `scripts/place-building-tracks.ts` (`npm run place-building-tracks`, run after place-tracks / place-rail-stunts; ~30 min). Only touches tracks with id `bt-…` (re-runnable; `npm run place-building-tracks -- gap double` redoes only those kinds, `--dry` writes nothing). Backup of the JSON in `scripts/cache/overvecht.before-building-tracks.json`. place-tracks and place-rail-stunts now keep the other scripts' tracks.
- New tracks: **bt-roof1 "Dakrace"** (free, ~(50,-537), 746 m): from the grass by the canal a banked ramp climbs to 12.3 m, runs the whole length of the flat roof of the gallery flat at (144,-495) (3D BAG roof checked flat by raycasts; the deck lies 0.8 m above its highest point, so the roof itself is never driven on), leaves the roof, bends round the end of the neighbouring building, a loop at 12.3 m (top 26 m), then down. **bt-double "Dubbele looping"** (free, (-185,-290)): two loops in a row at 5.5 m. **bt-canal "Kanaalbrug"** (build, (-157,185)): loop at 7.5 m and a bridge over the water. **bt-gap "Gatensprong"** (build, (-367,-407)): kicker at 7 m, a 7 m gap to a downhill landing piece, a loop on the ground.
- Track data: path pieces can have `bank` (roll per point; ≤ 43°, twist ≤ 1.4°/m) and `over` (buildings the deck crosses: no posts drawn inside them). Height profiles smooth the grade (not the height), so crests are long enough that fast cars stay on. Ground ends are found by "connectors" (straight / up to two bends, no quick S-bends), joins by Dubins curves (R 15-24 m).
- Search rules: streets need 4.8 m headroom, cycle paths 2.4 m (footpaths may be crossed low: walkers have no physics), 0.6 m over any roof (3D BAG max height), never on the railway, keep-out round ramps (incl. run-up; fine above 9 m), loops (incl. their 55 m run-up) and other tracks. Loop posts never on streets/paths.
- Tests: `driveTrack` in tests/world.ts (shared with the script) drives every track with the compact at full throttle and the sport with `ease` (no gas above the speed the next 120 m of bends allow; at full throttle the 46 m/s sport cannot take the tighter new bends, nor Spoorlus). Strict: no dropping off, no rolling over outside loops, over the top of every loop. Steering look-ahead is now ≥ 9 m / 0.35 s. Loop lead-in posts only when the loop is up in the air (ground loops in tracks gave negative-height posts).
- Not done: a banked corkscrew ("Kurkentrekker", template in the script): no place left where both cars survive it. Only one roof track fits (Overvecht slabs stand in tight rows; most routes off a roof hit the next slab or a street at low height).
- Bridges have no railings. 65 of the 130 free ramps came from `scripts/add-ramps.ts`, each driven with compact, sport and both bikes
- A loop is a spiral, so a car going straight on follows it. Ramps start flat and bend up over 5 m

### Map
- Buildings from 3D BAG (real shapes and heights), façade colours from Mapillary where there are photos, roof colours from aerial photos, 7107 real trees thinned to about 3000 (trees don't stop cars)
- The railway lies on a 4.5 m dyke (`railway.ts`), streets go underneath. Water: the car sinks and comes back on the nearest road. Red and white barrier at the map's edge
- Still missing: road tunnels and the cycle tunnels under the dreven

## History
- **2026-11-14/15** Map from OpenStreetMap, driving, missions, sums, garage, police, 3D BAG buildings, façade colours, ramps, loops, tracks, city builder, sound. First speed pass: frame 116 → 17 ms, start 29 → 6 s
- **2026-11-16** Round map, air tricks, underpasses, railway stunts
- **2026-11-19** Rooms (first WebRTC, which failed behind routers; then an encrypted public relay), more stunts, building tracks, security pass, second speed pass
- **2026-12-22** Eggs and animals, scooter and motorbike, people come out of buildings, twice as many ramps, sky tracks, jobs, getaways, street races, city events, walking, bicycles, talking, pie fights, playgrounds, shops
- **2026-12-23** New look, characters, menus, 16 kinds of homes, livelier streets, bikes with real falls, and this check and speed pass (branch `optimize`)
