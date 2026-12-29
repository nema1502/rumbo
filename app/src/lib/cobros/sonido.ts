// El golpe del sello cuando entra un pago: dos notas cortas y una vibración. Se arma en el momento, sin bajar nada. El
// navegador solo deja sonar después de un toque, así que se prepara al tocar "Cobrar". Con el celular en silencio no suena,
// y nunca falla: la pantalla ya lo dice todo.
let audio: AudioContext | null = null;

export function prepareSound(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    /* este navegador no suena */
  }
}

function note(context: AudioContext, hz: number, at: number, seconds: number): void {
  const wave = context.createOscillator();
  const volume = context.createGain();
  wave.type = "triangle";
  wave.frequency.value = hz;
  volume.gain.setValueAtTime(0.0001, at);
  volume.gain.exponentialRampToValueAtTime(0.35, at + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  wave.connect(volume).connect(context.destination);
  wave.start(at);
  wave.stop(at + seconds);
}

export function paidSound(): void {
  try {
    navigator.vibrate?.([18, 40, 70]);
    if (audio?.state !== "running") return;
    note(audio, 659.25, audio.currentTime + 0.02, 0.16);
    note(audio, 987.77, audio.currentTime + 0.13, 0.42);
  } catch {
    /* sin sonido */
  }
}
