import * as THREE from "three";
import type { Machine } from "../core/machine";
import { bitOn, type Word } from "../core/word";
import type { BeamHit } from "../core/memory";
import type { DemoFrame } from "../demo/director";
import { FOCUS_TUBE } from "../demo/director";
import { phosphorFragment, phosphorVertex } from "./phosphor";

export type LayoutMode = "wide" | "square";

const ATLAS_COLS = 12;
const ATLAS_ROWS = 6;
const ATLAS_W = ATLAS_COLS * 32;
const ATLAS_H = ATLAS_ROWS * 32;

interface Layout {
  positions: THREE.Vector3[];
  tubeSize: number;
  width: number;
  height: number;
  depth: number;
}

function buildLayout(mode: LayoutMode): Layout {
  // 12 columns by 6 rows fills both a 16:9 frame and a square one.
  // Upper three rows are bank 0, lower three are bank 1. Columns run across
  // bits of the 36-bit word, three bits per column in each bank.
  const positions: THREE.Vector3[] = [];
  const pitch = mode === "wide" ? 0.56 : 0.5;
  const tubeSize = pitch * 0.86;
  for (let i = 0; i < 72; i++) {
    const bank = i < 36 ? 0 : 1;
    const bit = i % 36;
    const col = bit % 12;
    const row = Math.floor(bit / 12) + bank * 3;
    positions.push(new THREE.Vector3((col - 5.5) * pitch, (2.5 - row) * pitch, 0));
  }
  const margin = mode === "wide" ? 1.15 : 0.85;
  return {
    positions,
    tubeSize,
    width: 12 * pitch + margin,
    height: 6 * pitch + margin * 1.55 + 0.95,
    depth: 0.95,
  };
}

function makePlate(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("no 2d context");
  g.fillStyle = "#3a2e1c";
  g.fillRect(0, 0, 2048, 512);
  g.strokeStyle = "#e6c27a";
  g.lineWidth = 28;
  g.strokeRect(28, 28, 1992, 456);
  g.fillStyle = "#fff4d8";
  g.textAlign = "center";
  g.font = "700 188px Liberation Sans, Helvetica, sans-serif";
  g.fillText("IBM  706", 1024, 230);
  g.fillStyle = "#f0d7a4";
  g.font = "500 78px Liberation Sans, Helvetica, sans-serif";
  g.fillText("ELECTROSTATIC STORAGE", 1024, 360);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  return tex;
}

function softwareRenderer(): boolean {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  const lose = gl.getExtension("WEBGL_lose_context");
  lose?.loseContext();
  return /swiftshader|llvmpipe|softpipe|software/i.test(name);
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export class TubeScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly group = new THREE.Group();
  readonly mode: LayoutMode;
  private readonly layout: Layout;
  private readonly atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  private readonly texture: THREE.DataTexture;
  private readonly heat: Float32Array;
  private readonly uniforms: {
    uAtlas: { value: THREE.Texture };
    uAtlasSize: { value: THREE.Vector2 };
    uBeam: { value: THREE.Vector2 };
    uBeamAmt: { value: number };
    uAccess: { value: THREE.Vector2 };
    uAccessBank: { value: number };
    uAccessAmt: { value: number };
    uDim: { value: number };
    uFailure: { value: number };
  };
  private readonly mesh: THREE.InstancedMesh;
  private sweep = 0;
  private shownZoom = 0;
  private accessAmt = 0;
  private accessSpot = new THREE.Vector2(-10, -10);
  private accessBank = -1;
  private focus = FOCUS_TUBE;
  private interactiveZoom = 0;
  private readonly tubeWorld: THREE.Vector3[] = [];

  readonly software: boolean;

  constructor(canvas: HTMLCanvasElement, mode: LayoutMode) {
    this.mode = mode;
    this.layout = buildLayout(mode);
    this.heat = new Float32Array(72 * 1024);
    this.software = softwareRenderer();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.software,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x070806, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);

    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 80);
    this.scene.fog = new THREE.FogExp2(0x070806, 0.008);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.22));
    const key = new THREE.DirectionalLight(0xfff4e2, 1.35);
    key.position.set(-6, 8, 10);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8ea0b4, 0.35);
    fill.position.set(8, -2, 6);
    this.scene.add(fill);

    this.group.rotation.y = mode === "wide" ? 0.07 : 0.05;
    this.scene.add(this.group);
    this.buildCabinet();

    this.texture = new THREE.DataTexture(this.atlas, ATLAS_W, ATLAS_H, THREE.RGBAFormat);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.texture.needsUpdate = true;

    this.uniforms = {
      uAtlas: { value: this.texture },
      uAtlasSize: { value: new THREE.Vector2(ATLAS_W, ATLAS_H) },
      uBeam: { value: new THREE.Vector2(0, 0) },
      uBeamAmt: { value: 0.8 },
      uAccess: { value: new THREE.Vector2(-10, -10) },
      uAccessBank: { value: -1 },
      uAccessAmt: { value: 0 },
      uDim: { value: 1 },
      uFailure: { value: 0 },
    };

    const geo = new THREE.PlaneGeometry(1, 1);
    const offs = new Float32Array(72 * 2);
    const banks = new Float32Array(72);
    for (let i = 0; i < 72; i++) {
      offs[i * 2] = (i % ATLAS_COLS) * 32;
      offs[i * 2 + 1] = Math.floor(i / ATLAS_COLS) * 32;
      banks[i] = i < 36 ? 0 : 1;
    }
    geo.setAttribute("aOff", new THREE.InstancedBufferAttribute(offs, 2));
    geo.setAttribute("aBank", new THREE.InstancedBufferAttribute(banks, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: phosphorVertex,
      fragmentShader: phosphorFragment,
      uniforms: this.uniforms,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, 72);
    this.mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 72; i++) {
      const p = this.layout.positions[i];
      if (!p) continue;
      dummy.position.copy(p);
      dummy.position.z = this.layout.depth / 2 + 0.03;
      dummy.scale.set(this.layout.tubeSize, this.layout.tubeSize, 1);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(28, 48),
      new THREE.MeshStandardMaterial({ color: 0x050605, roughness: 1, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -this.layout.height / 2 - 0.55;
    this.scene.add(floor);

    this.refreshWorld();
  }

  setSize(width: number, height: number, pixelRatio = 1): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setFocus(tube: number | null): void {
    this.focus = tube === null ? FOCUS_TUBE : tube;
    this.interactiveZoom = tube === null ? 0 : 1;
  }

  tubeAt(clientX: number, clientY: number, canvas: HTMLCanvasElement): number | null {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray.intersectObject(this.mesh);
    const id = hits[0]?.instanceId;
    return id === undefined ? null : id;
  }

  render(
    machine: Machine,
    events: BeamHit[],
    frame: DemoFrame | null,
    dt: number,
    interactiveZoom: number | null = null,
    snap = false,
  ): void {
    const failure = frame ? frame.failure : machine.mem.failure?.suppressRegen === true;
    const zoom = frame ? this.demoZoom(frame) : (interactiveZoom ?? this.interactiveZoom);
    if (snap) this.shownZoom = zoom;
    else this.shownZoom += (zoom - this.shownZoom) * (1 - Math.exp(-Math.max(0.0001, dt) * 3.2));
    this.focus = frame?.focusTube ?? this.focus;

    const decay = Math.exp(-dt * (failure ? 0.85 : 0.55));
    for (let i = 0; i < this.heat.length; i++) this.heat[i] = (this.heat[i] ?? 0) * decay;

    if (!failure) {
      this.sweep = (this.sweep + dt * 70) % 1024;
      const spot = Math.floor(this.sweep) & 1023;
      for (let tube = 0; tube < 72; tube++) {
        const i = tube * 1024 + spot;
        this.heat[i] = Math.min(1, (this.heat[i] ?? 0) + 0.55);
      }
      this.uniforms.uBeam.value.set(spot & 31, spot >> 5);
      this.uniforms.uBeamAmt.value = 0.95;
    } else {
      this.uniforms.uBeamAmt.value = 0.15;
    }

    for (const ev of events) {
      if (ev.kind === "regen") continue;
      const boost = ev.kind === "write" ? 1 : ev.kind === "fetch" ? 0.28 : 0.8;
      const base = ev.bank * 36;
      for (let b = 0; b < 36; b++) {
        const i = (base + b) * 1024 + ev.spot;
        this.heat[i] = Math.min(1, (this.heat[i] ?? 0) + boost);
      }
      if (ev.kind === "read" || ev.kind === "write") {
        this.accessSpot.set(ev.spot & 31, ev.spot >> 5);
        this.accessBank = ev.bank;
        this.accessAmt = 1;
      }
    }
    this.accessAmt *= Math.exp(-dt * 5.5);
    this.uniforms.uAccess.value.copy(this.accessSpot);
    this.uniforms.uAccessBank.value = this.accessBank;
    this.uniforms.uAccessAmt.value = this.accessAmt;
    this.uniforms.uDim.value = failure ? 0.72 : 1;
    this.uniforms.uFailure.value = failure ? 1 : 0;

    if (!failure) this.spillMarks.clear();
    else {
      for (const spill of machine.mem.spills) this.spillMarks.add(spill.word * 36 + spill.bit);
    }
    this.writeAtlas(machine.mem.words, machine.mem.disturb, machine.mem.failure?.ratio ?? 8);
    this.texture.needsUpdate = true;
    this.placeCamera(this.shownZoom);
    this.renderer.render(this.scene, this.camera);
  }

  private demoZoom(frame: DemoFrame): number {
    if (frame.shot === "wide") return 0;
    if (frame.shot === "approach") return smooth(frame.u) * 0.42;
    if (frame.shot === "tube") return 0.42 + smooth(frame.u) * 0.58;
    if (frame.shot === "spill" || frame.shot === "hold") return 1;
    return 1 - smooth(frame.u) * 0.38;
  }

  private placeCamera(zoom: number): void {
    const wide = this.widePose();
    const close = this.closePose();
    const z = smooth(zoom);
    this.camera.position.lerpVectors(wide.pos, close.pos, z);
    const target = wide.target.clone().lerp(close.target, z);
    this.camera.lookAt(target);
  }

  private widePose(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const dist = this.fitDistance(this.layout.width * 1.04, this.layout.height * 1.18, 0.9);
    const pos = new THREE.Vector3(dist * 0.04, dist * 0.035, dist);
    const target = new THREE.Vector3(0, 0, 0);
    return { pos, target };
  }

  private closePose(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const local = this.tubeWorld[this.focus]?.clone() ?? new THREE.Vector3();
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
    const dist = this.fitDistance(this.layout.tubeSize, this.layout.tubeSize, 0.96);
    const pos = local.clone().add(normal.multiplyScalar(dist));
    if (this.camera.aspect > 1.35) {
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion).normalize();
      pos.add(side.multiplyScalar(dist * 0.28));
    }
    return { pos, target: local };
  }

  private fitDistance(worldW: number, worldH: number, fill: number): number {
    const fov = (this.camera.fov * Math.PI) / 180;
    const aspect = Math.max(0.3, this.camera.aspect);
    const t = Math.tan(fov / 2);
    const distW = worldW / fill / (2 * t * aspect);
    const distH = worldH / fill / (2 * t);
    return Math.max(distW, distH);
  }

  private refreshWorld(): void {
    this.tubeWorld.length = 0;
    const v = new THREE.Vector3();
    for (let i = 0; i < 72; i++) {
      v.set(0, 0, 0);
      this.mesh.getMatrixAt(i, dummyMatrix);
      v.setFromMatrixPosition(dummyMatrix);
      this.group.localToWorld(v);
      this.tubeWorld.push(v.clone());
    }
  }

  private spillMarks = new Set<number>();

  private writeAtlas(words: Word[], disturb: number[], ratio: number): void {
    const data = this.atlas;
    const safeRatio = Math.max(1, ratio);
    const spilled = this.spillMarks;
    for (let tube = 0; tube < 72; tube++) {
      const bank = tube < 36 ? 0 : 1;
      const bit = tube % 36;
      const ax = (tube % ATLAS_COLS) * 32;
      const ay = Math.floor(tube / ATLAS_COLS) * 32;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const spot = y * 32 + x;
          const word = words[bank * 1024 + spot] ?? 0n;
          const px = ax + x;
          const py = ay + y;
          const o = (py * ATLAS_W + px) * 4;
          data[o] = bitOn(word, bit) ? 255 : 0;
          data[o + 1] = Math.round(Math.min(1, this.heat[tube * 1024 + spot] ?? 0) * 255);
          let d = (disturb[bank * 1024 + spot] ?? 0) / safeRatio;
          const wordIndex = bank * 1024 + spot;
          if (spilled.has(wordIndex * 36 + bit)) d = Math.max(d, 1);
          data[o + 2] = Math.round(Math.min(1, d) * 255);
          data[o + 3] = 255;
        }
      }
    }
  }

  private buildCabinet(): void {
    const { width: w, height: h, depth: d } = this.layout;
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: 0x6d746f,
        metalness: 0.62,
        roughness: 0.38,
      }),
    );
    this.group.add(shell);

    const inset = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.94, h * 0.86, 0.06),
      new THREE.MeshStandardMaterial({
        color: 0x141816,
        metalness: 0.35,
        roughness: 0.8,
        emissive: 0x12321c,
        emissiveIntensity: 0.45,
      }),
    );
    inset.position.z = d / 2 - 0.01;
    this.group.add(inset);

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(4.2, w * 0.62), 0.72),
      new THREE.MeshBasicMaterial({ map: makePlate() }),
    );
    plate.position.set(0, h / 2 - 0.55, d / 2 + 0.12);
    plate.renderOrder = 2;
    this.group.add(plate);
  }
}

const dummyMatrix = new THREE.Matrix4();
