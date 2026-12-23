// 飘落物（花瓣、竹叶、雪、纸屑、萤火）和一次性的迸发效果。
import * as THREE from '../vendor/three/three.module.min.js';

const SHAPES = {
  petal: (c) => { c.moveTo(32, 6); c.bezierCurveTo(56, 14, 56, 44, 32, 58); c.bezierCurveTo(8, 44, 8, 14, 32, 6); },
  leaf: (c) => { c.moveTo(32, 2); c.bezierCurveTo(44, 20, 42, 46, 32, 62); c.bezierCurveTo(22, 46, 20, 20, 32, 2); },
  snow: (c) => { c.arc(32, 32, 24, 0, 7); },
  paper: (c) => { c.rect(12, 6, 40, 52); },
};

function shapeTexture(shape) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  if (shape === 'glow') {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#ffffffb0'); g.addColorStop(1, '#fff0');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  } else {
    c.fillStyle = '#fff';
    c.beginPath(); SHAPES[shape](c); c.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

const dummy = new THREE.Object3D();
const color = new THREE.Color();

/** 持续飘落。box 是活动范围 { w, h, d }，中心在桌面。 */
export class Drift {
  constructor({ shape, colors, count, size, fall, sway }) {
    this.spec = { fall, sway, glow: shape === 'glow' };
    const material = new THREE.MeshBasicMaterial({
      map: shapeTexture(shape), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      opacity: this.spec.glow ? 1 : 0.92, blending: this.spec.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
    this.mesh.frustumCulled = false;
    this.bits = Array.from({ length: count }, (_, i) => {
      this.mesh.setColorAt(i, color.set(colors[i % colors.length]));
      return { x: Math.random() - 0.5, y: Math.random(), z: Math.random() - 0.5, s: size * (0.6 + Math.random() * 0.8), a: Math.random() * 6.3, v: 0.6 + Math.random() * 0.8, spin: Math.random() * 2 - 1 };
    });
  }

  update(dt, time, box, quaternion) {
    const { fall, sway, glow } = this.spec;
    this.bits.forEach((b, i) => {
      b.y -= (fall * b.v * dt) / box.h;
      if (b.y < 0) { b.y = 1; b.x = Math.random() - 0.5; b.z = Math.random() - 0.5; }
      dummy.position.set(
        b.x * box.w + Math.sin(time * 0.6 * b.v + b.a) * sway,
        glow ? 0.6 + b.y * box.h * 0.5 + Math.sin(time * b.v + b.a) * 0.6 : b.y * box.h,
        b.z * box.d + Math.cos(time * 0.5 * b.v + b.a) * sway * 0.6,
      );
      if (glow) {
        dummy.quaternion.copy(quaternion);
        dummy.scale.setScalar(b.s * (0.25 + 0.75 * Math.max(0, Math.sin(time * 1.3 * b.v + b.a * 3))));
      } else {
        dummy.rotation.set(time * b.spin + b.a, time * 0.7 * b.spin, b.a);
        dummy.scale.set(b.s, b.s * 1.2, b.s);
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.map.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}

const POOL = 260;

/** 迸发的碎片：消牌、胡牌时用 */
export class Burst {
  constructor() {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, POOL);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.bits = [];
    this.mesh.setColorAt(0, color.set('#fff'));
  }

  /** 从 pos 迸出 count 片 */
  fire(pos, { colors, count = 14, speed = 5, size = 0.16, up = 5, life = 0.9 }) {
    for (let i = 0; i < count && this.bits.length < POOL; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.bits.push({
        p: pos.clone(), v: new THREE.Vector3(Math.cos(a) * v, up * (0.5 + Math.random() * 0.8), Math.sin(a) * v),
        s: size * (0.6 + Math.random() * 0.8), r: Math.random() * 6, spin: Math.random() * 14 - 7, t: 0, life: life * (0.7 + Math.random() * 0.6),
        c: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  get active() { return this.bits.length > 0; }

  update(dt) {
    this.bits = this.bits.filter((b) => (b.t += dt) < b.life);
    this.bits.forEach((b, i) => {
      b.v.y -= 12 * dt;
      b.v.multiplyScalar(1 - 1.4 * dt);
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.03) { b.p.y = 0.03; b.v.set(0, 0, 0); b.spin = 0; }
      dummy.position.copy(b.p);
      dummy.rotation.set(b.r + b.spin * b.t, b.spin * b.t * 0.6, b.r);
      dummy.scale.setScalar(b.s * Math.min(1, (b.life - b.t) * 5));
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      this.mesh.setColorAt(i, color.set(b.c));
    });
    this.mesh.count = this.bits.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
