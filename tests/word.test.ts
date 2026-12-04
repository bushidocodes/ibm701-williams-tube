import { describe, expect, it } from "vitest";
import {
  addressFieldFromMag,
  bitOn,
  decodeInstruction,
  encodeInstruction,
  flipBit,
  fromInteger,
  fullWordIndex,
  halfToOperand,
  packWord,
  toInteger,
  wordLocation,
} from "../src/core/word";

describe("words", () => {
  it("packs signed-magnitude integers", () => {
    expect(toInteger(fromInteger(0n))).toBe(0n);
    expect(toInteger(fromInteger(11440n))).toBe(11440n);
    expect(toInteger(fromInteger(-7n))).toBe(-7n);
    expect(fromInteger(-7n) >> 35n).toBe(1n);
  });

  it("left-aligns a half-word operand", () => {
    const half = encodeInstruction(0, 0, 1);
    const op = halfToOperand(half);
    expect(op.sign).toBe(0);
    expect(op.mag).toBe(1n << 18n);
  });

  it("finds the address field after a half-word load", () => {
    const half = encodeInstruction(1, 12, 512);
    const op = halfToOperand(half);
    expect(addressFieldFromMag(op.mag)).toBe(512);
    const again = decodeInstruction(half);
    expect(again).toEqual({ sign: 1, opcode: 12, address: 512 });
  });

  it("ignores the low bit of a full-word address", () => {
    expect(fullWordIndex(512)).toBe(256);
    expect(fullWordIndex(513)).toBe(256);
  });

  it("maps words onto two banks of 32 by 32 spots", () => {
    expect(wordLocation(0)).toMatchObject({ bank: 0, spot: 0, x: 0, y: 0 });
    expect(wordLocation(271)).toMatchObject({ bank: 0, spot: 271, x: 15, y: 8 });
    expect(wordLocation(1024)).toMatchObject({ bank: 1, spot: 0, x: 0, y: 0 });
    expect(wordLocation(2047)).toMatchObject({ bank: 1, spot: 1023, x: 31, y: 31 });
  });

  it("reads and flips a single bit-plane", () => {
    const word = packWord(1, 1n);
    expect(bitOn(word, 0)).toBe(1);
    expect(bitOn(word, 35)).toBe(1);
    expect(bitOn(word, 34)).toBe(0);
    const flipped = flipBit(word, 35);
    expect(bitOn(flipped, 35)).toBe(0);
    expect(bitOn(flipped, 0)).toBe(1);
  });
});
