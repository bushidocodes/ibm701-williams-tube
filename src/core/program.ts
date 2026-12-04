import { assemble, type ProgramImage } from "./asm";

/**
 * 1² + … + 32².
 *
 * The 701 has no index registers. The store that writes each square, and
 * the add that later totals them, are rewritten in place: STORE A copies
 * accumulator positions 6–17 back over an instruction's address field.
 *
 * The squares and the running sum are full-word signed-magnitude integers
 * (position 35 has weight 1). The fractional point the Principles of
 * Operation puts just to the right of the sign is a programming convention;
 * the adder itself is integer.
 *
 * Sum of squares through 32 is 32·33·65/6 = 11440.
 */
export const SQUARES_SOURCE = `
; n goes 1..32.  (n+1)² = n² + 2n + 1, so each step adds 2n−1.
.org 0
start:
    -radd zero
    -store n
    -store sq
    -radd one
    -store n
loop:
    -radd n
    -add n
    -sub one
    -add sq
    -store sq
    -radd sq
store_sq:
    -store table
    +radd store_sq
    -sub two
    +storea store_sq
    -radd n
    -add one
    -store n
    -sub limit
    +tr0 sum
    +tr loop
sum:
    -radd zero
    -store acc
    -store count
sum_loop:
    -radd acc
add_term:
    -add table
    -store acc
    +radd add_term
    -sub two
    +storea add_term
    -radd count
    -add one
    -store count
    -sub n32
    +tr0 done
    +tr sum_loop
done:
    -radd acc
    +stop 0

.org 400
zero:   .word 0
one:    .word 1
n:      .word 0
sq:     .word 0
limit:  .word 33
acc:    .word 0
count:  .word 0
n32:    .word 32
; +2 in the address field of a left-aligned half-word (weight 2^19).
two:    .word 524288

.org 512
table:
`;

export const SQUARE_COUNT = 32;
export const SQUARE_SUM = 11440;

let cached: ProgramImage | null = null;

export function squaresProgram(): ProgramImage {
  if (!cached) cached = assemble(SQUARES_SOURCE);
  return cached;
}

export function tableWord(image: ProgramImage = squaresProgram()): number {
  const half = image.labels.get("table");
  if (half === undefined) throw new Error("table label missing");
  return half >> 1;
}
