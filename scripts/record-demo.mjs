#!/usr/bin/env node
/**
 * Record the IBM 701 demo.
 *
 *   npm run build
 *   npm run record
 *
 * Builds, serves `vite preview`, then drives
 * `?demo=1&record=1` one frame at a time and encodes with ffmpeg.
 * Headless Chromium uses SwiftShader, which is too slow for a realtime
 * capture, so the picture is stepped at a fixed 30 fps.
 *
 *   node scripts/record-demo.mjs                 # 1920×1080, ~58s
 *   node scripts/record-demo.mjs --aspect square # 1080×1080
 *   node scripts/record-demo.mjs --stills        # screenshots only
 *
 * Writes:
 *   artifacts/demo/ibm701-demo.mp4
 *   artifacts/demo/ibm701-demo.webm
 *   artifacts/demo/ibm701-zoom.mp4     (the move into one tube, 18s)
 *   artifacts/demo/*.png
 *   docs/media/*.png                   (stills the README uses)
 *
 * Needs Playwright's Chromium (`npx playwright install chromium`) and ffmpeg.
 */
import { spawn } from "node:child_process";
import { mkdir, copyFile, readdir } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const aspect = argv.includes("--aspect") ? argv[argv.indexOf("--aspect") + 1] : "wide";
const stillsOnly = argv.includes("--stills");
const fps = 30;
const seconds = 58;
const port = 4173;
const base = `http://127.0.0.1:${port}`;

const outDir = path.join(root, "artifacts", "demo");
const mediaDir = path.join(root, "docs", "media");
const frameDir = path.join("/tmp", "ibm701-frames");

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, stdio: "inherit", ...opts });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

async function startPreview() {
  const child = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const log = createWriteStream(path.join("/tmp", "ibm701-preview.log"));
  child.stdout.on("data", (buf) => log.write(buf));
  child.stderr.on("data", (buf) => log.write(buf));
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(base + "/");
      if (res.status < 500) return child;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill("SIGTERM");
  throw new Error("vite preview did not start");
}

async function shoot(page, file) {
  await page.screenshot({ path: file, type: "png" });
}

async function stills(page) {
  const shots = [
    ["bank.png", `/?demo=1&t=4${aspect === "square" ? "&aspect=square" : ""}`],
    ["tube.png", "/?demo=1&t=32"],
    ["spill.png", "/?demo=1&t=43"],
    ["square.png", "/?demo=1&aspect=square&t=4"],
    ["interactive.png", "/"],
  ];
  await mkdir(outDir, { recursive: true });
  await mkdir(mediaDir, { recursive: true });
  for (const [name, url] of shots) {
    const square = url.includes("aspect=square");
    await page.setViewportSize(square ? { width: 1080, height: 1080 } : { width: 1920, height: 1080 });
    await page.goto(base + url, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const dest = path.join(outDir, name);
    await shoot(page, dest);
    if (name !== "interactive.png") await copyFile(dest, path.join(mediaDir, name));
    console.log("still", name);
  }
}

async function interact(page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.click("#btn-run");
  await page.waitForFunction(() => document.querySelector("#btn-run")?.textContent === "Pause");
  await page.click("#btn-step");
  await page.click("#btn-consult");
  const hidden = await page.locator("#monitor").getAttribute("hidden");
  if (hidden !== null) throw new Error("Consult spot did not open the storage monitor");
  await page.click("#btn-wide");
  await page.click("#btn-sources");
  await page.click("#btn-close-sources");
  await page.click("#btn-reset");
  console.log("interactive controls ok");
}

async function encode(pattern, out, lead = []) {
  await run(
    "ffmpeg",
    ["-y", "-framerate", String(fps), ...lead, "-i", pattern, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", out],
    { stdio: "ignore" },
  );
}

async function record(page) {
  const square = aspect === "square";
  const size = square ? { width: 1080, height: 1080 } : { width: 1920, height: 1080 };
  await page.setViewportSize(size);
  const q = square ? "&aspect=square" : "";
  await page.goto(`${base}/?demo=1&record=1${q}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => typeof window.__ibm701Frame === "function");
  await mkdir(frameDir, { recursive: true });
  const frames = seconds * fps;
  for (let i = 0; i <= frames; i++) {
    const dt = i === 0 ? 0 : 1 / fps;
    await page.evaluate((step) => window.__ibm701Frame(step), dt);
    const name = `f${String(i).padStart(4, "0")}.jpg`;
    await page.screenshot({ path: path.join(frameDir, name), type: "jpeg", quality: 84 });
    if (i % 90 === 0) console.log(`frame ${i}/${frames}`);
  }
  await mkdir(outDir, { recursive: true });
  const mp4 = path.join(outDir, "ibm701-demo.mp4");
  const zoom = path.join(outDir, "ibm701-zoom.mp4");
  const webm = path.join(outDir, "ibm701-demo.webm");
  const pattern = path.join(frameDir, "f%04d.jpg");
  await encode(pattern, mp4);
  await encode(pattern, zoom, ["-ss", "16", "-t", "18"]);
  await run(
    "ffmpeg",
    ["-y", "-i", mp4, "-c:v", "libvpx-vp9", "-crf", "34", "-b:v", "0", "-an", webm],
    { stdio: "ignore" },
  );
  console.log("wrote", mp4);
  console.log("wrote", zoom);
  console.log("wrote", webm);
}

async function publish() {
  const share = "/opt/cursor/artifacts";
  await mkdir(share, { recursive: true });
  for (const name of await readdir(outDir)) {
    if (/\.(png|mp4|webm)$/.test(name)) {
      await copyFile(path.join(outDir, name), path.join(share, name));
      console.log("artifact", path.join(share, name));
    }
  }
}

console.log("building");
await run("npm", ["run", "build"]);

const preview = await startPreview();
const browser = await chromium.launch({
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
page.on("pageerror", (err) => console.error("pageerror", err));
try {
  await interact(page);
  await stills(page);
  if (!stillsOnly) await record(page);
  await publish();
} finally {
  await browser.close();
  try {
    process.kill(-preview.pid, "SIGTERM");
  } catch {
    preview.kill("SIGTERM");
  }
}
