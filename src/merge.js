// Draw-call reduction: inside each group, merge sibling meshes that share a material
// into one mesh (baking their local transforms). Animated parts live in their own
// groups (arms, legs, head...) so they keep moving; meshes listed in `keep` are untouched.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeStatic(root, keep = new Set()) {
  const groups = [];
  root.traverse((o) => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const buckets = new Map();
    for (const c of g.children) {
      if (!c.isMesh || keep.has(c) || c.children.length || c.isInstancedMesh) continue;
      if (!buckets.has(c.material)) buckets.set(c.material, []);
      buckets.get(c.material).push(c);
    }
    for (const [mat, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => {
        m.updateMatrix();
        const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        return geo;
      });
      const merged = mergeGeometries(geos);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = meshes.some((m) => m.castShadow); mesh.receiveShadow = meshes.some((m) => m.receiveShadow);
      for (const m of meshes) { g.remove(m); }
      g.add(mesh);
      geos.forEach((x) => x.dispose());
    }
  }
}
