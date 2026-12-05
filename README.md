# Emberfall: The Last Beacon

A small, browser-playable third-person action/adventure. Explore the Emberfall frontier, recover three relics, defeat at least three wardens, then light the eastern beacon and face its guardian. The low-poly world and WebGL renderer are self-contained; there are no package installs, external assets, or network dependencies.

## Run

The game has no build step, package install, or internet requirement. Serve the repository root over HTTP, then open the local address in a current desktop or mobile browser:

```powershell
python -m http.server 8000
```

Visit <http://localhost:8000>. Opening `index.html` directly as a `file://` URL is not supported because browsers restrict module loading from local files.

## Controls

| Action | Controls |
| --- | --- |
| Move | `W` `A` `S` `D` or arrow keys |
| Sprint | Hold `Shift` |
| Jump | `Space` |
| Light attack | Click or tap the world; `F` on keyboard |
| Heavy attack | `Q` on keyboard; right-click drag |
| Interact with beacon | `E` or `Enter` |
| Pause / resume | `Esc` or gamepad Menu |
| Gamepad | Left stick move, right stick camera, A attack, B jump, X interact, LB sprint |
| Touch | On-screen move stick, jump, attack, sprint, and interact buttons |

Click-drag the world with the mouse to orbit the camera. On touch devices, drag the world to look around; the virtual stick controls movement. The game pauses when its browser window loses focus.

## Progression

1. Find the three pale, floating relics (their markers appear on the minimap).
2. Defeat three of the roaming wardens. They drop vitality orbs.
3. Return to the eastern beacon and press `E` to attune it. This restores health and creates a checkpoint.
4. Defeat the Ashen Warden. If you fall, return at your most recent checkpoint; your recovered relics and defeated wardens remain.

The minimap is north-up: the player is centered, relics are diamonds, the beacon is a square, and wardens are red points. Stay within the visible frontier; the boundary prevents leaving the playable terrain.

## Checks

The repository includes structural checks that need no Node.js or Python dependencies:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\check_game.ps1
```

The game detects unavailable WebGL and shows a recovery message instead of leaving a blank canvas.
