import { describe, expect, it } from "vitest";
import { decodeInstruction } from "../src/core/word";
import { Machine } from "../src/core/machine";
import { SQUARE_COUNT, SQUARE_SUM, squaresProgram, tableWord } from "../src/core/program";

describe("table of squares", () => {
  it("stores 1² through 32² and leaves their sum in the accumulator", () => {
    const machine = new Machine();
    const steps = machine.run();
    expect(machine.cpu.halted).toBe(true);
    expect(steps).toBeLessThan(5000);
    const base = tableWord();
    for (let n = 1; n <= SQUARE_COUNT; n++) {
      expect(machine.word(base + n - 1)).toBe(BigInt(n * n));
    }
    expect(machine.acValue()).toBe(BigInt(SQUARE_SUM));
    expect(machine.word((squaresProgram().labels.get("acc") ?? 0) >> 1)).toBe(BigInt(SQUARE_SUM));

    const store = decodeInstruction(machine.mem.getHalf(squaresProgram().labels.get("store_sq") ?? 0));
    expect(store.address).toBe((squaresProgram().labels.get("table") ?? 0) + SQUARE_COUNT * 2);
  });

  it("a starved tube changes the sum by one, and regeneration would only have preserved the damage", () => {
    const machine = new Machine();
    machine.run();
    const base = tableWord();
    const hot = base + 15;
    machine.setFailure({ ratio: 8, bit: 35, suppressRegen: true });
    for (let i = 0; i < 8 && machine.mem.spills.length < 1; i++) {
      machine.mem.consult(hot);
    }
    expect(machine.mem.spills).toHaveLength(1);
    expect(machine.mem.spills[0]?.word).toBe(hot + 1);
    machine.setFailure(null);
    machine.restoreExcept(base, SQUARE_COUNT);
    machine.jump("sum");
    machine.run();
    expect(machine.word(hot + 1)).toBe(288n);
    expect(machine.acValue()).toBe(BigInt(SQUARE_SUM - 1));
  });
});
