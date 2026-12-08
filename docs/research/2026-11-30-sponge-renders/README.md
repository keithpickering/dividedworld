Record, written 2026-11-30.

# The sponge, pre-rendered in 3D

A Blender 4.5 render of the Whoops! sponge, to replace the cursor's vector sponge (`SPONGE_SVG` in
`instances/divided-world/cards/whoops/cursor.ts`) with Super Nintendo style pre-rendered frames. The model and
materials come from a script the owner supplied. The changes: the pivot is the sponge's middle, the foam faces the
camera and the green pad the post, the green is brighter, the camera is orthographic and the background transparent.
The foam was rebuilt after review against a photo of a car-wash sponge the owner chose: a smooth, matte, warm
orange-yellow block, its pores ragged recessed holes of every size (Voronoi cells with random radii, their coordinates
warped by noise so no hole is a circle), with shallow pits and a fine grain between them, and every shadow a deeper
orange (the darker yellow it replaced read as green). The pores are coarser than real ones, because 1 mm is under a
pixel at the cursor's 60 px. The world is a neutral medium gray, so a frame reads on light and dark posts alike.

Run it (about 4 minutes on the CPU, 25 frames):

    "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b -P sponge.py -- --out frames --size 256 --samples 64

Options: `--grid 3|5` (3 is the 8 directions and the center), `--tilt` (degrees at the post's edge, 16), `--roll`
(12, the SVG's `rotate(-12)`), `--only x,y` (one frame, by cursor percent), `--save-blend file.blend`.

## What the frames are

The post is the canvas and the camera looks straight at it. The sponge points at the post's middle: the cursor at
(0%, 0%) gives a slight tilt down and right, (100%, 100%) up and left, (50%, 50%) straight ahead, where only the yellow
foam shows. Each axis tilts on its own, so the 5 x 5 grid is square like the post. Its outer ring is the 16 directions,
the ring inside it is 8 more, and the middle is straight ahead. `frames/sponge-x{X}-y{Y}.png` is named by the cursor's
percent, `frames/manifest.json` lists them, and `frames/sheet.png` lays them out as the post (row = y, column = x).
A frame is 256 x 192, transparent, the sponge centered on its middle. Pick the frame by rounding
`(x / width, y / height)` to the nearest quarter.

## The cursor's sheet

The cursor draws `instances/divided-world/cards/whoops/sponge-sheet.webp`: `frames/sheet.png` scaled to 640 x 480
(frames of 128 x 96, twice the cursor's 64 x 48) and saved as WebP at quality 92, about 130 KB, by `towebp.py`:

    "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b -P towebp.py -- frames/sheet.png ../../../instances/divided-world/cards/whoops/sponge-sheet.webp 640 480

The height is measured over the part of the post on screen, so a post taller than the window still reaches every row.
`background-compare.png` is the frames over a light and a dark post, the check the gray world was chosen by.
