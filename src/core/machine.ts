import { Cpu, type StepInfo } from "./cpu";
import { Memory, type FailureMode } from "./memory";
import { squaresProgram } from "./program";
import { MAG_MASK, type Word } from "./word";
import type { ProgramImage } from "./asm";

export class Machine {
  mem: Memory;
  cpu: Cpu;
  readonly image: Word[];
  readonly labels: Map<string, number>;
  private failure: FailureMode | null = null;

  constructor(program: ProgramImage = squaresProgram()) {
    this.image = program.words.slice();
    this.labels = program.labels;
    this.mem = new Memory(this.image);
    this.cpu = new Cpu(this.mem);
  }

  reset(): void {
    this.mem = new Memory(this.image);
    this.mem.failure = this.failure;
    this.cpu = new Cpu(this.mem);
  }

  setFailure(failure: FailureMode | null): void {
    this.failure = failure;
    this.mem.failure = failure;
  }

  step(): StepInfo {
    return this.cpu.step();
  }

  run(maxSteps = 100_000): number {
    return this.cpu.run(maxSteps);
  }

  word(index: number): Word {
    return this.mem.words[index] ?? 0n;
  }

  /** Low 35 bits, as a signed integer. P and Q are not included. */
  acValue(): bigint {
    return this.cpu.acInteger();
  }

  mqValue(): bigint {
    return this.cpu.mqInteger();
  }

  /**
   * Put the original program back, but leave a range of full words alone.
   * Used to re-run the sum after a read-around spill has changed the table.
   */
  restoreExcept(first: number, count: number): void {
    const end = first + count;
    for (let i = 0; i < this.image.length; i++) {
      if (i >= first && i < end) continue;
      this.mem.words[i] = this.image[i] ?? 0n;
    }
    this.cpu.acSign = 0;
    this.cpu.acMag = 0n;
    this.cpu.mqSign = 0;
    this.cpu.mqMag = 0n;
    this.cpu.overflow = false;
    this.cpu.halted = false;
    this.cpu.freeGames = 0;
    this.cpu.lastIo = null;
  }

  jump(label: string): void {
    const addr = this.labels.get(label);
    if (addr === undefined) throw new Error(`no label ${label}`);
    this.cpu.ic = addr;
    this.cpu.halted = false;
  }

  snapshot(): { words: Word[]; acSign: 0 | 1; acMag: bigint; mqSign: 0 | 1; mqMag: bigint; ic: number } {
    return {
      words: this.mem.words.slice(),
      acSign: this.cpu.acSign,
      acMag: this.cpu.acMag & ((1n << 37n) - 1n),
      mqSign: this.cpu.mqSign,
      mqMag: this.cpu.mqMag & MAG_MASK,
      ic: this.cpu.ic,
    };
  }

  restore(snap: ReturnType<Machine["snapshot"]>): void {
    for (let i = 0; i < snap.words.length; i++) this.mem.words[i] = snap.words[i] ?? 0n;
    this.cpu.acSign = snap.acSign;
    this.cpu.acMag = snap.acMag;
    this.cpu.mqSign = snap.mqSign;
    this.cpu.mqMag = snap.mqMag;
    this.cpu.ic = snap.ic;
    this.cpu.halted = true;
    this.cpu.overflow = false;
  }
}
