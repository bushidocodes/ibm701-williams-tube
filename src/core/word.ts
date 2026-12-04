/** Signed-magnitude words for the IBM 701.
 *
 * A memory word is 36 bits: sign (0 = plus) and 35 magnitude bits.
 * In this bigint layout bit 35 is the sign and bit 0 is magnitude
 * position 35, the least significant bit. Position k (1..35) lives
 * at bit (35 − k).
 *
 * The accumulator adds two overflow positions, P and Q, above
 * position 1. They occupy bits 35 and 36 of the accumulator magnitude.
 */

export type Word = bigint;
export type Bit = 0 | 1;

export const WORD_BITS = 36;
export const HALF_BITS = 18;
export const MAG_BITS = 35;
export const AC_MAG_BITS = 37;

export const WORD_MASK = (1n << 36n) - 1n;
export const HALF_MASK = (1n << 18n) - 1n;
export const MAG_MASK = (1n << 35n) - 1n;
export const AC_MASK = (1n << 37n) - 1n;
export const SIGN_BIT = 1n << 35n;
export const P_BIT = 1n << 35n;
export const Q_BIT = 1n << 36n;

export const WORDS = 2048;
export const HALVES = 4096;
export const TUBES = 72;
export const SPOTS = 1024;
export const RASTER = 32;

export function wordSign(w: Word): Bit {
  return (w & SIGN_BIT) !== 0n ? 1 : 0;
}

export function wordMag(w: Word): bigint {
  return w & MAG_MASK;
}

export function packWord(sign: Bit, mag: bigint): Word {
  return (BigInt(sign) << 35n) | (mag & MAG_MASK);
}

/** Position 35 has weight 1. Throws if the magnitude needs more than 35 bits. */
export function fromInteger(n: bigint): Word {
  const neg = n < 0n;
  const mag = neg ? -n : n;
  if (mag > MAG_MASK) {
    throw new Error(`magnitude does not fit in 35 bits: ${mag}`);
  }
  return packWord(neg ? 1 : 0, mag);
}

export function toInteger(w: Word): bigint {
  const mag = wordMag(w);
  return wordSign(w) === 1 ? -mag : mag;
}

export function leftHalf(w: Word): bigint {
  return (w >> 18n) & HALF_MASK;
}

export function rightHalf(w: Word): bigint {
  return w & HALF_MASK;
}

export function packHalves(left: bigint, right: bigint): Word {
  return ((left & HALF_MASK) << 18n) | (right & HALF_MASK);
}

/**
 * Half-word operands occupy S,1–17 of a full word. The low 18 magnitude
 * positions are zero. Half-word bit 17 is the sign; bit 0 of the 17-bit
 * magnitude is position 17 (weight 2^18 in the full-word integer).
 */
export function halfToOperand(half: bigint): { sign: Bit; mag: bigint } {
  const h = half & HALF_MASK;
  const sign: Bit = (h >> 17n) & 1n ? 1 : 0;
  const mag17 = h & ((1n << 17n) - 1n);
  return { sign, mag: mag17 << 18n };
}

export function operandToHalf(sign: Bit, mag: bigint): bigint {
  const mag17 = (mag >> 18n) & ((1n << 17n) - 1n);
  return (BigInt(sign) << 17n) | mag17;
}

/** Instruction address field, after a half-word has been loaded into the accumulator. */
export function addressFieldFromMag(mag: bigint): number {
  return Number((mag >> 18n) & 0xfffn);
}

export function encodeInstruction(sign: Bit, opcode: number, address: number): bigint {
  return (BigInt(sign) << 17n) | (BigInt(opcode & 31) << 12n) | BigInt(address & 0xfff);
}

export function decodeInstruction(half: bigint): { sign: Bit; opcode: number; address: number } {
  const h = half & HALF_MASK;
  return {
    sign: (h >> 17n) & 1n ? 1 : 0,
    opcode: Number((h >> 12n) & 31n),
    address: Number(h & 0xfffn),
  };
}

/** Full-word operand: the low bit of the half-word address is ignored. */
export function fullWordIndex(halfAddress: number): number {
  return (halfAddress & 0xffe) >> 1;
}

export function halfIndex(halfAddress: number): { word: number; right: boolean } {
  const address = halfAddress & 0xfff;
  return { word: address >> 1, right: (address & 1) === 1 };
}

export interface SpotRef {
  bank: 0 | 1;
  spot: number;
  x: number;
  y: number;
}

/** 1,024 spots drawn as a 32×32 raster. Bank 0 holds words 0–1023. */
export function wordLocation(wordIndex: number): SpotRef {
  const word = wordIndex & 2047;
  const bank: 0 | 1 = word < 1024 ? 0 : 1;
  const spot = word & 1023;
  return { bank, spot, x: spot & 31, y: spot >> 5 };
}

/**
 * Bit-plane index: 0 is the sign, 1..35 are magnitude positions 1..35.
 * Tube number is bank * 36 + bit.
 */
export function bitOn(word: Word, bit: number): Bit {
  if (bit <= 0) return wordSign(word);
  const shift = 35 - bit;
  return (wordMag(word) >> BigInt(shift)) & 1n ? 1 : 0;
}

export function flipBit(word: Word, bit: number): Word {
  if (bit <= 0) return (word ^ SIGN_BIT) & WORD_MASK;
  const shift = 35 - bit;
  return (word ^ (1n << BigInt(shift))) & WORD_MASK;
}

/** Orthogonal neighbors on the 32×32 face. The +x neighbor is listed first. */
export function spotNeighbors(spot: number): { spot: number; weight: number }[] {
  const x = spot & 31;
  const y = spot >> 5;
  const out: { spot: number; weight: number }[] = [];
  if (x < 31) out.push({ spot: spot + 1, weight: 2 });
  if (x > 0) out.push({ spot: spot - 1, weight: 1 });
  if (y > 0) out.push({ spot: spot - 32, weight: 1 });
  if (y < 31) out.push({ spot: spot + 32, weight: 1 });
  return out;
}
