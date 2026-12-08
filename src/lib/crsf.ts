export type Telemetry = {
  latitude?: number; longitude?: number; groundSpeedKmh?: number; headingDeg?: number; gpsAltitudeM?: number; satellites?: number;
  voltageV?: number; currentA?: number; consumedMah?: number; batteryRemaining?: number;
  rollDeg?: number; pitchDeg?: number; yawDeg?: number; flightMode?: string;
  rssiDbm?: number; linkQuality?: number; snrDb?: number; txPowerMw?: number;
  packets: number; crcErrors: number; lastFrameAt?: number;
};

export type CrsfFrame = { type: number; payload: Uint8Array };
const FRAME_MAX = 64;

export function crc8DvbS2(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x80) !== 0 ? ((crc << 1) ^ 0xd5) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

export function decodeFrame(type: number, p: Uint8Array): Partial<Telemetry> | undefined {
  const u16 = (i: number) => (p[i] << 8) | p[i + 1];
  const s16 = (i: number) => { const n = u16(i); return n > 32767 ? n - 65536 : n; };
  const u32 = (i: number) => ((p[i] << 24) | (p[i + 1] << 16) | (p[i + 2] << 8) | p[i + 3]);
  switch (type) {
    case 0x02: {
      if (p.length < 15) return;
      return { latitude: u32(0) * 1e-7, longitude: u32(4) * 1e-7, groundSpeedKmh: u16(8) * 0.1,
        headingDeg: u16(10) * 0.01, gpsAltitudeM: u16(12) - 1000, satellites: p[14] };
    }
    case 0x08:
      if (p.length < 8) return;
      return { voltageV: u16(0) * 0.1, currentA: u16(2) * 0.1,
        consumedMah: (p[4] << 16) | (p[5] << 8) | p[6], batteryRemaining: p[7] };
    case 0x14:
      if (p.length < 10) return;
      return { rssiDbm: -p[0], linkQuality: p[2], snrDb: p[3] > 127 ? p[3] - 256 : p[3], txPowerMw: [0, 10, 25, 100, 500, 1000, 2000, 250, 50][p[6]] ?? 0 };
    case 0x1e:
      if (p.length < 6) return;
      return { rollDeg: s16(0) * (180 / Math.PI / 10000), pitchDeg: s16(2) * (180 / Math.PI / 10000), yawDeg: s16(4) * (180 / Math.PI / 10000) };
    case 0x21:
      return { flightMode: new TextDecoder().decode(p).replace(/\0/g, '').trim() };
    default: return;
  }
}

export class CrsfParser {
  private buffer = new Uint8Array(0);
  crcErrors = 0;
  push(input: Uint8Array): CrsfFrame[] {
    const merged = new Uint8Array(this.buffer.length + input.length);
    merged.set(this.buffer); merged.set(input, this.buffer.length); this.buffer = merged;
    const frames: CrsfFrame[] = [];
    while (this.buffer.length >= 4) {
      const length = this.buffer[1];
      if (length < 2 || length > FRAME_MAX) { this.buffer = this.buffer.slice(1); continue; }
      const total = length + 2;
      if (this.buffer.length < total) break;
      const frame = this.buffer.slice(0, total);
      const check = crc8DvbS2(frame.slice(2, total - 1));
      if (check !== frame[total - 1]) { this.crcErrors++; this.buffer = this.buffer.slice(1); continue; }
      this.buffer = this.buffer.slice(total);
      frames.push({ type: frame[2], payload: frame.slice(3, total - 1) });
    }
    if (this.buffer.length > FRAME_MAX * 2) this.buffer = this.buffer.slice(-FRAME_MAX);
    return frames;
  }
}

export function initialTelemetry(): Telemetry { return { packets: 0, crcErrors: 0 }; }
