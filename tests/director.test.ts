import { describe, expect, it } from "vitest";
import { DEMO_SECONDS, createDirector } from "../src/demo/director";

describe("demo director", () => {
  it("plays the squares, the spill, and the restoration on a fixed clock", () => {
    const director = createDirector();
    const mid = director.seek(30);
    expect(director.machine.cpu.halted).toBe(true);
    expect(director.machine.acValue()).toBe(11440n);
    expect(mid.answer?.text).toBe("11,440");
    expect(mid.answer?.bad).toBe(false);
    expect(mid.shot === "tube" || mid.shot === "approach").toBe(true);

    const spilled = director.seek(43);
    expect(director.machine.acValue()).toBe(11439n);
    expect(spilled.answer?.bad).toBe(true);
    expect(spilled.caption?.line).toContain("11,439");
    expect(spilled.failure).toBe(true);

    const restored = director.seek(50);
    expect(director.machine.acValue()).toBe(11440n);
    expect(restored.answer?.bad).toBe(false);
    expect(restored.failure).toBe(false);

    const closing = director.seek(DEMO_SECONDS - 0.4);
    expect(closing.done).toBe(false);
    expect(closing.caption?.kicker).toContain("remembered");

    const end = director.seek(DEMO_SECONDS);
    expect(end.done).toBe(true);
    expect(end.caption).toBeNull();
  });
});
