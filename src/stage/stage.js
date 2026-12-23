// 3D 舞台：桌子、牌、光影、镜头和特效。只管画，不懂规则。
// 坐标：x 向右，y 向上，z 朝向玩家；一张牌宽 1。桌面在 y = 0。
import * as THREE from '../vendor/three/three.module.min.js';
import { TILE, buildAtlas, createTileMesh, roundedBox } from './tilemesh.js';
import { Burst, Drift } from './particles.js';

const CAPACITY = 180;
const ease = (t) => 1 - (1 - t) ** 3;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const matrix = new THREE.Matrix4();
const tmp = new THREE.Vector3();

const poseOf = ({ x, y, z, rx = 0, ry = 0, rz = 0, s = 1 }) => ({
  p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromEuler(euler.set(rx, ry, rz)), s,
});

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const shade = (hex, k) => `#${new THREE.Color(hex).offsetHSL(0, 0, k).getHexString()}`;

function noise(c, w, h, strength) {
  const img = c.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * strength;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
}

export class Stage {
  /** @param {HTMLCanvasElement} canvas */
  static async create(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    return new Stage(canvas, renderer, await buildAtlas());
  }

  constructor(canvas, renderer, atlas) {
    this.canvas = canvas;
    this.renderer = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
    this.tiles = new Map(); // id -> { spec, from, to, t0, dur, arc, dying }
    this.order = [];
    this.safe = null; // 画面里留给牌桌的区域（像素），由界面告知
    this.view = null;
    this.quality = 'auto';
    this.pixel = Math.min(devicePixelRatio || 1, 2);
    this.slow = 0;
    this.clock = performance.now() / 1000;

    this.mesh = createTileMesh(atlas, CAPACITY);
    this.scene.add(this.mesh);
    this.burst = new Burst();
    this.scene.add(this.burst.mesh);
    this.table = new THREE.Group();
    this.scene.add(this.table);
    this.props = new THREE.Group(); // 罗盘、牌槽等随玩法变化的摆设
    this.scene.add(this.props);
    this.buildLights();
    this.buildMarker();
    this.buildLines();
    this.bindPointer();
    this.resize = this.resize.bind(this);
    this.frame = this.frame.bind(this);
    addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.renderer.shadowMap.needsUpdate = true; this.wake(); });
    this.resize();
  }

  // ---------- 场景 ----------

  buildLights() {
    // 用几块发光板生成环境反射，让骨面有光泽
    const room = new THREE.Scene();
    const panel = (c, k, w, h, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    room.background = new THREE.Color('#5a534c');
    panel('#fff6e6', 9, 7, 5, [-3, 9, 4]);
    panel('#ffe9d0', 4, 3, 7, [9, 4, 1]);
    panel('#dfeaff', 3, 8, 3, [0, 4, -9]);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    this.sun = new THREE.DirectionalLight('#fff3df', 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 5;
    this.sky = new THREE.HemisphereLight('#ffffff', '#6d5a4c', 0.75);
    this.scene.add(this.sun, this.sun.target, this.sky);
  }

  /** 最近打出的牌上方的指示 */
  buildMarker() {
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), new THREE.MeshStandardMaterial({ color: '#5fe3cf', emissive: '#2fb5a1', emissiveIntensity: 0.7, roughness: 0.3 }));
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  buildLines() {
    this.lines = Array.from({ length: 3 }, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshBasicMaterial({ color: '#7ff5e2', transparent: true }));
      m.visible = false;
      this.scene.add(m);
      return m;
    });
  }

  /** @param {object} theme 见 ui/themes.js */
  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.mesh.userData.uniforms.uBack.value.set(theme.back);
    this.sun.color.set(theme.sun);
    this.sun.intensity = theme.sunPower ?? 2.3;
    this.sky.color.set(theme.sky);
    if (this.tableSize) this.buildTable();
    this.setDrift();
    this.wake();
  }

  setQuality(quality) {
    this.quality = quality;
    this.slow = 0;
    this.pixel = quality === 'low' ? 1 : Math.min(devicePixelRatio || 1, 2);
    this.setDrift();
    this.resize();
  }

  setDrift() {
    if (this.drift) { this.scene.remove(this.drift.mesh); this.drift.dispose(); this.drift = null; }
    if (!this.theme?.drift || still.matches || this.quality === 'low') return;
    this.drift = new Drift(this.theme.drift);
    this.scene.add(this.drift.mesh);
    this.wake();
  }

  /** 桌面大小（不含木边）；null 表示不要桌子 */
  setTable(size) {
    if (JSON.stringify(size) === JSON.stringify(this.tableSize)) return;
    this.tableSize = size;
    this.buildTable();
  }

  buildTable() {
    for (const m of this.table.children) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.table.clear();
    if (!this.tableSize) return;
    const { w, d, cx = 0, cz = 0 } = this.tableSize;
    const { cloth, wood } = this.theme;
    const k = 1400 / Math.max(w, d);
    const map = canvasTexture(Math.round(w * k), Math.round(d * k), (c, W, H) => {
      const g = c.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.5, Math.max(W, H) * 0.62);
      g.addColorStop(0, shade(cloth, 0.06)); g.addColorStop(0.55, cloth); g.addColorStop(1, shade(cloth, -0.08));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      // 桌布暗纹：双线边框加四角回纹
      c.strokeStyle = shade(cloth, 0.07);
      c.lineWidth = k * 0.05;
      const m = k * 0.55;
      c.strokeRect(m, m, W - 2 * m, H - 2 * m);
      c.strokeRect(m * 1.35, m * 1.35, W - 2.7 * m, H - 2.7 * m);
      for (const [x, y, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) {
        c.save();
        c.translate(x, y); c.scale(sx * k, sy * k); c.translate(0.95, 0.95);
        c.lineWidth = 0.075;
        c.beginPath();
        c.moveTo(0, 2.2); c.lineTo(0, 0); c.lineTo(2.2, 0); c.lineTo(2.2, 0.9); c.lineTo(0.9, 0.9); c.lineTo(0.9, 2.2); c.closePath();
        c.moveTo(0.45, 1.75); c.lineTo(0.45, 0.45); c.lineTo(1.75, 0.45);
        c.stroke();
        c.restore();
      }
      noise(c, W, H, 13);
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, roughness: 0.96, envMapIntensity: 0.25 }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(cx, 0, cz);
    top.receiveShadow = true;

    const rect = (shape, hw, hd, r) => {
      shape.moveTo(-hw + r, -hd);
      shape.lineTo(hw - r, -hd); shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
      shape.lineTo(hw, hd - r); shape.quadraticCurveTo(hw, hd, hw - r, hd);
      shape.lineTo(-hw + r, hd); shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
      shape.lineTo(-hw, -hd + r); shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
      return shape;
    };
    const rim = 0.95;
    const outline = rect(new THREE.Shape(), w / 2 + rim, d / 2 + rim, 1.2);
    outline.holes.push(rect(new THREE.Path(), w / 2 - 0.02, d / 2 - 0.02, 0.5));
    const frameGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 4, curveSegments: 8 });
    const grain = canvasTexture(512, 512, (c, W, H) => {
      c.fillStyle = wood;
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 90; i++) {
        c.strokeStyle = shade(wood, (Math.random() - 0.6) * 0.09);
        c.lineWidth = 0.6 + Math.random() * 3;
        c.globalAlpha = 0.6;
        const y = Math.random() * H;
        c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(W * 0.3, y + 9, W * 0.7, y - 9, W, y); c.stroke();
      }
    });
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(0.11, 0.11);
    const frame = new THREE.Mesh(frameGeo, new THREE.MeshStandardMaterial({ map: grain, roughness: 0.42, envMapIntensity: 0.8 }));
    frame.rotation.x = -Math.PI / 2;
    frame.position.set(cx, -0.62, cz);
    frame.castShadow = frame.receiveShadow = true;
    this.table.add(top, frame);

    // 阳光罩住整张桌子
    const reach = Math.max(w, d) / 2 + 2;
    this.sun.position.set(cx - reach * 0.85, reach * 1.7, cz + reach * 0.12);
    this.sun.target.position.set(cx, 0, cz);
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 });
    cam.updateProjectionMatrix();
    this.sun.shadow.mapSize.setScalar(this.quality === 'low' ? 1024 : 2048);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.renderer.shadowMap.needsUpdate = true;
    this.wake();
  }

  clearProps() {
    this.props.traverse((m) => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } });
    this.props.clear();
    this.compass = null;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** 中央罗盘：四家风位、当前行动者、剩余张数 */
  addCompass(size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const group = new THREE.Group();
    const body = new THREE.Mesh(roundedBox(size, 0.5, size, 0.16, 3), new THREE.MeshStandardMaterial({ color: this.theme.wood, roughness: 0.35 }));
    body.position.y = 0.25;
    body.castShadow = body.receiveShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.92, size * 0.92), new THREE.MeshStandardMaterial({ map, roughness: 0.55, envMapIntensity: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28 }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.503;
    face.receiveShadow = true;
    group.add(body, face);
    this.props.add(group);
    this.compass = { canvas, map };
  }

  drawCompass({ winds, active, dealer, remaining, label }) {
    if (!this.compass) return;
    const key = JSON.stringify([winds, active, dealer, remaining, label]);
    if (key === this.compass.key) return;
    this.compass.key = key;
    const { canvas, map } = this.compass;
    const c = canvas.getContext('2d');
    const S = 512;
    const { cloth } = this.theme;
    c.fillStyle = shade(cloth, -0.13);
    c.fillRect(0, 0, S, S);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    // 四个梯形区，亮起的是正在行动的一家
    winds.forEach((wind, seat) => {
      if (wind === null) return;
      const turns = winds.length === 2 ? seat * 2 : seat;
      c.save();
      c.translate(S / 2, S / 2);
      c.rotate((-turns * Math.PI) / 2);
      const on = seat === active;
      c.beginPath();
      c.moveTo(-S / 2 + 14, S / 2 - 6); c.lineTo(S / 2 - 14, S / 2 - 6); c.lineTo(S * 0.27, S * 0.285); c.lineTo(-S * 0.27, S * 0.285); c.closePath();
      c.fillStyle = on ? '#5fe3cf' : shade(cloth, -0.05);
      c.fill();
      c.translate(0, S * 0.385);
      c.rotate((turns * Math.PI) / 2);
      c.font = '900 74px "Noto Serif SC","Songti SC",STSong,SimSun,serif';
      c.fillStyle = on ? '#06322c' : seat === dealer ? '#ffdf9e' : '#f3ddd2';
      c.fillText(wind, 0, 4);
      c.restore();
    });
    c.fillStyle = '#fbf4e4';
    c.font = '700 128px system-ui,sans-serif';
    c.fillText(String(remaining), S / 2, S / 2 - 14);
    c.font = '500 40px system-ui,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillStyle = '#f0d9cf';
    c.fillText(label, S / 2, S / 2 + 76);
    map.needsUpdate = true;
    this.wake();
  }

  /** 牌槽：n 个凹位的木托盘，中心在 (x, z) */
  addTray(n, x, z, pitch = 1.08) {
    const w = n * pitch + 0.5;
    const d = TILE.h + 0.55;
    const base = new THREE.Mesh(roundedBox(w, 0.34, d, 0.14, 3), new THREE.MeshStandardMaterial({ color: this.theme.wood, roughness: 0.4 }));
    base.position.set(x, 0.1, z);
    base.castShadow = base.receiveShadow = true;
    this.props.add(base);
    for (let i = 0; i < n; i++) {
      const cell = new THREE.Mesh(new THREE.PlaneGeometry(TILE.w * 1.0, TILE.h * 1.02), new THREE.MeshStandardMaterial({ color: shade(this.theme.wood, -0.1), roughness: 0.9 }));
      cell.rotation.x = -Math.PI / 2;
      cell.position.set(x + (i - (n - 1) / 2) * pitch, 0.275, z);
      cell.receiveShadow = true;
      this.props.add(cell);
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  // ---------- 牌 ----------

  /**
   * 更新牌的摆放。相同 id 的牌会平滑移动到新位置。
   * leave 为真时，消失的牌会跳起来缩没，而不是直接不见。
   * spec: { id, kind(null 为不露牌面), x, y, z, rx, ry, rz, s, tint: [颜色, 强度], from, delay, dur, arc, lock }
   */
  setTiles(list, { instant = false, leave = false } = {}) {
    const now = performance.now() / 1000;
    const quick = instant || still.matches;
    const next = new Map();
    for (const spec of list) {
      const to = poseOf(spec);
      const old = this.tiles.get(spec.id);
      const here = old ? this.poseAt(old, now) : spec.from ? poseOf(spec.from) : { ...to, s: 0.001 };
      const moved = !old || here.p.distanceToSquared(to.p) > 1e-6 || Math.abs(here.q.dot(to.q)) < 0.99999 || Math.abs(here.s - to.s) > 1e-3;
      // 原来就在往同一处走，不要重新开始
      if (old && !quick && old.to.p.distanceToSquared(to.p) < 1e-6 && Math.abs(old.to.q.dot(to.q)) > 0.99999 && old.to.s === to.s) {
        next.set(spec.id, { ...old, spec });
        continue;
      }
      next.set(spec.id, {
        spec, to, from: quick || !moved ? to : here,
        t0: now + (spec.delay ?? 0), dur: quick || !moved ? 0 : spec.dur ?? 0.28, arc: spec.arc ?? 0,
      });
    }
    if (leave && !quick) {
      for (const [id, old] of this.tiles) {
        if (next.has(id) || old.dead) continue;
        const from = this.poseAt(old, now);
        const to = { p: from.p.clone().add(tmp.set(0, 1.1, 0)), q: from.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(tmp.set(0, 1, 0), 2)), s: 0.001 };
        next.set(`gone-${id}`, { spec: { ...old.spec, id: null }, from, to, t0: now, dur: 0.32, arc: 0.4, dead: true });
      }
    }
    for (const [id, old] of this.tiles) if (old.dead && now < old.t0 + old.dur) next.set(id, old);
    this.tiles = next;
    this.renderer.shadowMap.needsUpdate = true;
    this.wake();
  }

  poseAt(tile, now) {
    if (!tile.dur) return tile.to;
    const t = Math.min(1, Math.max(0, (now - tile.t0) / tile.dur));
    if (t >= 1) return tile.to;
    const k = ease(t);
    const p = tile.from.p.clone().lerp(tile.to.p, k);
    p.y += Math.sin(Math.PI * t) * tile.arc;
    return { p, q: tile.from.q.clone().slerp(tile.to.q, k), s: tile.from.s + (tile.to.s - tile.from.s) * k };
  }

  writeTiles(now) {
    const { kinds, tints } = this.mesh.userData;
    let moving = false;
    let landed = false; // 刚停下或刚消失，影子还要再画一次
    let i = 0;
    this.order.length = 0;
    const c = this.tintColor ??= new THREE.Color();
    for (const [key, tile] of this.tiles) {
      if (i >= CAPACITY) break;
      if (tile.dead && now >= tile.t0 + tile.dur) { this.tiles.delete(key); landed = true; continue; }
      const { p, q, s } = this.poseAt(tile, now);
      if (tile.dur) {
        if (now < tile.t0 + tile.dur) moving = true;
        else { tile.dur = 0; landed = true; }
      }
      this.mesh.setMatrixAt(i, matrix.compose(p, q, tmp.setScalar(s)));
      kinds.setX(i, tile.spec.kind ?? -1);
      const [hex, a] = tile.spec.tint ?? ['#000', 0];
      c.set(hex);
      tints.setXYZW(i, c.r, c.g, c.b, a);
      this.order.push(tile.spec.id);
      i++;
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = kinds.needsUpdate = tints.needsUpdate = true;
    if (moving || landed) this.renderer.shadowMap.needsUpdate = true;
    return moving;
  }

  /** 指示牌放在某张牌上方；null 隐藏 */
  mark(spec) {
    this.marker.visible = !!spec;
    if (spec) this.marker.position.set(spec.x, (this.markY = spec.y + TILE.d / 2 + 0.62), spec.z - 0.62);
    this.wake();
  }

  /** 在牌的位置迸发碎片 */
  sparkle(at, options = {}) {
    if (still.matches) return;
    this.burst.fire(new THREE.Vector3(at.x, at.y + 0.3, at.z), { colors: ['#ffe6a8', '#7ff5e2', '#fff'], ...options });
    this.wake();
  }

  /** 沿着折线闪一下（连连看），点为 {x, y, z} */
  flashLine(points) {
    this.lines.forEach((m, i) => {
      const a = points[i];
      const b = points[i + 1];
      m.visible = !!b;
      if (!b) return;
      m.position.set((a.x + b.x) / 2, a.y, (a.z + b.z) / 2);
      m.scale.set(Math.abs(a.x - b.x) + 0.2, 1, Math.abs(a.z - b.z) + 0.2);
      m.material.opacity = 1;
    });
    this.lineEnd = performance.now() / 1000 + 0.42;
    this.wake();
  }

  // ---------- 镜头 ----------

  /**
   * 设置镜头。bounds 是必须完整显示的范围 { x:[a,b], y:[a,b], z:[a,b] }，tilt 是俯角（度）。
   * 镜头距离和偏移会自动计算，使 bounds 落在安全区域里。
   */
  setView(view, { instant = false } = {}) {
    this.view = view;
    this.fit(instant);
  }

  /** 界面占用后剩下的区域，像素 { left, top, right, bottom } */
  setSafe(rect) {
    const s = this.safe;
    if (s && ['left', 'top', 'right', 'bottom'].every((k) => Math.abs(s[k] - rect[k]) < 1)) return;
    this.safe = rect;
    this.fit();
  }

  fit(instant = false) {
    if (!this.view) return;
    const { bounds, tilt, yaw = 0, fov = 30 } = this.view;
    const W = this.canvas.clientWidth || 1;
    const H = this.canvas.clientHeight || 1;
    const safe = this.safe ?? { left: 0, top: 0, right: W, bottom: H };
    const target = new THREE.Vector3(...['x', 'y', 'z'].map((k) => (bounds[k][0] + bounds[k][1]) / 2));
    const t = THREE.MathUtils.degToRad(tilt);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(t), Math.sin(t), Math.cos(yaw) * Math.cos(t));
    const cam = new THREE.PerspectiveCamera(fov, W / H, 1, 400);
    const corners = bounds.x.flatMap((x) => bounds.y.flatMap((y) => bounds.z.map((z) => new THREE.Vector3(x, y, z))));
    const extent = (dist) => {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      const pts = corners.map((p) => p.clone().project(cam));
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const room = { w: Math.max(0.1, (2 * (safe.right - safe.left)) / W), h: Math.max(0.1, (2 * (safe.bottom - safe.top)) / H) };
    const radius = Math.hypot(...['x', 'y', 'z'].map((k) => bounds[k][1] - bounds[k][0])) / 2;
    let near = radius + 1.5;
    let far = 380;
    for (let i = 0; i < 30; i++) {
      const mid = (near + far) / 2;
      const e = extent(mid);
      if (e.x1 - e.x0 > room.w || e.y1 - e.y0 > room.h) near = mid; else far = mid;
    }
    const e = extent(far);
    const shift = {
      x: (safe.left + safe.right) / W - 1 - (e.x0 + e.x1) / 2,
      y: 1 - (safe.top + safe.bottom) / H - (e.y0 + e.y1) / 2,
    };
    const goal = { target, dir, dist: far, shift, fov };
    const now = performance.now() / 1000;
    if (instant || !this.shot || still.matches) this.shot = { from: goal, to: goal, t0: now, dur: 0 };
    else this.shot = { from: this.shotAt(now), to: goal, t0: now, dur: this.view.dur ?? 0.7 };
    this.wake();
  }

  shotAt(now) {
    const { from, to, t0, dur } = this.shot;
    if (!dur || now >= t0 + dur) return to;
    const x = (now - t0) / dur;
    const k = x * x * (3 - 2 * x);
    const mix = (a, b) => a + (b - a) * k;
    return {
      target: from.target.clone().lerp(to.target, k), dir: from.dir.clone().lerp(to.dir, k).normalize(), dist: mix(from.dist, to.dist),
      shift: { x: mix(from.shift.x, to.shift.x), y: mix(from.shift.y, to.shift.y) }, fov: mix(from.fov, to.fov),
    };
  }

  aim(now) {
    if (!this.shot) return false;
    const s = this.shotAt(now);
    const { camera } = this;
    camera.fov = s.fov;
    camera.near = Math.max(0.5, s.dist * 0.2);
    camera.far = s.dist * 4;
    const sway = this.view.orbit && !still.matches ? Math.sin(now * 0.22) * this.view.orbit : 0;
    camera.position.copy(s.target).addScaledVector(tmp.copy(s.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, sway), s.dist);
    camera.lookAt(s.target);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] -= s.shift.x;
    camera.projectionMatrix.elements[9] -= s.shift.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    return now < this.shot.t0 + this.shot.dur || !!sway;
  }

  /** 世界坐标 → 画布像素 */
  toScreen(p) {
    this.aim(performance.now() / 1000);
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  /** 画布像素 → 指定高度平面上的世界坐标 */
  fromScreen(x, y, height = 1) {
    this.aim(performance.now() / 1000);
    const ray = this.rayAt(x, y);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    return hit ? { x: hit.x, y: height, z: hit.z } : { x: 0, y: height, z: 10 };
  }

  rayAt(x, y) {
    const ray = this.raycaster ??= new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2), this.camera);
    return ray;
  }

  // ---------- 点选 ----------

  bindPointer() {
    let start = null;
    const local = (e) => { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    this.canvas.addEventListener('pointerdown', (e) => { if (e.isPrimary) start = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!start || !this.onPick || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 14) return;
      start = null;
      const id = this.pick(...local(e));
      if (id !== null) this.onPick(id);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.canvas.style.cursor = this.onPick && this.pick(...local(e)) !== null ? 'pointer' : '';
    });
  }

  pick(x, y) {
    if (!this.mesh.count) return null;
    this.mesh.computeBoundingSphere();
    const [hit] = this.rayAt(x, y).intersectObject(this.mesh);
    return hit ? this.order[hit.instanceId] ?? null : null;
  }

  // ---------- 绘制 ----------

  resize() {
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    if (!W || !H) return;
    this.renderer.setPixelRatio(this.pixel);
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.fit(true);
  }

  wake() {
    if (!this.running) { this.running = true; this.lastFrame = 0; requestAnimationFrame(this.frame); }
  }

  frame() {
    if (document.hidden || this.canvas.clientWidth === 0) { this.running = false; return; }
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - this.clock);
    // 设备跟不上就先降分辨率，再关飘落物
    if (this.quality === 'auto' && this.lastFrame) {
      this.slow = Math.max(0, this.slow + (now - this.lastFrame > 0.034 ? 1 : -1));
      if (this.slow > 60) {
        this.slow = 0;
        if (this.pixel > 1) { this.pixel = Math.max(1, this.pixel - 0.5); this.renderer.setPixelRatio(this.pixel); this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false); }
        else if (this.drift) { this.scene.remove(this.drift.mesh); this.drift.dispose(); this.drift = null; }
      }
    }
    this.lastFrame = now;
    this.clock = now;
    let busy = this.aim(now);
    busy = this.writeTiles(now) || busy;
    if (this.burst.active) { this.burst.update(dt); busy = true; }
    if (this.lineEnd) {
      const left = this.lineEnd - now;
      for (const m of this.lines) { m.material.opacity = Math.max(0, Math.min(1, left * 4)); if (left <= 0) m.visible = false; }
      if (left <= 0) this.lineEnd = 0;
      busy = true;
    }
    if (this.drift) {
      const size = this.tableSize ?? { w: 20, d: 20 };
      this.drift.update(dt, now, { w: size.w * 1.5, h: Math.max(size.w, size.d) * 0.7, d: size.d * 1.3 }, this.camera.quaternion);
      busy = true;
    }
    if (this.marker.visible && !still.matches) {
      this.marker.position.y = this.markY + Math.sin(now * 5) * 0.12;
      this.marker.rotation.y = now * 1.6;
      busy = busy || this.quality !== 'low';
    }
    this.renderer.render(this.scene, this.camera);
    if (busy) requestAnimationFrame(this.frame); else this.running = false;
  }
}
