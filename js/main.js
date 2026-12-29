// Tide: playing. Starts and stops the piece, shows what it is doing several times a second,
// and offers a host page a few commands (window.Tide). The controls themselves are in controls.js.

import { VOICES, NOTES, COLOURS, TEST_SECTIONS } from './config.js';
import { state, gather, allChannels, live } from './state.js';
import * as engine from './engine.js';
import { $, put, hooks, pending, chosen, showPending, showController, showKeys, drawLines, sendVol, showHome } from './controls.js';
import * as listen from './scope.js';
import { hands } from './midi.js';

let piece = 'tide', fileName = '', timer = null, t0 = 0, lastBits = 0;
// An audio output opened inside a click (window.Tide.unlock). A host page calls that from its
// own ENTER button, so the sound may begin later, once everything has loaded.
let unlocked = null;
hooks.restart = () => stop().then(start);
hooks.leave = url => { const go = () => { location.href = url; }; live.playing ? stop().then(go, go) : go(); };

/* ---------- play / pause ---------- */
function setStatus(html) { $('status').innerHTML = html; }

async function start() {
  $('play').disabled = true; setStatus('starting…');
  try {
    live.lite = state.bin ? 0 : 1;
    // the unlocked output is used once; later starts come from a click on PLAY and open their own
    const output = unlocked && unlocked.state !== 'closed' ? unlocked : null; unlocked = null;
    await engine.start(piece, { ...allChannels(), lite: live.lite, vol: live.quiet ? 0 : state.vol }, output);
    for (const k in pending) pending[k].clear();   // everything is read fresh at the start
    if ($('scope')) listen.attach(await engine.node());
    live.playing = true; t0 = performance.now(); lastBits = 0; gather.waiting = false; gather.section = -1;
    $('play').textContent = 'PAUSE';
    timer = setInterval(tick, 150); tick();
  } catch (e) {
    console.error('Tide:', e);
    setStatus('Sound could not start in this browser (' + e.message + ').');
  }
  $('play').disabled = false;
}

// The master follows "vol" with a 0.08 s half-time (csound/output.inc), so 0.4 s of silence
// asked for before Csound is stopped leaves under a hundredth of the level: a fade, not a cut.
const FADE = 400;

async function stop() {
  clearInterval(timer); timer = null;
  // fall away before Csound is torn down: stopping it mid-waveform is a click
  if (live.playing) { engine.send('vol', 0); await new Promise(r => setTimeout(r, FADE)); }
  live.playing = false;
  $('play').textContent = 'PLAY'; $('meter').style.width = '0'; $('now').textContent = ''; said.until = 0;
  showHome(); drawLines(0); showKeys(-1, -1);
  for (const k in pending) pending[k].clear();
  showPending();
  await engine.stop();
  setStatus('Paused. PLAY starts a new performance.');
}
$('play').addEventListener('click', () => live.playing ? stop() : start());

// Leaving the page by any other way (a link, the back button): stop as well. Some browsers keep
// a page in memory and bring it back as it was; a Csound left running comes back as noise.
window.addEventListener('pagehide', () => { if (live.playing) stop(); });
window.addEventListener('pageshow', e => { if (e.persisted && (live.playing || engine.isRunning())) stop(); });

// for a host page
window.Tide = {
  start: () => live.playing ? Promise.resolve() : start(),
  stop: () => live.playing ? stop() : Promise.resolve(),
  quiet: q => { live.quiet = !!q; sendVol(); },
  unlock: () => { try { unlocked = unlocked || engine.audio(); unlocked.resume(); } catch (e) { unlocked = null; } },
  loaded: false,   // true once Csound, the piece and its data have arrived
  controller: open => showController(open === undefined ? $('controller').hidden : open),
  isPlaying: () => live.playing };
window.dispatchEvent(new Event('tide-ready'));
engine.loaded.then(() => { window.Tide.loaded = true; window.dispatchEvent(new Event('tide-loaded')); }, () => {});

// a passing message, and how long any of them stays (milliseconds)
const STAY = 6000, said = { text: '', amber: false, until: 0 };
function say(text, amber = false) {
  if (text !== said.text && performance.now() < said.until) return;   // the one on screen is not replaced early
  said.text = text; said.amber = amber; said.until = performance.now() + STAY;
}

// several times a second: show what the piece is doing
async function tick() {
  const t = (performance.now() - t0) / 1000;
  if (piece === 'file') return setStatus(`<b>playing</b> · ${fileName} · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
  if (piece === 'test') {
    let label = TEST_SECTIONS[0][1];
    for (const [s, l] of TEST_SECTIONS) if (t >= s) label = l;
    setStatus(`<b>${label}</b> · ${Math.floor(t)} s`);
    if (t > 51) { await stop(); setStatus('Test finished. Press PLAY to hear it again.'); }
    return;
  }
  // iPhones: the switch on the side silences web pages, which looks like a broken site
  const hush = /iPhone|iPad/.test(navigator.userAgent) && t < 15 ? ' · no sound? check the silent switch' : '';
  setStatus(`<b>playing</b> · ${state.bin ? 'binaural' : 'stereo'} · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${hush}`);
  const values = await engine.read(['level', 'runbits', 'colour_now', 'tonic_now', 'section_now']);
  if (!values || !live.playing) return;
  const [level, bitsF, colour, tonic, section] = values, bits = Math.round(bitsF);
  $('meter').style.width = Math.min(100, level * 400) + '%';

  // a voice that has just begun a phrase has read its controls: nothing of its is pending now
  const begun = bits & ~lastBits; lastBits = bits;
  let cleared = false, heard = false;
  VOICES.forEach((_, v) => { if (begun & (1 << v)) for (const k in pending) if (pending[k].delete(v)) { cleared = true; heard = heard || chosen.has(v); } });
  if (cleared) showPending();
  if (heard) { put('pendTxt', 'rests: in use'); setTimeout(showPending, STAY); }
  if ($('keys')) $('keys').classList.toggle('wait', gather.waiting);

  // a new section answers a root or harmony change
  if (gather.section < 0) gather.section = section;
  const turned = section !== gather.section;
  if (turned) { gather.section = section; gather.waiting = false; said.until = 0; }

  const colourName = COLOURS[Math.round(colour)] || '', note = NOTES[(((Math.round(tonic) + 2) % 12) + 12) % 12];
  put('keyBox', note); drawLines(bits);
  showKeys((((Math.round(tonic) + 2) % 12) + 12) % 12, Math.round(colour));
  const key = `<b>${colourName}</b> on <b>${note}</b>`;
  // A passing message stays on screen for at least STAY, so that it can be read.
  if (gather.waiting) say('changing: after this phrase', true);
  // said only when the piece reports a new section. The three pitched voices are often all
  // between phrases without waiting, and nothing changes then.
  else if (turned) say('shared silence: the scale changes');
  const msg = performance.now() < said.until ? ` · <span${said.amber ? ' style="color:var(--glow)"' : ''}>${said.text}</span>` : '';
  $('now').innerHTML = key + msg;
}

/* ---------- binaural test (only on Tide's own page) ---------- */
function selectPiece(p) {
  piece = p;
  $('pTest').setAttribute('aria-pressed', p === 'test');
  $('pTest').textContent = p === 'tide' ? 'BINAURAL TEST' : 'BACK TO TIDE';
  $('bin').disabled = p !== 'tide';
  if (live.playing) stop().then(start);
  else setStatus(p === 'test' ? 'Binaural test: one source, four ways, about 50 s. Press PLAY.'
    : p === 'file' ? `${fileName} is open. Press PLAY.` : 'Headphones recommended.');
}
if ($('pTest')) $('pTest').addEventListener('click', () => selectPiece(piece === 'tide' ? 'test' : 'tide'));

/* ---------- the studio (only on Tide's own page) ----------
   Meters and a spectrogram, recording, opening a .csd, a MIDI keyboard, and typing shortcuts. */
if ($('scope')) {
  listen.scope($('scope'), () => live.playing);
  // a message for the status line, shown at once whether or not anything is playing
  const tell = text => { $('now').textContent = text; Object.assign(said, { text, amber: false, until: performance.now() + STAY }); };

  // REC: record what is heard to a WAV file; again to stop, and the file is saved
  let clock = null;
  async function record() {
    if (listen.recording()) {
      clearInterval(clock);
      const a = document.createElement('a'), stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
      a.href = URL.createObjectURL(listen.finish()); a.download = `tide-${stamp}.wav`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      $('rec').textContent = 'REC'; $('rec').setAttribute('aria-pressed', 'false');
      return;
    }
    if (!live.playing) await start();
    if (!live.playing) return;   // the sound could not start
    try { await listen.record(); } catch (e) { return tell('this browser cannot record'); }
    $('rec').setAttribute('aria-pressed', 'true');
    const show = () => { const s = Math.floor(listen.seconds()); $('rec').textContent = `STOP ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    clock = setInterval(show, 500); show();
  }
  $('rec').addEventListener('click', record);

  // OPEN CSD: play a Csound file from the listener's computer in place of Tide
  $('openCsd').addEventListener('click', () => $('csdFile').click());
  $('csdFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    fileName = file.name; engine.setSource('file', await file.text()); e.target.value = '';
    selectPiece('file');
  });

  // a note from the MIDI keyboard or the typing keys. In Tide it is a held note of the played
  // voice (csound/voices-pitched.inc), ended on release; an opened file is sent the MIDI itself.
  const note = (n, vel) => {
    if (piece === 'file') return engine.midi(vel ? 0x90 : 0x80, n, vel);
    const id = '30.' + String(n).padStart(3, '0');
    engine.event(vel ? `i ${id} 0 -1 ${n} ${vel}` : `i -${id} 0 0`);
  };
  const press = id => () => $(id).click();
  const keys = { ' ': press('play'), b: press('bin'), r: press('rec'), o: press('openCsd'), m: press('midiBtn'), l: press('learn') };
  [...$('presets').children].forEach((b, i) => { keys[i + 1] = () => b.click(); });
  const hand = hands({ note, keys, say: tell, program: i => { const b = $('presets').children[i]; if (b) b.click(); } });

  $('midiBtn').addEventListener('click', async () => {
    try {
      const n = await hand.midi();
      $('midiBtn').setAttribute('aria-pressed', 'true');
      tell(n ? `${n} MIDI input${n > 1 ? 's' : ''} connected` : 'no MIDI device found yet: plug one in');
    } catch (e) { tell('this browser has no MIDI, or it was not allowed'); }
  });
  // LEARN: move a slider on the page, then a MIDI knob. Shift-click forgets what was learned.
  $('learn').addEventListener('click', e => {
    if (e.shiftKey) { hand.forget(); return tell('MIDI knobs forgotten'); }
    hand.learn(!hand.learning());
    if (hand.learning()) tell('learn: move a slider here, then a MIDI knob');
  });
  setInterval(() => $('learn').setAttribute('aria-pressed', hand.learning() ? 'true' : 'false'), 300);
}

/* ---------- the backdrop video (only on Tide's own page) ----------
   It starts once the sound has loaded, or after five seconds, so the two do not compete for
   the connection; it fades in when it can play. */
if ($('bg')) {
  const bg = $('bg');
  const begin = () => { if (!bg.src) { bg.src = bg.dataset.src; bg.play().catch(() => {}); } };
  bg.addEventListener('playing', () => bg.classList.add('on'), { once: true });
  engine.loaded.then(begin, begin);
  setTimeout(begin, 5000);
}
