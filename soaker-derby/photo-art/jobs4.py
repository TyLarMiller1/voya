# the fourth pass: fourteen more booths, their racers, and what stands on their walls
import json
from PIL import Image
Image.open('in/horse.png').convert('RGB').resize((768, 496), 1).save('in/horse_s.png')
A = "Realistic photograph of the same carnival water-gun race booth. Keep the exact same camera, geometry and layout: the awning at the top, the painted backdrop, the sloping race track with its straight horizontal slots and checkered finish line, the plain wall panel below the track, and the wooden counter in front. Change only the theme and materials. "
Z = " Photorealistic, detailed worn materials, cinematic light. No people, no animals, no hands, no gun, no targets, no sign, no letters."
SC = dict(
cans="Theme: a dairy farm country fair in golden morning light. Butter-yellow and white gingham canvas awning with string bulbs. The painted backdrop shows green pastures, a red barn and a windmill. The track is pale scrubbed pine between barn-red side boards. The wall panel is weathered red barn boards. The counter is thick old butcher-block wood. Outside is a sunny farm fair with hay bales, a red barn and a ferris wheel.",
cake="Theme: a giant birthday party made of sweets. Pink and white candy striped awning with coloured round bulbs and bunting. The painted backdrop shows a pastel candy land with lollipop trees. The track is mint green and cream enamelled wood between pink frosted side boards with sprinkles. The wall panel is a plain smooth pastel pink wall with white icing drips along its top edge. The counter is glazed biscuit-coloured wood with sugar crumbs. Outside is a pastel fairground in soft pink evening light with balloons and a carousel.",
gopher="Theme: a dusty wild west desert town. Sun-bleached tan and faded orange canvas awning with old lanterns. The painted backdrop shows red desert mesas and cactuses. The track is dry cracked brown planks between rough timber side boards. The wall panel is a plain bank of dry sandy orange desert earth with small stones. The counter is rough splintered saloon wood. Outside is a desert at high noon with red mesas, cactuses and a wooden western street.",
bear="Theme: a forest campsite at dusk. Dark green and cream canvas awning with warm camping lanterns. The painted backdrop shows tall pine trees and a mountain lake. The track is mossy forest-green planks between log side boards with bark. The wall panel is stacked round brown pine logs of a cabin wall. The counter is a split log bench with pine needles. Outside is a dark pine forest at dusk with a campfire glow, a tent and mist.",
mill="Theme: a Dutch miniature golf garden in spring. White and tulip-orange striped awning with string bulbs. The painted backdrop shows tulip fields under a blue sky. The track is bright green artificial turf boards with straight dark slots between white side boards. The wall panel is a plain trimmed green hedge wall. The counter is white painted wood with grass clippings. Outside is a sunny mini golf park with tulips, hedges and a canal.",
ice="Theme: a frozen ice carnival at night. Pale blue and white frosted awning with icicles and cold white bulbs. The painted backdrop shows snowy mountains under green northern lights. The track is frosted blue ice planks with straight dark slots between snowy white side boards. The wall panel is a plain wall of rough blue glacier ice. The counter is frosty pale wood dusted with snow. Outside is a snowy fairground at night with northern lights, snow-covered pine trees and glowing lamps.",
jungle="Theme: a lost jungle temple. Palm-leaf thatch and green cloth awning with vines and small lanterns. The painted backdrop shows a waterfall in a rainforest. The track is dark wet bamboo planks between mossy carved stone side boards. The wall panel is a plain wall of old mossy stone blocks. The counter is dark tropical wood with fallen leaves. Outside is a dense green rainforest with sun rays, huge leaves, vines and ruins.",
pirate="Theme: the deck of an old pirate ship at sunset. Patched black and red sailcloth awning with rope and ship lanterns. The painted backdrop shows a treasure island and a galleon. The track is tarred oak deck planks between dark side boards with gold trim. The wall panel is a plain old wooden ship hull made of dark oak planks with iron bolts. The counter is worn deck wood with a rope. Outside is a tropical sea at orange sunset with sails, masts and rigging.",
train="Theme: an old railway station at midnight. Dark green and brass striped awning with round station lamps. The painted backdrop shows a steam railway viaduct in moonlight. The track is dark oiled oak between riveted green iron side boards. The wall panel is a plain sooty dark red brick wall. The counter is a polished wooden ticket counter with brass edge. Outside is a foggy railway platform at night with iron columns, steam and yellow lamps.",
fiesta="Theme: a hot air balloon festival at sunrise. Rainbow striped silk awning with warm bulbs. The painted backdrop shows colourful hot air balloons over golden hills. The track is warm honey wood between sky-blue side boards. The wall panel is a plain painted sky at sunrise, soft blue fading to peach, with a few faint clouds. The counter is woven wicker with a leather edge. Outside is a wide green field at sunrise with many colourful hot air balloons in the sky.",
pharaoh="Theme: inside an ancient Egyptian tomb. Deep blue and gold striped linen awning with small oil lamps. The painted backdrop shows golden pyramids and palm trees on the Nile. The track is sandstone slabs with straight dark slots between golden side boards with turquoise inlay. The wall panel is a plain sandstone block wall. The counter is carved sandstone with sand on it. Outside is a torch-lit tomb with giant painted columns, golden statues and drifting sand.",
clock="Theme: inside a giant steampunk clock tower. Dark brown leather and copper awning with glowing filament bulbs. The painted backdrop shows a smoky victorian city with airships. The track is dark walnut and brass between copper side boards with rivets. The wall panel is a plain dark bronze riveted metal plate wall. The counter is worn walnut with brass corners. Outside are huge turning brass gears, pipes and steam in warm amber light.",
neon="Theme: a retro neon video arcade at night. Black awning with glowing cyan and hot pink neon tube stripes. The painted backdrop shows a neon sunset with palm trees and a grid. The track is glossy black with straight glowing cyan slots between dark side boards with pink neon edges. The wall panel is a plain glossy dark navy wall with faint grid lines. The counter is scratched black laminate reflecting neon light. Outside is a dark arcade hall with rows of glowing arcade cabinets and purple haze.",
ufo="Theme: a corn field at night visited by a flying saucer. Patched olive green and silver foil awning with eerie green bulbs. The painted backdrop shows a farmhouse under a starry sky. The track is grey weathered barn planks between rusty corrugated metal side boards. The wall panel is a plain row of tall dark corn stalks at night. The counter is old grey farm wood. Outside is a dark corn field at night with a full moon, stars, green mist and glowing crop circles.")
R = "Keep the exact same pose, size, position, side view facing right, plain grey background and the same black metal post and foot under the belly. Keep the same jockey crouching on its back with the bright blue jacket, blue helmet, white trousers and black boots, and a plain bright yellow saddle cloth. Photorealistic painted cast metal carnival figure."
RC = dict(
cow="Turn the horse into a galloping black and white spotted Holstein dairy cow with small horns, a pink nose and a cow tail.",
candy="Turn the horse into a galloping horse made of glossy red and white striped candy cane, with a pink cotton candy mane and tail.",
hare="Turn the horse into a giant leaping brown desert jackrabbit with very long upright ears, a rabbit head and a short white tail.",
moose="Turn the horse into a galloping dark brown moose with big wide antlers and a long moose nose.",
ram="Turn the horse into a galloping woolly white sheep with thick curly fleece, a black face, curled horns and black legs.",
bear="Turn the horse into a running white polar bear with thick white fur, a bear head with small round ears and heavy paws.",
tiger="Turn the horse into a leaping white tiger with black stripes, a tiger head and a long striped tail.",
shark="Remove the horse and all its legs completely. In its place the jockey rides a big steel-blue and white shark with a pointed snout, open toothy mouth, a tall back fin, side fins and a big tail fin. It has no legs.",
iron="Turn the horse into a galloping mechanical horse built from a black steam locomotive: riveted black iron plates, a round boiler chest, copper pipes, red wheels at the joints and a small chimney on its neck.",
zebra="Turn the horse into a galloping zebra with crisp black and white stripes and a short upright mane.",
camel="Turn the horse into a galloping light sand coloured camel with a long curved neck, a camel head and shaggy fur on its hump.",
brass="Turn the horse into a galloping clockwork horse made of dark bronze and copper gears, springs and plates with visible cogwheels.",
cyber="Turn the horse into a galloping futuristic glossy black robot horse with glowing cyan and magenta neon light lines along its body and legs.",
pig="Turn the horse into a galloping big pink pig with a round snout, floppy ears and a curly tail.")
T = dict(ice="a bullseye of pale blue and white rings covered in frost with a thin rim of ice", neon="a bullseye made of glowing cyan and hot pink neon rings on black glass", cake="a bullseye that is a big round swirled lollipop with pink and white rings", clock="a bullseye of copper and cream enamel rings with a riveted brass rim", ufo="a bullseye of glowing lime green and black rings with a dull silver rim")
B = ", centred, whole object in the frame, on a plain flat grey background, studio photograph, photorealistic, sharp"
PR = dict(
can="one old-fashioned galvanised steel milk can with a lid and two handles, slightly dented, exact front view",
cake="a wide low two-tier birthday cake with white and pink icing, piped cream and sprinkles, no candles, exact front view, very wide",
candle="one tall birthday candle with a pink and white spiral stripe, standing upright, unlit, short black wick, exact front view",
gopher="a cute brown gopher popping up, upper body only, two big front teeth, small paws raised, front view, carnival figure",
skunk="a cute black and white skunk, upper body only with its bushy striped tail raised behind it, paws up, front view, carnival figure",
burrow="a small round mound of loose dry sandy earth with a dark hole in the middle, front view",
bear0="a big brown bear head sleeping peacefully, eyes tightly closed, mouth closed, front view, carnival figure",
bear1="a big brown bear head wide awake and angry, eyes wide open, roaring with open mouth and teeth, front view, carnival figure",
ice="a thick rough block of clear pale blue ice, round, cracked, exact front view",
monkey="a cheeky brown monkey hanging with both arms straight up above its head holding a vine, whole body, front view, carnival figure",
ball="one black iron cannonball with a burning orange fuse glow, round, wet highlights",
wagon="one old wooden and iron railway mine wagon with four small iron wheels, dark green, exact side view",
hotair="one white hot air balloon with a small wicker basket hanging under it, plain white fabric with vertical seams, exact front view",
clock="a large ornate antique clock face, round brass rim, cream dial with black roman numerals, no hands, exact front view",
blades="the four white wooden lattice sails of a windmill in an X shape around a small round red hub, sails only, exact front view",
pan="one shallow golden Egyptian bowl hanging from three gold chains that meet at the top, front view",
pad="a big round glossy white glass arcade push button lit from inside with a thin chrome rim, exact front view",
ufo="a classic silver flying saucer with a glass dome on top and a ring of small green lights, seen from slightly below, front view",
cow="a surprised black and white cow floating, all four legs dangling straight down, side view facing right, carnival figure")
J = []
s = lambda k: dict(out=f'out/s_{k}.png', ref=['in/plate_s.png'], size=[1024, 576], seed=1, prompt=A + SC[k] + Z)
r = lambda k: dict(out=f'out/r_{k}.png', ref=['in/horse_s.png'], size=[768, 496], seed=1, prompt=RC[k] + ' ' + R)
for a, b in zip(SC, RC): J += [s(a), r(b)]
for k, v in PR.items(): J.insert(2 + list(PR).index(k) * 2, dict(out=f'out/p_{k}.png', size=[512, 512], seed=1, prompt=v + B))
for k, v in T.items(): J.append(dict(out=f'out/t_{k}.png', ref=['in/target.png'], size=[512, 512], seed=1, prompt=f"Turn this into {v}. Keep the same size, the same flat straight front view, perfectly round and centred, and the plain grey background. No numbers. Photorealistic."))
json.dump(J, open('jobs4.json', 'w')); print(len(J), [j['out'][4:-4] for j in J[:12]])
