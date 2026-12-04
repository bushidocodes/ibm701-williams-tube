# The IBM 701 and its Williams tubes

This note is the source list for the visualizer. Numbers in the demo come from the documents below. Where a picture simplifies the machine, the simplification is named.

## The machine

The IBM 701 Electronic Data Processing Machine was IBM's first commercially produced scientific computer, developed under the name Defense Calculator. By October 1952 an internal note already called that title obsolete. IBM's own history says Thomas J. Watson announced the machine to shareholders in April 1952. Wikipedia dates the public announcement 21 May 1952. Nineteen systems were installed. The first went to IBM's headquarters in New York; a customer machine reached Los Alamos in 1953.

- [IBM 700 series history](https://www.ibm.com/history/700) — shareholder announcement, and the period press description of Williams tubes, drums, and tape.
- [IBM 701, Wikipedia](https://en.wikipedia.org/wiki/IBM_701) — public announcement date, 19 installations, the unit list (701, 706, 711, 716, 721, 726, 727, 731, 737, 740, …), 72 tubes, word length, and cycle accounting.
- R. P. Mayer, [Notes on the Logical Design of the IBM 701 Computer](https://bitsavers.org/pdf/mit/whirlwind/E-series/E-487_Notes_on_the_Logical_Design_of_the_IBM_701_Computer_Oct1952.pdf), MIT Digital Computer Laboratory Engineering Note E-487, 8 October 1952, reporting M. M. Astrahan and N. H. Taylor. "The title Defense Calculator is obsolete." Also: half-word addressing, signed-magnitude numbers, and the regeneration counter. **This note describes an earlier store (512 spots per tube, 2,048 half-words). The machine that shipped held 2,048 full words. Do not take the 512-spot figure from E-487 as the production capacity.**

Werner Buchholz, ["The System Design of the IBM Type 701 Computer"](https://bitsavers.org/pdf/ibm/701/Buchholz_IBM_701_System_Design_Oct53.pdf), *Proceedings of the I.R.E.*, October 1953, pp. 1262–1275, is the design account used here for the instruction list and the decision to interleave regeneration instead of stopping to refresh the whole store. Harold D. Ross, Jr., ["The Arithmetic Element of the IBM Type 701 Computer"](https://www.progettohmr.it/Biblio/1953/1953_ProcIRE-IBM701Arith.pdf), same issue, pp. 1287–1294, is the source for the ones'-complement subtract, the 37-column adder (35 magnitude bits plus two overflow positions), and the operator's machine-cycle key: one 12-microsecond period.

The narrative history this project is built beside is Charles J. Bashe, Lyle R. Johnson, John H. Palmer, and Emerson W. Pugh, *IBM's Early Computers* (MIT Press, 1986). Quantitative claims in the demo are tied to the primary papers and the archival pages above, not to page numbers in that book.

## Memory

Wikipedia, following the standard description of the production machine:

- 2,048 words of 36 bits.
- 72 Williams tubes, each holding 1,024 bits, each tube 3 inches in diameter.
- Memory cycle 12 microseconds, for the tubes and for the later core store.
- An add used five of those cycles, two of them refresh, so 60 microseconds. A multiply or divide used 38 cycles, 456 microseconds.
- A second set of 72 tubes could extend the store to 4,096 words. Later, the entire electrostatic store could be replaced by magnetic-core memory.

Buchholz's Table I gives the same arithmetic times and a second, shorter time in parentheses. The footnote says the shorter time applies to one of the twelve instructions immediately after a multiply, multiply-and-round, or divide. E-487 calls that counter the "free games" counter: after a multiply or divide, the next twelve instructions may omit their refresh cycles. The difference between the two published times is the refresh this program counts. Add is 60 (36), so two 12-microsecond refresh cycles. Store is 60 (24), so three. Transfer is 48 (24), so two.

E-487, even at the earlier capacity, describes the sweep the picture uses: a regeneration counter, and each regeneration hits one spot on every tube, which is four half-word addresses at once (two banks, and a full word is two half-words). The production store is the same idea with 1,024 spots rather than 512.

The [Williams-Kilburn tube](https://www.curation.cs.manchester.ac.uk/computer50/www.computer50.org/kgill/williams/williams.html) page at Manchester (D. B. G. Edwards's account of the dot-dash method) is the source for the picture on the glass:

- A dot stores 0. Extending the dot into a dash stores 1.
- A metal pickup plate on the face reads the change in charge.
- The charge leaks in tenths of a second, so the store is read and rewritten continuously.
- The pickup plate and the shield hid the storage face. The pattern was shown on a separate display tube. The close-up in this demo is that kind of monitor, not a claim that the 701 console was itself a large CRT. The 701 operator's panel was the means of talking to the machine; what operators watched on it, in the photographs, is rows of indicator lamps. The lamps in the corner of this demo are that panel, reduced to the accumulator, the MQ, and the instruction counter.

The same Manchester page says the Williams-Kilburn store was used in the IBM 701 and 702. It does **not** say which of the coding variants (dot-dash, dash-dot, focus-defocus) the 706 actually used. The 701 papers consulted here describe timing and regeneration, not the spot shape. The dots and dashes are the documented Williams-Kilburn method, drawn so the two states are visible.

Read-around — a beam wrecking a neighbor — is described for the SEAC Williams store by the National Bureau of Standards, [Williams-tube storage on SEAC](https://ed-thelen.org/comp-hist/SEAC-Williams-tube-desc.html): secondary electrons from a consulted spot discharge its neighbors, and the number of safe consultations is the read-around ratio. Buchholz's reason for attaching refresh to every instruction is the 701 version of the same problem. This program does not claim a numeric read-around ratio for the 701. The ratio in the demo is a control, set low on purpose so one consultation burst produces a visible spill.

John DeTreville's [note on the 701](https://detreville.substack.com/p/the-ibm-701) describes photographs in which the 706's tube faces are visible from outside the frame. The rack in this demo is that view: the faces, not the logic gates. The Computer History Museum holds a Type 706 tube from the prototype: [Type 706 Williams-Kilburn tube](https://www.computerhistory.org/revolution/artifact/111/1505). A Columbia University Computing History note points at the electrostatic-storage photograph in C. E. Frizzell, "Engineering Description of the IBM Type 701 Computer," *Proceedings of the I.R.E.*, October 1953, p. 1286: [Vacuum tubes in the IBM 701](https://www.columbia.edu/cu/computinghistory/701-tubes.html).

## Core memory

The IBM 737 Magnetic Core Storage Unit was announced on 1 October 1954. It held 4,096 words of 36 bits and replaced the 706. IBM's archived description, quoted by the History of Information entry, says the 737 removed regeneration time and cut an add, including access, from 60 microseconds to 36. Rent was $6,100 a month.

- [IBM announces the 737](https://www.historyofinformation.com/detail.php?id=728), which quotes the IBM archive exhibit for the 737.

That 60-to-36 microsecond drop is the same pair of numbers as Buchholz's "normal" and "free games" times for add. Core memory made the fast time the only time.

## The order code this program actually runs

Buchholz's Table I is the order list. Instructions are 18 bits: a sign, a 5-bit operation, a 12-bit address. Two instructions sit in one 36-bit word. A minus sign selects a full word and ignores the low bit of the address. A plus sign selects a half-word, and that half-word is placed in positions S,1–17 with the low half cleared (E-487; also Marc Rochkind's notes on the Principles of Operation, [Programming the IBM 701 Emulator](https://www.mrochkind.com/mrochkind/docs/Programming-the-IBM-701-Emulator.pdf)).

The accumulator is a sign plus 37 magnitude bits. The top two, Q and P, are overflow. The MQ is a sign plus 35 bits. Numbers are signed magnitude. Ross's examples show that subtracting equal magnitudes leaves a zero of the accumulator's original sign, so +0 and −0 are different. TR+ looks only at the sign. TR 0 looks only at the magnitude.

The only worked program taken from a published walkthrough is Rochkind's four-instruction example: −RADD 4, −ADD 6, L RIGHT 35, STOP, with the full words 2 and 3. It leaves 5 in the MQ. That is a unit test here.

There were no index registers. Changing which word a store hits meant rewriting the store instruction's address. STORE A (+13) writes accumulator positions 6–17 over the low 12 bits of a half-word. The squares program does that. Minus 13 is EXTRACT: where the accumulator has a 0, or a plus sign, that memory bit is cleared.

Shift timing follows Buchholz's footnote: 12(1+K) microseconds, not below 48 (24 during free games). The scan of the footnote is blurry; K is read here as the smallest integer greater than or equal to the shift count divided by 8.

## Simplifications

These are deliberate, and they are not labeled as historical facts in the picture.

- **Spot map.** Each tube is drawn as 32 by 32. That is the familiar Williams geometry for 1,024 spots (the Manchester store). A published deflection map for the 706 was not found in the sources above, so the row-major layout is a display choice. Bank 0 is words 0–1023, bank 1 is words 1024–2047, and tube *b* of a bank is bit *b* of the word (0 is the sign, 35 is the least significant magnitude bit).
- **Rack.** E-487 says each drawer held two tubes, one from each bank, for a single bit. The picture puts all 72 faces on one panel, upper half bank 0 and lower half bank 1, so a camera can see every bit at once. It is not a scale model of the 706 frame.
- **Time.** The sweep you can follow with your eye is slowed down. A dedicated pass over 1,024 spots at 12 microseconds is about 12 milliseconds. The 701 did not do it as a dedicated pass; it attached a few spots to each instruction.
- **Read-around ratio.** The failure control uses a weighted splash onto neighboring spots and flips one chosen bit-plane when the count crosses the ratio. The ratio is not a measured 701 constant. Regeneration clears the splash counters. It rewrites whatever charge is still there, so a bit that has already flipped stays flipped. That part matches the mechanism: refresh is not error correction.
- **Phosphor.** The faces are drawn green because that is how these tubes read in photographs. A phosphor designation (P1 or otherwise) was not established from the sources above, and none is claimed.
- **Multiply and divide.** Multiply is the product of the MQ and memory, 70 bits, high half in the accumulator and low half in the MQ, sign on both registers. Divide requires the divisor magnitude to exceed the accumulator magnitude, as Buchholz states, and also refuses the operation if P or Q is set. The remainder keeps the dividend's sign.
- **Shifts.** Long shifts move a 72-bit chain (Q, P, the 35 accumulator magnitude bits, the 35 MQ bits) so P and Q catch what walks out of position 1. Buchholz describes the programmer-visible unit as 70 bits. The signs follow his rules: long left copies the MQ sign into the accumulator, long right copies the accumulator sign into the MQ.
- **Input-output.** READ, READ BACKWARD, WRITE, WRITE END OF FILE, REWIND, SET DRUM, SENSE, and COPY are recognized and timed. They do not move cards, tape, or drums, and COPY does not skip. The demo program does not use them.
- **No drums, no floating point, no index registers.** Those are true of the 701, not simplifications. Floating point arrived, in hardware, on the 704, which also replaced the Williams tubes with core and widened the instruction.

## The program on the glass

The demo stores 1² through 32² and then adds them. The sum of squares through 32 is 32·33·65/6 = 11,440. Each new square is the previous square plus 2n−1, so the loop is only adds and subtracts. The store that writes the table, and the add that totals it, have their address fields rewritten with STORE A. That is the period way to walk an array.

The fractional point the 701's programmers put just to the right of the sign is a convention. The adder is integer. These squares are integers in the low magnitude bits.
