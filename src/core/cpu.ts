import { instructionMicros, isMultiplyClass, Op, regenSpotsFor } from "./isa";
import type { Memory } from "./memory";
import {
  AC_MASK,
  MAG_MASK,
  decodeInstruction,
  halfIndex,
  type Bit,
} from "./word";

export interface StepInfo {
  op: number;
  sign: Bit;
  address: number;
  /** Half-word address about to be executed next. */
  ic: number;
  us: number;
  halted: boolean;
}

/**
 * A minimal IBM 701.
 *
 * Signed-magnitude arithmetic. Subtraction complements the accumulator
 * side only, in the ones'-complement scheme Ross describes: an equal
 * magnitude leaves a zero whose sign is the accumulator's original sign,
 * so +0 and −0 are distinct. TR+ inspects only the sign. TR 0 inspects
 * only the magnitude, including P and Q.
 *
 * I/O orders (READ through COPY) are recognized and timed. They do not
 * move tape, drums, or cards.
 */
export class Cpu {
  acSign: Bit = 0;
  acMag: bigint = 0n;
  mqSign: Bit = 0;
  mqMag: bigint = 0n;
  ic = 0;
  overflow = false;
  halted = false;
  freeGames = 0;
  microseconds = 0;
  steps = 0;
  lastIo: { op: number; address: number } | null = null;

  constructor(readonly mem: Memory) {}

  /** Stored magnitude, ignoring P and Q. Sign is separate. */
  acInteger(): bigint {
    const mag = this.acMag & MAG_MASK;
    return this.acSign === 1 ? -mag : mag;
  }

  mqInteger(): bigint {
    const mag = this.mqMag & MAG_MASK;
    return this.mqSign === 1 ? -mag : mag;
  }

  step(): StepInfo {
    if (this.halted) {
      return { op: Op.STOP, sign: 0, address: this.ic, ic: this.ic, us: 0, halted: true };
    }

    const half = this.mem.getHalf(this.ic);
    const fetched = halfIndex(this.ic).word;
    this.mem.noteFetch(fetched);
    const dec = decodeInstruction(half);
    const fast = this.freeGames > 0 && !isMultiplyClass(dec.opcode);
    if (fast) this.freeGames -= 1;

    const us = instructionMicros(dec.opcode, dec.address, fast);
    this.microseconds += us;
    this.steps += 1;

    const fallthrough = (this.ic + 1) & 0xfff;
    let branched = false;
    let halted = false;

    const go = (addr: number) => {
      this.ic = addr & 0xfff;
      branched = true;
    };

    switch (dec.opcode) {
      case Op.STOP:
        this.ic = dec.address & 0xfff;
        branched = true;
        halted = true;
        break;
      case Op.TR:
        go(dec.address);
        break;
      case Op.TR_OV:
        if (this.overflow) {
          this.overflow = false;
          go(dec.address);
        }
        break;
      case Op.TR_PLUS:
        if (this.acSign === 0) go(dec.address);
        break;
      case Op.TR_ZERO:
        if (this.acMag === 0n) go(dec.address);
        break;
      case Op.SUB:
        this.apply(dec.sign, dec.address, "sub");
        break;
      case Op.R_SUB:
        this.clearAc();
        this.apply(dec.sign, dec.address, "sub");
        break;
      case Op.SUB_AB:
        this.apply(dec.sign, dec.address, "subabs");
        break;
      case Op.NOP:
        break;
      case Op.ADD:
        this.apply(dec.sign, dec.address, "add");
        break;
      case Op.R_ADD:
        this.clearAc();
        this.apply(dec.sign, dec.address, "add");
        break;
      case Op.ADD_AB:
        this.apply(dec.sign, dec.address, "addabs");
        break;
      case Op.STORE:
        this.mem.storeFromRegister(dec.sign, dec.address, this.acSign, this.acMag);
        break;
      case Op.STORE_A:
        if (dec.sign === 1) this.mem.extract(dec.address, this.acSign, this.acMag);
        else this.mem.storeAddress(dec.address, Number((this.acMag >> 18n) & 0xfffn));
        break;
      case Op.STORE_MQ:
        this.mem.storeFromRegister(dec.sign, dec.address, this.mqSign, this.mqMag);
        break;
      case Op.LOAD_MQ: {
        const op = this.mem.readOperand(dec.sign, dec.address);
        this.mqSign = op.sign;
        this.mqMag = op.mag & MAG_MASK;
        break;
      }
      case Op.MPY:
        this.multiply(dec.sign, dec.address, false);
        break;
      case Op.MPY_R:
        this.multiply(dec.sign, dec.address, true);
        break;
      case Op.DIV:
        this.divide(dec.sign, dec.address);
        break;
      case Op.RND:
        this.round();
        break;
      case Op.L_LEFT:
        this.shiftLong(dec.address & 0xff, "left");
        break;
      case Op.L_RIGHT:
        this.shiftLong(dec.address & 0xff, "right");
        break;
      case Op.A_LEFT:
        this.shiftAcc(dec.address & 0xff, "left");
        break;
      case Op.A_RIGHT:
        this.shiftAcc(dec.address & 0xff, "right");
        break;
      default:
        this.lastIo = { op: dec.opcode, address: dec.address };
        break;
    }

    if (!branched) this.ic = fallthrough;
    this.mem.regenerate(regenSpotsFor(dec.opcode, fast));
    if (isMultiplyClass(dec.opcode)) this.freeGames = 12;
    this.halted = halted;
    return {
      op: dec.opcode,
      sign: dec.sign,
      address: dec.address,
      ic: this.ic,
      us,
      halted,
    };
  }

  run(maxSteps = 100_000): number {
    let n = 0;
    while (!this.halted && n < maxSteps) {
      this.step();
      n += 1;
    }
    return n;
  }

  private clearAc(): void {
    this.acSign = 0;
    this.acMag = 0n;
  }

  private apply(sign: Bit, address: number, kind: "add" | "sub" | "addabs" | "subabs"): void {
    const op = this.mem.readOperand(sign, address);
    let s: Bit = op.sign;
    if (kind === "addabs") s = 0;
    else if (kind === "subabs") s = 1;
    else if (kind === "sub") s = s === 0 ? 1 : 0;
    this.addMag(s, op.mag);
  }

  /** Signed-magnitude add of a 35-bit magnitude into the 37-bit accumulator. */
  private addMag(sign: Bit, mag35: bigint): void {
    const b = mag35 & MAG_MASK;
    if (this.acSign === sign) {
      const sum = this.acMag + b;
      if (sum >= 1n << 35n) this.overflow = true;
      this.acMag = sum & AC_MASK;
      return;
    }
    if (this.acMag >= b) {
      this.acMag -= b;
      return;
    }
    this.acMag = b - this.acMag;
    this.acSign = this.acSign === 0 ? 1 : 0;
  }

  private multiply(sign: Bit, address: number, round: boolean): void {
    const op = this.mem.readOperand(sign, address);
    const prod = (this.mqMag & MAG_MASK) * (op.mag & MAG_MASK);
    const productSign: Bit = this.mqSign === op.sign ? 0 : 1;
    this.acSign = productSign;
    this.acMag = (prod >> 35n) & MAG_MASK;
    this.mqSign = productSign;
    this.mqMag = prod & MAG_MASK;
    if (round) this.round();
  }

  private round(): void {
    if (((this.mqMag >> 34n) & 1n) !== 1n) return;
    const sum = this.acMag + 1n;
    if (sum >= 1n << 35n) this.overflow = true;
    this.acMag = sum & AC_MASK;
  }

  private divide(sign: Bit, address: number): void {
    const op = this.mem.readOperand(sign, address);
    const divisor = op.mag & MAG_MASK;
    const high = this.acMag & MAG_MASK;
    if (divisor === 0n || this.acMag >= 1n << 35n || divisor <= high) {
      this.overflow = true;
      return;
    }
    const dividend = (high << 35n) | (this.mqMag & MAG_MASK);
    const q = dividend / divisor;
    const r = dividend % divisor;
    const qSign: Bit = this.acSign === op.sign ? 0 : 1;
    this.mqSign = qSign;
    this.mqMag = q & MAG_MASK;
    this.acMag = r & MAG_MASK;
  }

  /**
   * Long shifts move a 72-bit chain: Q, P, accumulator positions 1–35,
   * MQ positions 1–35. The programmer-visible product is the low 70 bits;
   * P and Q catch what shifts out of position 1. Signs follow Buchholz:
   * long left copies the MQ sign into the accumulator, long right copies
   * the accumulator sign into the MQ.
   */
  private shiftLong(count: number, dir: "left" | "right"): void {
    const n = BigInt(count);
    const width = (1n << 72n) - 1n;
    const original = ((this.acMag & AC_MASK) << 35n) | (this.mqMag & MAG_MASK);
    let chain = original;
    if (count === 0) {
      if (dir === "left") this.acSign = this.mqSign;
      else this.mqSign = this.acSign;
      return;
    }
    if (dir === "left") {
      const lost = count >= 72 ? original : original >> (72n - n);
      chain = (original << n) & width;
      if (lost !== 0n || (chain >> 70n) !== 0n) this.overflow = true;
    } else {
      chain = original >> n;
    }
    this.mqMag = chain & MAG_MASK;
    this.acMag = (chain >> 35n) & AC_MASK;
    if (dir === "left") this.acSign = this.mqSign;
    else this.mqSign = this.acSign;
  }

  private shiftAcc(count: number, dir: "left" | "right"): void {
    if (count <= 0) return;
    if (dir === "left") {
      const n = BigInt(count);
      const lost = count >= 37 ? this.acMag : this.acMag >> (37n - n);
      const sum = this.acMag << n;
      this.acMag = sum & AC_MASK;
      if (lost !== 0n || this.acMag >= 1n << 35n) this.overflow = true;
      return;
    }
    this.acMag = count >= 37 ? 0n : this.acMag >> BigInt(count);
  }
}
