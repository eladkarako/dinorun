import * as THREE from "three";

/**
 * The Chrome dino, rebuilt as a chunky voxel T-Rex.
 *
 * Origin is at the feet, the dino faces -z (into the screen). Every part is a
 * small set of boxes so the silhouette matches the pixel sprite: big blocky
 * head, white pixel eye, stubby arm, thick tail and two legs that swing while
 * running.
 */
export function createDinoModel(palette) {
  const bodyMat = palette.lambert("#535353", "#ececec");
  const lightMat = palette.lambert("#6e6e6e", "#ffffff");
  const darkMat = palette.lambert("#3c3c3c", "#c9c9c9");
  const eyeMat = palette.lambert("#f7f7f7", "#1a1d26");

  const group = new THREE.Group(); // positioned by the Player at (x, y, 0)
  group.name = "dino";

  const visual = new THREE.Group(); // squash / lean / crash pose
  visual.name = "dino-visual";
  group.add(visual);

  const box = (w, h, d, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    return mesh;
  };

  /* ---------------- torso ---------------- */
  const torso = box(0.46, 0.4, 0.62, bodyMat);
  torso.position.set(0, 0.7, 0.05);
  visual.add(torso);

  // lighter belly band wrapped around the lower torso
  const belly = box(0.472, 0.15, 0.46, lightMat);
  belly.position.set(0, 0.575, 0.01);
  visual.add(belly);

  const neck = box(0.32, 0.36, 0.26, bodyMat);
  neck.position.set(0, 0.86, -0.2);
  visual.add(neck);

  /* ---------------- tail ---------------- */
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.76, 0.33);
  visual.add(tailPivot);

  const tail1 = box(0.28, 0.24, 0.44, bodyMat);
  tail1.position.set(0, 0.04, 0.2);
  tailPivot.add(tail1);
  const tail2 = box(0.2, 0.18, 0.34, bodyMat);
  tail2.position.set(0, 0.13, 0.53);
  tailPivot.add(tail2);

  /* ---------------- head ---------------- */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.0, -0.25);
  visual.add(headPivot);

  const head = box(0.44, 0.36, 0.4, bodyMat);
  head.position.set(0, -0.02, -0.16);
  headPivot.add(head);

  const brow = box(0.36, 0.07, 0.28, bodyMat);
  brow.position.set(0, 0.19, -0.14);
  headPivot.add(brow);

  const snout = box(0.38, 0.2, 0.2, bodyMat);
  snout.position.set(0, -0.13, -0.42);
  headPivot.add(snout);

  const noseTop = box(0.3, 0.05, 0.14, lightMat);
  noseTop.position.set(0, 0.0, -0.4);
  headPivot.add(noseTop);

  // the iconic white pixel eye on both sides of the head
  for (const side of [-1, 1]) {
    const eye = box(0.03, 0.1, 0.1, eyeMat);
    eye.position.set(side * 0.223, 0.05, -0.2);
    headPivot.add(eye);
  }

  // lower jaw, opens when the dino crashes
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.22, -0.34);
  headPivot.add(jawPivot);
  const jaw = box(0.34, 0.075, 0.22, darkMat);
  jaw.position.set(0, -0.035, -0.08);
  jawPivot.add(jaw);

  // tiny arms
  const armL = new THREE.Group();
  armL.position.set(-0.255, 0.8, -0.2);
  const armLMesh = box(0.09, 0.09, 0.22, bodyMat);
  armLMesh.position.set(0, -0.02, -0.08);
  armL.add(armLMesh);
  armL.rotation.x = 0.3;
  visual.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.255, 0.8, -0.2);
  const armRMesh = box(0.09, 0.09, 0.22, bodyMat);
  armRMesh.position.set(0, -0.02, -0.08);
  armR.add(armRMesh);
  armR.rotation.x = 0.3;
  visual.add(armR);

  /* ---------------- legs ---------------- */
  const makeLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.145, 0.52, 0.1);
    const thigh = box(0.17, 0.28, 0.24, bodyMat);
    thigh.position.set(0, -0.12, 0);
    leg.add(thigh);
    const foot = box(0.19, 0.24, 0.34, bodyMat);
    foot.position.set(0, -0.4, -0.05);
    leg.add(foot);
    visual.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // dark stripe on the crown of the head like the pixel shading
  const stripe = box(0.3, 0.05, 0.2, darkMat);
  stripe.position.set(0, 0.215, -0.04);
  headPivot.add(stripe);

  return {
    group,
    visual,
    parts: { headPivot, jawPivot, tailPivot, legL, legR, armL, armR, eyeMat, bodyMat },
  };
}
