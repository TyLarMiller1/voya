// Names, prices and copy. Numbers here are design numbers: change them freely, then run `npm test`.

/** Water guns. power is per droplet against the brass pistol's 1; rate is droplets a second. */
export const GUNS = [
  { id: 'brass', name: 'Classic Pistol', cost: 0, rate: 36, speed: 17, spread: 0.02, power: 1, r: 0.05, drain: 0.1,
    blurb: 'The one bolted to every counter. Steady, honest, never wrong.', stats: [3, 3, 3] },
  { id: 'triple', name: 'Triple Nozzle', cost: 60, rate: 24, speed: 16, spread: 0.02, power: 0.56, r: 0.04, drain: 0.11, fan: 0.24,
    blurb: 'Three streams side by side. Hard to miss, slow to win.', stats: [2, 5, 3] },
  { id: 'pump', name: 'Pump Soaker', cost: 110, rate: 60, speed: 21, spread: 0.03, power: 2.5, r: 0.06, drain: 0, pump: 0.85, burst: 0.36,
    blurb: 'Hold to build pressure, let go to blast. Loves a target that stops.', stats: [4, 3, 4] },
  { id: 'frost', name: 'Frost Jet', cost: 170, rate: 36, speed: 17, spread: 0.02, power: 0.88, r: 0.05, drain: 0.11, chill: 0.05,
    blurb: 'Ice-cold water. Keep hitting and everything on your board slows down.', stats: [3, 4, 3] },
  { id: 'hose', name: 'Fire Hose', cost: 240, rate: 40, speed: 21, spread: 0.035, power: 1.12, r: 0.09, drain: 0.26, kick: 1,
    blurb: 'Enormous pressure. It climbs and wanders, so wrestle it back down.', stats: [5, 2, 1] },
  { id: 'mortar', name: 'Balloon Mortar', cost: 320, rate: 2.6, speed: 11, spread: 0.02, power: 11.5, r: 0.16, drain: 0.12, splash: 0.62, arc: 9,
    blurb: 'Lobs water balloons. Slow to land, but the splash hits everything nearby.', stats: [5, 4, 3] },
];
export const gun = (id) => GUNS.find((g) => g.id === id) || GUNS[0];

/** Prizes you hold in one slot and fire off when you like. */
export const POWERS = {
  turbo:  { name: 'Sugar Rush', blurb: 'Your racer bolts ahead', color: '#ff5a36' },
  soak:   { name: 'Soak Bomb', blurb: 'Drenches the rival in front', color: '#2f9bff', attack: true },
  freeze: { name: 'Deep Freeze', blurb: 'Slows every rival', color: '#8fe8ff', attack: true },
  big:    { name: 'Big Bullseye', blurb: 'Your targets swell up', color: '#ffc61a' },
  over:   { name: 'Overpressure', blurb: 'Double power, endless tank', color: '#b04dff' },
  shield: { name: 'Umbrella', blurb: 'Blocks the next attack', color: '#3ecf6a' },
};
export const POWER_IDS = Object.keys(POWERS);

export const COLORS = ['#e8293f', '#1f8bff', '#ffb80d', '#22b45a', '#a044e8', '#ff7a1a', '#ff5fa8', '#12b9b2'];
export const HATS = [
  { id: 'none', name: 'No hat', cost: 0 },
  { id: 'party', name: 'Party cone', cost: 25 },
  { id: 'top', name: 'Ringmaster', cost: 50 },
  { id: 'prop', name: 'Propeller cap', cost: 80 },
  { id: 'crown', name: 'Crown', cost: 200 },
];
export const BOTS = ['Popcorn Pete', 'Dizzy Lou', 'Marge', 'Two-Ticket Tom', 'Auntie Fizz', 'Gus', 'Lil Biscuit', 'Madame Oona', 'Hank', 'Pickles'];
export const LANES = 5;
export const PAY = [14, 9, 6, 3, 2];
export const DIFFS = [
  { id: 'easy', name: 'Relaxed', k: 0.8, pay: 0.75 },
  { id: 'normal', name: 'Sharp', k: 1, pay: 1 },
  { id: 'hard', name: 'Fierce', k: 1.2, pay: 1.6 },
];
