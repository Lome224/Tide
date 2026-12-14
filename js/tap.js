// Tide: runs on the audio thread while recording. Passes on what it hears as 16-bit samples,
// left and right in turn, ready for a WAV file.
registerProcessor('tap', class extends AudioWorkletProcessor {
  process(inputs) {
    const [l, r = l] = inputs[0];
    if (l) {
      const out = new Int16Array(l.length * 2);
      for (let i = 0; i < l.length; i++) {
        out[2 * i] = Math.max(-1, Math.min(1, l[i])) * 32767;
        out[2 * i + 1] = Math.max(-1, Math.min(1, r[i])) * 32767;
      }
      this.port.postMessage(out, [out.buffer]);
    }
    return true;
  }
});
