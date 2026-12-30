# Riga 2099

A dark pixel-art survival game set in Riga, Latvia, long after the people left and nature moved back in. The streets and buildings follow the real city, using OpenStreetMap data. Explore, find food and firewood, and live through the night, alone or with friends.

![Town Hall Square in evening light, with the stepped gable and clock of the House of the Blackheads](docs/screenshots/blackheads.png)

This is an early browser demo with two areas: **Old Riga**, about 730 × 600 m around Town Hall Square, and **Teika**, about 910 × 820 m around Unijas iela. The plan for the full game is in [GAME.md](GAME.md).

## Play

You need [Node.js](https://nodejs.org) 24 and a browser with WebGL 2.

    cd demo
    npm install
    npm run dev

Open the address it prints and choose **Survive**, or **Just look around** to explore without needs.

| Key | Action |
| --- | --- |
| WASD, Shift | Walk, run |
| Mouse | Aim |
| Hold Space | Search, pick up, gather branches, help a friend up |
| Hold B | Break up furniture for firewood |
| Hold C | Light a fire or add wood |
| Hold V | Sleep |
| I, F | Bag, flashlight |
| Q, E, mouse wheel | Turn the camera, zoom |

Pale steps mark the doors.

## Survive the night

![Sitting by a fire inside a dark building, with the bag open and bars for warmth, food, rest and health](docs/screenshots/survive.png)

Cold is the main threat. Rain, wind and wet clothes wear you down; shelter, fire, a coat or a blanket keep you alive. Nights are nearly black, and the flashlight battery runs down. Death is permanent.

![Windows glowing at night in winter, lit by a fire inside the house](docs/screenshots/windows.png)

A fire indoors lights up the windows, and its smoke leaves through the chimney.

## Play together

![Two players at a campfire at night, one shining a flashlight into the rain](docs/screenshots/coop.png)

Two to four players on the same network can share a world:

    cd demo
    npm run coop

It prints an address for your friends to open. Everyone picks the same area and chooses **Play together**. There is no password or encryption, so use it only on a network you trust.

## The city

![A courtyard in Old Riga, with ivy on the houses and the wall of St. Peter's Church behind](docs/screenshots/old-riga.png)

Every building has an enterable ground floor with generated rooms and furniture. You only see what is in your line of sight.

| | |
| --- | --- |
| ![Rows of pews inside St. Peter's Church](docs/screenshots/church-inside.png) St. Peter's Church | ![Afternoon sun falling through the windows of a factory hall in Teika](docs/screenshots/factory-inside.png) A factory in Teika |

Four seasons, each with its own weather, plants, snow and ice:

| | |
| --- | --- |
| ![Overgrown cobbles on Town Hall Square in summer](docs/screenshots/summer.png) Summer | ![Red and orange trees between buildings in autumn](docs/screenshots/autumn.png) Autumn |
| ![Snow falling on Town Hall Square in winter](docs/screenshots/winter.png) Winter | ![A lightning bolt striking beside Town Hall Square at night](docs/screenshots/storm.png) Thunderstorm |

![A flashlight beam and the halos of a lamp and a campfire in dense fog](docs/screenshots/fog.png)

Light hangs in the air: flashlight beams show in fog, rain and snow, and low sun falls through broken windows into dusty rooms. Grass bends where you walk, snow keeps your trail, gusts carry leaves along the streets, and frost creeps over the screen as you get cold. Crows fly up when you come close, and sometimes a pair of eyes looks back from the dark.

Sound is generated too: footsteps change with the surface, and owls and distant wolves call at night.

## What is real and what is not

- **Real:** streets, building outlines, railways and water, plus building heights and trees where OpenStreetMap has them.
- **Partly real:** the House of the Blackheads has its real outline and height; its gable, clock and ornaments are a simplified version.
- **Invented:** interiors, doors, other facades, missing heights, extra trees, and all the damage.

## Status

Not in yet: hunting (crows, bats and other small life are only for show), saving, upper floors, and playing over the internet. A run is lost when you reload the page, or in co-op when the server stops.

## More

- [GAME.md](GAME.md): the idea, design and what comes next
- [demo/README.md](demo/README.md): areas, settings, web address options and how the code is organised

Built with [Three.js](https://threejs.org), Vite and TypeScript. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database License.
