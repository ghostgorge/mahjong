// 牌的几何体、材质和牌面贴图。所有牌合成一次绘制。
import * as THREE from '../vendor/three/three.module.min.js';
import { ALL_FACES } from '../engine/tiles.js';
import { IVORY, faceParts } from '../ui/tileface.js';

export const TILE = { w: 1, h: 1.36, d: 0.72 };
const SPLIT = -TILE.d / 2 + TILE.d * 0.38; // 竹背与骨面的分界
const COLS = 8;
const ROWS = 6;
const CELL = [192, 261];

/** 圆角长方体：把细分盒子的顶点吸附到内盒的角上，再沿法线推出圆角 */
export function roundedBox(w, h, d, radius, detail = 2) {
  const seg = detail * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const { position, normal } = geo.attributes;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const inner = new THREE.Vector3(w / 2 - radius, h / 2 - radius, d / 2 - radius);
  const half = 0.5 / seg;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const sign = [Math.sign(p.x), Math.sign(p.y), Math.sign(p.z)];
    n.set(p.x - sign[0] * half, p.y - sign[1] * half, p.z - sign[2] * half).normalize();
    position.setXYZ(i, inner.x * sign[0] + n.x * radius, inner.y * sign[1] + n.y * radius, inner.z * sign[2] + n.z * radius);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

const loadSvg = (body) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('牌面图案加载失败'));
  img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${CELL[0]}" height="${CELL[1]}" viewBox="0 0 60 81.6">${body}</svg>`)}`;
});

/** 把全部牌面画进一张贴图 */
export async function buildAtlas() {
  await Promise.race([
    document.fonts?.load('900 40px "Noto Serif SC"', '萬東春').catch(() => {}),
    new Promise((r) => { setTimeout(r, 2500); }),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = CELL[0] * COLS;
  canvas.height = CELL[1] * ROWS;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = IVORY;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  const k = CELL[0] / 60;
  const parts = Array.from({ length: ALL_FACES }, (_, i) => faceParts(i));
  const arts = await Promise.all(parts.map(({ art }) => (art ? loadSvg(art) : null)));
  parts.forEach(({ texts }, i) => {
    const x = (i % COLS) * CELL[0];
    const y = Math.floor(i / COLS) * CELL[1];
    ctx.save();
    // 下缘的亮边让图案像刻进去的
    ctx.shadowColor = '#fffdf7';
    ctx.shadowOffsetY = 2.5;
    ctx.shadowBlur = 0.5;
    if (arts[i]) ctx.drawImage(arts[i], x, y);
    for (const { t, y: base, size, fill } of texts) {
      ctx.font = `900 ${size * k}px "Noto Serif SC","Songti SC",STSong,SimSun,serif`;
      ctx.fillStyle = fill;
      ctx.fillText(t, x + 30 * k, y + base * k);
    }
    ctx.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 可容纳 capacity 张牌的实例化网格。每张牌有自己的牌面 aKind（-1 为空白）和着色 aTint。 */
export function createTileMesh(atlas, capacity) {
  const geometry = roundedBox(TILE.w, TILE.h, TILE.d, 0.1, 2);
  const kinds = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  const tints = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aKind', kinds);
  geometry.setAttribute('aTint', tints);
  const uniforms = {
    uAtlas: { value: atlas },
    uIvory: { value: new THREE.Color(IVORY) },
    uBack: { value: new THREE.Color('#14776a') },
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, envMapIntensity: 0.75 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute float aKind;\nattribute vec4 aTint;\nvarying float vKind;\nvarying vec4 vTint;\nvarying vec3 vLocal;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vTint = aTint; vLocal = position;');
    shader.fragmentShader = `uniform sampler2D uAtlas;\nuniform vec3 uIvory;\nuniform vec3 uBack;\nvarying float vKind;\nvarying vec4 vTint;\nvarying vec3 vLocal;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        vec3 tileColor = vLocal.z < ${SPLIT.toFixed(4)} ? uBack : uIvory;
        // 牌面坐标放在分支外求导，避免边缘的贴图层级跳变
        vec2 facePos = vLocal.xy / vec2(${(TILE.w * 0.9).toFixed(4)}, ${(TILE.h * 0.9).toFixed(4)}) + 0.5;
        float index = floor(vKind + 0.5);
        vec2 cell = vec2(mod(index, ${COLS}.0), floor(index / ${COLS}.0));
        vec2 atlasPos = (cell + clamp(vec2(facePos.x, 1.0 - facePos.y), 0.004, 0.996)) / vec2(${COLS}.0, ${ROWS}.0);
        atlasPos.y = 1.0 - atlasPos.y;
        vec2 span = 1.0 / vec2(${COLS}.0, ${ROWS}.0);
        vec3 ink = textureGrad(uAtlas, atlasPos, dFdx(facePos) * vec2(span.x, span.y), dFdy(facePos) * vec2(span.x, span.y)).rgb;
        if (vKind > -0.5 && vLocal.z > ${(TILE.d / 2 - 0.03).toFixed(4)} && all(greaterThan(facePos, vec2(0.0))) && all(lessThan(facePos, vec2(1.0)))) tileColor = ink;
        tileColor *= 1.0 - 0.45 * smoothstep(0.022, 0.0, abs(vLocal.z - ${SPLIT.toFixed(4)}));
        diffuseColor.rgb = pow(mix(pow(tileColor, vec3(0.4545)), pow(vTint.rgb, vec3(0.4545)), vTint.a), vec3(2.2));`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.userData = { kinds, tints, uniforms };
  return mesh;
}
