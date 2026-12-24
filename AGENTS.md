# GYM3D: guide for coding agents

Gym equipment modelled in code with three.js. No model files, no textures: every piece is a JavaScript module that builds geometry, with shaders for the surfaces.

| Where | What |
| --- | --- |
| `EQUIPMENT.md` | every piece: id, size, moving parts |
| `CONVENTIONS.md` | the rules a piece follows: units, axes, finish slots, anchors, controls. Read it before touching `src/assets` |
| `src/assets/<id>/` | one piece: `index.js` (`build( options )`) and `meta.json`; registered in `src/assets/index.js` |
| `src/geometry`, `src/materials`, `src/core` | shared geometry, surface shaders, finishes, bar fit, viewer |
| `src/gyms/<name>.js` | one gym as plain data |
| `src/gym/` | the engine that turns that data into a room (`gym.html?gym=<name>`) |
| `src/scene/warehouse/` | the large warehouse gym; its light baker and instancer are also used by `src/gym` |
| `tools/` | checks and renderers |

## Two common jobs
- **Make a gym from the pieces**: follow [.claude/skills/build-a-gym/SKILL.md](.claude/skills/build-a-gym/SKILL.md).
- **Add or improve a piece**: follow [.claude/skills/add-a-piece/SKILL.md](.claude/skills/add-a-piece/SKILL.md).

## Commands
```
npm install
npm run dev                          viewer at http://localhost:5173, gyms at http://localhost:5173/gym.html
npm run new-gym -- <name>            start a gym
npm run check:gym -- <name>          check it (no browser needed)
npm run gym:stills -- <name>         pictures of it, in renders/
npm run stills -- --asset <id>       pictures of one piece
npm run check:finish                 finishes
npm run check:fit                    bars and plates on every holder
npm run check:mechanisms             moving parts (headless browser)
npm run build                        single-file viewer in dist/
```
The stills need the browser once: `npx playwright install chromium`.

## House rules
- Metres, Y up, a piece's front faces +Z, its origin is the floor centre of its footprint.
- Sizes come from the real thing and are baked into the geometry. Never scale a mesh.
- No maker names, logos or brand colours on or in a piece.
- Look at the pictures you render before you call something finished; a passing check does not mean it looks right.
- Match the code around you: tabs, spaces inside brackets, comments that say what the code does.
