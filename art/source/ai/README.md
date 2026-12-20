# Generated source art: the soul eater's body

The owner asked for the soul eater (SK_SoulEater, `art/build_soul_eater.py`) to be redesigned
with an AI model generator: the old eater was the suited figure stretched, and read as a tall man
in a coat. This folder is the raw generated material and how it was made. The game never loads
anything here: `art/build_soul_eater.py` reads it, and the shipped GLB/FBX come from that script
as usual (`art/export/sources.json` hashes the scan, its fit JSON and the concept as sources of
the export).

Only open models whose licences allow commercial use were used, run offline on CPU. No hosted
API, no keys.

| Step | Model | Revision | Licence |
| --- | --- | --- | --- |
| Text to image (concepts) | `sd2-community/stable-diffusion-2-1-base` (a mirror of Stable Diffusion 2.1-base) | `4e63672c03103b6c636b8fb4119ba982469b2955` | CreativeML Open RAIL++-M (commercial use allowed, use restrictions apply) |
| Foreground matte | `ZhengPeng7/BiRefNet` | `ee8863f3d5a45cee9a24359528309b5b8b8ced06` | MIT |
| Image to 3D | `stabilityai/TripoSR` (weights) | `5b521936b01fbe1890f6f9baed0254ab6351c04a` | MIT |
| Image to 3D code | github.com/VAST-AI-Research/TripoSR | commit `107cefdc244c39106fa830359024f6a2f1c78871` | MIT |
| TripoSR's image encoder config | `facebook/dino-vitb16` | `f205d5d8e640a89a2b8ef0369670dfc37cc07fc2` | Apache-2.0 |

Libraries: diffusers 0.31.0, transformers 4.46.3, torch 2.6.0 (CPU), scikit-image's
marching cubes standing in for `torchmcubes` (TripoSR's `rembg` import stubbed: the matte comes
from BiRefNet).

## Files

- `concepts/a_11.png`, `a_23.png`, `b_11.png`, `c_11.png`: the four concepts (512 x 512).
- `soul_eater_concept.png`: `a_11` with BiRefNet's alpha. It is the picture TripoSR was given,
  and the picture the build projects onto the body for its colour.
- `soul_eater_body.ply`: TripoSR's raw mesh of it (marching cubes resolution 192, threshold 14;
  11,636 triangles, vertex colours; the build drops the colours). Not edited by hand.
- `soul_eater_body.json`: how the build fits the scan: the axes and scale into Blender's frame,
  the floor cut, the scan's joints (landmarks picked by hand on the raw mesh, in its own units),
  the skinning falloff and smoothing, and `radial` (how much each limb is thinned across its
  bone when posed onto the eater's skeleton).
- `tools/`: the scripts as run (`concept_gen.py` with `concept_jobs.json`, `matte.py`,
  `scan_from_image.py`). They need a Python with torch, diffusers, transformers, timm, kornia,
  torchvision, scikit-image, scipy and trimesh, and a checkout of the TripoSR code; they are not
  part of any build.

## Prompts and seeds

All four: 512 x 512, 20 steps, DPM-Solver++ multistep, guidance 7.5, CPU generator seeded with
the seed below. Negative prompt for all: `clothes, coat, horns, blood, gore, two figures,
cropped, cut off, text, watermark, cartoon, anime, scenery, floor shadow, tail, wings`.

| Concept | Seed | Prompt |
| --- | --- | --- |
| a_11 (chosen) | 11 | plain grey background, full body front view of a tall emaciated eyeless humanoid creature standing in A-pose, gaunt wet grey skin over ribs, impossibly long thin arms past the knees, long bony fingers, smooth elongated hairless head with a vertical seam, horror creature, 3d render |
| a_23 | 23 | the same |
| b_11 | 11 | plain white background, full body 3d sculpture of a starved flayed humanoid creature standing upright, front view, arms slightly away from body, skeletal, too long limbs, sunken chest, knotted joints, grey bruised skin, faceless swollen head with a crack down the middle, long neck |
| c_11 | 11 | plain grey background, creature design, full body, front view, gaunt eyeless humanoid predator standing in A pose, inhumanly tall and thin, ribcage showing, spindly arms to the knees, elongated clawed fingers, slick grey skin, smooth faceless head, horror concept art |

Why a_11: pale ribbed grey skin that still reads in the game's dark; arms past the knees; an
A-pose with the limbs clear of the body, which TripoSR turned into one connected mesh with
thin arms intact. a_23 is near black sinew (lost in the dark, and its scan came out hunched);
b_11 is a see-through skeleton cut off at the shins; c_11 is a smooth mannequin with its feet
cut off.

## How the build uses it (art/build_soul_eater.py, art/lib/meshfit.py)

1. Import the scan, turn it into Blender's frame (Z up, facing -Y), keep the largest island,
   cut the floor.
2. Skin the scan to a skeleton built from the landmark joints; pose it onto the eater's rest
   bones (linear blend per bone, thinned by `radial`). The rig is unchanged: same bones, same
   rest pose, same takes.
3. Cut the scan's head and hands off (the head is sculpted by the build script, with its seam,
   peel and maw; the long-fingered hands stay), cap the holes, mirror to symmetry, decimate to what the triangle
   budget leaves (~1,800 triangles), unwrap.
4. Bake colour: each texel of the body ray-casts back to the scan before decimation and takes the
   concept picture's colour at that point (front projection, the back and sides darkened), graded
   and lifted for the night, into T_SoulEater_D (512 source `art/textures/hires/`, 256 shipped).
   The body's baked inner light (`_ps1baked`) is lit from the seam.

To regenerate from scratch: run `tools/concept_gen.py tools/concept_jobs.json <out>`, matte the
chosen picture with `tools/matte.py`, run `tools/scan_from_image.py <TripoSR checkout>
<rgba.png> <prefix> 192 14`, copy the outputs here and re-pick the joints in
`soul_eater_body.json`. CPU times on a busy 16-core box: ~2-8 min per concept, ~30 min per scan.
