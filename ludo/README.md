# Alquida Landu 💣

Ludo, but with bombs. Make a room, send the link on WhatsApp, and your friends tap it and join from their phones. It works on iPhone and Android with no app to install.

**Play:** https://navdesignit.github.io/ludo/

- **2 to 5 players**, online or pass-and-play on one phone, with optional 🤖 bots. With 5 players the game switches to a pentagon board with five arms (pink is the 5th colour), so the whole gang can play together.
- **5 characters:** Ajay, Nav, Chechu, Vanshika and Liu, big-eyed and blinking, each with a weapon they kill with (🏏 🔫 🍳 🔨 🖌️). Type one of those names and you *become* that character. Anyone else picks a free one, and the real Nav always gets Nav.
  - 😎 Ajay, 🧠 Nav and 🍛 Chechu are childhood friends from Indore and roast each other in Indori.
  - ⚖️ Vanshika is a Delhi lawyer and Ajay's wife. If you need a 4 to kill her: "4 ni ayega 😌". If you get it anyway: "Toh maar do… haha 😂".
  - 🎨 Liu is an artist and Nav's girlfriend, who learned all her Hindi from Nav ("Chal dalleeeee!", "Yeeeee kuttaaaaa!").

## Rules

Normal Ludo:
- 🎲 Roll a 6 to bring a token out. A 6 also gives you another roll. Three 6s in a row means you were too greedy 🐷 and the turn ends.
- ⚔️ Landing on an enemy sends it back to its yard and gives you an extra roll.
- ⭐ Star squares and start squares are safe.
- 🏠 You need the exact number to get home. Getting home gives you an extra roll.
- 🙏 **Pity 6:** stuck in the yard for five rolls in a row? The sixth is a guaranteed 6, so nobody sits out the whole game.

The Alquida extras:
- 💣 **KABOOM (self-destruct):** everyone gets one per game (Ajay gets two, see perks). Before you roll, if an enemy is within 2 squares of one of your tokens, you can blow that token up. Your token goes back to your yard, and so does every enemy within 2 squares. Star squares don't protect anyone from a bomb. It's a whole show: the camera zooms in for a 3-2-1 countdown while the neighbours panic, then a mushroom cloud, flying debris and everyone in range launched into the sky before dropping back into their yards. Everyone bombs in their own style: 😎 Ajay walks away from the explosion in slow motion without looking back, 🧠 Nav slams a big red PLAN B button, 🍛 Chechu's bomb is a pressure cooker that goes off on the third seeti, ⚖️ Vanshika gets a Kaboom permit stamped APPROVED first, and 🎨 Liu's blast is a Holi explosion of colour.
- 🎁 **Gifts:** six wrapped presents sit spread out on the track. Stop on one and it floats up, rattles three times while its glow flickers through the rarities, then bursts open with a beam of light and confetti. Every gift has a rarity:
  - **Common:** 🚀 Rocket (ride a rocket +5) · 🎲 Free roll · 🔓 Jailbreak (a token walks out free) · 🤡 Prank box (a clown on a spring and a boxing glove, nothing inside).
  - **Rare:** 🌀 Teleport (swap places with a random enemy) · 🛡️ Shield · 🧊 Freeze (an enemy is cased in ice and skips a turn) · 🧲 Chumbak (the enemy furthest along gets dragged back 4) · 🥷 Chori (steal an enemy's Kaboom).
  - **Epic:** 🍀 Lucky (your next roll is a 6) · 💣 Extra Kaboom · 🏃 Sab Bahar (every token in your yard comes out at once).
  - **Legendary:** 🎯 Sniper (a rifle, a scope that finds a random enemy, a slow-motion bullet: HEADSHOT, they go home) · 🔥 Hellfire (the sky turns red, fire rains on the board and burns 2 tokens, anyone's, maybe yours) · 👑 Badshah (a crown and a shield on every token you have out, plus a free roll).
  - **Cursed:** 🍌 Banana peel (slip back 3) · 💤 Sleeping pill (skip your next turn) · 🐍 Saanp (a snake swallows the token and spits it out 6 back) · 🏠 **Ghar Wapsi**, the worst one: every token on the track, everyone's including yours, goes back to its yard. The colour drains out, it rains, a violin plays and every figure trudges home in slow motion, crying. It can only come up once a game. Some cursed gifts pretend to be gold first… PSYCH!
- ⭐ **Character perks:** two characters get a small head start, printed on their card so everyone knows: 😎 Ajay starts with 2 Kabooms, and 🧠 Nav gets his pity 6 after 3 dead rolls instead of 5. Everything else, the dice included, is the same for everybody.
- 💬 **Trash talk** changes with who you're talking to: husband and wife, girlfriend and boyfriend, and the Indore boys each get their own lines. Edit them in `js/characters.js`.
- 😂 **Emoji throws** fly across everyone's screen.
- ⚔️ **Maarega ya chhodega?** Roll a number that could kill and the table holds its breath: the hunter's 3D figure steps up with a sword and looks around, the possible victims gasp and beg. Spare them and you get a "chhod diya, boss hai boss" beat.
- 🎥 **Real 3D board** (three.js): a thick board on a table, raised tiles, and the gang as proper 3D figures with faces that blink, laugh, gasp and cry. Every square a token steps on dips, lights up in its colour and gets a numbered disc (1, 2, 3…), so you can see exactly where it went; when it's your move, each token you can move shows its path glowing and a ring with the step count where it would land. The camera leans in a little on every move and goes back, so the game keeps its pace. Phones without WebGL (or `?flat=1`) get the flat board instead; slow phones lower the resolution and drop shadows on their own.
- 🕺 **Figures:** the characters stand on the board as little figures, on stubby legs with their own funny walk. Whoever is moving pops up to twice their size so you can see it on a phone, takes one step per square with a footstep sound, then lands with a pose and a meme sting before settling back: 😎 Ajay swaggers in skinny jeans and huge white kicks (dhol thumps, then a vine boom), 🧠 Nav sneaks on noodle legs in one red and one blue shoe (tiptoe plucks, then dun dun DUNNN), 🍛 Chechu waddles in a lungi with his hawai chappals going chapak (then a pressure cooker whistle), ⚖️ Vanshika catwalks in red heels (tak tak, then the gavel: order, order), and 🎨 Liu skips in rainbow stockings and squeaky green clown shoes (then a boing). Waiting for their turn they fidget (foot tap, knee knock, leg scratch, heel tap, a little jig), a token you can move runs on the spot, and anyone hit or blown up kicks their legs in the air. Every move is one GPU animation, so it stays smooth on phones.
- ☠️ **Signature finishing moves:** a kill opens with three TV-serial camera cuts (dhan, dhan, DHAN!) and a slow-motion strike with anime impact frames, then the killer's own finishing move plays full screen with letterbox bars, a gong, and a giant stamp plus a meme clip at the end. 😎 Ajay's **Helicopter Shot** whirls the bat and hits the victim out of the stadium (SIXER!). 🧠 Nav's **Ctrl + Alt + Delete** pops up "Delete Chechu? Bilkul haan" and the victim glitches and switches off like an old TV (DELETED!). 🍛 Chechu's **Tawa Tadka** flattens them with a giant tawa, sizzles them and serves them with sev and mirchi (POHA BANA DIYA!). ⚖️ Vanshika's **Court Ka Faisla** is ORDER! ORDER! ORDER! and jail bars slamming down (CASE CLOSED). 🎨 Liu's **Modern Art** paints over them and hangs them in a gold frame worth ₹10 crore (MASTERPIECE!). Leave the game alone for a bit and the gang strolls across the screen in 3D.
- 🎬 **Kill collection:** every kill unlocks the next of 100 famous films (Bollywood and Hollywood) and 60 dishes (mostly Indian, with Indore specials) for your character, counted on your phone. Open it from the ⋯ menu.
- 🤡 **The Landu badge** goes to whoever has been killed the most. When it changes hands, the clown crown flies from the old Landu to the new one with a fanfare that goes sour: "this is you now". The Landu's figures on the board wear the badge too. End-of-game awards: Assassin, Biggest Landu, Kaboom King and Sleepyhead.
- ⏱️ **Turn timer** (host setting). If someone's phone goes to sleep or they leave, the game plays their turn for them.

## Turn on online play (one time, about 5 minutes, free)

Pass & play works straight away. Online rooms need a free Firebase Realtime Database:

1. Go to <https://console.firebase.google.com>, click **Create a project**, name it (for example `alquida-landu`) and create it. You can switch Google Analytics off.
2. In the left menu, open **Build → Realtime Database → Create Database**. Pick a location close to you (for India, **Singapore, asia-southeast1**) and choose **Start in locked mode**.
3. Open the **Rules** tab, delete what's there, paste in everything from [`database.rules.json`](database.rules.json), and click **Publish**. (The [Pon Pon Prix](../race/) race rooms share this database and fit inside these same rules, so there is nothing extra to add.)
4. Copy the database URL from the top of the **Data** tab. It looks like `https://alquida-landu-default-rtdb.asia-southeast1.firebasedatabase.app`.
5. Put it in [`js/firebase-config.js`](js/firebase-config.js):
   ```js
   export const firebaseConfig = {
     databaseURL: 'https://alquida-landu-default-rtdb.asia-southeast1.firebasedatabase.app',
   };
   ```
   Commit the change and GitHub Pages will update in a minute or two.

That's all: no sign-in setup and no billing. The free Spark plan allows 100 phones connected at once, which is far more than this needs. The URL is fine to publish because the rules only let people read or write a room if they know its 4-letter code.

## Changing things

| What | Where |
|---|---|
| Character names, nicknames, trash-talk lines, face drawings | `js/characters.js` |
| Character perks | `perk` on a character in `js/characters.js`: `kabooms` (how many to start with) or `pity` (dead rolls before the pity 6), plus the `icon` and `text` players see |
| Rules: blast radius, box effects and their odds, Kaboom limits | `js/engine.js` |
| 3D board, camera, path markers and every 3D show (gifts, sniper, Hellfire, Ghar Wapsi, rides) | `js/board3d.js` (three.js from cdnjs via `js/three.js`; shared helpers in `js/gfx3d.js`) |
| 3D figures: bodies, outfits, faces, poses, walks | `js/figure3d.js` |
| Flat board (the fallback) and the square layouts both boards use | `js/board.js` |
| Gifts: what they do, their odds and rarity | `BOX_EFFECTS` and `BOX_COUNT` in `js/engine.js` |
| Legs, shoes, walks and landing poses | On the 3D board: bodies, walks and poses in `js/figure3d.js`; bounce, size and step speed in `BOUNCE`, `GROW` and `STEP_MS` in `js/board3d.js`. On the flat board and in the 2D finishing moves: the `.piece[data-ch=…]` rules and the `leg…`/`body…`/`pose…` keyframes in `style.css`, and `BOUNCE`, `GROW` and `STEP_MS` in `js/board.js`. Footsteps and stings for both: `step` and `land` in `js/sound.js` |
| Films and dishes in the kill collection | `js/unlocks.js` |
| Finishing moves and Kaboom styles | `KILLS` and `KABOOMS` in `js/finishers.js`; styles under "signature moves" in `style.css`; their sounds in `js/sound.js` |
| Idle gags, 3D walkers | `WALKERS` and `NAGS` in `js/app.js`, styles in `style.css` |
| Meme voice clips (close calls, the 😂 soundboard) | `sounds/memes.mp3`: 20 clips packed back to back, listed with their labels in `MEMES` in `js/sound.js` |
| Meme sound effects (vine boom, "Fatality!", "A few moments later", huh, oh man, whoa…) | `sounds/fx.mp3`: 14 clips cut from a meme sound pack, mapped to game moments in `FX` in `js/sound.js`; `fx(name)` plays one |
| Screens and buttons | `index.html`, `style.css`, `js/app.js` |
| Online rooms (Firebase) | `js/net.js` |

`vendor/` holds an unmodified copy of the Firebase JS SDK 12.19.0 (Apache-2.0). Its one import is rewritten to a relative path, so the site doesn't depend on a CDN.

## Tests

```sh
node --test ludo/tests/*.mjs
```

The tests cover every rule, and they also play 600 full bot games to check that games always finish cleanly.

To try online play locally without a real Firebase project, run the Firebase Database emulator on port 9000 and open `http://localhost:8080/ludo/?emulator=9000`.
