// AKAI APC mini mk2 — Web MIDI interface
//
// Input:
//   pads      : notes 0-63 (note 0 = bottom-left, 63 = top-right), ch 0
//   track btns: notes 100-107 (bottom row of round buttons)
//   scene btns: notes 112-119 (right column of round buttons)
//   shift     : note 122
//   faders    : CC 48-56, ch 0
// Output (LED):
//   pads      : note-on, channel = behavior (6 = solid 100%, 10 = pulse),
//               velocity = color index in the mk2 128-color palette
//   buttons   : note-on ch 0, velocity 0 = off, 1 = on, 2 = blink

export const PAD_COLORS = {
  off: 0, white: 3, red: 5, orange: 9, yellow: 13,
  green: 21, cyan: 37, blue: 45, purple: 49, magenta: 53,
};

export class APCMini {
  constructor(onEvent) {
    this.onEvent = onEvent; // ({type, ...}) => void
    this.input = null;
    this.output = null;
    this.connected = false;
    this.onConnectionChange = null;
  }

  async init() {
    if (!navigator.requestMIDIAccess) throw new Error('Web MIDI unsupported');
    this.access = await navigator.requestMIDIAccess({ sysex: false });
    this._scan();
    this.access.addEventListener('statechange', () => this._scan());
  }

  _scan() {
    const isAPC = (p) => /apc\s*mini/i.test(p.name || '');
    let input = null, output = null;
    for (const p of this.access.inputs.values()) if (isAPC(p)) input = p;
    for (const p of this.access.outputs.values()) if (isAPC(p)) output = p;

    const wasConnected = this.connected;
    if (input && input !== this.input) {
      if (this.input) this.input.onmidimessage = null;
      this.input = input;
      this.input.onmidimessage = (e) => this._onMessage(e);
    }
    this.output = output;
    this.connected = !!(input && output);
    if (this.connected !== wasConnected && this.onConnectionChange) {
      this.onConnectionChange(this.connected);
    }
  }

  _onMessage(e) {
    const [status, d1, d2] = e.data;
    const type = status & 0xf0;
    if (type === 0xb0) {
      // faders CC 48-56
      if (d1 >= 48 && d1 <= 56) {
        this.onEvent({ type: 'fader', index: d1 - 48, value: d2 / 127 });
      }
      return;
    }
    const pressed = type === 0x90 && d2 > 0;
    const released = type === 0x80 || (type === 0x90 && d2 === 0);
    if (!pressed && !released) return;

    if (d1 <= 63) {
      // pad: convert note to UI slot index (slot 0 = top-left)
      const col = d1 % 8;
      const rowFromBottom = d1 >> 3;
      const slot = (7 - rowFromBottom) * 8 + col;
      this.onEvent({ type: pressed ? 'pad' : 'padUp', slot });
    } else if (d1 >= 100 && d1 <= 107 && pressed) {
      this.onEvent({ type: 'track', index: d1 - 100 });
    } else if (d1 >= 112 && d1 <= 119 && pressed) {
      this.onEvent({ type: 'scene', index: d1 - 112 });
    } else if (d1 === 122) {
      this.onEvent({ type: 'shift', pressed });
    }
  }

  // slot: UI index (0 = top-left) → hardware note
  static slotToNote(slot) {
    const uiRow = Math.floor(slot / 8);
    const col = slot % 8;
    return (7 - uiRow) * 8 + col;
  }

  setPadColor(slot, color, pulse = false, dim = false) {
    if (!this.output) return;
    const ch = pulse ? 10 : dim ? 0 : 6; // pulse 1/2 | dim 10% | solid 100%
    this.output.send([0x90 | ch, APCMini.slotToNote(slot), color]);
  }

  setTrackLed(index, mode) { // 0 off, 1 on, 2 blink
    if (!this.output) return;
    this.output.send([0x90, 100 + index, mode]);
  }

  setSceneLed(index, mode) {
    if (!this.output) return;
    this.output.send([0x90, 112 + index, mode]);
  }

  clearAll() {
    if (!this.output) return;
    for (let n = 0; n < 64; n++) this.output.send([0x96, n, 0]);
    for (let n = 100; n <= 107; n++) this.output.send([0x90, n, 0]);
    for (let n = 112; n <= 119; n++) this.output.send([0x90, n, 0]);
  }
}
