# Gunners' Gambit

Chess in a candlelit officers' mess: a polished brass battery against a blued steel one. Play a friend anywhere in the world by sending them a link. Runs in the browser, with nothing to install and no account.

**[Play it here](https://brooklynkray.github.io/gunners-gambit/)**

![The board, set for a match](docs/title.jpg)

The regiment, its badge and its pieces are invented for this game. It has no link to any real regiment or to the Ministry of Defence.

## Controls

Click or tap a piece, then the square you want. Dragging works too. If a move isn't allowed, the game tells you why.

| Key | What it does |
|---|---|
| Arrows, then `Enter` or `Space` | Move around the board, pick up and put down |
| `R` | Rule book |
| `P` | Pause |
| `H` | Hint from the coach, when you play the battery |
| `U` | Undo (online, it asks your friend first) |
| `F` | Flip the board |
| `V` | Switch between 3D and 2D |
| `M` | Sound on or off |
| `Esc` | Put a piece down, or open the menu |

## Play the battery

Press **Play the battery** and pick one of six opponents. They get harder down the list, and each has a character: Rider Finch attacks and worries later, Padre Marlow gives you nothing for free.

Turn on the **coach** and they will warn you before a blunder, give you hints (`H`), and tell you why. After a match, **Go over it with the coach** shows the moments that cost you and what was better. **Training** has drills: checkmate in one, checkmate in two, and winning something.

The chess engine is our own and runs in your browser.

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

Click or drag to move. Arrow keys and Enter work too. Drag an empty spot to look round the table, scroll to zoom. `U` undo, `H` hint, `F` turn the table, `V` flat 2D board, `R` rule book, `P` pause, `M` sound, `Esc` menu.

Try a move that is not allowed and the game tells you why. The **rule book** has every rule with pictures. Opening it in a timed match stops both clocks, online too.

![The rule book, open at pins](docs/rules.jpg)

## What is done, and what is next

1. **Done:** full rules, two players on one laptop, clocks, 3D and 2D boards
2. **Done:** play a friend online by sending them a link
3. **Done:** six opponents with their own ranks and personalities
4. **Done:** a trainer with hints, drills and a review of your mistakes

## Privacy

Online moves and the names you type pass through a live message channel (Supabase Realtime) that only people with the link can join. The game saves nothing on a server. Matches are kept in your own browser.

Credits are in [ATTRIBUTION.md](ATTRIBUTION.md).
