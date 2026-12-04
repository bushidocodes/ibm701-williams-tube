import type { Bit } from "./word";

/** Operation codes from Buchholz, Proc. IRE, October 1953, Table I. Decimal, not octal. */
export const Op = {
  STOP: 0,
  TR: 1,
  TR_OV: 2,
  TR_PLUS: 3,
  TR_ZERO: 4,
  SUB: 5,
  R_SUB: 6,
  SUB_AB: 7,
  NOP: 8,
  ADD: 9,
  R_ADD: 10,
  ADD_AB: 11,
  STORE: 12,
  STORE_A: 13,
  STORE_MQ: 14,
  LOAD_MQ: 15,
  MPY: 16,
  MPY_R: 17,
  DIV: 18,
  RND: 19,
  L_LEFT: 20,
  L_RIGHT: 21,
  A_LEFT: 22,
  A_RIGHT: 23,
  READ: 24,
  READ_B: 25,
  WRITE: 26,
  WRITE_EOF: 27,
  REWIND: 28,
  SET_DR: 29,
  SENSE: 30,
  COPY: 31,
} as const;

export type Opcode = (typeof Op)[keyof typeof Op];

const NAMES: Record<number, string> = {
  0: "STOP",
  1: "TR",
  2: "TR OV",
  3: "TR+",
  4: "TR 0",
  5: "SUB",
  6: "R SUB",
  7: "SUB AB",
  8: "NO OP",
  9: "ADD",
  10: "R ADD",
  11: "ADD AB",
  12: "STORE",
  13: "STORE A",
  14: "ST MQ",
  15: "LD MQ",
  16: "MPY",
  17: "MPY R",
  18: "DIV",
  19: "RND",
  20: "L LEFT",
  21: "L RIGHT",
  22: "A LEFT",
  23: "A RIGHT",
  24: "READ",
  25: "READ B",
  26: "WRITE",
  27: "WR EOF",
  28: "REWIND",
  29: "SET DR",
  30: "SENSE",
  31: "COPY",
};

/** Normal time, and the time with the R cycles omitted (Buchholz Table I). Microseconds. */
export const TIMING: Record<number, { us: number; fast: number }> = {
  0: { us: 0, fast: 0 },
  1: { us: 48, fast: 24 },
  2: { us: 48, fast: 24 },
  3: { us: 48, fast: 24 },
  4: { us: 48, fast: 24 },
  5: { us: 60, fast: 36 },
  6: { us: 60, fast: 36 },
  7: { us: 60, fast: 36 },
  8: { us: 48, fast: 24 },
  9: { us: 60, fast: 36 },
  10: { us: 60, fast: 36 },
  11: { us: 60, fast: 36 },
  12: { us: 60, fast: 24 },
  13: { us: 60, fast: 24 },
  14: { us: 60, fast: 24 },
  15: { us: 60, fast: 24 },
  16: { us: 456, fast: 456 },
  17: { us: 456, fast: 456 },
  18: { us: 456, fast: 456 },
  19: { us: 48, fast: 24 },
  20: { us: 48, fast: 24 },
  21: { us: 48, fast: 24 },
  22: { us: 48, fast: 24 },
  23: { us: 48, fast: 24 },
  24: { us: 48, fast: 24 },
  25: { us: 48, fast: 24 },
  26: { us: 48, fast: 24 },
  27: { us: 48, fast: 24 },
  28: { us: 48, fast: 24 },
  29: { us: 48, fast: 24 },
  30: { us: 48, fast: 24 },
  31: { us: 60, fast: 24 },
};

export function isMultiplyClass(op: number): boolean {
  return op === Op.MPY || op === Op.MPY_R || op === Op.DIV;
}

/**
 * R cycles attached to the instruction.
 * Multiply and divide regenerate once per magnitude bit (35), inside the
 * 38 machine cycles Buchholz lists as 456 µs, and then grant 12 "free games"
 * (Astrahan & Taylor / Mayer, MIT E-487; Buchholz footnote).
 * Other instructions regenerate (normal − fast) / 12 spots, or none during free games.
 */
export function regenSpotsFor(op: number, freeGames: boolean): number {
  if (isMultiplyClass(op)) return 35;
  if (freeGames) return 0;
  const t = TIMING[op];
  if (!t) return 0;
  return Math.max(0, Math.round((t.us - t.fast) / 12));
}

/**
 * Shift time follows Buchholz footnote 8: 12(1+K) µs, K the smallest integer
 * ≥ x/8, and not below the 48 (24) µs minimum. The scan's "2x/8" is read as ≥ x/8.
 */
export function instructionMicros(op: number, address: number, freeGames: boolean): number {
  if (op >= Op.L_LEFT && op <= Op.A_RIGHT) {
    const count = address & 0xff;
    const k = Math.ceil(count / 8);
    const raw = 12 * (1 + k);
    const min = freeGames ? 24 : 48;
    return Math.max(min, raw);
  }
  const t = TIMING[op];
  if (!t) return 0;
  if (isMultiplyClass(op)) return t.us;
  return freeGames ? t.fast : t.us;
}

export function disassemble(sign: Bit, opcode: number, address: number): string {
  let name = NAMES[opcode] ?? `OP ${opcode}`;
  if (opcode === Op.STORE_A) name = sign === 1 ? "EXTR" : "STORE A";
  const sgn = sign === 1 ? "−" : "+";
  return `${sgn}${name} ${address}`;
}

export const MNEMONIC: Record<string, number> = {
  stop: Op.STOP,
  tr: Op.TR,
  trov: Op.TR_OV,
  "tr+": Op.TR_PLUS,
  trplus: Op.TR_PLUS,
  tr0: Op.TR_ZERO,
  trzero: Op.TR_ZERO,
  sub: Op.SUB,
  rsub: Op.R_SUB,
  subab: Op.SUB_AB,
  nop: Op.NOP,
  noop: Op.NOP,
  add: Op.ADD,
  radd: Op.R_ADD,
  addab: Op.ADD_AB,
  store: Op.STORE,
  sto: Op.STORE,
  storea: Op.STORE_A,
  sta: Op.STORE_A,
  extr: Op.STORE_A,
  stmq: Op.STORE_MQ,
  storemq: Op.STORE_MQ,
  ldmq: Op.LOAD_MQ,
  loadmq: Op.LOAD_MQ,
  mpy: Op.MPY,
  mpyr: Op.MPY_R,
  div: Op.DIV,
  rnd: Op.RND,
  round: Op.RND,
  lleft: Op.L_LEFT,
  lright: Op.L_RIGHT,
  aleft: Op.A_LEFT,
  aright: Op.A_RIGHT,
  read: Op.READ,
  readb: Op.READ_B,
  write: Op.WRITE,
  wreof: Op.WRITE_EOF,
  rewind: Op.REWIND,
  setdr: Op.SET_DR,
  sense: Op.SENSE,
  copy: Op.COPY,
};
