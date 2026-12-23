# Working notes

British English, no em dashes. Quality of the look comes first: nothing blocky.

- `src/chess/match.ts` is the whole game and knows nothing about screens. Online play should send moves into the same object.
- `src/scene/pieces.ts` shapes the pieces, `stage.ts` the room and camera, `table.ts` moves pieces, `src/main.ts` ties it together.
- Shadows and reflections are only redrawn when something moves (`stage.astir`). Anything new that moves must set it.
- Smoke and square marks go in `stage.airy`. The contact shade pass paints them black otherwise.
- `stage.pace` lowers sharpness on slow computers. It must run before `render`, or the screen flashes black.
- a1 is a dark square.

- Online: `src/net/room.ts` holds the rules for whose version of a match to believe (all tested), `link.ts` the connection, `online.ts` ties them to the table. Every change sends the whole room with a higher `rev`, so lost messages mend themselves on the next heartbeat.
- It uses the live channels of the owner's Supabase project that also runs the Big Buddha leaderboard. No tables, no stored data. If that project is paused, online play stops: wake it in the Supabase dashboard.
- Players check each other's moves, but there is no referee on a server, so a determined cheat with the link could still cause trouble. Fine for friends, not for strangers or rankings.
- Pushing to `main` tests and publishes to GitHub Pages.

Checks, with `npm run dev` running: `npm test`, `node tools/play.mjs mouse` (also `flat`, `keys`, `touch`, `speed`, `speed-nvidia`), `node tools/online.mjs match` (also `trouble`; `BASE=<url>` for the published game), `node tools/shot.mjs <name> "<js>"`. In 3D tests, click a piece by its head: its foot can be hidden behind the piece in front.

Not real regiments: no Royal Artillery name, badge or motto. The badge is our own; the real one belongs to the MOD. Get the owner's OK before changing anything in their Supabase account.
