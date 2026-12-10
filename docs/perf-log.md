# Performance log

One block per review round, measured with `?bench` (src/core/Bench.ts): open the build with
`?bench` (the deployed site, or `npm run build && npm run preview`) on the machine to measure,
wait for "bench: done" (about 15 s per scene) and paste the table it shows (also in the console).
Each scene: loaded, faded in, 1.5 s settle, then Leah's view turns a full circle from her spawn
over 8 s of game time. `avg fps` over those frames, `1% low` the fps at the 99th-percentile frame
time, `worst ms` the longest frame, `hitches` frames over 50 ms, `calls` / `tris` the most the
scene pass drew. The bar (CLAUDE.md): 60 fps average and a 1 % low above ~45 on a mid-range laptop
(integrated GPU), no hitches after the fade-in.

Software rendering (SwiftShader) is no measure of the bar: its rows only show that the pass runs
and give the relative weight of the scenes. A real-GPU row is owed every round.

## Round 10 / Phase 4 start (engine pass)

**Software baseline**: headless Chromium 158, SwiftShader (Vulkan 1.3, Subzero), 4 shared cores, no GPU.
Game time steps are clamped at 50 ms, so at these rates a sweep takes ~10 s of real time.

| scene | frames | avg fps | 1% low | worst ms | hitches | calls | tris |
| --- | --- | --- | --- | --- | --- | --- | --- |
| test_room | 162 | 16.4 | 10.6 | 96.7 | 139 | 47 | 23.9k |
| p1 | 164 | 18 | 12 | 89.1 | 113 | 24 | 16.6k |
| p2 | 162 | 15.3 | 10.2 | 99 | 154 | 28 | 21.9k |
| 1_1 | 163 | 15.5 | 9.1 | 131 | 135 | 20 | 14.5k |
| 1_1b | 164 | 14.4 | 4.5 | 347.2 | 132 | 76 | 33.5k |
| 1_2 | 162 | 15.3 | 6.5 | 250.8 | 129 | 24 | 27.0k |
| 1_4 | 162 | 15.6 | 10.2 | 97.9 | 149 | 30 | 31.9k |

CPU side (round 10 review, CDP profiler, 180 walking frames): game code plus three.js take
1.4-2.5 ms a frame in every scene; the rest is the software rasteriser.

**Real GPU**: not measured yet (no GPU in the build container). Owner: run `?bench` on a
mid-range laptop (Intel Iris Xe / AMD Radeon 680M class) in Chrome, Firefox and Edge and add the
three tables here.

## Phase 8, after the optimization pass (owner's laptop, first real GPU)

**Real GPU**: Intel UHD Graphics 620 (ANGLE, Direct3D11), Windows 10, Chrome 158, live site at 252e618. The render scale sat at its floor (479x359) in every scene: the GPU, not the CPU or the triangle count, is the limit.

| scene | frames | avg fps | 1% low | worst ms | hitches | calls | tris | shadow calls | shadow tris | res |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| test_room | 296 | 33.7 | 8.1 | 481.7 | 9 | 47 | 24.3k | 18 | 20.0k | 479x359 |
| p1 | 335 | 39 | 20.4 | 620.8 | 3 | 28 | 21.0k | 46 | 94.8k | 479x359 |
| p2 | 341 | 42.2 | 16 | 124.4 | 4 | 29 | 22.0k | 10 | 11.4k | 479x359 |
| 1_1 | 315 | 39.3 | 30.1 | 86.6 | 2 | 22 | 15.7k | 15 | 25.0k | 479x359 |
| 1_1b | 332 | 41.4 | 26 | 56.8 | 1 | 24 | 33.6k | 9 | 39.7k | 479x359 |
| 1_2 | 318 | 39.6 | 22.9 | 58.4 | 2 | 25 | 27.0k | 12 | 26.8k | 479x359 |
| 1_3 | 269 | 33.6 | 21.1 | 57.8 | 2 | 31 | 18.2k | 33 | 38.8k | 479x359 |
| 1_3 (stoop) | 201 | 15.5 | 2.9 | 431.3 | 83 | 49 | 29.8k | 27 | 47.2k | 479x359 |
| 1_4 | 295 | 36.7 | 18.3 | 67.8 | 3 | 33 | 33.4k | 47 | 108.7k | 479x359 |
| 1_5 | 329 | 40 | 15 | 195.3 | 4 | 28 | 16.4k | 10 | 15.7k | 479x359 |
| 1_6 | 340 | 42.4 | 35.1 | 59.6 | 1 | 28 | 16.4k | 10 | 15.7k | 479x359 |
| 1_7 | 329 | 41 | 22.1 | 63.1 | 3 | 24 | 16.5k | 8 | 13.1k | 479x359 |
| 1_8 | 231 | 28.7 | 19.2 | 77.8 | 3 | 17 | 15.3k | 21 | 29.1k | 479x359 |
| 2_1 | 286 | 35.5 | 25.6 | 71.7 | 1 | 16 | 23.6k | 38 | 93.9k | 479x359 |
| 2_2 | 345 | 43 | 24.8 | 57.7 | 1 | 28 | 21.3k | 9 | 33.0k | 479x359 |
| 2_3 | 294 | 36.5 | 20.4 | 69.3 | 2 | 20 | 26.2k | 12 | 26.7k | 479x359 |
| 2_4 | 276 | 33.8 | 16.5 | 104.2 | 11 | 26 | 16.1k | 9 | 15.5k | 479x359 |
| 2_5 | 238 | 29.6 | 18.8 | 85.1 | 3 | 25 | 18.6k | 8 | 13.1k | 479x359 |
| 2_5b | 277 | 34.5 | 21.4 | 72 | 1 | 23 | 27.0k | 13 | 27.0k | 479x359 |
| 2_6 | 207 | 25.6 | 17.8 | 90.7 | 9 | 51 | 31.7k | 21 | 15.8k | 479x359 |
| 2_7 | 216 | 14.9 | 19.2 | 6575.5 | 4 | 41 | 21.9k | 49 | 59.2k | 479x359 |

Reading: 15-43 fps against the 60 fps bar, with only 16-51 calls and 15-34k triangles drawn, at the lowest render scale: fill-rate / per-pixel cost bound (MSAA x4 on a half-float target, per-pixel lighting, shadow filtering, the post pass). Triangle and draw-call budgets are not the limit on this GPU and are not raised. Outliers: 1.3 at the stoop (door mirror pass, 83 hitches), 2.7's 6.6 s frame, P.1's and the test room's ~0.5 s frames.
