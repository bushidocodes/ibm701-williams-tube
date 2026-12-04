/** A faint 60 Hz hum and a soft click. Off until the operator asks. */
export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let enabled = false;

  function ensure(): void {
    if (ctx && master) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0;
    const hum = ctx.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 60;
    const over = ctx.createOscillator();
    over.type = "triangle";
    over.frequency.value = 120;
    const overGain = ctx.createGain();
    overGain.gain.value = 0.2;
    hum.connect(master);
    over.connect(overGain);
    overGain.connect(master);
    master.connect(ctx.destination);
    hum.start();
    over.start();
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle(): boolean {
      ensure();
      enabled = !enabled;
      if (!ctx || !master) return enabled;
      if (ctx.state === "suspended") void ctx.resume();
      master.gain.setTargetAtTime(enabled ? 0.015 : 0, ctx.currentTime, 0.04);
      return enabled;
    },
    click(): void {
      if (!enabled || !ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 1400;
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.025);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.03);
    },
  };
}
