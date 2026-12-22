// Dos tonos con WebAudio, sin archivos. En el iPad el audio solo arranca después de tocar la pantalla.
let ctx: AudioContext | null = null;

export function desbloquearSonido() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  } catch {
    /* sin audio en este navegador */
  }
}

export const sonidoListo = () => ctx?.state === "running";

export function pitar() {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  [880, 1320].forEach((hz, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = "sine";
    o.frequency.value = hz;
    const ini = t + i * 0.22;
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(0.5, ini + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + 0.2);
    o.connect(g).connect(ctx!.destination);
    o.start(ini);
    o.stop(ini + 0.21);
  });
}
