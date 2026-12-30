# Meshy battle wreck assets

The 30 December 2026 Meshy GLBs are local assets supplied by the user. The
originals remain in the user's Downloads folder. Their exact filenames, SHA-256
hashes, source and output sizes, triangle counts and output names are recorded
in `public/assets/meshy-debris/optimization-20261230.json`. The separate older
`optimization.json` records the existing 29 December models. This record does
not assert any particular Meshy subscription or commercial-use rights.

The textured 30 December cloud retains its color, surface and normal maps. The
untextured generated version is kept in the project but is not used in the
battlefield. The static wreck uses the exact unmodified user-provided
`Meshy_AI_CruiserFieryEmbersRetexture_20261230_texture.glb` as
`cruiser-fiery-embers-original.glb` (92,971,352 bytes, 1,922,082 triangles;
SHA-256 `8a97f319e3c1f5124ec1f510f76e9a139dcf1bf767b53cb258ef8bed0b73f99b`).
It loads only on level two, and its scene material is adjusted for readability
without changing the original maps or geometry. A bounded animated particle
system is placed at sampled hull surfaces without using a scene-wide glow. The
wreck spans 4800 world units (2.5 times its previous size), and all 150 debris
pieces are distributed around its hull at varied distances. Fire and electrical effects use
twice as many particles or anchors as before, still pooled into bounded draws.
The previously optimized copy and its conversion record remain available locally.

Copies are simplified by the existing local clustering tool and retain the
available material maps, downsampled to 512 px for small debris. Fine geometry
and texture detail are consequently reduced for those optimized debris copies;
the large destroyed ship is now the full original.
Only copies in the project are modified. The field uses instancing, gradual
loading and a global cap of 24 visible pieces on desktop or 16 on mobile.

Fire particles use a locally implemented Three.js shader and bounded reusable
buffers, inspired by Bobby Roe's [Simple Particle Effects](https://github.com/bobbyroe/Simple-Particle-Effects)
and the accompanying [tutorial](https://www.youtube.com/watch?v=h1UQdbuF204).
The implementation does not copy the tutorial's code or image assets.

Electrical arcs on the wreck and damaged ships are an independent Three.js
implementation inspired by [Electric Arcs by andrewray](https://shaderfrog.com/editor/cmvu30n18000ipagtpdq0s4hl).
The shader page did not identify a reuse license for that shader; its code was
not copied. The effect uses one small shared shader and creates geometry only
for damaged ships. Wreck effects are disabled at long range.

## Earlier local measurements

The 15 new source GLBs total 1811.12 MiB and 46,570,698 triangles; their
optimized copies total 15.40 MiB and 197,183 triangles. With the two retained
older copies, the new asset set totals 22.07 MiB, versus 12.98 MiB for the four
previous optimized wreck assets. Source hashes were rechecked after conversion.

For a same-camera comparison in a local, headless SwiftShader preview, hiding
the new elements while retaining the two old types gave 230 draw calls and
954,293 submitted triangles; showing the new elements and destroyed ship gave
246 calls and 1,139,988 triangles. This is a controlled approximation, not a
complete reconstruction of the earlier four-model scene. Software-rendered
live samples were extremely slow (about 1.6 fps before and 0.6 fps after) and
contained only 11 and 4 frames, respectively, with different camera moments.
They cannot establish normal hardware-GPU performance or a reliable FPS change.
Both runs used loopback, excluded CR90, and blocked the NoAI nebula request.
