import * as THREE from "three";
import { CFG } from "./config.js";
import { mergeColoredBoxes, mergeBoxes } from "./models/boxUtil.js";
import { CactusKit } from "./models/cactusModel.js";
import { createRng } from "./rng.js";
import { transformAccessibleColor } from "./palette.js";

const mod = (n, m) => ((n % m) + m) % m;

/** Day <-> night colour pairs for the environment. */
const THEME = {
  skyTop: ["#c6dcee", "#04070f"],
  horizon: ["#f2eee4", "#121a2b"],
  ground: ["#f0ebde", "#161c28"],
  road: ["#e0dbcf", "#232c3f"],
  roadEdge: ["#b0a998", "#43527a"],
  roadDash: ["#c6c0b2", "#7084b5"],
  pebble: ["#d6d0c2", "#1e2737"],
  decorCactus: ["#a6a39b", "#3d4964"],
  rock: ["#cfc9bb", "#1f2838"],
  mesa: ["#ddd9cf", "#0d1421"],
  cloud: ["#ffffff", "#2b3654"],
  hemiSky: ["#ffffff", "#5d6fa8"],
  hemiGround: ["#d9d1c1", "#0a0d15"],
  hemiIntensity: [1.3, 0.78],
  sunLight: ["#fff6e6", "#8fa3d9"],
  sunIntensity: [2.05, 0.95],
  sunDisc: ["#fff4da", "#fff4da"],
  moonDisc: ["#f4f2e2", "#f4f2e2"],
  stars: ["#ffffff", "#ffffff"],
};

const DASH_SPACING = 2.4;

export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.palette = game.palette;
    this.rng = createRng(20240607);

    this.scroll = 0; // decorative scroll distance in metres
    this.time = 0;
    this.nightMix = 0;

    // Accessibility palette mode (see Palette.setAccessibility). Base colours
    // are kept pristine so the transform can be switched on and off at will.
    this.mode = { contrast: false, colorblind: false };
    this.baseColors = {};
    for (const [name, [day, night]] of Object.entries(THEME)) {
      if (typeof day === "string") {
        this.baseColors[name] = { day: new THREE.Color(day), night: new THREE.Color(night) };
      }
    }
    this.colors = {};
    this.refreshColors();
    this._fogColor = new THREE.Color();
    this._sunColor = new THREE.Color();
    this._hemiSky = new THREE.Color();
    this._hemiGround = new THREE.Color();

    this.buildLights();
    this.buildSky();
    this.buildGround();
    this.buildRoads();
    this.buildScatter();
    this.buildDecor();
    this.buildMesas();
    this.buildClouds();
  }

  refreshColors() {
    for (const [name, pair] of Object.entries(this.baseColors)) {
      this.colors[name] = {
        day: transformAccessibleColor(pair.day, this.mode),
        night: transformAccessibleColor(pair.night, this.mode),
      };
    }
  }

  /** Switch the high-contrast / colour-blind friendly theme transform. */
  setAccessibility(mode = {}) {
    this.mode = { contrast: !!mode.contrast, colorblind: !!mode.colorblind };
    this.refreshColors();
  }

  /* ------------------------------------------------------------------ */
  /* Lights                                                              */
  /* ------------------------------------------------------------------ */
  buildLights() {
    const scene = this.scene;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xd9d1c1, 1.3);
    scene.add(this.hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff6e6, 2.05);
    this.sunLight.castShadow = true;
    const shadow = this.sunLight.shadow;
    shadow.mapSize.set(2048, 2048);
    shadow.camera.left = -30;
    shadow.camera.right = 30;
    shadow.camera.top = 36;
    shadow.camera.bottom = -36;
    shadow.camera.near = 1;
    shadow.camera.far = 95;
    shadow.bias = -0.0005;
    shadow.normalBias = 0.035;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fog = new THREE.Fog(0xf4f2ec, CFG.fogNear, CFG.fogFar);
    scene.fog = this.fog;
  }

  /* ------------------------------------------------------------------ */
  /* Sky dome, sun, moon, stars                                          */
  /* ------------------------------------------------------------------ */
  buildSky() {
    const scene = this.scene;
    this.skyGroup = new THREE.Group();
    scene.add(this.skyGroup);

    this.skyUniforms = {
      uTop: { value: this.colors.skyTop.day.clone() },
      uHorizon: { value: this.colors.horizon.day.clone() },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            float t = smoothstep(0.0, 0.62, h);
            // softly stepped gradient: a nod to banded 16-bit skies
            float steps = 8.0;
            float f = t * steps;
            float banded = (floor(f) + smoothstep(0.25, 0.75, fract(f))) / steps;
            vec3 col = mix(uHorizon, uTop, mix(t, banded, 0.8));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `,
      })
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.skyGroup.add(sky);

    // --- sun ---
    const sunDir = new THREE.Vector3(-0.55, 0.15, -0.82).normalize().multiplyScalar(365);
    this.sun = new THREE.Mesh(
      new THREE.CircleGeometry(11, 28),
      new THREE.MeshBasicMaterial({
        color: THEME.sunDisc[0],
        transparent: true,
        opacity: 1,
        fog: false,
        depthWrite: false,
      })
    );
    this.sun.position.copy(sunDir);
    this.sun.renderOrder = -8;
    this.skyGroup.add(this.sun);

    // --- moon with phases: 5 tiny procedural canvases (new -> full), pixels carved out ---
    const moonDir = new THREE.Vector3(0.34, 0.125, -0.93).normalize().multiplyScalar(355);
    this.moonTextures = [];
    const carve = [0, 14, 28, 44, 62]; // x-shift of the carving disc per phase
    for (let phase = 0; phase < carve.length; phase++) {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d");
      const grad = g.createRadialGradient(26, 24, 2, 32, 32, 30);
      grad.addColorStop(0, "#fffbea");
      grad.addColorStop(1, "#e9e4cf");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(32, 32, 28, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(178, 174, 158, 0.42)";
      for (const [cx, cy, r] of [
        [24, 22, 4.5],
        [38, 38, 6],
        [40, 20, 3],
        [22, 42, 3.5],
        [34, 28, 2.5],
      ]) {
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
      }
      // carve the shadowed part: destination-out leaves the rest transparent
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.arc(32 + carve[phase], 32, 29, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = "source-over";
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.moonTextures.push(tex);
    }
    this.moonPhase = 4;
    this.moonMaterial = new THREE.MeshBasicMaterial({
      map: this.moonTextures[4],
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(10.5, 32), this.moonMaterial);
    this.moon.renderOrder = -8;
    this.moon.position.copy(moonDir);
    this.skyGroup.add(this.moon);

    // --- stars ---
    const starRng = createRng(424242);
    const makeStars = (count, size) => {
      const positions = [];
      for (let i = 0; i < count; i++) {
        const azimuth = starRng.range(-1.35, 1.35) + Math.PI; // mostly in front of the camera
        const elevation = Math.asin(starRng.range(0.035, 0.95));
        const r = 380;
        positions.push(
          r * Math.cos(elevation) * Math.sin(azimuth),
          r * Math.sin(elevation),
          r * Math.cos(elevation) * Math.cos(azimuth)
        );
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      const material = new THREE.PointsMaterial({
        color: 0xffffff,
        size,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      });
      const points = new THREE.Points(geometry, material);
      points.renderOrder = -9;
      points.frustumCulled = false;
      this.skyGroup.add(points);
      return material;
    };
    this.starSmall = makeStars(120, 3);
    this.starBig = makeStars(34, 4.5);
  }

  /** Set moon phase: 0 = new moon ... 4 = full moon. */
  setMoonPhase(phase) {
    const next = mod(phase, this.moonTextures.length);
    if (next === this.moonPhase) return;
    this.moonPhase = next;
    this.moonMaterial.map = this.moonTextures[next];
    this.moonMaterial.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /* Ground + roads + scrolling dashes                                   */
  /* ------------------------------------------------------------------ */
  buildGround() {
    const scene = this.scene;
    const groundMat = this.palette.lambert(...THEME.ground);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 460), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.04, -170);
    ground.receiveShadow = true;
    scene.add(ground);

    // faint large sand "drifts" (big flat patches) to break up the plane
    const driftMat = this.palette.lambert("#e7e2d4", "#131925");
    const driftGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const drifts = [
      [-14, -30, 16, 46, 0.3],
      [15, -70, 20, 60, -0.2],
      [-18, -125, 24, 70, 0.15],
      [19, -180, 22, 80, -0.35],
      [10, 2, 12, 26, 0.1],
      [-16, 6, 14, 30, -0.15],
    ];
    for (const [x, z, w, d, rot] of drifts) {
      const mesh = new THREE.Mesh(driftGeo, driftMat);
      mesh.position.set(x, -0.028, z);
      mesh.scale.set(w, 1, d);
      mesh.rotation.y = rot;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  buildRoads() {
    const scene = this.scene;
    const laneCount = CFG.lanes;
    const roadMat = this.palette.lambert(...THEME.road);
    const edgeMat = this.palette.basic(...THEME.roadEdge);
    const dashMat = this.palette.basic(...THEME.roadDash);

    const roadGeo = new THREE.PlaneGeometry(CFG.roadWidth, CFG.roadLength).rotateX(-Math.PI / 2);
    const edgeGeo = new THREE.PlaneGeometry(0.065, CFG.roadLength).rotateX(-Math.PI / 2);
    const centerZ = 30 - CFG.roadLength / 2;

    for (let lane = 0; lane < laneCount; lane++) {
      const x = (lane - 1) * CFG.laneWidth;
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.position.set(x, 0, centerZ);
      road.receiveShadow = true;
      scene.add(road);

      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(edgeGeo, edgeMat);
        edge.position.set(x + side * (CFG.roadWidth / 2 - 0.06), 0.02, centerZ);
        scene.add(edge);
      }
    }

    // centre dashes: one InstancedMesh, scrolled as a group with a wrap trick
    const dashGeo = new THREE.PlaneGeometry(0.11, 1.15).rotateX(-Math.PI / 2);
    const perRoad = Math.ceil((CFG.roadLength + 8) / DASH_SPACING);
    const total = perRoad * laneCount;
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, total);
    const matrix = new THREE.Matrix4();
    let index = 0;
    for (let lane = 0; lane < laneCount; lane++) {
      const x = (lane - 1) * CFG.laneWidth;
      for (let i = 0; i < perRoad; i++) {
        matrix.makeTranslation(x, 0.024, 8 - i * DASH_SPACING);
        dashes.setMatrixAt(index++, matrix);
      }
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.frustumCulled = false;
    this.dashGroup = new THREE.Group();
    this.dashGroup.add(dashes);
    scene.add(this.dashGroup);
  }

  /** Scrolling tile layer: N tiles of length TL covering [zMin, zMin + N*TL). */
  buildTileLayer(tiles, tileLength, zMin) {
    const total = tileLength * tiles.length;
    return (scroll) => {
      for (let i = 0; i < tiles.length; i++) {
        // content of each tile lives in local z [0, tileLength)
        tiles[i].position.z = zMin + mod(i * tileLength + scroll, total);
      }
    };
  }

  buildScatter() {
    const tileLength = 64;
    const count = 6;
    const rng = createRng(777);
    this.pebbleMaterial = this.palette.lambert(...THEME.pebble, { vertexColors: true });
    const tiles = [];
    for (let t = 0; t < count; t++) {
      const boxes = [];
      for (let i = 0; i < 78; i++) {
        const side = rng.chance(0.5) ? -1 : 1;
        const x = side * rng.range(4.1, 27);
        const z = rng.range(0.5, tileLength - 0.5);
        const w = rng.range(0.12, 0.42);
        const d = rng.range(0.12, 0.5);
        const h = rng.range(0.05, 0.14);
        const shade = rng.range(0.86, 1.06);
        boxes.push([w, h, d, x, h / 2 - 0.03, z, 0, rng.range(0, Math.PI), 0, shade]);
      }
      const mesh = new THREE.Mesh(mergeColoredBoxes(boxes), this.pebbleMaterial);
      mesh.receiveShadow = true;
      const tile = new THREE.Group();
      tile.add(mesh);
      this.scene.add(tile);
      tiles.push(tile);
    }
    this.updateScatter = this.buildTileLayer(tiles, tileLength, -380);
    this.updateScatter(0);
  }

  buildDecor() {
    const tileLength = 64;
    const count = 6;
    const rng = createRng(31337);
    const sceneryKit = new CactusKit(this.palette, ...THEME.decorCactus);
    const rockMat = this.palette.lambert(...THEME.rock, { vertexColors: true });
    const tiles = [];

    for (let t = 0; t < count; t++) {
      const tile = new THREE.Group();
      // 3-4 scenery cacti
      const cactusCount = rng.int(3, 4);
      for (let i = 0; i < cactusCount; i++) {
        const side = rng.chance(0.5) ? -1 : 1;
        const x = side * rng.range(4.6, 22);
        const z = rng.range(1, tileLength - 1);
        const big = rng.chance(0.42);
        const cactus = sceneryKit.create(big ? "large" : "small", rng.int(0, 5));
        const scale = rng.range(0.95, 1.35);
        cactus.position.set(x, 0, z);
        cactus.scale.setScalar(scale);
        cactus.rotation.y = rng.range(-0.5, 0.5);
        tile.add(cactus);
      }
      // a couple of rock piles
      const rockCount = rng.int(2, 3);
      for (let r = 0; r < rockCount; r++) {
        const side = rng.chance(0.5) ? -1 : 1;
        const cx = side * rng.range(4.8, 20);
        const cz = rng.range(1, tileLength - 1);
        const boxes = [];
        const n = rng.int(2, 3);
        for (let i = 0; i < n; i++) {
          const w = rng.range(0.5, 1.3);
          const h = rng.range(0.35, 0.8) * (i === 0 ? 1 : 0.65);
          const d = rng.range(0.5, 1.2);
          boxes.push([
            w,
            h,
            d,
            cx + rng.range(-0.4, 0.4),
            h / 2 - 0.04,
            cz + rng.range(-0.4, 0.4),
            0,
            rng.range(0, Math.PI),
            0,
            rng.range(0.88, 1.06),
          ]);
        }
        const rocks = new THREE.Mesh(mergeColoredBoxes(boxes), rockMat);
        rocks.castShadow = true;
        rocks.receiveShadow = true;
        tile.add(rocks);
      }
      this.scene.add(tile);
      tiles.push(tile);
    }
    this.updateDecor = this.buildTileLayer(tiles, tileLength, -380);
    this.updateDecor(0);
  }

  buildMesas() {
    const tileLength = 140;
    const count = 5;
    const rng = createRng(9001);
    const mat = this.palette.lambert(...THEME.mesa);
    const tiles = [];
    for (let t = 0; t < count; t++) {
      const boxes = [];
      const mesaCount = rng.int(3, 4);
      for (let m = 0; m < mesaCount; m++) {
        const side = rng.chance(0.5) ? -1 : 1;
        // kept well away from the roads so they never crowd the high camera
        const x = side * rng.range(52, 108);
        const z = rng.range(6, 84);
        const w = rng.range(16, 32);
        const d = rng.range(10, 20);
        const h = rng.range(6, 12.5);
        // stepped plateau: wide base, narrower middle, small cap
        boxes.push([w, h * 0.55, d, x, h * 0.275, z]);
        boxes.push([w * 0.72, h * 0.28, d * 0.74, x + rng.range(-1.5, 1.5), h * 0.55 + h * 0.14, z]);
        boxes.push([w * 0.34, h * 0.17, d * 0.4, x + rng.range(-2, 2), h * 0.83 + h * 0.085, z - 1]);
      }
      const mesh = new THREE.Mesh(mergeBoxes(boxes), mat);
      const tile = new THREE.Group();
      tile.add(mesh);
      this.scene.add(tile);
      tiles.push(tile);
    }
    // tile positions cover [-650, -90]; content spans local z [0, 84) -> world z stays in [-650, -6],
    // i.e. mesas only ever exist in front of the cameras and slide out of the fog
    this.updateMesas = this.buildTileLayer(tiles, tileLength, -650);
    this.updateMesas(0);
  }

  buildClouds() {
    const rng = createRng(2001);
    // flat, unlit pixel-clouds: white by day, deep blue silhouettes at night
    this.cloudMaterial = this.palette.basic(...THEME.cloud, {
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      fog: true,
    });
    const variants = [];
    for (let v = 0; v < 4; v++) {
      const boxes = [];
      const puffs = rng.int(6, 9);
      let x = 0;
      for (let p = 0; p < puffs; p++) {
        // puffs grow towards the middle of the cloud and taper at the ends
        const bell = 1 - Math.abs((p + 0.5) / puffs - 0.5) * 1.25;
        const w = rng.range(1.5, 2.4);
        const h = Math.max(0.45, rng.range(0.6, 1.25) * (0.55 + bell * 0.75));
        const d = rng.range(1.3, 2.0);
        boxes.push([w, h, d, x, rng.range(0, 0.25) + bell * 0.45 + h * 0.25, rng.range(-0.45, 0.45)]);
        x += w * rng.range(0.55, 0.72);
      }
      variants.push(mergeBoxes(boxes));
    }
    this.clouds = [];
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(variants[i % variants.length], this.cloudMaterial);
      const side = rng.chance(0.5) ? -1 : 1;
      mesh.position.set(side * rng.range(13, 46), rng.range(20, 32), rng.range(-190, 30));
      mesh.scale.setScalar(rng.range(1.1, 1.85));
      mesh.rotation.y = rng.range(-0.35, 0.35);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = -2;
      this.scene.add(mesh);
      this.clouds.push(mesh);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame update                                                    */
  /* ------------------------------------------------------------------ */
  update(dt, scrollDelta, nightMix, camera, playerX) {
    this.time += dt;
    this.nightMix = nightMix;
    this.palette.setMix(nightMix);
    const c = this.colors;
    const lerp = THREE.MathUtils.lerp;

    // sky + fog colours
    this.skyUniforms.uTop.value.lerpColors(c.skyTop.day, c.skyTop.night, nightMix);
    this.skyUniforms.uHorizon.value.lerpColors(c.horizon.day, c.horizon.night, nightMix);
    this._fogColor.lerpColors(c.horizon.day, c.horizon.night, nightMix);
    this.fog.color.copy(this._fogColor);

    // lights
    this._hemiSky.lerpColors(c.hemiSky.day, c.hemiSky.night, nightMix);
    this._hemiGround.lerpColors(c.hemiGround.day, c.hemiGround.night, nightMix);
    this.hemi.color.copy(this._hemiSky);
    this.hemi.groundColor.copy(this._hemiGround);
    this.hemi.intensity = lerp(THEME.hemiIntensity[0], THEME.hemiIntensity[1], nightMix);
    this._sunColor.lerpColors(c.sunLight.day, c.sunLight.night, nightMix);
    this.sunLight.color.copy(this._sunColor);
    this.sunLight.intensity = lerp(THEME.sunIntensity[0], THEME.sunIntensity[1], nightMix);

    // sun / moon / stars visibility
    const night = THREE.MathUtils.smoothstep(nightMix, 0.35, 0.95);
    const day = 1 - THREE.MathUtils.smoothstep(nightMix, 0.05, 0.55);
    this.sun.material.opacity = day;
    this.sun.visible = day > 0.01;
    this.moonMaterial.opacity = night;
    this.moon.visible = night > 0.01;
    this.starSmall.opacity = night * 0.8;
    this.starBig.opacity = night * (0.62 + 0.3 * Math.sin(this.time * 2.1));

    // sky follows the camera, discs face the camera
    this.skyGroup.position.copy(camera.position);
    this.skyGroup.updateMatrixWorld();
    this.moon.lookAt(camera.position);
    this.sun.lookAt(camera.position);

    // shadows follow the player area
    const target = this.sunLight.target;
    target.position.set(playerX * 0.45, 0, -7);
    target.updateMatrixWorld();
    this.sunLight.position.set(target.position.x - 9, 15.5, target.position.z + 10);

    // scrolling world
    this.scroll += scrollDelta;
    this.dashGroup.position.z = mod(this.scroll, DASH_SPACING);
    this.updateScatter(this.scroll);
    this.updateDecor(this.scroll);
    this.updateMesas(this.scroll);

    // clouds drift a little slower than the ground (parallax) and wrap around
    const cloudDrift = scrollDelta * 0.14 + dt * 0.25;
    for (const cloud of this.clouds) {
      cloud.position.z += cloudDrift;
      if (cloud.position.z > 55) cloud.position.z -= 235;
    }
  }
}
