# Tank Team

A top-down tank game in the browser: 1–4 players on one computer, up to 8 in an online room (Co-op, Versus, Teams), and 2–30 in Battle Royale (bots fill the empty spots). Shells bounce off walls and mines clear crates. A destroyed tank sits out until the next level.

Runs are endless. After every level, three slot machines spin to decide the next wave (each lands on an enemy type, then on how many of it), and you pick one of three skills after every 3rd level. Skills are optional: the host turns them on or off on the title screen (**Skills: On/Off**), for solo and multiplayer runs alike. Every 10th level is a boss fight. Every 50th level is an elite boss: there is a giant boss for each of the 17 elite tanks (Prismarch, Maelstrom, Hivelord, Demolisher, Stormcoil, Impaler, Shrapnel King, Sunforge, Tempest, Ion Colossus, Bladestorm, Mothership, Inferno, Rail Tyrant, Skyfall, Mastermind and Grinder), each armed with a huge version of that tank's gun, and they take turns. If the squad is wiped out, you replay the same map. Enemy shells and mines never hurt other enemies.

Destroy 20 of an enemy type to unlock it as a playable tank: Hornet, Missile, Sniper, Shotgun, Brute, Splitter, Hive, Scorcher, Mortar, Spiker, Bulwark, Ghost, Blinker, Heavy, Laser, Bouncer, Summoner, Siege, Kamikaze, Magnet, Generator, Burrower, Engineer, Salvo, Orbiter, Double, Freezer, Clone, Pulse, Reflector, Hunter (its mines crawl toward enemies; any shell sets a mine off early) or Fisherman (a fishing rod and two spikes on the front; instead of shooting it casts a line with no range limit that flies over walls and blocks and bounces off the edge of the map once, then reels the catch fast, straight over walls, into its spikes; the catch can still shoot back on the way). The Hive splits into two small tanks when destroyed (left stick/WASD steers one, right stick/arrow keys the other, and both fire on their own), and the Summoner calls in minion tanks that fight for you. The Clone's decoys charge the nearest enemy, shoot at it and sometimes dodge shells. Some enemies can't be played: Rewind (jumps back 3 seconds to dodge your shots), Sticky Bomb (bombs stick to walls or to you, then explode), Bulldozer (a front blade blocks shells, shoves you and plows crates), EMP (jams your gun for 3 seconds), Smoke (clouds you can't see into, but enemies can still shoot you through), Portal (shoots through a pair of portals), Glue (puddles that halve your speed) and Grappler (hooks you and yanks you over). Each plays differently (the Salvo, for example, fires bursts of 5 bouncing missiles). Every tank has its own skills that only show up while you drive it, and a solo Spiker never gets shooting skills.

There are also 19 elite tanks, each with its own special gun: Prism (bouncing laser), Vortex (mini black hole), Swarm (a fan of exploding missiles), Bomber, Tesla (chain lightning), Lancer (rail beam), Cluster, Plasma, Thunder, Ion (continuous beam), Shuriken, Carrier (auto-firing drones), Napalm, Railstorm, Starfall, Razor Disc, Hacker (its dart turns an enemy to your side for 8 seconds, then it self-destructs), and two grapple tanks that have no mines: their mine button fires a short grapple that pulls the tank it grabs right up to you (bosses are too heavy). **Devourer** (reach level 15) has no gun of its own: it eats what it pulls in, holds up to 6, and fire spits one back out as a huge tumbling tank that smashes through 2 tanks. **Mimic** (150 total kills) destroys what it pulls in and steals that tank's ability (its gun and special, like a Hornet's rockets or a Fisherman's rod) until it is destroyed or steals another one; the stolen ability shows next to its name. There is also a secret 20th elite tank, **Omega**, which unlocks only when you earn all 18 achievements. They unlock by reaching a level for the first time or by total kills across all your runs. A squad with a Spiker in it starts with 5 lives instead of 3. Unlock progress is saved in your browser and carries across runs; the title screen has a Delete progress button (click it twice) to start over. **Custom fire rate:** pause the game and type a number on your keyboard (for example 2 then 0) to fire that many bullets per second while you hold fire; type 0 or press Backspace for normal. It applies to the keyboard player on that device and pauses achievements while it's on.

Pick your tank on the title screen with LB/RB, Z/C or the arrow buttons. Only the host starts the game: other players, online or on phones, wait for the host to press Start.

**Fills the screen:** on wide screens (most laptops) the view gets wider so there are no black bars: normal levels sit in the middle on a sandy tabletop with a wooden rim, and bigger maps (8 players, Battle Royale) show more of the map. Click **Full screen** at the top to hide the browser's bars too.

On the title screen, click (or tap) a tank in the parade driving along the bottom to blow it up. It drives back in a few seconds later.

Every tank has its own skin (barrel shape, hull pattern and turret emblem), so you can tell them apart at a glance; elite tanks have gold trim, and enemy versions wear the same skin as the playable one.

**Achievements:** 18 achievements (open them with the 🏆 button on the title screen or in the garage), such as 25 total kills, unlocking your first tank, reaching level 50, beating an elite boss, 1,000 total kills, winning Versus, Teams and Battle Royale, and spiking a tank with the Fisherman. A banner pops up when you earn one (on phones too, and the TV announces what each player earned), and the list shows your progress toward each one. They are saved on the device of the player who earned them (in TV mode, on that player's phone, where the garage shows them). Unlocking every tank with a cheat is fine, but god mode, a starting level or extra lives pause achievements. Earning all of them unlocks Omega.

There are 120 skills across five rarities: Common, Rare, Epic, Legendary and Mythic. Most skills can be upgraded many times (up to 10 ranks), and each card shows exactly what the next rank changes. Rarer cards get a little more likely the deeper the run goes, and the Lucky Charm skill boosts them further.

The music is original and generated live in the browser: a snare-drum march that adds instruments as more kinds of enemies appear, an orchestral boss theme with war drums and choir, and a heavier elite boss theme. A trumpet fanfare plays whenever you win a fight.

The game is a single static page (`index.html`), so any static host works (this repo deploys as-is on Vercel).

## Versus

Fight your friends instead of the enemy tanks. Only the host picks the mode: on the title screen, click **Co-op / Versus / Teams / Battle Royale**, or press **X** on the host's keyboard or controllers (in TV mode, tap the mode on the TV). Friendly fire works the same way: only the host turns it on or off (the button on the title screen, Y or F on the host's devices, or the button on the TV lobby). Players on other computers and phones see the mode and friendly fire but can't change them. Versus needs 2 to 4 players.

- Each round is a random arena with no enemy tanks; players start in different corners with a moment of shield.
- Last tank standing wins the round; the first player to 3 round wins is the champion.
- Tanks that are too strong or make no sense against players can't be used in Versus, Teams or Battle Royale (they play as Standard): every elite tank (Prism, Vortex, Swarm, Bomber, Tesla, Lancer, Cluster, Plasma, Thunder, Ion, Shuriken, Carrier, Napalm, Railstorm, Starfall, Razor Disc, Hacker and the secret Omega) and Pulse. The garage marks them **Not in this mode**. Hacker is allowed in Battle Royale only.
- Every other tank's real weapon and special works against other players (homing shells, lightning, drones, minions, crawling mines, beams, blasts and so on). Your own minions, turrets and Hive halves never hurt you.
- Your shells always hit opponents but never hurt you, unless you turn **friendly fire** on (then your own shells, and in Teams your teammates', can hit you). There are no skills, slot machines or lives, and Versus kills never count toward tank unlocks.
- Works locally, online and in TV mode.

### Teams

Switch the mode to **Teams** (press X once more after Versus, or tap **Teams**) for Team Red vs Team Blue. P1 and P3 start on Red, P2 and P4 on Blue; switch your team on the title screen with the **Team ⇄** button on your player card, **Y** on a controller or **F** on the keyboard (in TV mode, with the **Your team** buttons in the phone garage). Both teams need at least one player, so 2v2, 2v1 and 1v1 all work.

- Teammates start on the same side of the arena and each tank wears a ring in its team color.
- Teammates' shells, blasts and mines don't hurt each other unless friendly fire is on (in Teams, click the friendly fire button; Y / F switches teams).
- The last team with a tank standing wins the round; the first team to 3 round wins takes the match.

## Battle Royale

The host picks **Battle Royale** on the title screen (in TV mode, on the TV) and presses Start. Right under the mode buttons, a **Players** counter (− / +) sets the match size from 2 to 30 (default 10). If fewer people join than that, bots fill the empty spots, so you can play alone. Bots drive and fight like players: they go after the nearest tank (including each other), keep their distance, and head back into the zone. If all the real players are out, the match ends and the bots win.

- A giant map, different every match, full of wooden blocks, crates and pits. It grows with the number of tanks (players + bots): 60 x 40 tiles (six times a normal level) for up to 10 tanks, then bigger as the crowd grows, up to 96 x 64 for 30 (for example 74 x 49 for 16, 81 x 54 for 20). Bigger maps get the same amount of cover per tile.
- Everyone who joined (and the bots) is dropped far apart on the map.
- The screen follows your tank. With more than one player on the same screen (or on the TV), it zooms out to keep everyone in view; online players each follow their own tank. A minimap in the corner shows the zone and every tank.
- The zone (purple ring) starts shrinking after 30 seconds and closes over 2½ minutes; on bigger maps it waits and shrinks longer (48 seconds and 4 minutes with 30 tanks) and the final circle is a bit bigger. Stay outside it for 3 seconds and the storm destroys your tank.
- **Hacker** works differently here: its dart makes a rival work for you for 30 seconds. While hacked, they can't hurt you and you can't hurt them; when the timer runs out, they explode and you get the kill.
- Last tank standing wins; everyone else gets their placement.

## Controls

| | Xbox controller | Keyboard + mouse |
|---|---|---|
| Join | A | Space / Enter |
| Move | Left stick or D-pad | WASD |
| Aim | Right stick | Mouse |
| Fire | RT, RB or X | Click or Space |
| Mine | LT, LB or A | Right-click, E or Shift |
| Pause | Start | Esc or P |
| Friendly fire on/off | Y | F |
| Voice chat on/off (online) | View | V |
| Music on/off | | M (or the Music button) |

On the title screen, each player can change their tank color (D-pad left/right or the arrow buttons), their shell trail (D-pad up/down or the arrow buttons), and their tank type once unlocked (LB/RB, Z/C or the arrow buttons). Your choices are saved in the browser for each controller.

## Phones and tablets

On a touchscreen, on-screen controls appear: the left stick moves, the right stick aims (push it all the way out to fire), plus MINE and ☰ (pause/start) buttons and A/B on menus. Hold the phone sideways.

**Phones as controllers, game on the TV (display-only host):** see [TV mode](#tv-mode-ipad--apple-tv-or-a-laptop-on-hdmi) below. A phone can also join any room by clicking **Play online**, entering the room code and tapping **Use this phone as a controller**.

The QR code is made with [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT licensed, bundled as `qrcode.js` with its license header).

## TV mode: iPad + Apple TV, or a laptop on HDMI

One device shows the game on the TV and runs it; up to 8 players use phones as controllers, or controllers plugged into the TV device. The display device's own keyboard, mouse and touch screen never take a player slot, and it shows no on-screen controls.

1. On the iPad (Safari) or laptop, open the site and click **Play online → Host as display only (TV)**.
2. Put that screen on the TV:
   - **iPad:** Control Center → Screen Mirroring → your Apple TV. Hold the iPad sideways. Tap **Full screen** at the top for a cleaner picture, or add the site to the Home Screen and open it from there.
   - **Laptop:** plug it into the TV with HDMI and use the TV as a mirrored or extended display; drag the window there and click **Full screen**. The TV lobby shows all 8 player spots.
3. Each player scans the QR code on the TV with their phone camera (or opens the site, taps **Play online**, enters the room code and taps **Use this phone as a controller**).
4. On each phone, tap **Join the game** (players get P1–P4 in order). While the TV shows the lobby, each phone shows a garage: a live demo of your tank in your color and shell trail, using its real weapon and special on practice targets (the camera zooms out to show more of the map when shots go far), plus color, trail and tank pickers. Tap a locked tank to watch it in the demo without picking it; it shows what unlocks it. Demo kills never count toward unlocks. Tap **Start game** when everyone is ready; the phone then switches to the controller. The controller has the two sticks, A (also lays mines), B, ☰ (pause) and **Leave room**. On a phone's title screen, **Be the controller for room …** rejoins the last room in one tap. The phones also pause (☰), resume (☰), quit to the lobby (B while paused), pick skills (stick + A) and restart after a game over (A). Nobody needs to touch the TV device.

Good to know:
- Keep the iPad or laptop awake, unlocked and on the game page. The page asks the browser to keep the screen on, but switching apps or locking the iPad pauses the game and can drop the phones.
- Screen mirroring copies the iPad's screen, so the iPad and the TV always show the same picture.
- When all player slots are full, another phone can connect but waits until someone leaves; it can't take over a slot or start the game.
- If a phone locks or loses Wi-Fi, it reconnects by itself when you come back to the page; press A and it gets its old player number, color and tank back. The other players keep playing meanwhile.
- Tanks a phone can pick depend on unlocks saved on that phone.
- **Leave room** (tap it twice): on a phone it's in the garage and under the status text during play; on a computer it's in the top bar. A player who leaves disappears from the game and the lobby right away. When the host leaves (on the TV device, tap the top of the screen to show the buttons), every phone and computer goes back to the title screen.
- **Controllers on the TV device:** plug an Xbox (or PlayStation, Switch Pro) controller into the laptop or iPad that shows the game, or pair it over Bluetooth, and press A to join. It plays like a phone player, alongside the phones. In the lobby, LB / RB changes its tank (from tanks unlocked on the TV device), the D-pad changes its color and trail, Y switches teams in Team mode, X switches the mode, and Start starts the game. Its lobby card says "Xbox controller on the TV".
- **Controllers on phones:** an Xbox (or PlayStation, Switch Pro) controller paired with a phone over Bluetooth works too. Press A on it to join; the phone then treats that player as you: its garage customizes the controller's player, Start game starts, and the on-screen sticks hide while you play.
- **Cheats on the TV:** tap the big room code three times in the TV lobby (or "Room …" in the top bar during a game) to open the cheat window. Cheats typed on the TV apply to the whole room: with **UNLOCKALL**, every phone's garage shows every tank unlocked; **CLEAR** turns it off again. Cheats stay on until you type CLEAR or close the tab (a reload keeps them).
- **Same room code every time:** tick **Keep the same room code every time** in the Play online panel (before or while hosting). The code is saved on that device, so the TV's QR code and the phones' **Be the controller for room …** button keep working game after game. If the last game closed less than a minute ago, the matchmaking server may still be holding the code; the game waits and retries by itself.
- **Host & play** (the other hosting button) works as before: the host device plays too, and friends join from their own computers or phones.

## Tests

Browser tests cover offline play, Host & play, and TV mode with five phones (joining, a full game, independent controls, pause/resume, disconnect and reconnect, restart, manual code entry). They need Node and Playwright with Chromium, and replace PeerJS with a local stand-in (`tests/fakepeer.js`):

```bash
node tests/tv-host.test.js
node tests/turn-api.test.js
node tests/tanks.test.js
node tests/versus.test.js
node tests/br.test.js
node tests/ui.test.js
node tests/achievements.test.js
node tests/skins.test.js
node tests/firerate.test.js
node tests/eight.test.js
node tests/accounts.test.js
node tests/accounts-redis.test.js
```

## Accounts and friends

Click **👥 Friends** at the top of the page. The first time you visit, the game asks you to pick a username:

- Nobody else can have the same username (capitals and extra spaces don't count as different). If it's taken, the game tells you to pick another.
- Up to 20 characters, and spaces and symbols count.
- Offensive words are blocked, even when they're disguised with numbers or symbols (like `5h1t` or `f.u.c.k`). Normal words that happen to contain one (like Peacock, Therapist or Torpedo) are allowed.
- There are no passwords: your browser keeps a secret key that proves the username is yours. Clearing the site's data or switching browsers loses it.

Search for a friend's username and click **Add friend**. That sends them a friend request: a popup says *"<you> has requested to be friends"* with **Accept** and **Decline** (it also waits under **Friend requests** in their Friends window). Once they accept, you're on each other's lists; if they decline, you can ask again later. If someone already asked you, clicking **Add friend** on them just accepts. Removing a friend (✕) removes you from their list too. Friendships made before friend requests existed were one way; the first time the person who added opens the game, that becomes a friend request the other person can accept or decline.

**Changing your username:** open **👥 Friends** and click **Change username** next to your name, type the new name and click **Save new username**. The same rules apply (20 characters, not taken, nothing offensive). Your friends, friend requests and room invites follow you to the new name, your friends get a popup saying you changed it, and your old name becomes free for someone else.

When you host an online room, each friend on your list has an **Invite** button. They get a popup (within a few seconds, if the game is open) and can **Accept**, which puts them straight into your room, or **Decline**. Invites expire after 10 minutes.

**Setting it up (once, for whoever runs the site):** accounts need a small database. Vercel lists databases in its **Marketplace** (there may be no Storage tab):

1. Open https://vercel.com/marketplace/upstash/upstash-kv (or in the Vercel dashboard, **Marketplace** / **Integrations** → search **Upstash**) and click **Install**.
2. Let Vercel manage the Upstash account (or connect your own), pick the free plan, and create the database.
3. Connect it to this project (all environments). That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project's environment variables.
4. Redeploy (Deployments → ⋯ on the latest one → **Redeploy**).

Another way: make a free Redis database at upstash.com, copy its **REST URL** and **REST token**, and add them in Vercel → the project → **Settings** → **Environment Variables** as `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, then redeploy. `api/account.js` accepts either pair. Until one is set, the Friends button says accounts aren't switched on, and everything else works as before.

## Online play

Click **Play online** at the top of the page.

- One person clicks **Host & play** and shares the 5-letter room code (or **Host as display only (TV)**, see above).
- Friends open the same site, click **Play online**, enter the code and click **Join**.
- Up to 8 players in an online Co-op, Versus or Teams room (up to 30 in Battle Royale). A game on one computer has 4 slots. Each computer can have more than one player on it.
- With 5 to 8 players the map is bigger (36 x 24 tiles) and the screen follows the action; Co-op gets more enemies, and Teams can be 4 v 4.
- The host's browser runs the game for everyone, so the host should keep the game tab in front.
- **Voice volume:** voices play at 200% by default; pick 100%, 150%, 200% or 300% under **Voice volume** in the Play online panel (louder settings boost the sound through the game's audio).
- **Voice chat** is off by default. Turn it on with the **Voice** button, V, or the controller's View button. You hear the others only while your own voice chat is on.

### Playing across different networks (internet relay)

Players don't need to be on the same Wi-Fi. When two devices can't connect directly (common on mobile data and strict school or office networks), the game sends its traffic through a TURN relay instead. The site gets temporary relay passwords from its own `/api/turn` function (`api/turn.js`), so the secret keys stay in Vercel and never appear in the page. Without keys, the game still works but uses direct connections only. The online panel says whether the relay is on.

To turn the relay on (free Cloudflare account):

1. In the Cloudflare dashboard, open **Realtime** (also listed as **Calls**) → **TURN Server** → **Create**, and give it a name. Copy the **Turn Token ID** and the **API Token** it shows.
2. In Vercel, open the project → **Settings → Environment Variables** and add `CLOUDFLARE_TURN_KEY_ID` (the Turn Token ID) and `CLOUDFLARE_TURN_API_TOKEN` (the API Token), for Production and Preview.
3. Redeploy (Deployments → ⋯ → **Redeploy**). Then open the site, click **Play online**, and check it says "Internet relay on".

**No credit card? Use Metered instead.** Cloudflare asks for a card on file even for its free amount. Metered's free plan doesn't need one:

1. Sign up at metered.ca and choose the free plan. Your app gets an address like `yourapp.metered.live`.
2. In the Metered dashboard, open **TURN Server** and copy the **API key**.
3. In Vercel → **Settings → Environment Variables**, add `METERED_DOMAIN` (for example `yourapp.metered.live`) and `METERED_API_KEY` (the API key), for Production and Preview.
4. Redeploy, then check **Play online** says "Internet relay on".

If both are set, Cloudflare is used.

Online play uses [PeerJS](https://peerjs.com/) (MIT licensed, bundled as `peerjs.min.js`; license in `peerjs.LICENSE`) to connect browsers directly, with its free public server used only to introduce players to each other. Some strict school or office networks block direct connections; if a friend can't connect, try a different network.
