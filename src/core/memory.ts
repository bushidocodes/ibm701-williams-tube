import {
  HALF_MASK,
  WORDS,
  bitOn,
  flipBit,
  fullWordIndex,
  halfIndex,
  halfToOperand,
  leftHalf,
  operandToHalf,
  packHalves,
  packWord,
  rightHalf,
  spotNeighbors,
  wordLocation,
  wordMag,
  wordSign,
  type Bit,
  type Word,
} from "./word";

export interface BeamHit {
  kind: "fetch" | "read" | "write" | "regen";
  bank: 0 | 1;
  spot: number;
  word: number;
}

export interface Spill {
  word: number;
  bit: number;
  from: Bit;
  to: Bit;
}

export interface FailureMode {
  /** Weighted consultations of a neighbor before its bit flips. */
  ratio: number;
  /** Bit-plane that spills. 0 = sign, 35 = the least significant bit. */
  bit: number;
  suppressRegen: boolean;
}

/**
 * 2,048 words of electrostatic storage.
 * A consultation splashes neighboring spots. Regeneration clears the
 * splash counters for one spot on every tube (both banks — four
 * half-word addresses). It rewrites whatever charge is still there;
 * it does not restore a bit that has already flipped.
 */
export class Memory {
  readonly words: Word[];
  readonly disturb: number[];
  regenSpot = 0;
  beam: BeamHit[] = [];
  spills: Spill[] = [];
  failure: FailureMode | null = null;

  constructor(source?: readonly Word[]) {
    this.words = new Array<Word>(WORDS).fill(0n);
    this.disturb = new Array<number>(WORDS).fill(0);
    if (source) {
      const n = Math.min(WORDS, source.length);
      for (let i = 0; i < n; i++) this.words[i] = source[i] & ((1n << 36n) - 1n);
    }
  }

  getHalf(addr: number): bigint {
    const { word, right } = halfIndex(addr);
    const w = this.words[word] ?? 0n;
    return right ? rightHalf(w) : leftHalf(w);
  }

  setHalf(addr: number, half: bigint): void {
    const { word, right } = halfIndex(addr);
    const w = this.words[word] ?? 0n;
    const left = right ? leftHalf(w) : half & HALF_MASK;
    const rh = right ? half & HALF_MASK : rightHalf(w);
    this.words[word] = packHalves(left, rh);
  }

  noteFetch(word: number): void {
    this.pushBeam(word, "fetch");
  }

  readOperand(sign: Bit, address: number): { sign: Bit; mag: bigint; word: number } {
    if (sign === 1) {
      const word = fullWordIndex(address);
      this.splashAround(word);
      this.pushBeam(word, "read");
      const w = this.words[word] ?? 0n;
      return { sign: wordSign(w), mag: wordMag(w), word };
    }
    const { word } = halfIndex(address);
    this.splashAround(word);
    this.pushBeam(word, "read");
    const op = halfToOperand(this.getHalf(address));
    return { sign: op.sign, mag: op.mag, word };
  }

  storeFromRegister(sign: Bit, address: number, regSign: Bit, regMag: bigint): number {
    if (sign === 1) {
      const word = fullWordIndex(address);
      this.words[word] = packWord(regSign, regMag);
      this.splashAround(word);
      this.pushBeam(word, "write");
      return word;
    }
    const { word } = halfIndex(address);
    this.setHalf(address, operandToHalf(regSign, regMag));
    this.splashAround(word);
    this.pushBeam(word, "write");
    return word;
  }

  /** Store-address writes bits 6–17 of the accumulator into a half-word. */
  storeAddress(halfAddress: number, addressBits: number): number {
    const old = this.getHalf(halfAddress);
    const updated = (old & ~0xfffn) | BigInt(addressBits & 0xfff);
    this.setHalf(halfAddress, updated);
    const { word } = halfIndex(halfAddress);
    this.splashAround(word);
    this.pushBeam(word, "write");
    return word;
  }

  /** Extract: an accumulator 0 (and a plus sign) forces that memory bit to 0. */
  extract(halfAddress: number, accSign: Bit, accMag: bigint): number {
    const word = fullWordIndex(halfAddress);
    const w = this.words[word] ?? 0n;
    const newSign: Bit = accSign === 0 ? 0 : wordSign(w);
    const newMag = wordMag(w) & accMag;
    this.words[word] = packWord(newSign, newMag);
    this.splashAround(word);
    this.pushBeam(word, "write");
    return word;
  }

  /** One operand consultation, for tests and the read-around demonstration. */
  consult(word: number): void {
    this.splashAround(word);
    this.pushBeam(word, "read");
  }

  regenerate(count: number): void {
    if (count <= 0) return;
    if (this.failure?.suppressRegen) return;
    for (let i = 0; i < count; i++) {
      const spot = this.regenSpot;
      this.regenSpot = (this.regenSpot + 1) & 1023;
      this.disturb[spot] = 0;
      this.disturb[1024 + spot] = 0;
      this.beam.push({ kind: "regen", bank: 0, spot, word: spot });
      this.beam.push({ kind: "regen", bank: 1, spot, word: 1024 + spot });
      this.trimBeam();
    }
  }

  private splashAround(word: number): void {
    const failure = this.failure;
    if (!failure) return;
    const loc = wordLocation(word);
    const ratio = Math.max(1, failure.ratio);
    for (const n of spotNeighbors(loc.spot)) {
      const victim = loc.bank * 1024 + n.spot;
      this.disturb[victim] = (this.disturb[victim] ?? 0) + n.weight;
      if ((this.disturb[victim] ?? 0) >= ratio) {
        const before = bitOn(this.words[victim] ?? 0n, failure.bit);
        this.words[victim] = flipBit(this.words[victim] ?? 0n, failure.bit);
        const after = before === 0 ? 1 : 0;
        this.disturb[victim] = 0;
        this.spills.push({ word: victim, bit: failure.bit, from: before, to: after });
      }
    }
  }

  private pushBeam(word: number, kind: BeamHit["kind"]): void {
    const loc = wordLocation(word);
    this.beam.push({ kind, bank: loc.bank, spot: loc.spot, word });
    this.trimBeam();
  }

  private trimBeam(): void {
    if (this.beam.length > 8000) this.beam.splice(0, this.beam.length - 4000);
  }
}
