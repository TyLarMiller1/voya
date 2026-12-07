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
