Create playable game about city Riga, Latvia in the future.
The general vibe should be post-apocalyptic, where nature is slowly taking over the city.
The city should be based on real layout, full size, walkable. Perhaps can use some openstreet map data to plot everything?
Also the art should be dark, pixelart.
Player should be able to walk around, the camera should be similar to project zomboid.
Make sure lightning behaves realistically.

Initially need to create just a small demo, that can be quickly iterated over to get to the intended look and feel.

---

# Suggestions

Proposals, not decisions. Everything above this line is the original brief.

## Core idea: exploration and survival
Decided: the player explores the city and survives in it by finding food, hunting animals, and finding shelter and warmth. Death is permanent. Slice 1 is built in the demo; the rest below are proposals.

**The loop:** by day, go out and search. Before dark, get back to shelter with enough food and fuel for the night. Each trip has to reach a little further, because nearby buildings run empty.

**Needs.** Four, all readable from the character and a small display:
- Warmth: the main threat. Depends on temperature, wind, wet clothes, shelter and fire, all of which the demo already simulates except the clothes.
- Food: slow, measured in days. Hunger weakens you before it kills.
- Water: rain, river and snow are everywhere, but must be boiled. That makes fire matter in summer too.
- Rest: sleep needs a safe, warm place and passes the night.

**Seasons are the difficulty curve.** Start in late spring. Summer is for learning and gathering, autumn for hunting and storing, and winter is the test. Surviving a full year is the first long goal.

**Finding things.** What a room holds follows its type: tins in kitchens, clothes in wardrobes, tools in workshops. After decades, most food is spoiled, so buildings mainly give tools, cloth, fuel and containers. Food comes mostly from nature.

**Food from nature.** Berries, mushrooms, apples and nettles by season; fish from the Daugava and the canal; snares for hares; hunting for larger animals.

**Animals.** They follow simple needs of their own: eat, drink, rest, flee.
- Hares, pigeons and ducks: small, common food.
- Roe deer: shy. They notice movement, noise, light and scent carried by the wind.
- Boar: dangerous when cornered.
- Wolves and stray dogs: the threat at night and in winter. They avoid fire.
- Tracks in snow and mud lead to animals, and lead wolves to you.

**Shelter.** Any room can become a base. Close the doors and windows, make a fire or use a tiled stove, and store food. Small rooms warm up faster than halls. Smoke needs a way out.

**Light is a resource.** Batteries run out and torches burn down, so the dark nights matter.

**Exploration** pulls you onward: landmarks to navigate by, areas that need gear to reach (ice, boat, warm clothes), and traces of what happened here.

**Co-op.** Decided: 2 to 4 players, also playable alone. The rules so far, open to change after playing:
- Time runs fast only when everybody sleeps, so one player can keep watch and feed the fire.
- Someone who collapses can be helped up within 90 seconds. After that death is permanent, and the others can use what they carried.
- Anything new that is shared (animals, doors, storage) belongs in the shared world from the start.
- Later: saving the world, joining over the internet, more scarcity for larger groups.

**Order of building**
- [x] Slice 1, one night: warmth, hunger, searching furniture, small inventory, firewood and lighting a fire, sleep, death and restart. Not yet in: thirst and boiling water
- [ ] Tune slice 1 by playing: is the first night tense, fair and worth repeating?
- [x] Co-op for 2 to 4 players on a local network: shared world, helping each other up, passing things on
- [ ] Slice 2, hunting: hares and roe deer, tracks, wind and noise, snares, a bow or spear, cooking
- [ ] Slice 3, shelter: doors that close, blocked windows, room temperature, stoves, storage, saving
- [ ] Slice 4, danger: wolves, boar, injury, sickness
- [ ] Slice 5, the year: foraging by season, preserving food, warm clothes, fishing

## Engine: browser demo first, Godot 4 later
Decided: the look-and-feel demo runs in the browser and lives in `demo/` (see `demo/README.md`).

- Demo: Three.js, Vite and TypeScript. Nothing to install system-wide, instant reload, easy to share.
- Both versions: a real 3D world seen through a fixed-angle orthographic camera, rendered small and scaled up in hard pixels. Riga's angled streets fit badly on 2D isometric tiles.
- Full game (proposed): Godot 4, for stronger lighting, tools and large-map streaming.
- Move when the look is settled and slice 1 is fun, before the full city. Slice 1 is prototyped in the browser, with the rules in `demo/src/survive.ts`, apart from the drawing, so they can be carried over.
- What carries over: `demo/tools/`, `demo/areas.json` and the map files, the exported look settings, palettes, and shader ideas. The rest of the demo is disposable.

## Look
- Low internal resolution (try 640x360), limited dark palette, dithering, optional outlines.
- Snap the camera to the pixel grid to avoid shimmering when it moves.
- Characters: pixel-art billboards or low-poly 3D through the same filter. Test both.
- Fade out roofs and walls that hide the player, as in Project Zomboid.

## Lighting
- Day/night cycle using Riga's real latitude (56.95 N): long summer dusk, short winter days.
- Mostly dark nights: moonlight, flashlight, fires, a few surviving lamps.
- Fog from the Daugava, rain, wet reflective streets.
- Storms: a lightning flash that briefly lights the scene and casts shadows, with thunder delayed by distance.

## Seasons and weather
- Four seasons driven by the day of the year, each with five or six weather types. Tables are in `demo/src/seasons.ts`.
- Winter: snow cover, footprints, bare trees, ice that can carry the player. Spring: fresh leaves, mist, late snow. Summer: full growth, thunderstorms. Autumn: coloured and falling leaves, gales, fog.
- No live weather data for now.
- Later: gameplay effects such as cold, slippery ice, tracks that give you away, and spring floods.

## Map
- Preprocess OSM offline into chunks (about 128x128 m) and stream those near the player. Do not query OSM at runtime.
- 1 unit = 1 metre, with the origin in the city centre.
- Use OSM height or level tags where present, otherwise estimate from building type.
- OSM has little facade detail and almost no interiors. Generate generic ones; hand-make key landmarks.
- OSM data is under ODbL: show "(c) OpenStreetMap contributors" in the game.

## World
- Nature takeover as one 0-1 "overgrowth" value per area, driving ivy, cracked asphalt, trees, and collapse. Easy to tune.
- A higher Daugava: flooded embankments and cellars, with some streets passable only by boat or rooftop.
- Landmarks for navigation: St. Peter's spire, House of the Blackheads, Central Market hangars, the National Library, the TV tower.
- Wildlife (deer, boar, wolves, storks) instead of, or before, any zombies.

## First demo
Area: about 730x600 m of Old Riga, including Town Hall Square, St. Peter's and the Daugava embankment.

- [x] Real OSM streets and buildings, extruded, with a walking player and collisions
- [x] Camera, pixel-art filter, cutaway of buildings that hide the player
- [x] Day/night, flashlight, shadows, fog, rain and lightning with delayed thunder
- [x] First overgrowth and ruin pass, adjustable flood level
- [x] Live look panel with JSON export
- [x] Four seasons, each with its own weather types, plants, snow and ice
- [x] Second area: Teika, about 910x820 m around Unijas iela 2, with factories, tram line and railway yard
- [x] Enterable ground floors in every building: generated doors and rooms, indoor light, shelter from weather
- [x] Interiors stage 2a: rooms hidden until seen, room types, furniture
- [ ] Interiors stage 2b: boarded doors, windows to climb through, collapsed rooms
- [ ] Interiors stage 3 (Godot): stairs, upper floors, roofs, cellars
- [x] Generated sound: footsteps by surface, weather, fire, handling things, birds and wolves by hour and season, buildings, body
- [ ] Agree on the look: palette, pixel size, camera angle, darkness
- [x] Drawn art style: calm surfaces, stepped light, outlines, facade types, smoke and window glow
- [x] Effects: beams, sun shafts, halos, cloud shadows, traces in grass and snow, gusts, splashes, frost, small life for show
- [x] First landmark: a simplified House of the Blackheads
- [ ] Give St. Peter's spire and other landmarks the same treatment
- [ ] Wildlife

Leave out for now: upper floors, the full city, building structures, characters other than the players.

## Open questions
- Is there a story to uncover, or only the city itself?
- What happened to the city: flood, war, epidemic, or slow abandonment?
- Are there other people besides the players? Suggested: no, only traces of them.
- Fixed camera, or rotatable in 90-degree steps? (The demo has Q/E to try it.)
