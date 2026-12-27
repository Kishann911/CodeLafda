/** Things that appear, move or go away during a match: locked laptops on the floor and the lift doors at a verdict. */
import * as THREE from "three";
import { roomAt, type RoomId } from "../game/map";
import { Kit, PAINT, SCREEN } from "./build/kit";
import { LAYER } from "./build/mesh";
import { SCREEN_F, SCREEN_V } from "./gl/chunks";
import type { Stage } from "./stage";

const quadOf = (s: Kit["screens"][number]) => {
  const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], uv: number[] = [], info: number[] = [], n = new THREE.Vector3().crossVectors(new THREE.Vector3(...s.u), new THREE.Vector3(...s.v)).normalize();
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let d = 0; d < 3; d++) pos.push(s.at[d] + s.u[d] * a + s.v[d] * b); nor.push(n.x, n.y, n.z); uv.push((a + 1) / 2, (b + 1) / 2); info.push(s.kind, s.seed % 97, Math.hypot(...s.u) / Math.hypot(...s.v), 0); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("info", new THREE.Float32BufferAttribute(info, 4)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
};

export class Props {
  private laptop: { body: THREE.BufferGeometry; screen: THREE.BufferGeometry }; private panel: THREE.BufferGeometry; private left = new Map<string, THREE.Group>(); private lift: THREE.Group; private leaves: THREE.Object3D[] = []; private mats = new Map<string, THREE.Material>();
  /** 0 with the lift doors apart, 1 when they have met. Anything below 0 hides them. */ shut = -1;
  constructor(private stage: Stage) {
    const k = new Kit("lobby", stage.loaded.office.models, 5), m = k.m; k.laptop(SCREEN.lock, 1.95);
    m.at(0.27, 0, 0.12, 0.5, () => { m.paint({ color: 0x2f7f78, rough: 0.8 }); m.tube([[0, 0.004, 0], [0.08, 0.004, -0.09], [0.02, 0.005, -0.2], [-0.07, 0.004, -0.12], [-0.02, 0.004, 0]], 0.0055, 14, 4); m.paint(PAINT.white); m.block(0, 0.002, 0.04, 0.056, 0.003, 0.088, 0.001); });
    this.laptop = { body: stage.shape(m.done()), screen: quadOf(k.screens[0]) };
    const d = new Kit("lobby", stage.loaded.office.models, 6); d.m.paint({ layer: LAYER.metal, color: 0xd2d5d8, rough: 0.28, metal: 1, scale: 1.3 }); d.m.block(0, 0, 0, 0.86, 2.4, 0.04, 0.004, 0.4); this.panel = stage.shape(d.m.done());
    this.lift = new THREE.Group(); this.lift.visible = false; for (const s of [-1, 1]) { const o = new THREE.Mesh(this.panel, this.mat("lobby")); o.frustumCulled = false; o.userData.side = s; this.lift.add(o); this.leaves.push(o); } this.lift.position.set(24.5, 0, 32.12); stage.scene.add(this.lift);
  }
  private mat(room: RoomId, screen = false) { const key = `${room}${screen}`; let m = this.mats.get(key); if (!m) { m = screen ? new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SCREEN_V, fragmentShader: SCREEN_F, uniforms: this.stage.rooms.get(room)!.uniforms }) : this.stage.moving(room); this.mats.set(key, m); } return m; }
  /** Puts a laptop where each piece of evidence lies and clears the others away. */
  laptops(list: readonly { id: string; x: number; z: number }[]) {
    for (const [id, g] of this.left) if (!list.some((e) => e.id === id)) { this.stage.scene.remove(g); this.left.delete(id); }
    for (const e of list) if (!this.left.has(e.id)) {
      const room = roomAt(e.x, e.z)?.id ?? "lobby", g = new THREE.Group(); for (const o of [new THREE.Mesh(this.laptop.body, this.mat(room)), new THREE.Mesh(this.laptop.screen, this.mat(room, true))]) { o.frustumCulled = false; g.add(o); }
      g.position.set(e.x, 0.004, e.z); g.rotation.y = [...e.id].reduce((s, c) => (s * 33 + c.charCodeAt(0)) >>> 0, 5) % 628 / 100; this.stage.scene.add(g); this.left.set(e.id, g);
    }
  }
  update() { this.lift.visible = this.shut >= 0; const e = Math.min(1, Math.max(0, this.shut)), k = e * e * (3 - 2 * e); for (const o of this.leaves) o.position.x = (o.userData.side as number) * (0.43 + (1 - k) * 0.9); }
  /** Laptops close to a point, for the contact shadows. */
  get places() { return [...this.left.values()].map((g) => g.position); }
  dispose() { for (const g of [this.laptop.body, this.laptop.screen, this.panel]) g.dispose(); for (const m of this.mats.values()) m.dispose(); }
}
