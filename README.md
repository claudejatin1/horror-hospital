# The Last Ward

A first-person survival horror game that runs in the browser, on desktop and on phones. You wake up in Marrow Hill Hospital at 3:00 AM. It closed twenty years ago. Someone is still doing the night rounds.

Built with HTML, CSS, JavaScript and Three.js. Every texture, model and sound is generated in code, so there are no asset downloads.

## Play

Open `index.html`, or serve the folder from any static web server:

```
npx serve .
```

There is no build step. Everything the game needs is in this folder.

## Install it

On the [live page](https://claudejatin1.github.io/horror-hospital/), choose **Install app** or **Add to Home screen** in the browser menu. On an iPhone use Share, then *Add to Home Screen*. The game gets its own icon, opens full screen and works offline.

`sw.js` fetches new files whenever there is a connection, so it needs no change when the game is updated.

## Controls

| Action | Desktop | Phone |
| --- | --- | --- |
| Move | WASD or arrow keys | Joystick, bottom left |
| Look | Mouse | Drag anywhere on the right |
| Run | Shift | RUN (tap to start, let go of the joystick to stop) |
| Interact | E or left click | INTERACT, or tap the prompt |
| Flashlight | F | LIGHT |
| Change battery | R | Tap the battery |
| Hide | C | HIDE |
| Bag, papers and map | Tab, M for the map | BAG |
| Pause | Esc or P | PAUSE |

Landscape is recommended on phones. Settings has volume, mute, look sensitivity, brightness, graphics quality and a reduced flashing option.

## Files

| File | Contents |
| --- | --- |
| `index.html` | Page structure, HUD, touch controls and menus |
| `style.css` | Interface styles and responsive layout |
| `manifest.webmanifest`, `sw.js`, `icons/` | Installing the game and playing it offline |
| `game.js` | The game. The numbered contents list at the top maps the sections |
| `vendor/three.min.js` | Three.js r170, bundled as a plain script (MIT) |
| `fonts/` | Anton and Barlow Condensed (SIL OFL), Special Elite (Apache 2.0) |

## Notes

- Codes, fuse locations, battery locations and random events change in every new game.
- Progress is saved in the browser at each checkpoint. Continue picks up from there.
- There are two endings. The eight optional papers decide which one you get.
- Add `#debug` to the address to expose the game state as `window.LW` for testing.
