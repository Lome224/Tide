// Tide: listening to the output. Two level meters (left, right), a small spectrogram, and
// recording to a WAV file. Knows nothing about the piece: it is given the node Csound sounds through.

let ctx = null, inlet, sink, anaL, anaR, anaM, tap = null, chunks = null, frames = 0;

// One set of listeners per audio output. Everything hangs off `inlet`; `sink` is a silent
// path to the output, which keeps a browser processing nodes that nothing else is heard through.
function build(c) {
  ctx = c; tap = null;
  inlet = c.createGain(); sink = c.createGain(); sink.gain.value = 0; sink.connect(c.destination);
  const split = c.createChannelSplitter(2);
  [anaL, anaR, anaM] = [0, 1, 2].map(() => c.createAnalyser());
  anaM.smoothingTimeConstant = 0.5;
  inlet.connect(split); split.connect(anaL, 0); split.connect(anaR, 1); inlet.connect(anaM); inlet.connect(sink);
}

// at each start: Csound's node is a new one every time
export function attach(node) {
  if (!node) return;
  if (node.context !== ctx) build(node.context);
  node.connect(inlet);
}

/* ---------- recording ---------- */
export const recording = () => chunks !== null;
export const seconds = () => ctx ? frames / ctx.sampleRate : 0;

export async function record() {
  if (!tap) {
    await ctx.audioWorklet.addModule(new URL('./tap.js', import.meta.url));
    tap = new AudioWorkletNode(ctx, 'tap', { channelCount: 2, channelCountMode: 'explicit' });
    tap.port.onmessage = e => { if (chunks) { chunks.push(e.data); frames += e.data.length / 2; } };
    tap.connect(sink);
  }
  chunks = []; frames = 0; inlet.connect(tap);
}

// stop, and return the recording as a WAV file (16 bit, stereo)
export function finish() {
  inlet.disconnect(tap);
  const bytes = frames * 4, h = new DataView(new ArrayBuffer(44)), text = (at, s) => [...s].forEach((ch, i) => h.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); h.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); h.setUint32(16, 16, true);
  h.setUint16(20, 1, true); h.setUint16(22, 2, true); h.setUint32(24, ctx.sampleRate, true);
  h.setUint32(28, ctx.sampleRate * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true);
  text(36, 'data'); h.setUint32(40, bytes, true);
  const file = new Blob([h, ...chunks], { type: 'audio/wav' });
  chunks = null;
  return file;
}

/* ---------- the drawing: meters on the left, the spectrogram scrolling beside them ---------- */
// cv: a <canvas>. playing(): whether there is anything to show.
export function scope(cv, playing) {
  const g = cv.getContext('2d'), wave = new Float32Array(2048), bins = new Uint8Array(1024);
  const LOW = 40, HIGH = 16000;     // the spectrogram's range in Hz, on a logarithmic scale
  let W = 0, H = 0, M = 0, col = null, n = 0;
  const hold = [0, 0];

  // level of one side, 0 to 1 over 60 dB
  const level = ana => {
    ana.getFloatTimeDomainData(wave);
    let sum = 0;
    for (const x of wave) sum += x * x;
    return Math.max(0, Math.min(1, 1 + 20 * Math.log10(Math.sqrt(sum / wave.length) + 1e-9) / 60));
  };

  function draw() {
    requestAnimationFrame(draw);
    const k = devicePixelRatio || 1, w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k);
    if (w !== W || h !== H) { cv.width = W = w; cv.height = H = h; M = Math.round(22 * k); col = g.createImageData(1, H); }
    if (!ctx || !W) return;
    const on = playing();
    // meters: a bar each for left and right, a line where the level last peaked
    g.fillStyle = '#000'; g.fillRect(0, 0, M, H);
    [anaL, anaR].forEach((ana, i) => {
      const v = on ? level(ana) : 0, bw = Math.round(M * 0.32), x = Math.round(M * (0.1 + 0.44 * i));
      hold[i] = Math.max(v, hold[i] - 0.004);
      g.fillStyle = v > 0.9 ? '#ffd98a' : '#e8e8e8'; g.fillRect(x, H - v * H, bw, v * H);
      g.fillStyle = '#8a8a8a'; g.fillRect(x, Math.min(H - 1, H - hold[i] * H), bw, 1);
    });
    // spectrogram: every third frame the picture moves one step left and a new column is drawn
    if (!on || ++n % 3) return;
    anaM.getByteFrequencyData(bins);
    g.drawImage(cv, M + 1, 0, W - M - 1, H, M, 0, W - M - 1, H);
    for (let y = 0; y < H; y++) {
      const f = LOW * (HIGH / LOW) ** (1 - y / H), b = Math.min(1023, Math.round(f / (ctx.sampleRate / 2) * 1024));
      const v = (bins[b] / 255) ** 2;
      col.data.set([255 * v, 236 * v, 190 * v, 255], y * 4);
    }
    g.putImageData(col, W - 1, 0);
  }
  draw();
}
