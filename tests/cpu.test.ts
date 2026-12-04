import { describe, expect, it } from "vitest";
import { assemble } from "../src/core/asm";
import { Cpu } from "../src/core/cpu";
import { decodeInstruction } from "../src/core/word";
import { Memory } from "../src/core/memory";
import { Op } from "../src/core/isa";

function run(source: string, max = 10000): Cpu {
  const image = assemble(source);
  const cpu = new Cpu(new Memory(image.words));
  cpu.run(max);
  return cpu;
}

describe("arithmetic and control", () => {
  it("runs Rochkind's 2 + 3 and leaves 5 in the MQ", () => {
    // Programming the IBM 701 Emulator, Marc Rochkind: −RADD 4, −ADD 6, L RIGHT 35, STOP.
    const cpu = run(`
      -radd four
      -add six
      +lright 35
      +stop 0
      .org 4
      four: .word 2
      six: .word 3
    `);
    expect(cpu.halted).toBe(true);
    expect(cpu.mqInteger()).toBe(5n);
    expect(cpu.acInteger()).toBe(0n);
    // L RIGHT 35: K = ceil(35/8) = 5, so 12×(1+5) = 72 µs, above the 48 µs minimum.
    expect(cpu.microseconds).toBe(60 + 60 + 72);
  });

  it("keeps a negative zero and lets TR+ ignore the magnitude", () => {
    const cpu = run(`
      -rsub one
      -add one
      +tr+ plus
      +tr0 zero
      +stop 1
      plus: +stop 2
      zero: +stop 3
      .org 40
      one: .word 1
    `);
    expect(cpu.acMag).toBe(0n);
    expect(cpu.acSign).toBe(1);
    expect(cpu.ic).toBe(3);
  });

  it("sets the overflow indicator and TR OV clears it", () => {
    const cpu = run(`
      -radd big
      -add big
      +trov hit
      +stop 0
      hit: +stop 9
      .org 20
      big: .word ${1n << 34n}
    `);
    expect(cpu.halted).toBe(true);
    expect(cpu.ic).toBe(9);
    expect(cpu.overflow).toBe(false);
    expect(cpu.acMag).toBe(1n << 35n);
  });

  it("does not store P or Q", () => {
    const cpu = run(`
      -radd big
      -add big
      -store slot
      +stop 0
      .org 20
      big: .word ${1n << 34n}
      slot: .word 0
    `);
    const image = assemble(`
      -radd big
      -add big
      -store slot
      +stop 0
      .org 20
      big: .word ${1n << 34n}
      slot: .word 0
    `);
    const slot = (image.labels.get("slot") ?? 0) >> 1;
    expect(cpu.mem.words[slot]).toBe(0n);
    expect(cpu.acMag).toBe(1n << 35n);
  });

  it("multiplies MQ by memory into a 70-bit product", () => {
    const cpu = run(`
      -ldmq six
      -mpy seven
      +stop 0
      .org 20
      six: .word -6
      seven: .word 7
    `);
    expect(cpu.acInteger()).toBe(0n);
    expect(cpu.mqInteger()).toBe(-42n);
    expect(cpu.freeGames).toBe(11);
  });

  it("omits regeneration time on the twelve instructions after a multiply", () => {
    const image = assemble(`
      -ldmq six
      -mpy seven
      -add six
      +stop 0
      .org 20
      six: .word 6
      seven: .word 7
    `);
    const cpu = new Cpu(new Memory(image.words));
    cpu.step();
    cpu.step();
    const add = cpu.step();
    expect(add.op).toBe(Op.ADD);
    expect(add.us).toBe(36);
    expect(cpu.freeGames).toBe(11);
  });

  it("divides a 70-bit numerator and rounds on MQ position 1", () => {
    const cpu = run(`
      -ldmq num
      -div den
      +stop 0
      .org 20
      num: .word 100
      den: .word 7
    `);
    expect(cpu.mqInteger()).toBe(14n);
    expect(cpu.acInteger()).toBe(2n);

    const rounded = run(`
      -ldmq mq
      -radd ac
      +rnd 0
      +stop 0
      .org 20
      mq: .word ${1n << 34n}
      ac: .word 10
    `);
    expect(rounded.acInteger()).toBe(11n);
  });

  it("refuses a divide whose divisor does not exceed the accumulator", () => {
    const cpu = run(`
      -radd num
      -div den
      +stop 0
      .org 20
      num: .word 100
      den: .word 7
    `);
    expect(cpu.overflow).toBe(true);
    expect(cpu.acInteger()).toBe(100n);
  });

  it("patches an address with STORE A", () => {
    const image = assemble(`
      +radd target
      -sub two
      +storea target
      +stop 0
      .org 20
      target:
          -store 100
      .org 22
      two: .word 524288
    `);
    const cpu = new Cpu(new Memory(image.words));
    cpu.run();
    const at = image.labels.get("target") ?? 0;
    const inst = decodeInstruction(cpu.mem.getHalf(at));
    expect(inst.opcode).toBe(Op.STORE);
    expect(inst.sign).toBe(1);
    expect(inst.address).toBe(102);
  });

  it("extracts zeros from the accumulator into memory", () => {
    const cpu = run(`
      -radd mask
      -extr cell
      +stop 0
      .org 20
      mask: .word 1
      cell: .word 7
    `);
    const image = assemble(`
      -radd mask
      -extr cell
      +stop 0
      .org 20
      mask: .word 1
      cell: .word 7
    `);
    const cell = (image.labels.get("cell") ?? 0) >> 1;
    expect(cpu.mem.words[cell]).toBe(1n);
  });

  it("shifts the accumulator without touching the MQ", () => {
    const cpu = run(`
      -radd five
      +aleft 2
      +stop 0
      .org 10
      five: .word 5
    `);
    expect(cpu.acInteger()).toBe(20n);
    expect(cpu.mqInteger()).toBe(0n);
  });
});
