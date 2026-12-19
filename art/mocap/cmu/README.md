# CMU motion capture

The data used in this project was obtained from mocap.cs.cmu.edu.
The database was created with funding from NSF EIA-0196217.

(Its READMEFIRST.txt: "This data is free for use in research and commercial projects worldwide".)

The BVH conversion is the one published at github.com/una-dinosauria/cmu-mocap (120 fps, CMU
units of 1/0.45 inch; `art/lib/mocapkit.py` reads it in metres).

| File | CMU subject / trial | Used for |
| --- | --- | --- |
| `09_05.bvh` | subject 9, trial 5: run | `A_SoulEater_Run` (art/build_soul_eater.py): one stride cut between a left and a right strike, mirrored into a whole cycle, the travel taken off, scaled to the eater's legs; the base of its weight and timing, then pushed (the torso pitched, the arms trailing wide, the head locked level, a hitch on the right foot). Also `A_SoulEater_Swipe`'s legs. |

The all-fours trials (subjects 28-32 "dog", "bear") were looked at for the gallop: they hold no
fast locomotion on hands and feet (the subject stays near one spot), so `A_SoulEater_Gallop` is
keyed by hand on a quadruped's rotary gallop footfall order.
