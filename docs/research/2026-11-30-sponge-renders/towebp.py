"""Scales frames/sheet.png to the cursor's sheet and saves it as WebP, with Blender's own image library, so nothing else is needed.

    blender.exe -b -P towebp.py -- frames/sheet.png ../../../instances/divided-world/cards/whoops/sponge-sheet.webp 640 480

640 by 480 is 5 by 5 frames of 128 by 96: twice the cursor's 64 by 48, so it stays sharp at a density of 2.
"""
import bpy, sys

src, dst, w, h = sys.argv[sys.argv.index("--") + 1:]
im = bpy.data.images.load(src)
im.scale(int(w), int(h))
s = bpy.context.scene
s.render.image_settings.file_format = 'WEBP'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.quality = 92
s.view_settings.view_transform = 'Standard'
im.save_render(dst, scene=s)
