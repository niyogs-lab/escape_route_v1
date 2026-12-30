# Escape Route (a Neon Studio game)

A browser racing game in full 3D (Three.js). It runs from a small local server.

## Run it
1. Open a terminal in this folder.
2. Run `python3 serve.py` (or `./start.sh`). Needs Python 3.
3. Open http://127.0.0.1:8000 in Chrome or Edge. It needs a graphics chip (WebGL 2).
4. Press Ctrl+C in the terminal to stop.

Use another port with `python3 serve.py 9000`.

## Keys
W/Up go, S/Down brake (hold it when stopped to reverse), A/D or Left/Right steer (nothing steers for you: tap for small corrections, hold for bends), P pause, M mute, R restart, T change weather (auto, rain, wet, dry), N switch morning or dusk (it also changes by chance at each race start).
The road has hills: the McLaren jumps over the crests. Touching cars or trees throws sparks.

## Folders
- `index.html` the page
- `js/main.js` the game (rules, 3D scene, weather, effects)
- `js/three.module.js`, `js/jsm/` the Three.js library (r160)
- `models/` the McLaren F1 and the trees

Add `?weather=rain` to the address to force rain.

## Intro and menu
- After loading, press Enter (or click) to start. Browsers only play sound after a key press or click, so the intro waits for one.
- The intro runs about 25 seconds: the Neon Studio sign first, then live shots of the getaway with credits and driver name tags, then the Escape Route title, at night, with police lights and two police cars passing with their sirens. The menu stays at night, under a street lamp; races run at dusk or morning.
- The music is `audio/cinematic.mp3`, cut to the intro: its boom lands on the logo, its hits on the shot cuts and the title, and its middle section loops under the menu. To use another track, replace that file. The cuts are timed for this one. If the file is missing, an original synthesized theme plays instead.
- Enter, Space or Esc skips the intro. M mutes it, and the speaker button works too. "Watch intro" on the menu plays it again.
- On the menu, Up and Down move, Enter chooses, and Left and Right set the race length. Controls and Credits open in the menu column; Back or Esc closes them.
- If the computer is set to reduce motion, the intro is a short calm version with no flashes, shakes or fast cuts.

## How the car rides
Each car is a body on two axles with springs and dampers, worked out in the fixed physics step, so it behaves the same at any frame rate. The wheels follow the road while the body moves on its springs. The nose dips a little under braking and the tail squats a little under power (under a degree), easing in and out so stopping never rocks the car. The car leaves the ground only where the road falls away faster than gravity and downforce pull it down. On this coast road that happens at a few sharp crests.

## Studio name
The studio name in the intro, the menu and the credits is set in one place: `STUDIO` near the top of `js/main.js`.

## Credits
See CREDITS.md.
