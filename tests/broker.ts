// A stand-in for the public relay: just enough MQTT 3.1.1, behind a WebSocket look-alike, all in memory.
type Bytes = Uint8Array;
const dec = new TextDecoder(), enc = new TextEncoder();

export class Broker {
  retained = new Map<string, Bytes>();
  clients = new Set<FakeSocket>();
  /** Never answers a subscription (a relay that has got stuck). */
  mute = false;

  /** The WebSocket class to put in place of the real one. */
  socket() {
    const broker = this;
    return class extends FakeSocket {
      constructor() {
        super(broker);
      }
    };
  }

  publish(topic: string, payload: Bytes, retain: boolean) {
    if (retain) payload.length ? this.retained.set(topic, payload) : this.retained.delete(topic);
    for (const c of this.clients) if (c.subscribed(topic)) c.deliver(topic, payload);
  }
}

class FakeSocket {
  static OPEN = 1;
  readyState = 0;
  binaryType = '';
  bufferedAmount = 0;
  onopen = () => {};
  onerror = () => {};
  onclose = () => {};
  onmessage = (_: { data: ArrayBuffer }) => {};
  private filter = '';
  private will: { topic: string; payload: Bytes; retain: boolean } | null = null;

  constructor(private broker: Broker) {
    setTimeout(() => {
      this.readyState = 1;
      this.onopen();
    }, 1);
  }
  subscribed(topic: string) {
    return !!this.filter && topic.startsWith(this.filter);
  }
  private back(b: number[]) {
    const data = new Uint8Array(b).buffer;
    setTimeout(() => this.readyState === 1 && this.onmessage({ data }), 1);
  }
  deliver(topic: string, payload: Bytes) {
    const t = enc.encode(topic), body = [t.length >> 8, t.length & 255, ...t, ...payload], len: number[] = [];
    let n = body.length;
    do {
      const d = n % 128;
      n = Math.floor(n / 128);
      len.push(n ? d | 128 : d);
    } while (n);
    this.back([0x30, ...len, ...body]);
  }
  send(b: Bytes) {
    let i = 1;
    while (b[i++] & 128);
    const body = b.subarray(i), kind = b[0] & 0xf0;
    let at = 0;
    const text = () => {
      const n = (body[at] << 8) | body[at + 1], s = body.subarray(at + 2, at + 2 + n);
      at += 2 + n;
      return s;
    };
    if (kind === 0x10) {
      at = 10;
      text();
      if (body[7] & 4) this.will = { topic: dec.decode(text()), payload: text().slice(), retain: !!(body[7] & 0x20) };
      this.broker.clients.add(this);
      this.back([0x20, 2, 0, 0]);
    } else if (kind === 0x80) {
      if (this.broker.mute) return;
      at = 2;
      this.filter = dec.decode(text()).replace('#', '');
      this.back([0x90, 3, body[0], body[1], 0]);
      for (const [t, p] of this.broker.retained) if (this.subscribed(t)) this.deliver(t, p);
    } else if (kind === 0x30) {
      const topic = dec.decode(text());
      this.broker.publish(topic, body.slice(at), !!(b[0] & 1));
    } else if (kind === 0xe0) this.will = null;
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.broker.clients.delete(this);
    if (this.will) this.broker.publish(this.will.topic, this.will.payload, this.will.retain);
    setTimeout(() => this.onclose(), 1);
  }
}
