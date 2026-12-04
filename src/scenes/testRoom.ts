import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';

/**
 * Test room for every system. Main room 10 x 8 x 3 m (x -5..5, z -4..4),
 * a 2 x 14 m corridor north (z -4..-18), a crouch alcove west.
 *  - floors: concrete, wood platform (NE, +0.2 m step), water basin (SW)
 *  - checker east wall (shows affine warping), pillar, crate + photo, locked door
 *  - faceless suited figure at the corridor mouth
 *  - warm flickering bulb, cool light over the water; dark corridor swallowed by fog
 */
export default class TestRoom extends BaseScene {
  private bulb!: THREE.PointLight;
  private bulbMesh!: THREE.Mesh;
  private waterTex!: THREE.Texture;
  private hum: AudioHandle | null = null;
  private t = 0;

  constructor(ctx: GameContext) {
    super('test_room', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    await ctx.assets.preload([
      'tex.concrete', 'tex.wood', 'tex.bricks', 'tex.checker', 'tex.water', 'tex.metal',
      'model.photo', 'model.crate', 'model.door', 'model.figure',
      'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.footstep.wood', 'sfx.hum.test',
    ]);

    const H = 3;
    // ----- floors -----
    this.addBox({ size: [10, 0.2, 8], pos: [0, -0.2, 0], texture: 'tex.concrete', surface: 'concrete' });
    this.addBox({ size: [2, 0.2, 14], pos: [0, -0.2, -11], texture: 'tex.concrete', surface: 'concrete' });
    this.addBox({ size: [1.5, 0.2, 1.2], pos: [-5.75, -0.2, -0.5], texture: 'tex.concrete', surface: 'concrete' });
    // wood platform, NE corner: one step up
    this.addBox({ size: [3, 0.2, 3], pos: [3.5, 0, -2.5], texture: 'tex.wood', texScale: 1.5, surface: 'wood' });
    // water basin, SW corner: thin translucent surface over the floor
    this.waterTex = ctx.assets.getTexture('tex.water');
    const waterMat = createPS1Material({ map: this.waterTex, color: '#7fa0b0', transparent: true, opacity: 0.75 });
    this.addBox({ size: [3, 0.03, 3], pos: [-3.5, 0, 2.5], surface: 'water', material: waterMat });
    // basin rim (low kerb: visible edge, walkable step)
    this.addBox({ size: [3.2, 0.06, 0.1], pos: [-3.5, 0, 0.95], texture: 'tex.metal', surface: 'concrete' });
    this.addBox({ size: [0.1, 0.06, 3], pos: [-1.95, 0, 2.5], texture: 'tex.metal', surface: 'concrete' });

    // ----- ceilings (visual only, above head height) -----
    this.addBox({ size: [10, 0.2, 8], pos: [0, H, 0], texture: 'tex.concrete', collide: false });
    this.addBox({ size: [2, 0.2, 14], pos: [0, 2.6, -11], texture: 'tex.concrete', collide: false });

    // ----- walls -----
    const wall = (size: [number, number, number], pos: [number, number, number], texture = 'tex.bricks') =>
      this.addBox({ size, pos, texture, texScale: 1.5 });
    wall([0.2, H, 8], [5.1, 0, 0], 'tex.checker'); // east (checker: affine test)
    wall([10.4, H, 0.2], [0, 0, 4.1]); // south
    // north wall with a 2 m gap for the corridor
    wall([4, H, 0.2], [-3, 0, -4.1]);
    wall([4, H, 0.2], [3, 0, -4.1]);
    wall([2, 0.4, 0.2], [0, 2.6, -4.1]); // lintel
    // west wall with a 1.2 m alcove opening at z -1.1..0.1
    wall([0.2, H, 2.9], [-5.1, 0, -2.55]);
    wall([0.2, H, 3.9], [-5.1, 0, 2.05]);
    // alcove (1.5 deep) and its low duct: must crouch to enter
    wall([1.5, H, 0.2], [-5.75, 0, -1.2]);
    wall([1.5, H, 0.2], [-5.75, 0, 0.2]);
    wall([0.2, H, 1.6], [-6.6, 0, -0.5]);
    this.addBox({ size: [1.5, 0.15, 1.2], pos: [-5.75, 1.3, -0.5], texture: 'tex.metal' }); // alcove ceiling: no standing up inside
    this.addBox({ size: [0.35, 1.8, 1.4], pos: [-5.1, 1.2, -0.5], texture: 'tex.metal' }); // duct across the opening, underside 1.2 m
    // corridor walls and end
    wall([0.2, 2.6, 14], [-1.1, 0, -11]);
    wall([0.2, 2.6, 14], [1.1, 0, -11]);
    wall([2.4, 2.6, 0.2], [0, 0, -18.1]);

    // ----- props -----
    this.addBox({ size: [0.6, H, 0.6], pos: [1.6, 0, -1], texture: 'tex.concrete' }); // pillar
    this.addModel('model.crate', [-3.5, 0, -2.6]);
    this.collision.addBox({ min: new THREE.Vector3(-3.9, 0, -3.0), max: new THREE.Vector3(-3.1, 0.8, -2.2), name: 'crate' });
    this.addModel('model.photo', [-3.5, 0.8, -2.6], 20);
    this.addModel('model.door', [4.97, 0, 1.5], -90);
    // the figure: faceless, waiting at the corridor mouth
    this.addModel('model.figure', [0.55, 0, -5.6], 0);
    this.collision.addBox({ min: new THREE.Vector3(0.3, 0, -5.8), max: new THREE.Vector3(0.8, 1.85, -5.4), name: 'figure' });

    // ----- lights -----
    this.bulb = this.addPointLight([0, 2.55, -0.5], '#ffb86b', 7, 10);
    this.bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), createPS1Material({ color: '#000', emissive: '#ffd9a0' }));
    this.bulbMesh.position.set(0, 2.55, -0.5);
    this.scene.add(this.bulbMesh);
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.4, 0.015), createPS1Material({ color: '#111' }));
    cord.position.set(0, 2.8, -0.5);
    this.scene.add(cord);
    this.addPointLight([-3.5, 2, 2.5], '#6f9fc0', 2.2, 6);
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.hum = ctx.audio.play('sfx.hum.test', { loop: true, volume: 0.25, position: this.bulb.position });
  }

  update(dt: number): void {
    this.t += dt;
    // nervous bulb: mostly steady, occasional dips
    const flick = Math.sin(this.t * 37) * Math.sin(this.t * 13.3) > 0.93 ? 0.35 : 1;
    this.bulb.intensity = 7 * flick;
    (this.bulbMesh.material as THREE.MeshLambertMaterial).emissiveIntensity = flick;
    this.waterTex.offset.set(this.t * 0.02, this.t * 0.013);
  }

  exit(): void {
    this.hum?.stop(0.3);
    this.hum = null;
  }
}
