# Riga 2099: look-and-feel demo

A throwaway browser prototype for finding the look of the game. See `../GAME.md` for the idea and plan.

## Run

    npm install
    npm run dev

Open the address it prints. `npm run build` writes a static version to `dist/`, which must be served over HTTP.

## Controls

WASD walk, Shift run, mouse aim, F flashlight, wheel zoom, Q/E turn camera, L lightning, H hide interface.

The panel changes the look live and remembers it. "Copy settings as JSON" exports the values.
Settings also work in the address, for example `?season=Winter&weather=Blizzard&hour=13`. Add `x` and `z` to choose where to start:

- `?area=old-riga&x=115&z=20` St. Peter's Church
- `?area=old-riga&x=-60&z=170` flooded embankment
- `?area=teika` Unijas iela 2
- `?area=teika&x=-400&z=320` railway yard

## Survival

The start screen offers "Survive" or "Just look around". A run starts on a spring afternoon; the goal is to live through the night.

| Key | Action |
| --- | --- |
| Hold Space | Search furniture, gather branches under trees |
| Hold B | Break up wooden furniture for firewood |
| Hold C | Light a fire or tiled stove, or add wood |
| Hold V | Sleep; any key wakes you |
| I | Bag: eat, wear, load a battery, drop |
| T | Whistle (co-op) |

- Warmth, food and rest fall over time. At zero they cost health. Being wet, wind, rain, wading and sleeping on the floor make you colder; shelter, fire, a coat, a blanket and moving make you warmer.
- A fire needs 2 firewood, 1 paper or rags and 1 match. Rain and wind can put the match out. Stoves burn wood almost twice as slowly.
- The flashlight battery lasts about six game hours when full. One game hour takes 100 seconds.
- Death is permanent. Nothing is saved yet: reloading the page ends the run.
- `src/survive.ts` holds all rules and loot chances, with no drawing code. `npm run simulate` plays whole nights with it in a second, to check the balance.
- `?survival=1` starts a run directly, `?survival=0` skips the start screen, `?seed=5` fixes what is found where.

## Co-op

Two to four players on the same network share one world per area.

    npm run coop

This builds the game, serves it on port 5200 and prints the address for friends. They open it, type a name and choose "Play together". Everyone must pick the same area. `PORT=6000 npm run coop` uses another port, `HOST=127.0.0.1` keeps it on this computer.

- Shared: time, weather, searched and broken furniture, fires, dropped things. Each player has their own needs and bag. "Drop" leaves things on the ground for others.
- Time runs fast only while everybody alive is asleep.
- At zero health you collapse. A friend can help you up within 90 seconds (hold Space). After that you are dead for good, your things stay behind, and you watch the others. The run ends when nobody is left standing.
- T whistles, so others can find you in the dark. Others also hear your steps and work.
- Reloading the tab or losing the connection continues the same life. Closing the tab does not. The world lives in the server's memory and is gone when the server stops.
- Meant for people you trust on a home network. The server decides who gets what, but believes players about their position, bag and health. It has no password or encryption, so do not put it on the internet.
- `src/world.ts` is the shared world, used by the browser when alone and by `server/coop.mjs` in co-op. `src/link.ts` connects the two. The dev server includes co-op for testing.

## Sound

Everything is generated in `src/sound.ts`; there are no audio files. Sound starts after the first click or key press. "volume" is under "Weather details" in the panel.

- Footsteps depend on the surface: planks, tiles, stone, asphalt, grass, snow, water, ice, and fallen leaves on top.
- Rain, wind, water and fire are continuous, get quieter with distance, and come from the correct side. Indoors the outside is muffled, rain drums overhead, wind howls, and large halls echo.
- Birds by season and hour, gulls in Old Riga, owls and distant wolves at night. The wolves are only heard. Crows call and flap when they fly up.
- Old buildings creak, drip and rustle. Heartbeat, shivering, stomach and breath warn about the player's condition.

## Art style

- Surfaces use 15 small tiles (32 x 32 pixels for 4 x 4 m), drawn in code in `src/art.ts`. Their detail shows only in patches, so most of a surface stays calm.
- Light falls in steps, with cooler shadows and warmer light. This is one change to a three.js shader part, so it covers every material.
- Edges get a dark line behind them and a light line towards the sun. People and dropped bundles are marked in the alpha channel, so they always get an outline.
- People, flames and plants move ten times per second; the camera stays smooth.
- Each building has a wall type: plaster, brick, timber, Art Nouveau, concrete panels, stone, or the House of the Blackheads. Cornices, stepped gables and chimneys are real geometry.
- `src/air.ts` draws smoke, embers and breath (below 7 °C).

## Effects

- **Light in the air:** `src/pixel.ts` follows each view line through the air and adds sunlight (from the shadow map) and flashlight beams, more in fog, rain, snow and dusty rooms. Lamps and fires get halos. Clouds cast moving shadows. "light in the air" in the panel or `?beams=0` changes the strength of beams, shafts and halos.
- **Traces:** `src/wear.ts` keeps a 64 x 64 m map around the player of flattened grass and trodden snow. Trails stay until new snow fills them or it thaws; footprints fade after about 15 minutes. Traces are not sent in co-op, but friends' steps near you leave them too.
- **Particles:** `src/air.ts` also draws dust, wood chips, sparks, splashes and leaves.
- **Weather:** rain splashes on roofs and streets, eaves drip in rain and thaw, gusts run through grass, leaves and snow. About one lightning strike in five shows its bolt close by.
- **Frost** grows from the screen edges when warmth falls below 45.
- **Life:** `src/life.ts` has crows by day, bats at dusk, moths at lamps on mild dry nights, fireflies from late May to early August, and eyes in the flashlight beam. They are only for show, and in co-op each player sees their own.

## Areas

Choose the area at the top of the panel or with `?area=`. The last one is remembered. Areas are listed in `areas.json`:
bounding box, start position, campfires, stranded tram and wagons, and a building style (`old` or `modern`).

To add one, add an entry there, then run:

    npm run map:fetch -- <area>
    npm run map:build -- <area>

## Seasons and weather

Pick a season, then one of its weather types. Any value can still be changed by hand under "Weather details".

| Season | Weather types |
| --- | --- |
| Winter | Snowfall, Clear frost, Overcast, Blizzard, Freezing fog, Thaw and sleet |
| Spring | Showers, Clear, Morning mist, Late snow, Thunder shower |
| Summer | Thundery rain, Clear, Overcast, Thunderstorm, River mist |
| Autumn | Drizzle, Clear, Heavy rain, Gale, Dense fog, First frost |

- "Weather changes" moves between the season's types every one to three minutes. Snow then builds up and melts by itself.
- The day of the year sets the sun, leaves, grass and fallen leaves. It advances at midnight.
- Temperature decides between rain, sleet and snow, and freezes the flood water. Solid ice can be walked on.
- The values are in `src/seasons.ts`. They are estimates, not measured climate data, and the game does not use live weather.

## Interiors

Every building has an enterable ground floor. Pale steps mark the doors.

- OpenStreetMap has almost no indoor data, so doors, rooms and clutter are generated in `src/interiors.ts`. The same building always gets the same layout.
- Each building gets a door to every separate open space it touches, so courtyards can be reached too. A building closed in on all sides opens into a neighbour.
- Layout depends on use: small rooms with a corridor in homes and offices, larger rooms in shops, halls with columns in factories, one open space in churches and sheds.
- `src/rooms.ts` builds the rooms near the player and removes them further away.
- Each room gets a type (kitchen, bedroom, office, workshop, nave and so on) and matching furniture in `src/furnish.ts`. Furniture is solid, never blocks a door, and is left out where buildings overlap on the map and it would get in the way.
- Nights are nearly black: use the flashlight (F), lamps and fires. "night darkness" in the panel or `?nightDark=0.5` makes them lighter. A faint glow keeps the player and the ground close by visible ("glow around player").
- You only see rooms in your line of sight. Rooms seen before stay dim, the rest is black. Turn it off with "hide unseen rooms" in the panel or `?hideRooms=0`. What you have seen is forgotten on reload.
- Missing: upper floors, stairs, cellars, boarded doors, climbing through windows, and hand-made landmark interiors.

## Files

| Path | What |
| --- | --- |
| `areas.json` | The playable areas |
| `tools/fetch-osm.mjs` | Downloads OpenStreetMap data to `data/osm-<area>.json` |
| `tools/build-map.mjs` | Converts it to `public/maps/<area>.json` |
| `src/map.ts` | Ground height, collisions, ground types |
| `src/buildings.ts`, `ground.ts`, `plants.ts`, `props.ts` | The world |
| `src/interiors.ts`, `rooms.ts` | Doors and room layouts, and drawing them |
| `src/furnish.ts`, `furniture.ts` | What stands in each room, and drawing it |
| `src/sight.ts` | What the player can see indoors |
| `src/survive.ts` | Survival rules, items and loot |
| `src/world.ts`, `link.ts`, `server/` | Shared world, connection, co-op server |
| `src/friends.ts` | Other players and dropped bundles |
| `src/game.ts` | Searching, fires, sleep, death, interface |
| `src/sound.ts` | All sounds |
| `src/fires.ts` | Campfires and stoves |
| `src/seasons.ts` | Season and weather tables, plant calendar |
| `src/sky.ts`, `weather.ts` | Sun, moon, lamps, lightning, rain, snow |
| `src/art.ts`, `air.ts` | Drawn tiles, stepped light; smoke, embers, breath |
| `src/wear.ts`, `life.ts` | Flattened grass and snow trails; crows, bats, moths, fireflies, eyes |
| `src/pixel.ts`, `palettes.ts` | Camera, pixel filter, fog, beams, halos, frost, palettes |
| `src/settings.ts` | All look settings and their defaults |

The map files do not depend on the browser code: metres, x = east, z = south, origin in the centre of the area.

## Real and invented

- From OpenStreetMap: streets, building outlines, tagged heights and roofs, tram and railway lines, car parks, parks, mapped trees and lamps, the river bank.
- Invented: all doors and interiors, missing building heights, facades, ground height, extra trees and lamps, wrecks, all damage.

Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).
