# Street pictures

The crossing in the app is put together from pictures made here with Blender (tested with 5.2) and Pillow. Everything is modelled in code: no bought or downloaded models, textures or AI images.

- `common.py`: camera, light, materials, small modelling helpers
- `walker.py`: the person and the walk
- `street.py`: road, sidewalks, signal
- `render.py`: renders one part to PNG
- `pack.py`: trims the PNGs into `src/assets/street/*.webp`

```
blender -b --python render.py -- road renders 96
blender -b --python render.py -- left renders 96
blender -b --python render.py -- right renders 96
blender -b --python render.py -- signal renders 96
blender -b --python render.py -- walker renders 64
python pack.py renders ../src/assets/street
```

`render.py` asks Cycles for an NVIDIA card (OptiX). On another machine change `compute_device_type` in `common.py`.

The app places the pieces with the numbers in `src/ui/picture.ts` (`UNIT`, `PIECES`, `WALK`). If the framing in `render.py` or the step length in `walker.py` changes, change them there too.
