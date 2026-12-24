/** Finds tempo and first beat from mono samples. Returns bpm 0 when there is no steady pulse. */
export function findBeat(pcm: Float32Array, rate: number): { bpm: number; first: number } {
  const hop = Math.round(rate / 100), n = Math.floor(pcm.length / hop);
  if (n < 400) return { bpm: 0, first: 0 };
  const hz = rate / hop, energy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) e += pcm[j] * pcm[j];
    energy[i] = Math.log(1e-6 + e / hop);
  }
  const onset = new Float32Array(n);
  for (let i = 1; i < n; i++) onset[i] = Math.max(0, energy[i] - energy[i - 1]);
  const mean = onset.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) onset[i] = Math.max(0, onset[i] - mean);
  const at = (x: number) => { const i = Math.floor(x), f = x - i; return i + 1 < n ? onset[i] * (1 - f) + onset[i + 1] * f : 0; };
  let best = { score: 0, bpm: 0 };
  const scores: number[] = [];
  for (let bpm = 70; bpm <= 170; bpm += 0.25) {
    const lag = (60 / bpm) * hz;
    let s = 0;
    for (let k = 1; k <= 4; k++) for (let i = 0; i + lag * k < n - 1; i++) s += (onset[i] * Math.max(at(i + lag * k), 0.6 * at(i + lag * k - 1), 0.6 * at(i + lag * k + 1))) / k;
    s *= Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2); // songs cluster around a walking pace
    scores.push(s);
    if (s > best.score) best = { score: s, bpm };
  }
  // A real pulse stands well clear of the typical tempo; noise scores about the same everywhere.
  const typical = scores.sort((a, b) => a - b)[scores.length >> 1];
  if (best.score < typical * 1.6 || !best.score) return { bpm: 0, first: 0 };
  const lag = (60 / best.bpm) * hz;
  let first = 0, top = -1;
  for (let p = 0; p < lag; p++) {
    let s = 0;
    for (let x = p; x < n - 1; x += lag) s += at(x);
    if (s > top) { top = s; first = p; }
  }
  return { bpm: best.bpm, first: first / hz };
}
