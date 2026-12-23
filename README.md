# Gunners' Gambit

Chess in a candlelit officers' mess: a polished brass battery against a blued steel one. Play a friend anywhere in the world by sending them a link. Runs in the browser, with nothing to install and no account.

**[Play it here](https://brooklynkray.github.io/gunners-gambit/)**

![The board, set for a match](docs/title.jpg)

The regiment, its badge and its pieces are invented for this game. It has no link to any real regiment or to the Ministry of Defence.

## Play a friend online

Press **Play a friend online**, pick a side and a clock, and send the link. The match starts when they sit down. Close the page or lose your signal and you can come back to it. Anyone else with the link can watch.

![A match in progress](docs/match.jpg)

## Run it yourself

    npm install
    npm run play

Needs Node 22 or newer. Your browser opens on the game.

| Piece | In this battery |
|---|---|
| Pawn | Gunner |
| Rook | Field gun |
| Knight | Gun horse |
| Bishop | Padre |
| Queen | Master Gunner |
| King | Commanding Officer |

Click or drag to move. Arrow keys and Enter work too. Drag an empty spot to look round the table, scroll to zoom. `U` undo, `F` turn the table, `V` flat 2D board, `M` sound, `Esc` menu.

## What is done, and what is next

1. **Done:** full rules, two players on one laptop, clocks, 3D and 2D boards
2. **Done:** play a friend online by sending them a link
3. **Next:** bots with different ranks and personalities
4. A trainer: hints, puzzles and a review of your mistakes

## Privacy

Online moves and the names you type pass through a live message channel (Supabase Realtime) that only people with the link can join. The game saves nothing on a server. Matches are kept in your own browser.

Credits are in [ATTRIBUTION.md](ATTRIBUTION.md).
