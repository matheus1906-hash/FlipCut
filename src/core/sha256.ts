// SHA-256 em pedaços (FIPS 180-4). O do navegador pede o arquivo inteiro na memória, o que não serve para vídeos de vários GB.
const primes = (count: number) => { const list: number[] = []; for (let n = 2; list.length < count; n++) if (list.every(p => n % p)) list.push(n); return list; };
const fraction = (v: number) => (v - Math.floor(v)) * 2 ** 32 | 0;
const K = Int32Array.from(primes(64), p => fraction(Math.cbrt(p))), START = Int32Array.from(primes(8), p => fraction(Math.sqrt(p)));

export class Sha256 {
  private state = START.slice();
  private words = new Int32Array(64);
  private rest = new Uint8Array(64);
  private held = 0;
  private length = 0;

  add(data: Uint8Array) {
    this.length += data.length;
    let at = 0;
    if (this.held) {
      at = Math.min(64 - this.held, data.length);
      this.rest.set(data.subarray(0, at), this.held);
      this.held += at;
      if (this.held < 64) return this;
      this.block(this.rest, 0);
      this.held = 0;
    }
    for (; at + 64 <= data.length; at += 64) this.block(data, at);
    this.rest.set(data.subarray(at));
    this.held = data.length - at;
    return this;
  }

  hex(): string {
    const { length } = this, end = new Uint8Array((this.held < 56 ? 64 : 128) - this.held), view = new DataView(end.buffer);
    end[0] = 0x80;
    view.setUint32(end.length - 8, Math.floor(length / 2 ** 29));
    view.setUint32(end.length - 4, length * 8 % 2 ** 32);
    this.add(end);
    return [...this.state].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }

  private block(d: Uint8Array, at: number) {
    const w = this.words, s = this.state;
    for (let i = 0; i < 16; i++, at += 4) w[i] = d[at] << 24 | d[at + 1] << 16 | d[at + 2] << 8 | d[at + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3) + w[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10) | 0;
    }
    let [a, b, c, e4, e, f, g, h] = s;
    for (let i = 0; i < 64; i++) {
      const x = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
      const y = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      h = g; g = f; f = e; e = e4 + x | 0; e4 = c; c = b; b = a; a = x + y | 0;
    }
    s[0] += a; s[1] += b; s[2] += c; s[3] += e4; s[4] += e; s[5] += f; s[6] += g; s[7] += h;
  }
}
