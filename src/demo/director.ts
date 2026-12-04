import { Machine } from "../core/machine";
import { SQUARE_SUM, tableWord } from "../core/program";

export const DEMO_SECONDS = 58;
export const FOCUS_TUBE = 35;

export type ShotId = "wide" | "approach" | "tube" | "spill" | "hold" | "pull";

export interface Caption {
  kicker: string;
  line: string;
}

export interface DemoFrame {
  t: number;
  shot: ShotId;
  /** 0–1 blend inside the shot. */
  u: number;
  caption: Caption | null;
  answer: { text: string; bad: boolean } | null;
  failure: boolean;
  done: boolean;
  focusTube: number;
}

const HAMMER_AT = [37.15, 38.05, 38.95, 39.85];

function commas(n: bigint): string {
  const neg = n < 0n;
  const digits = (neg ? -n : n).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return neg ? `−${grouped}` : grouped;
}

function shotAt(t: number): { shot: ShotId; u: number } {
  if (t < 8) return { shot: "wide", u: t / 8 };
  if (t < 18) return { shot: "approach", u: (t - 8) / 10 };
  if (t < 35.8) return { shot: "tube", u: Math.min(1, (t - 18) / 7.5) };
  if (t < 45.6) return { shot: "spill", u: Math.min(1, (t - 35.8) / 4) };
  if (t < 52.6) return { shot: "hold", u: (t - 45.6) / 7 };
  return { shot: "pull", u: Math.min(1, (t - 52.6) / 5.4) };
}

function captionAt(t: number, bad: bigint | null): Caption | null {
  if (t < 0.35 || t >= DEMO_SECONDS) return null;
  if (t < 6.15) {
    return {
      kicker: "IBM 701  ·  Defense Calculator",
      line: "2,048 words of 36 bits, held as charge on 72 Williams tubes.",
    };
  }
  if (t < 12.15) {
    return {
      kicker: "One tube, one bit",
      line: "Each 3-inch tube keeps 1,024 spots. Two banks. One spot is refreshed on every tube together.",
    };
  }
  if (t < 19.15) {
    return {
      kicker: "Dot and dash",
      line: "A dot is 0. A dash — the beam pulled sideways — is 1. Reading the charge writes it back.",
    };
  }
  if (t < 28.15) {
    return {
      kicker: "No index registers",
      line: "The program stores 1² through 32² by rewriting its own address, then adds the table.",
    };
  }
  if (t < 35.7) {
    return {
      kicker: "Sum of squares",
      line: "1² + … + 32² = 11,440, sitting in the accumulator.",
    };
  }
  if (t < 45.5) {
    return bad === null
      ? {
          kicker: "Read-around",
          line: "The beam rests on one spot. Secondary electrons crawl into the next dash.",
        }
      : {
          kicker: "Read-around",
          line: `One neighbor flipped. The sum is now ${commas(bad)}.`,
        };
  }
  if (t < 52.7) {
    return {
      kicker: "Why the sweep existed",
      line: "Regeneration rewrote every spot in time. The 737’s cores, in 1954, made that tax unnecessary.",
    };
  }
  return {
    kicker: "Charge, rewritten, remembered",
    line: "Add took 60 microseconds with tubes. With core memory, 36.",
  };
}

/**
 * Wall-clock is the only input. Machine effects are functions of t, so a
 * single jump to time T matches stepping there in small slices.
 */
export function createDirector(machine = new Machine()) {
  let t = 0;
  let exec = 0;
  let mainDone = false;
  let snap: ReturnType<Machine["snapshot"]> | null = null;
  let hammered = 0;
  let resummed = false;
  let restored = false;
  let bad: bigint | null = null;

  const resetMachine = () => {
    machine.reset();
    t = 0;
    exec = 0;
    mainDone = false;
    snap = null;
    hammered = 0;
    resummed = false;
    restored = false;
    bad = null;
  };

  const advanceMachine = () => {
    if (!mainDone && t >= 13.2) {
      const target = Math.max(0, Math.floor((t - 13.2) * 100));
      while (exec < target && !machine.cpu.halted) {
        machine.step();
        exec += 1;
      }
      if (machine.cpu.halted) {
        snap = machine.snapshot();
        mainDone = true;
      }
    }
    if (!mainDone && t >= 26) {
      machine.run();
      snap = machine.snapshot();
      mainDone = true;
    }
    if (mainDone && t >= HAMMER_AT[0]!) {
      if (hammered === 0) {
        machine.setFailure({ ratio: 8, bit: 35, suppressRegen: true });
      }
      const hot = tableWord() + 15;
      while (hammered < HAMMER_AT.length && t >= (HAMMER_AT[hammered] ?? Infinity)) {
        machine.mem.consult(hot);
        hammered += 1;
      }
    }
    if (mainDone && !resummed && t >= 41.3) {
      machine.setFailure(null);
      machine.restoreExcept(tableWord(), 32);
      machine.jump("sum");
      machine.run();
      bad = machine.acValue();
      resummed = true;
    }
    if (!restored && snap && t >= 46.4) {
      machine.setFailure(null);
      machine.restore(snap);
      restored = true;
    }
  };

  const frame = (): DemoFrame => {
    const { shot, u } = shotAt(t);
    const showAnswer = t >= 29 && t < DEMO_SECONDS;
    let answer: DemoFrame["answer"] = null;
    if (showAnswer) {
      const value = resummed && !restored && bad !== null ? bad : BigInt(SQUARE_SUM);
      answer = { text: commas(value), bad: resummed && !restored };
    }
    return {
      t,
      shot,
      u,
      caption: captionAt(t, resummed && !restored ? bad : null),
      answer,
      failure: t >= 36.6 && t < 46.4,
      done: t >= DEMO_SECONDS,
      focusTube: FOCUS_TUBE,
    };
  };

  return {
    machine,
    reset: resetMachine,
    tick(dt: number): DemoFrame {
      t += Math.max(0, dt);
      advanceMachine();
      return frame();
    },
    seek(time: number): DemoFrame {
      resetMachine();
      t = 0;
      t += Math.max(0, time);
      advanceMachine();
      return frame();
    },
    frame,
  };
}

export type Director = ReturnType<typeof createDirector>;
