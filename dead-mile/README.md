# Dead Mile

A first-person horror driving game for the browser. Drive a foggy forest road at night. When the car dies, take the flashlight, find the parts and fix it. The thing in the trees hunts by sound and light.

**Play:** open `dist/index.html` in a browser. Headphones recommended. Contains jump scares, loud sounds and flickering light.

| Key | Does |
| --- | --- |
| W A S D | Drive, walk |
| Mouse | Look |
| E | Use, hold to repair |
| F | Headlights, flashlight |
| Shift / C | Run / sneak |
| Space / P | Brake / pause |

Phones get on-screen controls.

## Changing it

`npm install`, then `npm run build` to rebuild `dist/index.html` and `npm test` to check the rules.

- `src/logic.js`: road, monster senses, chases, scare placement (difficulty lives here)
- `src/main.js`: game flow, controls, camera, story text
- `src/models.js`: car, monster, trees, places
- `src/audio.js`: all sounds, generated in code
