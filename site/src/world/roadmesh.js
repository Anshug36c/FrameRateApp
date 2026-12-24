// Road meshes (M3): one draw call per layer. Carriageway uses a dark asphalt,
// markings and kerbs use polygonOffset so they never z-fight the ribbon.
import * as THREE from "three";

export function addRoadMeshes(scene, roads) {
  const mk = (color, rough, metal, offset) => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: metal, envMapIntensity: 0.7,
    polygonOffset: true, polygonOffsetFactor: -offset, polygonOffsetUnits: -offset,
  });
  const roadMat = mk("#2e3134", 0.72, 0.02, 1);
  const markMat = new THREE.MeshStandardMaterial({
    color: "#e8e4d8", roughness: 0.6, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const kerbMat = new THREE.MeshStandardMaterial({
    color: "#9a958a", roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const names = ["road", "edgeL", "edgeR", "dash", "kerbR", "kerbL"];
  roads.geometries.forEach((g, i) => {
    const mat = i === 0 ? roadMat : i === 4 || i === 5 ? kerbMat : markMat;
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false; // ground-level geometry never casts
    mesh.name = names[i];
    scene.add(mesh);
  });
}
