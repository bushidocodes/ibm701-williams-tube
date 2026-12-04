# IBM 701 — Williams tubes

A small emulator of the IBM 701 and a picture of the memory it actually used: 2,048 words of 36 bits, held as charge on 72 Williams cathode-ray tubes.

![The Type 706 bank](docs/media/bank.png)

The program on the glass stores 1² through 32² by rewriting its own address — the 701 had no index registers — and stops with the sum, 11,440, in the accumulator. A second pass turns regeneration off and shows a read-around spill flip one neighbor, which is why the machine spent part of every instruction rewriting charge.

![One tube, least significant bit](docs/media/tube.png)

## Run it

```bash
npm install
npm run dev
```

Open the page the dev server prints. Nothing is installed globally. `npm run build` writes a static site to `dist/`.

| URL | What it does |
| --- | --- |
| `/` | Interactive. Run, step, reset, change speed. |
| `/?demo=1` | A 58-second sequence with captions. Escape leaves it. |
| `/?demo=1&aspect=square` | The same sequence framed 1:1. |
| `/?demo=1&t=32` | Hold the sequence at 32 seconds. Useful for a still. |

The stage letterboxes to 16:9, or to a square when `aspect=square`. For a recording, size the window to 1920×1080 or 1080×1080.

Click a tube to open the storage-monitor view of that bit-plane. **Consult spot** hammers one location the way a program would, with regeneration suppressed, until a neighbor flips. **Read-around** leaves that failure mode on while the program runs. Sound is off until you turn it on.

## Record

```bash
npx playwright install chromium
npm run record
```

`scripts/record-demo.mjs` builds the site, serves it, checks the controls, saves stills, and steps the demo at 30 frames per second. Headless Chromium on this machine renders with SwiftShader, which is not fast enough to film the page in real time, so the script advances the clock itself and encodes the frames with ffmpeg.

- `artifacts/demo/ibm701-demo.mp4` and `.webm` — the full sequence
- `artifacts/demo/ibm701-zoom.mp4` — the move into one tube
- `artifacts/demo/*.png` and `docs/media/*.png` — stills

`node scripts/record-demo.mjs --stills` skips the video. `--aspect square` records the 1080×1080 frame.

## What the sequence shows

1. The whole bank. Two groups of 36 tubes, one bit of every word on each tube.
2. A move into the least-significant-bit tube. A dot is 0. A dash is 1.
3. The squares program running. One row of that tube becomes the parity of 1² through 32², and the accumulator lamps settle on 11,440.
4. Read-around. The beam sits on 16². The next spot, 17², loses a bit, and the sum comes back as 11,439.
5. The charge restored, and the reason the sweep existed. In 1954 the IBM 737's cores made the same add take 36 microseconds instead of 60.

## The machine, briefly

The 701 was announced to IBM shareholders in April 1952 and to the public on 21 May 1952. Nineteen were installed. Memory was the IBM 706: 72 three-inch Williams tubes, 1,024 bits each, a 12-microsecond cycle. An add took five cycles, two of them refresh. The IBM 737 magnetic-core unit, announced 1 October 1954, removed that refresh.

Instructions are 18 bits, two to a word. The accumulator is a sign plus 37 magnitude bits (the top two are overflow). The multiplier-quotient register is a sign plus 35 bits. Numbers are signed magnitude. The sources for each of those numbers, and the list of things this picture simplifies, are in [docs/HISTORY.md](docs/HISTORY.md).

## Tests

The processor is plain TypeScript under `src/core/`, with no rendering imports. `npm test` runs it. `npm run typecheck` is the same check the build starts with. GitHub Actions runs install, typecheck, test, and build.
