# Working notes

British English, no em dashes. Quality of the look comes first: nothing blocky.

- `src/chess/match.ts` is the whole game and knows nothing about screens. Online play should send moves into the same object.
- `src/scene/pieces.ts` shapes the pieces, `stage.ts` the room and camera, `table.ts` moves pieces, `src/main.ts` ties it together.
- Shadows and reflections are only redrawn when something moves (`stage.astir`). Anything new that moves must set it.
- Smoke and square marks go in `stage.airy`. The contact shade pass paints them black otherwise.
- `stage.pace` lowers sharpness on slow computers. It must run before `render`, or the screen flashes black.
- a1 is a dark square.

Checks, with `npm run dev` running: `npm test`, `node tools/play.mjs mouse` (also `flat`, `keys`, `touch`, `speed`, `speed-nvidia`), `node tools/shot.mjs <name> "<js>"`. In 3D tests, click a piece by its head: its foot can be hidden behind the piece in front.

Not real regiments: no Royal Artillery name, badge or motto. Get the owner's OK before publishing, or touching their Supabase account.
