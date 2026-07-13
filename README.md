# terminarium

A living aquarium + terrarium ecosystem — in your terminal, or photo-real in
your browser via WebGPU.

Two connected worlds share the screen: a terrarium above the waterline, an
aquarium below it. Around forty species of plants and animals — from
springtails and mosquito larvae to geckos, pike and a dwarf oak — eat, grow,
breed, metamorphose and die in real time. The two worlds feed each other:
tadpoles climb ashore as frogs, dragonfly nymphs leave the water on new wings,
mosquitoes lay eggs back into it, careless bugs fall in and become fish food,
and rain washes nutrients from the soil into the water.

The world keeps living while the app is closed: on restart, the elapsed time
is simulated (capped at 30 in-world days) and you get a summary of what you
missed.

## Run (terminal)

Requires Node.js ≥ 18 and a terminal with truecolor + mouse support
(ghostty, alacritty, wezterm, iTerm2, kitty…).

```sh
node src/main.js          # or: npm link && terminarium
```

## Run (WebGPU, photo-real)

The same simulation engine rendered as a fully procedural diorama — no
textures, no models, everything is SDFs and noise in WGSL: atmospheric sky,
FBM clouds, sun/moon/stars, rain, water with absorption, god rays and
caustics, SDF-modelled creatures with 2.5D lighting, emissive fireflies at
night, ACES-tonemapped with film grain.

```sh
npm run web               # then open http://localhost:8017/
```

Needs a WebGPU browser (Chrome/Edge; Safari 26+). Same keys and mouse as the
terminal version; state persists in localStorage with the same
while-you-were-away catch-up. URL params: `?reset` fresh world,
`?warm=N` pre-simulate N days, `?view=aqua|terra|both`.

## Keys

| key     | action                                   |
| ------- | ---------------------------------------- |
| `A`     | zoom into the aquarium                   |
| `T`     | zoom into the terrarium                  |
| `Z`     | zoom back out to the split view          |
| `+ / -` | speed time up / slow it down (¼× … 64×)  |
| `1`     | back to real time (1×)                   |
| `SPACE` | pause                                    |
| `S`     | toggle sound (synthesized, macOS afplay) |
| `D`     | debug overlay                            |
| `?`     | help                                     |
| `Q`     | save & quit                              |

## Mouse

- **hover** — inspect whatever is under the cursor (name, age, energy)
- **click water** — drop food flakes; **click land** — scatter crumbs
- **click a plant** — shake it (bushes drop berries, trees drop leaves)
- **click the surface** — tap the glass and startle the fish
- **right-click** — plant a seed there (duckweed on the surface)
- **wheel** — change the time multiplier

## How it works

- One in-world day lasts 5 real minutes at 1×, with a full day/night cycle:
  plants grow in daylight, crickets sing and fireflies glow at night.
- A tag-based food web: detritus → decomposers → herbivores → predators.
  Corpses and shed leaves decay into nutrients that plants draw from; each
  zone has its own nutrient pool, topped up by rain.
- Populations self-regulate through hunger, caps and crowding, with occasional
  drama: a pike slips in when the tank is overstocked, a robin visits when
  the bugs get plentiful, a snake arrives when frogs abound — and big hunters
  leave again when the hunting turns poor.
- State is saved to `~/.local/share/terminarium/state.json` every 20 s and on
  quit. `--reset` starts a fresh world; `--state <file>` uses a custom path.
- All sounds are synthesized into `~/.cache/terminarium` on first start —
  no assets, no dependencies.

## Headless tools

```sh
node src/main.js --selftest 60         # simulate 60 days, check ecosystem health
node src/main.js --dump --mode aqua    # render one frame as plain text
```
