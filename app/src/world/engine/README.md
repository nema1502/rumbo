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

Votes are the exception, on purpose. A vote is secret and the screen is public, so nobody walks to the lighthouse:
lanterns go up in groups of five, three to seven seconds later (`day/lantern-release.ts`).

Everything in `day/` and `crowd/` that decides something runs without a screen. `tests/mundo-dia.test.mjs` plays a whole
day in a fraction of a second and checks that no number runs ahead or falls behind.

## Where to change things

| To change | Look in |
|---|---|
| What can be asked of the engine, and what it reports | `index.ts` |
| A building: its shape, how it moves, what it does with the options | `places/`, one file each |
| How a place falls, bounces and sinks, and the land that grows under it | `places/site.ts`, `places/land.ts` |
| Who walks, where to and when | `day/`, `crowd/` |
| What the camera looks at | `view/shots.ts`, `view/director.ts` |
| Picture quality on slow machines | `view/quality.ts` |
| Colors, boxes, flags and other tools shared by all of it | `kit/` |
| Light, ground, water, and everything around the island | `themes/` |

## Adding a world

A world is a `WorldTheme` (`themes/theme.ts`): its light at five moments of the day, its ground, what surrounds the
island, who goes around the rim bringing the sponsor's coins, what is on the horizon for each city, and what goes up with
each vote. Write one next to `themes/island/`, list it in `themes/index.ts`, and nothing else changes. Each world is
downloaded only when an event uses it. `themes/city.ts`, `themes/skyline.ts` and `themes/lane.ts` are shared.

## Rules

- What moves stands for something that happened.
- With reduced motion nothing walks: each change is shown already finished (`refresh` in `engine.ts`).
- Heights live in one table (`ground/relief.ts`), used by the graphics card to bend the ground and by people to stand on it.
- `close()` gives the graphics card back. A canvas cannot be used again after that, so every engine gets a new one.
