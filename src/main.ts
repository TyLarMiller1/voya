import { Game } from './core/Game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;

new Game(canvas, hud).start().catch((err) => {
  console.error(err);
  hud.textContent = 'Something went wrong starting the game. See the browser console.';
});
