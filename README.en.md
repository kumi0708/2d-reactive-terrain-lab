# Fumiato — before the ground forgets

[日本語](README.md) | English

[![The word Fumiato pressed into snow, with a traveler and a fox](docs/images/hero.jpg)](https://kumi0708.github.io/2d-reactive-terrain-lab/?lang=en)

Snow fills in, sand slumps, stone dries. Seven grounds forget in seven ways. Read the fading tracks and catch up with a fox, in a browser game and lab. *Fumiato* (踏み跡) means "the marks left by feet".

There are no 3D models, no three.js and no image assets. Even the title above is not a drawing. It is snow that has really been pressed down and then lit.

### ▶ [Play in your browser](https://kumi0708.github.io/2d-reactive-terrain-lab/?lang=en)　·　[Open the lab](https://kumi0708.github.io/2d-reactive-terrain-lab/?lab&lang=en)

- [Seven grounds](#seven-grounds)
- [How to play](#how-to-play)
- [How it works](#how-it-works)
- [Run it locally](#run-it-locally)

## Seven grounds

Each clip shows a walk, then speeds up time. Click a picture to start on that ground.

| Snow — filled by falling snow | Leaves — scattered for good |
|---|---|
| [![Snow](docs/images/walk-snow.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=snow&lang=en) | [![Leaves](docs/images/walk-leaves.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=leaves&lang=en) |

| Moss — slowly rises again | Mud — water seeps into prints |
|---|---|
| [![Moss](docs/images/walk-moss.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=moss&lang=en) | [![Mud](docs/images/walk-mud.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=mud&lang=en) |

| Shallows — forget at once | Stone — remembers only wet feet |
|---|---|
| [![Shallows](docs/images/walk-shallow.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=shallow&lang=en) | [![Stone](docs/images/walk-stone.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=stone&lang=en) |

| Sand — slumps, then wind and waves erase it | |
|---|---|
| [![Sand](docs/images/walk-sand.webp)](https://kumi0708.github.io/2d-reactive-terrain-lab/?ground=sand&lang=en) | Stone takes prints because your boots get wet in the shallows just before it. Boots that crossed mud leave muddy prints for a while. |

### Fresh, 10 s, 30 s and 60 s

| | |
|---|---|
| Snow | ![Snow filling in](docs/images/time-snow.jpg) |
| Leaves | ![Leaves stay scattered](docs/images/time-leaves.jpg) |
| Moss | ![Moss rising](docs/images/time-moss.jpg) |
| Mud | ![Water collecting in mud prints](docs/images/time-mud.jpg) |
| Shallows | ![Prints in the shallows vanish](docs/images/time-shallow.jpg) |
| Stone | ![Wet prints drying](docs/images/time-stone.jpg) |
| Sand | ![Sand slumping and smoothing out](docs/images/time-sand.jpg) |

## How to play

Follow the fox from a snowy dawn to the sea at sunset. Be slow and the trail disappears. If you lose it, the fox yelps and shows you the direction. Some tracks look similar but belong to a hare.

| The chase | Evening on the stone path |
|---|---|
| ![The traveler running through autumn leaves](docs/images/play-leaves.jpg) | ![A stone path with a torii gate and lanterns](docs/images/play-stone.jpg) |

| Action | Desktop | Phone |
|---|---|---|
| Walk | Arrows / WASD, or press and hold where you want to go | Press and hold where you want to go |
| Walk slowly | Shift | Press close to the traveler |

The strip at the bottom maps the tracks you can still read. Once the ground forgets a print, it leaves the strip too. When you catch up at the sea, the surviving prints become a single map.

![The final map. The prints in snow, moss and the shallows are already gone](docs/images/end.jpg)

### Lab

![The lab, with tools on the right and a cross-section at the lower left](docs/images/lab-en.jpg)

Leave prints anywhere with a boot, a fox paw, a wheel, a ball or a finger. Change the weight and the forgetting speed (0–12×), and switch to the intermediate images. The cross-section reads real heights back from the GPU at the cursor. Keys 1–7 change the view and the wheel zooms.

## How it works

### One frame

```mermaid
flowchart LR
  A[A foot lands] --> B[Stamp<br>dent and rim]
  B --> C[(Track field<br>7680×1920)]
  C --> D[Advance time<br>slump, fill, dry]
  D --> C
  C --> E[Compose<br>height and colour]
  T[7 material tiles] --> E
  L[Loose leaves] --> E
  E --> F[Light the ground]
  S[Sprite shadows and reflections] --> F
  F --> G[Grass, trees and people<br>from back to front]
  G --> H[Bloom and grading]
```

![Height, colour, shadows, reflections, lit ground and the final image](docs/images/pipeline.jpg)

Top row: composed height, colour, sprite shadows. Bottom row: reflections, lit ground, final image.

### One large image remembers every print

![The whole world: snow, leaves, moss, mud, shallows, stone, sand and sea. White marks are the surviving prints of the traveler, orange those of the fox](docs/images/map.jpg)

The world is 76.8 × 19.2 m. At one centimetre per pixel, a single image (RGBA, 16-bit float each) holds all of it.

| Channel | What it remembers | Used for |
|---|---|---|
| R | Depth pressed down or height pushed up, in metres | Shape, shadows, whether water collects |
| G | How packed the ground is | Resistance to sinking, flattened grass, gloss |
| B | Wetness | Seepage in mud, prints on stone |
| A | Mud carried by boots | Colour |

Updating an image normally needs a second one of the same size. Here only the changing region is computed in a small work image and copied back, which saves memory. → [`src/field.js`](src/field.js)

### Stamps — feet are formulas

![Prints of a boot, fox, hare, wheel, ball and finger](docs/images/stamps.jpg)

Feet and wheels are not pictures. Each is a formula that returns the distance to its outline, and that one distance decides three things.

1. **Inside**, the ground sinks to the depth of its material. The tread leaves shallower parts.
2. **Just outside**, displaced material rises. When you run, the side you kick from gets higher.
3. **The outline** crumbles because noise shifts the distance.

The tyre pattern depends on the distance rolled, so it stays continuous through a curve.

### Seven ways to forget, in one formula

![Cross-sections, fresh on the left and later on the right, for snow, mud and sand](docs/images/section-en.jpg)

Fresh on the left, later on the right (about 22 s for snow and sand, 3 s for mud).

| Ground | Depth | What happens | Readable for about |
|---|---|---|---|
| Snow | 11.5 cm | Only low places fill, 1.8 mm per second | 64 s |
| Leaves | 4.6 cm | Leaves fly off and the soil stays bare | forever |
| Moss | 5.0 cm | Recovers in proportion to the remaining depth | 32 s |
| Mud | 8.2 cm | Water rises if the bottom is below the water table | forever |
| Shallows | 4.0 cm | The current levels it | 4 s |
| Stone | 0 cm | Takes only water, which dries | 26 s |
| Sand | 6.6 cm | Steep sides slump, wind and waves flatten the rest | 48 s |

- **Slumping**: when the step to a neighbouring pixel exceeds the slope the material can hold, an amount proportional to the excess moves downhill. One pixel gives exactly what the other receives, so slumping neither creates nor destroys sand. That slope is the only reason snow stands and sand relaxes.
- **Drying**: stone keeps its shape, so only the amount of water is stored. Darkness is not proportional to it. A print stays dark for a while and fades quickly near the end.
- **Seepage**: the map stores a water table. Water depth is the water table minus the ground height. Puddles, water in footprints and the sea all use this one subtraction.
- **Forgetting off screen**: the world is split into 12 parts. They advance in turn, each by all the time it has accumulated. The frames in between compute only the slumping in view.
- **Keeping tiny changes**: 16-bit floats round very small steps away. Adding noise as wide as the rounding step keeps the average correct.

The numbers for all seven grounds sit in one table in [`src/world.js`](src/world.js). Walking speed comes from the same table, so packed snow is faster to walk on.

### Materials — baked on the GPU at startup

![Colour and height of the seven grounds](docs/images/tiles.jpg)

Colour on top, height below. Each tile covers 2.4 m and repeats without a seam. No photographs are used.

| Ground | How it is made |
|---|---|
| Snow, mud | Layers of noise at different scales |
| Leaves | Nine layers of maple, ginkgo and beech, keeping the highest leaf. Leaf shapes are formulas of angle and length |
| Moss | Three layers of star-shaped tips on large and small cushions |
| Shallows | Voronoi cells at four sizes, rounded into pebbles |
| Stone | Distance to the Voronoi borders becomes the joint width |
| Sand | Warped waves, steeper on the lee side |

Where two grounds meet, they are not cross-faded. The higher one wins, so leaves poke out of the snow and sand settles into the joints of the stone. → [`src/tiles.js`](src/tiles.js)

### Depth while staying 2D

![One scene split into height, normals, colour, light, water and the final image](docs/images/split.jpg)

From left: height, normals, colour, light and shadow, water, final. These are the same images as the lab's views.

- **Hidden far sides**: each pixel searches from high to low in 16 steps and draws the first ground it meets.
- **Shadows**: from that point, 10 steps through the height image toward the sun. Anything higher on the way casts a shadow.
- **Dark hollows**: the lower a point is than a blurred copy of the heights, the darker it gets.
- **Snow**: hollows get extra blue light, and a grain sparkles only when its own direction lines up with the sun.
- **Water**: red light fades first with depth. Waves travel using just two values, height and speed, and spread from where a foot goes in.

### Trees and people are lit afterwards

![Colour and normals of trees, rocks, a lantern and a torii](docs/images/art.jpg)

A tree takes thousands of brush strokes. Each stroke goes to two canvases, one for colour and one for surface direction, so the correct side brightens wherever the sun is. Below, only the sun moves.

![The sun at the left, back, right and front](docs/images/light.jpg)

Rocks are the exception. Their height is computed pixel by pixel, and snow or moss settles on faces that point up. → [`src/art.js`](src/art.js)

![The traveler and the fox from eight directions](docs/images/actors.jpg)

The traveler and the fox are redrawn every frame. Their joints move in ground coordinates, and circles and lines are painted from back to front, so they can turn to any direction. A planted foot stays fixed to the ground while the body moves on, so feet and footprints always match. → [`src/actors.js`](src/actors.js)

### Seeing the memory

| Height | Light and shadow | Memory |
|---|---|---|
| ![Height](docs/images/view-1.jpg) | ![Light and shadow](docs/images/view-4.jpg) | ![Memory](docs/images/view-6.jpg) |

In the memory view, the clearer a print still is, the brighter it looks.

## How it differs from GroundsJS

The idea of ground that changes underfoot was inspired by [maxliebscher/GroundsJS](https://github.com/maxliebscher/GroundsJS), a library for three.js under the Apache License 2.0. This project uses none of its code or images and was written from scratch for 2D.

| | GroundsJS | Fumiato |
|---|---|---|
| Purpose | Ground components for 3D scenes | A game and lab for playing and looking inside |
| Drawing | 3D meshes in three.js | 2D, drawn on one screen with WebGL2 |
| Grounds | 58 | 7 |
| Focus | Variety, and height data for walking | Different ways of forgetting |

If you need proper 3D ground, use GroundsJS.

## Run it locally

There is no build step and there are no dependencies.

```bash
git clone https://github.com/kumi0708/2d-reactive-terrain-lab
```

```bash
cd 2d-reactive-terrain-lab && python3 -m http.server 8123
```

Open http://localhost:8123. You need a browser with WebGL2 that can render to float textures. Phones use smaller images, and slow devices drop the resolution automatically.

Tests run on Node.js 22 or later. They check that the same seed gives the same world, that trees and rocks never block the trail, and that forgetting times and the wave formula agree between the CPU and GPU.

```bash
npm test
```

```
src/world.js    ground numbers, map, trail, record of steps
src/field.js    the track field (stamps and advancing time)
src/tiles.js    seven materials
src/shaders.js  composing, light, water, grass, finishing
src/render.js   the order of one frame
src/art.js      trees, rocks, lantern, torii
src/actors.js   the traveler and the fox
src/life.js     leaves, snow, rain, splashes
src/audio.js    footsteps and wind (no recordings)
src/main.js     game flow and controls
tools/          makes the images in this README
```

Depths and times were tuned for looks and play. They are not measurements.

## Licence

[MIT License](LICENSE)
