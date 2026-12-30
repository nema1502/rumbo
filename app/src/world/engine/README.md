# The island engine

It draws an event as a small island and plays its day on it. It knows nothing about names or accounts: it gets totals
(`WorldState`: 149 people came in, 70 lunches were handed out) and shows the difference as people walking.

`World.tsx` is the only one that loads it, with `import()` and only on devices with a graphics card. Everyone else sees
`FlatMap.tsx`, the same island as a drawing, with the same numbers.

## How a total becomes a person crossing the bridge

1. Every three seconds the page gets new totals and calls `receive(state)` (`index.ts`, `engine.ts`).
2. `day/ledger.ts` compares them with the last ones. Four more entries become four **facts**, spread over those three
   seconds. No fact, nobody walks.
3. `day/errands.ts` finds someone for each fact. For an entry, the figure closest to the bridge leaves the rim and runs
   across it (`crowd/rim.ts`, `crowd/paths.ts`).
4. When the figure gets there, the fact is done and the number goes up. If it takes too long, the number goes up anyway
   after six seconds: the wall is never late.
5. `crowd/figures.ts` draws all of them. Each body part is one mesh repeated, so 300 people are about twenty draw calls.

Votes are the exception, on purpose. A vote is secret and the screen is public, so nobody walks to the place where people
vote: lights go up in groups of five, three to seven seconds later (`day/lantern-release.ts`).

Everything in `day/` and `crowd/` that decides something runs without a screen. `tests/mundo-dia.test.mjs` plays a whole
day in a fraction of a second and checks that no number runs ahead or falls behind.

## Midnight on New Year's Eve

An event that is open when the year changes gets a show. The rim turns into a clock of sixty lamps, the island goes dark, and
the camera comes down, goes through the gate and stops one step behind the people who came in. At twelve the fireworks open in
front of them, the new year is written in lights, and everyone jumps. Then the needle finds north, seen from the sky, and
there is a group picture. The camera flies around the rim, goes back in, and everything goes dark as if it was over, until one
last rocket. In any other event none of this is ever created.

1. The page says where the night is: `setMidnight({ phase, year, since })`. `since()` is how many seconds have passed since
   twelve on the server's clock (`src/lib/medianoche.ts`), the one the phones follow too.
2. `../midnight-show.ts` is the score: which firework opens when and where, when each digit lights up, when the needle stops.
   The drawing plays the same one (`../flat/fireworks.ts`).
3. `midnight/new-year.ts` conducts. The fireworks, the year, the needle and the lights all come from `since()`, with no
   memory and no chance. Two walls look the same, whoever opens the page late lands on the right second, and the replay can
   pause it.
4. The graphics card moves the sparks (`midnight/streaks.ts`), so there can be thousands. A slow machine draws fewer.
5. `view/rail.ts` is the shot list: at each second, where the camera is, what it looks at, with which lens and how much light is
   left. The director keeps working underneath and does not know. The rail wins by its `weight`, from 0 to 1, so a crane is only
   a weight that goes up or down (`view/camera.ts`). With nobody inside there is no rail, and with reduced motion there is one
   still picture.
6. There is one light and it always comes from behind the people: from the number, from the firework that is burning or from the
   year. `new-year.ts` says where it is, `view/lighting.ts` moves the sun there (no light is added, so the graphics card has
   nothing new to prepare), and `kit/edge.ts` draws the outline. Things that shine on their own do not hear about light, so
   `Island.shade` turns them down. The floor is wet that night: `ground/wet.ts` stretches the light toward whoever is looking.
7. Everyone who came in wears a cape (`midnight/capes.ts`): black, with a golden hem and a lining in the color of their
   clothes. Each one has four knots, from the shoulder to the hem, and each knot follows the one above a little late. The wind,
   a jump or a turn only pulls the first. The graphics card bends the cloth along the knots without stretching it.
8. From the last minute until the night comes back everyone stays in a round (`day/round.ts`), with the first two people who
   arrived in front, side by side. What is handed out only raises its number: nobody leaves to get it. Whoever arrives late
   waits beside the gate, behind the camera, and joins at the next cut, where nobody sees it.

The black bars of the cinema are drawn in the canvas (`midnight/bands.ts`), so they change in the same frame as a cut. The page
only draws them over the flat island.

The number of the countdown is not in the canvas. The page draws it behind (`src/components/world/live/midnight.css`), and the
canvas has no background while it counts.

Big flashes are at least a third of a second apart: more than three in one second can cause a seizure.
`tests/mundo-medianoche.test.mjs` checks it. All of it is built ten minutes early and drawn once where nobody sees it, so
nothing stutters at twelve.

## Two worlds

The compass, the places and the people are the same. The rest comes from the event's theme:

| | `themes/island/` | `themes/orbit/`, where hackathons start |
|---|---|---|
| Ground | an island with a beach | an asteroid: grass, moon sand and bare rock underneath |
| Around it | the sea | dust that glitters, loose rocks, a ringed planet, a moon and three layers of stars |
| People who have not come in yet | wait on the rim | float over the rim with a helmet, and take it off at the gate |
| The way in | a wooden bridge | a bridge of light |
| Who brings the sponsor's coins | a boat | a rocket that goes all the way around, under the bridge |
| Every fifty entries | a pink river dolphin jumps | a satellite opens its wings |
| Where people vote | a lighthouse | an observatory |
| Each vote | a paper lantern | a star |

`FlatMap.tsx` draws the same two worlds without the engine, because one fades into the other.

## Where to change things

| To change | Look in |
|---|---|
| What can be asked of the engine, and what it reports | `index.ts` |
| A building: its shape, how it moves, what it does with the options | `places/`, one file each (two for the vote) |
| How a place falls, bounces and sinks, and the land that grows under it | `places/site.ts`, `places/land.ts` |
| Who walks, where to and when | `day/`, `crowd/` |
| What the camera looks at | `view/shots.ts`, `view/director.ts` |
| Where the camera goes at midnight, and with how much light | `view/rail.ts` |
| Picture quality on slow machines | `view/quality.ts` |
| Midnight on New Year's Eve | `midnight/`, and what happens when in `../midnight-show.ts` |
| Colors, boxes, flags and other tools shared by all of it | `kit/` |
| Light, ground, bridge, votes, and everything around the island | `themes/` |

## Adding a world

A world is a `WorldTheme` (`themes/theme.ts`): each row of the table above, plus its light at five moments of the day, what
the city of the event stands on, and what turns gold on New Year's Eve (`gild`). Write one next to `themes/island/`, list it
in `themes/index.ts`, and nothing else changes. Each world is downloaded only when an event uses it. What several worlds use
is directly in `themes/`: the cities, the plants, the waves that open when something falls, and the sign of a place that is
not there yet.

`tests/mundo-orbita.test.mjs` checks what a new world can break: the ground is at the height where buildings stand, the
rocket does not hit the bridge, and nobody walks into the event with a helmet on.

## Rules

- What moves stands for something that happened.
- With reduced motion nothing walks: each change is shown already finished (`refresh` in `engine.ts`).
- Heights live in one table (`ground/relief.ts`), used by the graphics card to bend the ground and by people to stand on it.
- `close()` gives the graphics card back. A canvas cannot be used again after that, so every engine gets a new one.
