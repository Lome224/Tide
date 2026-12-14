// Tide: playing by hand. A MIDI keyboard, the typing keys, and MIDI knobs learned to the
// page's sliders. Knows nothing about the piece: it calls what it is given.
//   o.note(n, vel)      a key went down (vel 1 to 127) or up (vel 0); n is a MIDI note number
//   o.program(i)        a MIDI program change
//   o.keys              typing shortcuts: { ' ': fn, b: fn, ... }
//   o.say(text)         a short message for the page

const KEY = 'tideMidi';
const NOTE_KEYS = 'awsedftgyhujk';   // the typing keys as one octave of a piano, from C

export function hands(o) {
  /* ---------- MIDI knobs: learned to the page's sliders ---------- */
  let map = {};                       // controller number -> id of a slider
  try { map = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  let armed = false, target = '';
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) {} };
  // while learning, the slider that is moved is the one the next MIDI knob will turn
  document.addEventListener('input', e => {
    if (armed && e.isTrusted && e.target.matches('#controller input[type=range]')) {
      target = e.target.id; o.say(`${target.toUpperCase()}: now move a MIDI knob`);
    }
  }, true);
  function knob(cc, v) {
    if (armed && target) { map[cc] = target; keep(); armed = false; o.say(`MIDI knob ${cc} turns ${target.toUpperCase()}`); }
    const el = document.getElementById(map[cc]);
    if (!el) return;
    el.value = +el.min + (el.max - el.min) * v / 127;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- MIDI in ---------- */
  function heard({ data: [status, a, b] }) {
    const kind = status & 0xf0;
    if (kind === 0x90 && b > 0) o.note(a, b);
    else if (kind === 0x80 || kind === 0x90) o.note(a, 0);
    else if (kind === 0xb0) knob(a, b);
    else if (kind === 0xc0) o.program(a);
  }
  // returns how many MIDI inputs are connected; throws if the browser has no MIDI or it was refused
  async function midi() {
    const access = await navigator.requestMIDIAccess();
    const bind = () => access.inputs.forEach(input => { input.onmidimessage = heard; });
    access.onstatechange = bind; bind();
    return access.inputs.size;
  }

  /* ---------- typing: shortcuts, and one octave of notes ---------- */
  let octave = 0;
  const down = new Set();
  const typing = e => e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range';
  document.addEventListener('keydown', e => {
    if (typing(e) || e.repeat) return;
    const k = e.key.toLowerCase(), n = NOTE_KEYS.indexOf(k);
    if (k === 'z' || k === 'x') octave = Math.max(-3, Math.min(3, octave + (k === 'x' ? 1 : -1)));
    else if (n >= 0 && k.length === 1) { const note = 60 + 12 * octave + n; down.add(k + note); o.note(note, 96); }
    else if (o.keys[k]) { e.preventDefault(); o.keys[k](); }
  });
  document.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (k === ' ' && !typing(e)) e.preventDefault();   // or a focused button would be pressed as well
    // the note that this key began, whatever the octave is by now
    down.forEach(d => { if (d[0] === k) { down.delete(d); o.note(+d.slice(1), 0); } });
  });

  return {
    midi,
    learning: () => armed,
    learn(on) { armed = on; target = ''; },
    forget() { map = {}; keep(); },
  };
}
