# Credits & Attributions — Ashen Covenant

All code, game mechanics, lore, narrative, world design, and UI for **Ashen Covenant** are original works created for this project.

## Audio Assets (CC0 1.0 Universal)

Curated file-backed sound effects and zone ambience loops bundled in `public/assets/audio/` and indexed by `data/audio.json` are sourced under the **CC0 1.0 Universal (Public Domain Dedication)** license:

- **Sound Effects (`public/assets/audio/sfx/*.ogg`):** Curated selections from the Kenney CC0 Audio Collections (RPG Audio, Impact Sounds, Interface Sounds) by Kenney (`https://kenney.nl`)—including dry mechanical crossbow release, piercing bolt impact, and armored deflect cues shaped via Web Audio `BiquadFilter`—dedicated to the public domain under CC0 1.0.
- **Zone Ambience Beds (`public/assets/audio/ambience/*.ogg`):** Curated CC0 looping dungeon, foundry, outpost, and frontier atmospheric tracks, dedicated to the public domain under CC0 1.0.
- **Procedural Fallback Synthesizer (`src/audio/soundEngine.ts`):** Original Web Audio API procedural synthesis used seamlessly whenever an audio cue is unmapped or still decoding.

See [public/assets/audio/LICENSES.txt](public/assets/audio/LICENSES.txt) for full asset-directory licensing details.
