import { describe, expect, it } from "vitest";
import { Memory } from "../src/core/memory";
import { bitOn, fromInteger } from "../src/core/word";

describe("electrostatic memory", () => {
  it("regenerates one spot on both banks and clears splash", () => {
    const mem = new Memory();
    mem.failure = { ratio: 4, bit: 35, suppressRegen: false };
    mem.consult(10);
    expect(mem.disturb[11]).toBe(2);
    mem.regenerate(1);
    expect(mem.regenSpot).toBe(1);
    expect(mem.disturb[0]).toBe(0);
    expect(mem.disturb[1024]).toBe(0);
    expect(mem.beam.some((b) => b.kind === "regen" && b.bank === 1)).toBe(true);
  });

  it("flips the dash-direction neighbor first and does not heal it", () => {
    const mem = new Memory();
    mem.words[20] = fromInteger(289n);
    mem.failure = { ratio: 8, bit: 35, suppressRegen: true };
    expect(bitOn(mem.words[20] ?? 0n, 35)).toBe(1);
    for (let i = 0; i < 3; i++) mem.consult(19);
    expect(mem.spills).toHaveLength(0);
    mem.consult(19);
    expect(mem.spills).toHaveLength(1);
    expect(mem.spills[0]).toMatchObject({ word: 20, bit: 35, from: 1, to: 0 });
    expect(bitOn(mem.words[20] ?? 0n, 35)).toBe(0);
    mem.failure = { ratio: 8, bit: 35, suppressRegen: false };
    mem.regenerate(1024);
    expect(bitOn(mem.words[20] ?? 0n, 35)).toBe(0);
  });

  it("does not splash while failure mode is off", () => {
    const mem = new Memory();
    mem.words[4] = fromInteger(1n);
    for (let i = 0; i < 30; i++) mem.consult(3);
    expect(mem.spills).toHaveLength(0);
    expect(mem.words[4]).toBe(1n);
  });
});
