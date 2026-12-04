import { createDirector, type DemoFrame, type Director } from "./demo/director";

declare global {
  interface Window {
    /** Present only with `?demo=1&record=1`. Advances the demo by `dt` seconds and paints one frame. */
    __ibm701Frame?: (dt: number) => number;
  }
}
import { Machine } from "./core/machine";
import { tableWord } from "./core/program";
import { TubeScene } from "./render/scene";
import { createAudio } from "./ui/audio";
import { mountOverlay } from "./ui/overlay";

const params = new URLSearchParams(location.search);
const square = params.get("aspect") === "square";
const seekTo = params.has("t") ? Number(params.get("t")) : null;
let demo = params.get("demo") === "1";
let frozen = demo && seekTo !== null && Number.isFinite(seekTo);

const stage = document.querySelector("#stage") as HTMLElement;
const canvas = document.querySelector("#view") as HTMLCanvasElement;
const hud = document.querySelector("#hud") as HTMLElement;
document.body.dataset.aspect = square ? "square" : "wide";

const machine = new Machine();
const director: Director | null = demo ? createDirector(machine) : null;
const audio = createAudio();
const ui = mountOverlay(hud);

let scene: TubeScene;
try {
  scene = new TubeScene(canvas, square ? "square" : "wide");
} catch (err) {
  hud.innerHTML = `<p class="boot-error">WebGL failed to start. ${err instanceof Error ? err.message : ""}</p>`;
  throw err;
}

let running = false;
let speed = Math.max(1, Math.round(10 ** ((485 / 1000) * 3.3)));
let failure = false;
let zoomTube: number | null = null;
let last = performance.now();
let frameView: DemoFrame | null = null;

if (director && seekTo !== null && Number.isFinite(seekTo)) {
  frameView = director.seek(seekTo);
}

function fit(): void {
  const target = square ? 1 : 16 / 9;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let w = vw;
  let h = vw / target;
  if (h > vh) {
    h = vh;
    w = vh * target;
  }
  stage.style.width = `${w}px`;
  stage.style.height = `${h}px`;
  const ratio = scene.software ? 0.75 : demo ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  scene.setSize(w, h, ratio);
}

function tubeLabel(index: number): string {
  const bank = index < 36 ? 0 : 1;
  const bit = index % 36;
  const name = bit === 0 ? "sign" : bit === 35 ? "least significant bit" : `magnitude position ${bit}`;
  const words = bank === 0 ? "words 0–1023" : "words 1024–2047";
  return `Bank ${bank}  ·  bit ${bit}  ·  ${name}  ·  ${words}`;
}

function setZoom(index: number | null): void {
  zoomTube = index;
  scene.setFocus(index);
  ui.setZoomed(index !== null, index === null ? "" : tubeLabel(index));
}

ui.onRun = (next) => {
  demo = false;
  frozen = false;
  running = next;
  if (machine.cpu.halted && next) machine.reset();
};
ui.onStep = () => {
  demo = false;
  frozen = false;
  running = false;
  if (!machine.cpu.halted) machine.step();
};
ui.onReset = () => {
  demo = false;
  frozen = false;
  running = false;
  failure = false;
  machine.setFailure(null);
  machine.reset();
  setZoom(null);
};
ui.onSpeed = (n) => {
  speed = n;
};
ui.onFailure = (on) => {
  failure = on;
  machine.setFailure(on ? { ratio: 8, bit: 35, suppressRegen: true } : null);
};
ui.onConsult = () => {
  failure = true;
  machine.setFailure({ ratio: 8, bit: 35, suppressRegen: true });
  const hot = tableWord() + 15;
  const before = machine.mem.spills.length;
  for (let i = 0; i < 6 && machine.mem.spills.length === before; i++) machine.mem.consult(hot);
  setZoom(35);
};
ui.onWide = () => setZoom(null);
ui.onSound = () => ui.setSound(audio.toggle());

window.addEventListener("resize", fit);
fit();

window.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") {
    demo = false;
    frozen = false;
    setZoom(null);
  } else if (ev.key === " ") {
    ev.preventDefault();
    ui.onRun(!running);
  } else if (ev.key === "s" || ev.key === "S") ui.onStep();
  else if (ev.key === "r" || ev.key === "R") ui.onReset();
  else if (ev.key === "f" || ev.key === "F") ui.onFailure(!failure);
  else if (ev.key === "m" || ev.key === "M") setZoom(zoomTube === null ? 35 : null);
});

canvas.addEventListener("click", (ev) => {
  const id = scene.tubeAt(ev.clientX, ev.clientY, canvas);
  if (id === null) return;
  demo = false;
  frozen = false;
  setZoom(id);
});

const record = params.get("record") === "1" && director !== null;
let hold = record;

function paintDemo(dt: number, snap: boolean): void {
  if (!director || !frameView) return;
  const events = machine.mem.beam.splice(0);
  scene.render(machine, events, frameView, dt, null, snap);
  ui.update(machine, frameView, true, false, frameView.failure);
  const close =
    frameView.shot === "tube" || frameView.shot === "spill" || frameView.shot === "hold" || frameView.shot === "pull";
  ui.setZoomed(close && frameView.u > 0.35, tubeLabel(frameView.focusTube));
}

if (director && record) {
  window.__ibm701Frame = (dt: number) => {
    frameView = director.tick(dt);
    paintDemo(dt, true);
    return frameView.t;
  };
}

function tick(now: number): void {
  if (hold) {
    requestAnimationFrame(tick);
    return;
  }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const snap = frameView !== null && frozen;

  if (demo && director && !frozen) frameView = director.tick(dt);
  else if (!demo && running) {
    const n = Math.max(1, Math.round(speed * dt));
    const before = machine.cpu.steps;
    for (let i = 0; i < n && !machine.cpu.halted; i++) machine.step();
    if (audio.enabled && machine.cpu.steps !== before) audio.click();
  }

  if (demo && frameView) paintDemo(snap ? 0 : dt, snap);
  else {
    const events = machine.mem.beam.splice(0);
    const zoom = zoomTube === null ? 0 : 1;
    scene.render(machine, events, null, snap ? 0 : dt, zoom, snap);
    ui.update(machine, null, false, running, failure);
  }
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
