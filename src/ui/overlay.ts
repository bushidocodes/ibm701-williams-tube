import { disassemble } from "../core/isa";
import type { Machine } from "../core/machine";
import { decodeInstruction } from "../core/word";
import type { DemoFrame } from "../demo/director";

export interface Overlay {
  update(machine: Machine, frame: DemoFrame | null, demo: boolean, running: boolean, failure: boolean): void;
  setZoomed(on: boolean, label: string): void;
  setSound(on: boolean): void;
  onRun: (running: boolean) => void;
  onStep: () => void;
  onReset: () => void;
  onSpeed: (perSecond: number) => void;
  onFailure: (on: boolean) => void;
  onConsult: () => void;
  onWide: () => void;
  onSound: () => void;
  onSources: () => void;
}

function lampRow(count: number, gaps: number[]): HTMLElement {
  const row = document.createElement("div");
  row.className = "lamps";
  for (let i = 0; i < count; i++) {
    const lamp = document.createElement("i");
    if (gaps.includes(i)) lamp.classList.add("gap");
    row.appendChild(lamp);
  }
  return row;
}

function paintLamps(row: HTMLElement, bits: number[]): void {
  const nodes = row.children;
  for (let i = 0; i < bits.length && i < nodes.length; i++) {
    nodes[i]?.classList.toggle("on", bits[i] === 1);
  }
}

function acBits(sign: number, mag: bigint): number[] {
  const bits = [sign, Number((mag >> 36n) & 1n), Number((mag >> 35n) & 1n)];
  for (let pos = 1; pos <= 35; pos++) bits.push(Number((mag >> BigInt(35 - pos)) & 1n));
  return bits;
}

function mqBits(sign: number, mag: bigint): number[] {
  const bits = [sign];
  for (let pos = 1; pos <= 35; pos++) bits.push(Number((mag >> BigInt(35 - pos)) & 1n));
  return bits;
}

function commas(n: bigint): string {
  const neg = n < 0n;
  const digits = (neg ? -n : n).toString();
  return (neg ? "−" : "") + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function mountOverlay(root: HTMLElement): Overlay {
  root.innerHTML = `
    <header id="top">
      <div class="wordmark">IBM 701</div>
      <div class="sub">Type 706 electrostatic storage</div>
    </header>
    <div id="monitor" hidden>
      <span class="corner tl"></span><span class="corner tr"></span>
      <span class="corner bl"></span><span class="corner br"></span>
      <div class="monitor-tag"><b>Storage monitor</b><em id="monitor-meta"></em></div>
    </div>
    <div id="caption" hidden><div class="caption-inner"><div class="kicker"></div><div class="line"></div></div></div>
    <div id="answer" hidden><span class="answer-kicker">Accumulator</span><b></b></div>
    <aside id="regs">
      <div class="reg"><span>AC</span><div id="ac-lamps"></div><em id="ac-num"></em></div>
      <div class="reg"><span>MQ</span><div id="mq-lamps"></div><em id="mq-num"></em></div>
      <div class="reg meta"><span>IC</span><em id="ic"></em><span>OP</span><em id="op"></em><i id="ov" class="pilot">OV</i><i id="run" class="pilot">RUN</i></div>
    </aside>
    <footer id="controls">
      <button type="button" id="btn-run">Run</button>
      <button type="button" id="btn-step">Step</button>
      <button type="button" id="btn-reset">Reset</button>
      <label class="speed">Speed <input id="speed" type="range" min="0" max="1000" value="485" /><em id="speed-read">40 /s</em></label>
      <label class="check"><input id="fail" type="checkbox" /> Read-around</label>
      <button type="button" id="btn-consult">Consult spot</button>
      <button type="button" id="btn-wide">Full bank</button>
      <button type="button" id="btn-sound">Sound off</button>
      <button type="button" id="btn-sources">Sources</button>
    </footer>
    <div id="sources" hidden>
      <div class="sheet">
        <h2>What you are looking at</h2>
        <p>The IBM 701 kept 2,048 36-bit words on 72 Williams tubes, 1,024 bits each, in the Type 706 electrostatic storage unit. A dot and a dash are the two charge patterns. Reading destroys the charge, so every read rewrites it, and extra regeneration cycles run between instructions.</p>
        <p>This program has no index registers. It rewrites its own store address, leaves 1² through 32² in memory, and stops with their sum, 11,440, in the accumulator.</p>
        <p>Read-around is the failure the sweep was built to prevent: consult one spot too often and a neighbor flips. Regeneration rewrites whatever is still there. It does not heal a bit already lost. The IBM 737 core storage, announced in 1954, removed the refresh cycles. Addition went from 60 microseconds to 36.</p>
        <p class="links">Citations and the list of simplifications are in docs/HISTORY.md.</p>
        <button type="button" id="btn-close-sources">Close</button>
      </div>
    </div>
  `;

  const acLamps = lampRow(38, [1, 3]);
  acLamps.id = "ac-lamps";
  root.querySelector("#ac-lamps")?.replaceWith(acLamps);
  const mqLamps = lampRow(36, [1]);
  mqLamps.id = "mq-lamps";
  root.querySelector("#mq-lamps")?.replaceWith(mqLamps);

  const ui: Overlay = {
    onRun: () => {},
    onStep: () => {},
    onReset: () => {},
    onSpeed: () => {},
    onFailure: () => {},
    onConsult: () => {},
    onWide: () => {},
    onSound: () => {},
    onSources: () => {},
    setZoomed(on, label) {
      const mon = root.querySelector("#monitor") as HTMLElement;
      mon.hidden = !on;
      const meta = root.querySelector("#monitor-meta") as HTMLElement;
      meta.textContent = label;
    },
    setSound(on) {
      const btn = root.querySelector("#btn-sound") as HTMLButtonElement;
      btn.textContent = on ? "Sound on" : "Sound off";
    },
    update(machine, frame, demo, running, failure) {
      paintLamps(root.querySelector("#ac-lamps") as HTMLElement, acBits(machine.cpu.acSign, machine.cpu.acMag));
      paintLamps(root.querySelector("#mq-lamps") as HTMLElement, mqBits(machine.cpu.mqSign, machine.cpu.mqMag));
      (root.querySelector("#ac-num") as HTMLElement).textContent = commas(machine.acValue());
      (root.querySelector("#mq-num") as HTMLElement).textContent = commas(machine.mqValue());
      (root.querySelector("#ic") as HTMLElement).textContent = machine.cpu.ic.toString().padStart(4, "0");
      const dec = decodeInstruction(machine.mem.getHalf(machine.cpu.ic));
      (root.querySelector("#op") as HTMLElement).textContent = disassemble(dec.sign, dec.opcode, dec.address);
      root.querySelector("#ov")?.classList.toggle("on", machine.cpu.overflow);
      root.querySelector("#run")?.classList.toggle("on", running && !machine.cpu.halted);
      root.querySelector("#run")?.classList.toggle("halt", machine.cpu.halted);

      const cap = root.querySelector("#caption") as HTMLElement;
      const inner = cap.querySelector(".caption-inner") as HTMLElement;
      if (frame?.caption) {
        cap.hidden = false;
        const key = frame.caption.kicker + frame.caption.line;
        if (inner.dataset.key !== key) {
          inner.dataset.key = key;
          (inner.querySelector(".kicker") as HTMLElement).textContent = frame.caption.kicker;
          (inner.querySelector(".line") as HTMLElement).textContent = frame.caption.line;
          inner.style.animation = "none";
          void inner.offsetWidth;
          inner.style.animation = "";
        }
      } else {
        cap.hidden = true;
      }

      const ans = root.querySelector("#answer") as HTMLElement;
      if (frame?.answer) {
        ans.hidden = false;
        ans.classList.toggle("bad", frame.answer.bad);
        (ans.querySelector("b") as HTMLElement).textContent = frame.answer.text;
      } else {
        ans.hidden = true;
      }

      const controls = root.querySelector("#controls") as HTMLElement;
      const regs = root.querySelector("#regs") as HTMLElement;
      const liveDemo = demo && frame !== null && !frame.done;
      controls.hidden = liveDemo;
      regs.classList.toggle("dim", liveDemo && frame.t < 22);
      document.body.dataset.demo = demo ? "1" : "0";
      document.body.dataset.demoDone = frame?.done ? "1" : "0";
      document.body.dataset.phase = frame?.shot ?? "interactive";
      (root.querySelector("#fail") as HTMLInputElement).checked = failure;
      (root.querySelector("#btn-run") as HTMLButtonElement).textContent = running ? "Pause" : "Run";
    },
  };

  const speed = root.querySelector("#speed") as HTMLInputElement;
  const speedRead = root.querySelector("#speed-read") as HTMLElement;
  const rateFromSlider = (v: number) => Math.max(1, Math.round(Math.pow(10, v / 1000 * 3.3)));
  speed.addEventListener("input", () => {
    const rate = rateFromSlider(Number(speed.value));
    speedRead.textContent = `${rate} /s`;
    ui.onSpeed(rate);
  });
  speedRead.textContent = `${rateFromSlider(Number(speed.value))} /s`;

  root.querySelector("#btn-run")?.addEventListener("click", () => {
    const running = (root.querySelector("#btn-run") as HTMLButtonElement).textContent !== "Pause";
    ui.onRun(running);
  });
  root.querySelector("#btn-step")?.addEventListener("click", () => ui.onStep());
  root.querySelector("#btn-reset")?.addEventListener("click", () => ui.onReset());
  root.querySelector("#btn-consult")?.addEventListener("click", () => ui.onConsult());
  root.querySelector("#btn-wide")?.addEventListener("click", () => ui.onWide());
  root.querySelector("#btn-sound")?.addEventListener("click", () => ui.onSound());
  root.querySelector("#btn-sources")?.addEventListener("click", () => {
    (root.querySelector("#sources") as HTMLElement).hidden = false;
  });
  root.querySelector("#btn-close-sources")?.addEventListener("click", () => {
    (root.querySelector("#sources") as HTMLElement).hidden = true;
  });
  root.querySelector("#fail")?.addEventListener("change", (ev) => {
    ui.onFailure((ev.target as HTMLInputElement).checked);
  });

  return ui;
}
