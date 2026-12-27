/** From the raw HDR picture to the screen: glow around bright things, film curve, grain, vignette, heat shimmer. */
import * as THREE from "three";
import { DOWN_F, FINAL_F, FULL_V, UP_F } from "./gl/outside";

export class Post {
  target: THREE.WebGLRenderTarget; width = 2; height = 2; time = 0; exposure = 1; heat = 0; hurt = 0; fade = 1; cam = 0; private chain: THREE.WebGLRenderTarget[] = []; private scene = new THREE.Scene(); private lens = new THREE.Camera(); private quad: THREE.Mesh; private down: THREE.RawShaderMaterial; private up: THREE.RawShaderMaterial; private last: THREE.RawShaderMaterial; private samples = -1;
  constructor(private renderer: THREE.WebGLRenderer) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const raw = (f: string, u: Record<string, THREE.IUniform>, o: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL_V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, ...o });
    this.down = raw(DOWN_F, { uMap: { value: null }, uStep: { value: new THREE.Vector2() }, uFirst: { value: 0 } }); this.up = raw(UP_F, { uMap: { value: null }, uStep: { value: new THREE.Vector2() }, uMix: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.last = raw(FINAL_F, { uMap: { value: null }, uBloom: { value: null }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloomK: { value: 0.085 }, uHeat: { value: 0 }, uGrain: { value: 0.028 }, uVignette: { value: 0.62 }, uHurt: { value: 0 }, uCam: { value: 0 }, uFade: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) } });
    this.quad = new THREE.Mesh(g, this.last); this.quad.frustumCulled = false; this.scene.add(this.quad); this.target = this.make(2, 2, 0, true);
  }
  private make(w: number, h: number, samples: number, depth: boolean) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: depth, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); }
  resize(w: number, h: number, samples: number, levels: number) { this.width = w; this.height = h; if (samples !== this.samples) { this.target.dispose(); this.target = this.make(w, h, samples, true); this.samples = samples; } else this.target.setSize(w, h); while (this.chain.length > levels) this.chain.pop()!.dispose(); let a = w, b = h; for (let i = 0; i < levels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); if (this.chain[i]) this.chain[i].setSize(a, b); else this.chain.push(this.make(a, b, 0, false)); } }
  private draw(m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.scene, this.lens); }
  finish(to: THREE.WebGLRenderTarget | null) {
    const n = this.chain.length; let src = this.target; for (let i = 0; i < n; i++) { const u = this.down.uniforms; u.uMap.value = src.texture; (u.uStep.value as THREE.Vector2).set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0; this.draw(this.down, this.chain[i]); src = this.chain[i]; }
    for (let i = n - 1; i > 0; i--) { const u = this.up.uniforms; u.uMap.value = this.chain[i].texture; (u.uStep.value as THREE.Vector2).set(1 / this.chain[i].width, 1 / this.chain[i].height); u.uMix.value = 0.9; this.draw(this.up, this.chain[i - 1]); }
    const u = this.last.uniforms; u.uMap.value = this.target.texture; u.uBloom.value = this.chain[0]?.texture ?? null; u.uTime.value = this.time; u.uExposure.value = this.exposure; u.uHeat.value = this.heat; u.uHurt.value = this.hurt; u.uFade.value = this.fade; u.uCam.value = this.cam; (u.uSize.value as THREE.Vector2).set(this.width, this.height); this.draw(this.last, to);
  }
  dispose() { this.target.dispose(); for (const c of this.chain) c.dispose(); this.down.dispose(); this.up.dispose(); this.last.dispose(); this.quad.geometry.dispose(); }
}
