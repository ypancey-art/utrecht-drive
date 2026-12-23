// The rider who has come off a bike: rolls away, sits there with stars round the head, hops back.
// Where he is comes from the physics (game/bike.ts); this only draws it.
import * as THREE from 'three';
import type { Fall } from '../game/bike';
import { characterById } from '../game/characters';
import type { Wear } from '../game/wardrobe';
import { Toon } from './toonPeople';

const starShape = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2, r = i % 2 ? 0.05 : 0.12;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(s.closePath());
})();
const starMat = new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.DoubleSide });

export class Tumbler {
  private root = new THREE.Group();
  private roll = new THREE.Group(); // turns over around the middle of the body
  private halo = new THREE.Group();
  private toon: Toon | null = null;
  private turned = 0;
  private sat = 0;
  private was: Fall | null = null;

  constructor(private scene: THREE.Scene) {
    this.roll.position.y = 0.75;
    this.root.add(this.roll, this.halo);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(starShape, starMat), a = (i / 5) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5);
      s.rotation.y = -a;
      this.halo.add(s);
    }
    this.root.visible = false;
    scene.add(this.root);
  }

  /** Every frame; `fall` = null when nobody has fallen. */
  update(dt: number, fall: Fall | null, wear: Wear, who: string) {
    this.root.visible = !!fall;
    if (!fall) {
      this.was = null;
      return;
    }
    if (!this.toon) this.roll.add((this.toon = new Toon(characterById(who), wear)).root), (this.toon.root.position.y = -0.75);
    if (fall !== this.was) {
      this.was = fall;
      this.turned = this.sat = 0;
      this.toon.dress(characterById(who), wear);
    }
    const r = fall.rider, back = !!fall.from && fall.rising, speed = Math.hypot(r.vx, r.vz);
    this.root.position.set(r.x, r.y, r.z);
    this.root.rotation.y = -r.yaw;
    // Head over heels while flying and rolling; then the last bit round until he sits.
    if (!r.down) this.turned += dt * 11;
    else if (speed > 1.2 && !fall.from) this.turned += dt * (4 + speed * 1.4);
    else {
      const full = Math.ceil(this.turned / (Math.PI * 2) - 0.1) * Math.PI * 2;
      this.turned += (full - this.turned) * Math.min(1, dt * 14);
      this.sat += dt;
    }
    this.roll.rotation.z = back ? 0 : -this.turned;
    const rolling = Math.abs(Math.sin(this.turned / 2));
    this.roll.position.y = 0.75 - (r.down && !back ? rolling * 0.3 : 0);
    if (back) this.toon.pose({ name: 'idle', t: fall.t }, { name: 'yes', t: fall.t });
    else this.toon.pose(this.sat > 0 ? { name: 'dizzy', t: fall.t } : { name: 'fall', t: fall.t });
    this.halo.visible = this.sat > 0 && !back;
    this.halo.position.y = 1.75;
    this.halo.rotation.y = fall.t * 7;
  }

  dispose() {
    this.toon?.dispose();
    this.root.removeFromParent();
  }
}
