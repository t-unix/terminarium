// Cell framebuffer with truecolor + wide-char (emoji) support and diff rendering.

export function isWide(ch) {
  const cp = ch.codePointAt(0);
  return cp >= 0x1f000 || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xff00 && cp <= 0xff60);
}

function sgr(fg, bg) {
  const p = [];
  p.push(fg === -1 ? '39' : `38;2;${(fg >> 16) & 255};${(fg >> 8) & 255};${fg & 255}`);
  p.push(bg === -1 ? '49' : `48;2;${(bg >> 16) & 255};${(bg >> 8) & 255};${bg & 255}`);
  return `\x1b[${p.join(';')}m`;
}

export class Screen {
  constructor() {
    this.w = 0;
    this.h = 0;
    this.full = true;
    this._alloc(0, 0);
  }

  _alloc(w, h) {
    const n = Math.max(0, w * h);
    this.ch = new Array(n).fill(' ');
    this.fg = new Int32Array(n).fill(-1);
    this.bg = new Int32Array(n).fill(-1);
    this.pch = new Array(n).fill(null);
    this.pfg = new Int32Array(n).fill(-2);
    this.pbg = new Int32Array(n).fill(-2);
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this._alloc(w, h);
    this.full = true;
  }

  invalidate() {
    this.full = true;
  }

  clear(bg = -1) {
    this.ch.fill(' ');
    this.fg.fill(-1);
    this.bg.fill(bg);
  }

  // ch: single grapheme string. fg/bg: packed int, -1 default, null = keep existing.
  set(x, y, ch, fg = -1, bg = null) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    const wide = isWide(ch);
    if (wide && x + 1 >= this.w) return;
    this.ch[i] = ch;
    if (fg !== null) this.fg[i] = fg;
    if (bg !== null) this.bg[i] = bg;
    if (wide) {
      const j = i + 1;
      this.ch[j] = ''; // continuation marker
      this.fg[j] = this.fg[i];
      this.bg[j] = this.bg[i];
    }
  }

  text(x, y, str, fg = -1, bg = null) {
    let cx = x;
    for (const ch of str) {
      this.set(cx, y, ch, fg, bg);
      cx += isWide(ch) ? 2 : 1;
    }
    return cx - x;
  }

  fill(x, y, w, h, ch, fg = -1, bg = null) {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, ch, fg, bg);
  }

  // returns ANSI string for the diff since last render
  render() {
    let s = '';
    if (this.full) s += '\x1b[2J';
    let cf = -2;
    let cb = -2;
    let cx = -1;
    let cy = -1;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        let c = this.ch[i];
        const f = this.fg[i];
        const b = this.bg[i];
        if (c === '') {
          // continuation cell of a wide char; never emit directly
          this.pch[i] = c;
          this.pfg[i] = f;
          this.pbg[i] = b;
          continue;
        }
        if (!this.full && c === this.pch[i] && f === this.pfg[i] && b === this.pbg[i]) continue;
        if (cx !== x || cy !== y) s += `\x1b[${y + 1};${x + 1}H`;
        if (f !== cf || b !== cb) {
          s += sgr(f, b);
          cf = f;
          cb = b;
        }
        s += c;
        cx = x + (isWide(c) ? 2 : 1);
        cy = y;
        this.pch[i] = c;
        this.pfg[i] = f;
        this.pbg[i] = b;
      }
    }
    this.full = false;
    return s;
  }

  // plain-text snapshot (for --dump / tests)
  toText() {
    const rows = [];
    for (let y = 0; y < this.h; y++) {
      let row = '';
      for (let x = 0; x < this.w; x++) {
        const c = this.ch[y * this.w + x];
        if (c === '') continue;
        row += c;
      }
      rows.push(row);
    }
    return rows.join('\n');
  }
}
