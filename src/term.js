// Raw terminal control: alt screen, raw input, SGR mouse decoding, resize events.
import { EventEmitter } from 'node:events';
import { StringDecoder } from 'node:string_decoder';

export class Term extends EventEmitter {
  constructor() {
    super();
    this.dec = new StringDecoder('utf8');
    this.buf = '';
    this.active = false;
  }

  get cols() {
    return process.stdout.columns || 80;
  }
  get rows() {
    return process.stdout.rows || 24;
  }

  start() {
    if (!process.stdout.isTTY || !process.stdin.isTTY) {
      throw new Error('terminarium needs an interactive terminal (TTY)');
    }
    this.active = true;
    process.stdin.setRawMode(true);
    process.stdin.resume();
    this._onData = (c) => this._data(c);
    process.stdin.on('data', this._onData);
    this._onResize = () => this.emit('resize', { w: this.cols, h: this.rows });
    process.stdout.on('resize', this._onResize);
    // alt screen, hide cursor, any-motion mouse tracking + SGR encoding
    this.write('\x1b[?1049h\x1b[?25l\x1b[?1003h\x1b[?1006h');
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.write('\x1b[?1003l\x1b[?1006l\x1b[0m\x1b[?25h\x1b[?1049l');
    try {
      process.stdin.setRawMode(false);
    } catch {}
    process.stdin.pause();
    process.stdin.off('data', this._onData);
    process.stdout.off('resize', this._onResize);
  }

  write(s) {
    process.stdout.write(s);
  }

  _data(chunk) {
    this.buf += this.dec.write(chunk);
    this._parse();
  }

  _parse() {
    let b = this.buf;
    while (b.length) {
      if (b[0] === '\x1b') {
        let m;
        if ((m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(b))) {
          this._mouse(+m[1], +m[2] - 1, +m[3] - 1, m[4] === 'm');
          b = b.slice(m[0].length);
          continue;
        }
        if ((m = /^\x1b\[[0-9;<]*[A-Za-z~]/.exec(b))) {
          const s = m[0];
          const fin = s[s.length - 1];
          const arrows = { A: 'UP', B: 'DOWN', C: 'RIGHT', D: 'LEFT' };
          if (arrows[fin] && s.length === 3) this.emit('key', arrows[fin]);
          b = b.slice(s.length);
          continue;
        }
        if (b.length === 1) {
          this.emit('key', 'ESC');
          b = '';
          continue;
        }
        b = b.slice(1);
        continue;
      }
      const cp = b.codePointAt(0);
      const ch = String.fromCodePoint(cp);
      b = b.slice(ch.length);
      if (ch === '\x03') this.emit('key', 'C-c');
      else if (ch === '\r' || ch === '\n') this.emit('key', 'ENTER');
      else if (ch === '\x7f') this.emit('key', 'BACKSPACE');
      else this.emit('key', ch);
    }
    this.buf = b;
  }

  _mouse(b, x, y, release) {
    const base = b & ~28; // strip shift/meta/ctrl modifier bits
    if (base >= 64) {
      this.emit('mouse', { type: 'wheel', dy: base === 64 ? -1 : 1, x, y });
      return;
    }
    const btn = base & 3;
    if (base & 32) {
      this.emit('mouse', { type: btn === 3 ? 'move' : 'drag', btn, x, y });
      return;
    }
    this.emit('mouse', { type: release || btn === 3 ? 'up' : 'down', btn, x, y });
  }
}
