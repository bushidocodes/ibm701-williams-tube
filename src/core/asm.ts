import { MNEMONIC } from "./isa";
import {
  HALF_MASK,
  WORDS,
  encodeInstruction,
  fromInteger,
  halfIndex,
  leftHalf,
  rightHalf,
  type Bit,
  type Word,
} from "./word";

export interface ProgramImage {
  words: Word[];
  /** Half-word addresses. */
  labels: Map<string, number>;
}

interface Inst {
  loc: number;
  sign: Bit;
  op: number;
  addr: string | number;
}

interface Datum {
  loc: number;
  value: Word;
}

function strip(line: string): { label?: string; body: string } {
  const noComment = line.replace(/;.*/, "").trim();
  if (!noComment) return { body: "" };
  const m = /^([A-Za-z_][\w]*):\s*(.*)$/.exec(noComment);
  if (m) return { label: m[1], body: (m[2] ?? "").trim() };
  return { body: noComment };
}

function parseWord(arg: string): Word {
  const text = arg.trim().toLowerCase();
  if (!/^-?(0x[0-9a-f]+|\d+)$/.test(text)) {
    throw new Error(`bad .word value: ${arg}`);
  }
  return fromInteger(BigInt(text));
}

/** Two-pass assembler. Location counter is a half-word address. */
export function assemble(source: string): ProgramImage {
  const labels = new Map<string, number>();
  const insts: Inst[] = [];
  const data: Datum[] = [];
  let loc = 0;

  const bind = (label: string | undefined, at: number) => {
    if (!label) return;
    if (labels.has(label)) throw new Error(`duplicate label ${label}`);
    labels.set(label, at);
  };

  for (const [index, line] of source.split(/\r?\n/).entries()) {
    const where = `line ${index + 1}`;
    const { label, body } = strip(line);
    if (!body) {
      bind(label, loc);
      continue;
    }
    const org = /^\.org\s+(\d+)$/i.exec(body);
    if (org) {
      loc = Number(org[1]);
      if (!Number.isInteger(loc) || loc < 0 || loc > 4095) {
        throw new Error(`bad origin on ${where}`);
      }
      bind(label, loc);
      continue;
    }
    bind(label, loc);
    const word = /^\.word\s+(.+)$/i.exec(body);
    if (word) {
      if (loc & 1) throw new Error(`.word at odd half-address ${loc} (${where})`);
      data.push({ loc, value: parseWord(word[1] ?? "") });
      loc += 2;
      continue;
    }
    const im = /^([+-])\s*([A-Za-z0-9+]+)\s+(\S+)$/.exec(body);
    if (!im) throw new Error(`cannot assemble "${body}" (${where})`);
    const sign: Bit = im[1] === "-" ? 1 : 0;
    const key = (im[2] ?? "").toLowerCase();
    const op = MNEMONIC[key];
    if (op === undefined) throw new Error(`unknown mnemonic ${im[2]} (${where})`);
    const tok = im[3] ?? "0";
    const addr = /^-?\d+$/.test(tok) ? Number(tok) : tok;
    insts.push({ loc, sign, op, addr });
    loc += 1;
    if (loc > 4096) throw new Error(`program exceeds memory at ${where}`);
  }

  const words = new Array<Word>(WORDS).fill(0n);
  const putHalf = (addr: number, half: bigint) => {
    const { word, right } = halfIndex(addr);
    const cur = words[word] ?? 0n;
    if (right) words[word] = (cur & ~(HALF_MASK)) | (half & HALF_MASK);
    else words[word] = (cur & ~(HALF_MASK << 18n)) | ((half & HALF_MASK) << 18n);
  };

  for (const d of data) {
    const { word } = halfIndex(d.loc);
    words[word] = d.value;
  }
  for (const ins of insts) {
    const addr = typeof ins.addr === "number" ? ins.addr : labels.get(ins.addr);
    if (addr === undefined) throw new Error(`unknown label ${String(ins.addr)}`);
    if (addr < 0 || addr > 4095) throw new Error(`address out of range: ${addr}`);
    putHalf(ins.loc, encodeInstruction(ins.sign, ins.op, addr));
  }
  return { words, labels };
}

export function halfAt(words: readonly Word[], addr: number): bigint {
  const { word, right } = halfIndex(addr);
  const w = words[word] ?? 0n;
  return right ? rightHalf(w) : leftHalf(w);
}
