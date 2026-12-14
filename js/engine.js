// Tide: the sound engine. Loads Csound, the piece and the HRTF data; starts and stops it;
// passes numbers in and out. Knows nothing about the page.

import { PIECES } from './config.js';

const RATES = [44100, 48000, 96000];

// Tide's own files are found relative to this script, so the piece also works when the
// page that shows it lives on another site.
const BASE = new URL('..', import.meta.url).href;
// Csound itself is kept with Tide (vendor/csound.js), so nothing is fetched from anyone else's server
const CSOUND_URL = BASE + 'vendor/csound.js';

const fetchText = url => fetch(BASE + url).then(r => { if (!r.ok) throw new Error(url); return r.text(); });

// The piece is one .csd that #includes its parts. They are fetched and joined here, so
// Csound in the browser receives a single text.
const sources = {};
export function getSource(piece) {
  return sources[piece] ??= (async () => {
    const url = PIECES[piece], dir = url.slice(0, url.lastIndexOf('/') + 1);
    let text = await fetchText(url);
    const names = [...text.matchAll(/^#include "([^"]+)"$/gm)].map(m => m[1]);
    const parts = await Promise.all(names.map(n => fetchText(dir + n)));
    names.forEach((n, i) => { text = text.replace(`#include "${n}"`, () => parts[i]); });
    return text;
  })();
}

// a piece given as text (a .csd opened from the listener's computer) instead of fetched
export function setSource(piece, text) { sources[piece] = Promise.resolve(text); }

const hrtf = {};
function getHrtf(rate) {
  return hrtf[rate] ??= Promise.all(['left', 'right'].map(ear => {
    const f = `hrtf-${rate}-${ear}.dat`;
    return fetch(BASE + 'media/hrtf/' + f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })
      .then(b => [f, new Uint8Array(b)]);
  }));
}

// Start loading early, so PLAY is quick: Csound, the piece, and the HRTF data for the most
// common sample rate (another rate's data is fetched at the start, if it is needed).
const modP = import(CSOUND_URL);
export const loaded = Promise.all([modP, getSource('tide'), getHrtf(48000)]);
loaded.catch(() => {});

let cs = null;
export const isRunning = () => cs !== null;

// The HRTF data exists for three sample rates only (44.1, 48 and 96 kHz), and the pieces are
// written at 48 kHz. A device running at any other rate (a Bluetooth headset can put the
// browser at 16 or 24 kHz) would leave the binaural opcodes without data, so the output is
// asked for at 48 kHz and the browser resamples to whatever the device wants.
// One output is kept and reused, because a browser allows only a handful; a closed one is replaced.
let ctx = null;
export function audio() {
  if (ctx && ctx.state !== 'closed') return ctx;
  try { ctx = new AudioContext({ sampleRate: 48000 }); }
  catch (e) { ctx = new AudioContext(); }
  return ctx;
}

// Start a piece with every control already set. Throws if the browser cannot play it.
// audioContext: optional; one the page opened during a click, so the browser lets it sound.
export async function start(piece, channels, audioContext) {
  // made before anything is awaited, so it still counts as opened inside the click on PLAY
  const own = { audioContext: audioContext || audio() };
  const mod = await modP;
  const text = await getSource(piece);
  const make = async opts => {
    const c = await mod.Csound(opts);
    // an opened file may play from MIDI: this lets the page's keyboard reach it
    if (piece === 'file') await c.setOption('-M0');
    if (await c.compileCsdText(text) !== 0) throw new Error('compile failed');
    const rate = Math.round(await c.getSr());
    // an opened file may not be binaural at all, so for it the data is given only if there is any
    if (RATES.includes(rate)) for (const [f, data] of await getHrtf(rate)) await c.fs.writeFile(f, data);
    else if (piece !== 'file') throw new Error('no HRTF data for ' + rate + ' Hz');
    for (const k in channels) await c.setControlChannel(k, channels[k]);
    await c.setControlChannel('ui', 1);  // from now on the piece follows the page's controls
    await c.start();
    return c;
  };
  try { cs = await make(own); }
  catch (e) { console.warn('Tide: retrying with ScriptProcessor', e); cs = await make({ ...own, useSPN: true }); }
}

export async function stop() {
  const c = cs; cs = null;
  if (c) { try { await c.stop(); await c.destroy(); } catch (e) {} }
}

// set one control; ignored when nothing is playing
export function send(name, value) { if (cs) cs.setControlChannel(name, value).catch(() => {}); }

// the node Csound sounds through, for the meters and for recording; null if nothing is playing
export async function node() { try { return cs ? await cs.getNode() : null; } catch (e) { return null; } }

// a line of score, such as a note; and a MIDI message, for a piece that listens to MIDI itself
export function event(text) { if (cs) Promise.resolve(cs.inputMessage(text)).catch(() => {}); }
export function midi(status, a, b) { if (cs) Promise.resolve(cs.midiMessage(status, a, b)).catch(() => {}); }

// read several values back from the piece; null if it stopped meanwhile
export async function read(names) {
  const c = cs;
  if (!c) return null;
  try {
    const values = await Promise.all(names.map(n => c.getControlChannel(n)));
    return cs === c ? values : null;
  } catch (e) { return null; }
}
