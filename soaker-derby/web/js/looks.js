// How each booth looks. The pictures are in web/photo; this says where things are in them.

/** The dark slots in the track that the racers' posts ride in, front to back, in rows of the photograph (0 to 756). */
const SLOTS = [347.9, 328.3, 311.2, 295, 280.8, 266.7];

/**
 * bulb: colour of the sign's lights. strings: the lamps on strings are where the first photograph had them.
 * target: whose bullseye. glow: moving light from below. storm: lightning. float: how fast spray falls (default: like the water).
 * air: [how many, rain | ember | bubble | dust, colour, drift x, drift y, size].
 */
export const LOOK = {
  derby: { slots: SLOTS, strings: true },
  fair: { slots: SLOTS, air: [14, 'dust', '#ffe9b8', 0.05, -0.06, 0.03] },
  pond: { slots: SLOTS, air: [14, 'dust', '#ffffff', 0.12, 0.05, 0.035] },
  pier: { slots: SLOTS, target: 'pier', storm: true, air: [110, 'rain', '#d9ecff', -0.5, -9, 0.028] },
  haunt: { slots: SLOTS, target: 'haunt', bulb: '#b8ffb0', air: [18, 'ember', '#a6ff6a', 0.12, 0.1, 0.05] },
  orbit: { slots: SLOTS, target: 'orbit', bulb: '#dfeeff', air: [18, 'dust', '#cfe8ff', 0.06, 0.03, 0.025] },
  volcano: { slots: SLOTS, target: 'volcano', bulb: '#ffb27a', glow: '#ff5a14', air: [60, 'ember', '#ff9a3a', 0.3, 0.9, 0.06] },
  void: { slots: SLOTS, target: 'void', bulb: '#e0c8ff', air: [30, 'ember', '#e0a8ff', 0.4, 0.05, 0.035] },
  reef: { slots: SLOTS, float: -1.4, air: [46, 'bubble', '#ffffff', 0.05, 0.6, 0.075] },
  mirror: { slots: SLOTS, bulb: '#ffd0ee', air: [18, 'ember', '#ffd27a', 0.1, -0.12, 0.035] },
  cans: { slots: SLOTS, air: [16, 'dust', '#fff2c4', 0.08, 0.03, 0.03] },
  cake: { slots: SLOTS, target: 'cake', bulb: '#ffd6ec', air: [26, 'ember', '#ffc4e4', 0.12, -0.14, 0.035] },
  gopher: { slots: SLOTS, air: [30, 'dust', '#e8c08a', 0.5, 0.03, 0.035] },
  bear: { slots: SLOTS, bulb: '#ffe2a8', air: [16, 'ember', '#d8ff7a', 0.14, 0.06, 0.045] },
  mill: { slots: SLOTS, air: [16, 'dust', '#ffffff', 0.2, -0.05, 0.035] },
  ice: { slots: SLOTS, target: 'ice', bulb: '#dff2ff', air: [70, 'dust', '#ffffff', 0.25, -0.45, 0.04] },
  jungle: { slots: SLOTS, bulb: '#e4ffb8', air: [18, 'ember', '#d2ff8a', 0.12, 0.08, 0.035] },
  pirate: { slots: SLOTS, target: 'pier', bulb: '#ffd9a0', air: [16, 'dust', '#ffe0b8', 0.3, 0.05, 0.03] },
  train: { slots: SLOTS, target: 'pier', bulb: '#ffe0a0', air: [22, 'ember', '#ffb45a', 0.3, 0.35, 0.03] },
  fiesta: { slots: SLOTS, air: [12, 'dust', '#fff4d8', 0.1, 0.05, 0.03] },
  pharaoh: { slots: SLOTS, target: 'grand', bulb: '#ffdc9a', air: [34, 'dust', '#ffdf9a', 0.35, -0.04, 0.025] },
  clock: { slots: SLOTS, target: 'clock', bulb: '#ffd08a', air: [20, 'ember', '#ffb860', 0.15, 0.25, 0.03] },
  neon: { slots: SLOTS, target: 'neon', bulb: '#c8f4ff', air: [18, 'ember', '#ff7ae0', 0.1, 0.12, 0.03] },
  ufo: { slots: SLOTS, target: 'ufo', bulb: '#d6ffb8', air: [22, 'ember', '#b8ff7a', 0.14, 0.12, 0.04] },
  grand: { slots: SLOTS, target: 'grand', air: [44, 'ember', '#ffd860', 0.08, -0.35, 0.045] },
};

/**
 * The racers, all drawn on 640 x 416 and riding a post. gait: run, waddle, swim, hover. num: where the number goes [x, y, size].
 * hat: the jockey's crown [x, y, tilt, scale]. coats: a real horse, so everyone gets their own colour of horse.
 * silk, cloth: how bright the jacket and the saddle cloth are in the picture. fore, hind, tail, head, post: where it bends.
 */
const HORSE = { gait: 'run', legs: true, num: [292, 205, 47], hat: [400, 62, -0.12] };
export const RACER = {
  thoroughbred: { ...HORSE, coats: true },
  horse: { ...HORSE }, bones: { ...HORSE }, astro: { ...HORSE, hat: [397, 40, -0.1, 1.15] }, unicorn: { ...HORSE }, gold: { ...HORSE },
  candy: { ...HORSE }, iron: { ...HORSE }, brass: { ...HORSE }, cyber: { ...HORSE },
  // the animals: each bends at its own shoulders, hips, tail and neck. gap: where the back legs end and the front legs begin; knee: from hip height to where a leg swings whole
  duck: { ...HORSE, gait: 'waddle', num: [316, 190, 34], hat: [326, 42, -0.1, 0.76], post: [312, 297], knee: [292, 322], gap: [256, 282, 344, 358], fore: [370, 298], hind: [222, 300], tail: [172, 185], wag: 0.6, rear: [215, 270], head: [395, 130] },
  tiger: { ...HORSE, num: [390, 177, 43], hat: [416, 42, -0.1, 0.80], post: [348, 250], knee: [235, 300], gap: [282, 300, 398, 430], fore: [470, 230], hind: [205, 235], tail: [160, 205], wag: 0.7, rear: [252, 272], head: [470, 140] },
  zebra: { ...HORSE, num: [369, 161, 45], hat: [392, 42, -0.1, 0.73], post: [329, 245], knee: [230, 290], gap: [266, 280, 380, 420], fore: [450, 235], hind: [200, 230], tail: [168, 130], rear: [160, 190], head: [440, 140] },
  dragon: { ...HORSE, num: [360, 189, 44], hat: [409, 42, -0.1, 0.80], post: [328, 253], knee: [245, 300], gap: [255, 280, 375, 400], fore: [425, 225], hind: [235, 230], tail: [215, 205], wag: 0.45, rear: [252, 275], head: [450, 180] },
  bear: { ...HORSE, num: [312, 171, 46], hat: [332, 40, -0.1, 0.63], post: [314, 261], knee: [235, 300], gap: [235, 262, 354, 374], fore: [410, 215], hind: [165, 215], wag: 0, head: [440, 130] },
  cow: { ...HORSE, num: [287, 152, 36], hat: [354, 40, -0.1, 0.63], post: [322, 275], knee: [255, 310], gap: [222, 250, 380, 430], fore: [455, 235], hind: [150, 235], tail: [122, 135], wag: 0.6, rear: [250, 280], head: [450, 150] },
  camel: { ...HORSE, num: [262, 139, 42], hat: [329, 39, -0.1, 0.55], post: [305, 236], knee: [215, 280], gap: [215, 240, 345, 370], fore: [385, 215], hind: [175, 215], tail: [130, 170], wag: 0.7, rear: [200, 225], head: [420, 180] },
  pig: { ...HORSE, num: [355, 177, 44], hat: [403, 43, -0.1, 0.82], post: [322, 279], knee: [245, 290], gap: [170, 200, 400, 425], fore: [445, 245], hind: [120, 250], tail: [118, 140], rear: [150, 180], head: [480, 150] },
  hare: { ...HORSE, num: [353, 190, 37], hat: [356, 75, -0.1, 0.82], post: [332, 261], knee: [255, 305], gap: [215, 250, 395, 425], fore: [440, 245], hind: [215, 230], tail: [184, 195], wag: 0.6, rear: [225, 250], head: [470, 180] },
  moose: { ...HORSE, num: [308, 176, 44], hat: [296, 67, -0.1, 0.53], post: [314, 262], knee: [240, 300], gap: [225, 255, 365, 390], fore: [425, 240], hind: [170, 235], tail: [142, 180], rear: [225, 245], head: [440, 150] },
  ram: { ...HORSE, num: [353, 167, 34], hat: [386, 42, -0.1, 0.78], post: [312, 274], knee: [255, 290], gap: [200, 230, 380, 430], fore: [470, 255], hind: [170, 250], tail: [172, 130], wag: 0.6, rear: [150, 175], head: [440, 130] },
  shark: { ...HORSE, gait: 'swim', legs: false },
  seahorse: { ...HORSE, gait: 'swim', legs: false, num: [270, 194, 24], hat: [291, 103, -0.1, 0.61], post: [301, 278], head: [340, 140] }, saucer: { ...HORSE, gait: 'hover', legs: false },
};

/** Hats from the prize booth: width on the jockey's head, in the racer's own pixels. */
export const HAT = { party: { w: 88 }, top: { w: 92 }, prop: { w: 84 }, crown: { w: 80 } };

export const COATS = [null, ['#c21d14', 1.25], ['#8f9296', 1.1], ['#2b2523', 1.5], ['#c98a45', 1.1], ['#ddd6cc', 0.75], ['#6d3517', 1.1], ['#4a2c1e', 1.35]]; // null keeps the bay of the photograph
