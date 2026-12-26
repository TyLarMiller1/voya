# the third pass: two soakers whose barrels faced the player
import json
E = ' The gun aims away from the camera, up and into the distance, so we look at it from behind and above. No opening, no hole and no lens faces the camera. Keep the exact same two hands, grips, pose, camera, position and plain grey background. Photorealistic.'
P = dict(triple='Make the gun body bright yellow with chrome handles, and at its far top end fit three slim chrome pipes side by side, pointing up and away.', mortar='Make the gun a stubby dark green cast-iron cannon seen from behind: a thick smooth closed round breech with a brass knob and riveted bands, its short fat barrel pointing up and away from us, on the same bolted base plate.')
json.dump([dict(out=f'out/g_{k}{s}.png', ref=['in/gun.png'], size=[1008, 512], seed=s, prompt=v + E) for k, v in P.items() for s in (4, 5)], open('jobs3.json', 'w'))
