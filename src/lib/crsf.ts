export type Telemetry = {
  latitude?: number; longitude?: number; groundSpeedKmh?: number; headingDeg?: number; gpsAltitudeM?: number; satellites?: number;
  voltageV?: number; currentA?: number; consumedMah?: number; batteryRemaining?: number;
  rollDeg?: number; pitchDeg?: number; yawDeg?: number; flightMode?: string;
  rssiDbm?: number; linkQuality?: number; snrDb?: number; txPowerMw?: number;
  verticalSpeedMps?: number; airspeedKmh?: number; rpm?: number; temperatureC?: number; barometricAltitudeM?: number;
  gpsFixType?: number; hdop?: number; gpsAccuracyM?: number; homeDistanceM?: number; homeDirectionDeg?: number; homeLatitude?: number; homeLongitude?: number;
  pressurePa?: number; barometerTempC?: number; magnetometerX?: number; magnetometerY?: number; magnetometerZ?: number;
  mavlink?: boolean; armed?: boolean; systemStatus?: string; batteryConsumedWh?: number;
  targetSystem?: number; targetComponent?: number; autopilotType?: number; latencyMs?: number; attitude?: string;
  lastMavlinkMessage?: { name: string; id: number; payload: Record<string, string | number | boolean>; receivedAt: number };
  parameters?: Record<string, { value: number; type: number; index: number; count: number }>;
  fields?: Record<string, { value: string | number; label: string; unit?: string }>;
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
  const s32 = (i: number) => u32(i) | 0;
  switch (type) {
    case 0x02: {
      if (p.length < 15) return;
      return { latitude: s32(0) * 1e-7, longitude: s32(4) * 1e-7, groundSpeedKmh: u16(8) * 0.1,
        headingDeg: u16(10) * 0.01, gpsAltitudeM: u16(12) - 1000, satellites: p[14] };
    }
    case 0x03:
      if (p.length < 9) return;
      return { fields: { 'crsf.gps.time': { label: 'GPS saati', value: new Date(Date.UTC(u16(0), p[2] - 1, p[3], p[4], p[5], p[6], u16(7))).toISOString() } } };
    case 0x08:
      if (p.length < 8) return;
      return { voltageV: u16(0) * 0.1, currentA: u16(2) * 0.1,
        consumedMah: (p[4] << 16) | (p[5] << 8) | p[6], batteryRemaining: p[7], fields: { 'crsf.battery.sensorId': { label: 'Batarya sensör kimliği', value: p[8] ?? 0 }, 'crsf.battery.voltage': { label: 'Batarya gerilimi', value: u16(0) / 10, unit: 'V' }, 'crsf.battery.current': { label: 'Batarya akımı', value: u16(2) / 10, unit: 'A' }, 'crsf.battery.used': { label: 'Tüketilen kapasite', value: (p[4] << 16) | (p[5] << 8) | p[6], unit: 'mAh' }, 'crsf.battery.remaining': { label: 'Kalan batarya', value: p[7], unit: '%' } } };
    case 0x06:
      if (p.length < 20) return;
      return { gpsFixType: p[0], groundSpeedKmh: Math.hypot(s16(1), s16(3)) * 0.036,
        verticalSpeedMps: s16(5) / 100, gpsAccuracyM: u16(13) / 100, hdop: p[18] / 10,
        fields: { 'crsf.gps.fix': { label: 'GPS fix türü', value: p[0] }, 'crsf.gps.northSpeed': { label: 'Kuzey hızı', value: s16(1) / 100, unit: 'm/s' }, 'crsf.gps.eastSpeed': { label: 'Doğu hızı', value: s16(3) / 100, unit: 'm/s' }, 'crsf.gps.verticalSpeed': { label: 'Dikey hız', value: s16(5) / 100, unit: 'm/s' }, 'crsf.gps.horizontalSpeedAccuracy': { label: 'Yatay hız doğruluğu', value: u16(7) / 100, unit: 'm/s' }, 'crsf.gps.trackAccuracy': { label: 'Rota doğruluğu', value: u16(9) / 10, unit: '°' }, 'crsf.gps.ellipsoidAltitude': { label: 'Elipsoid irtifası', value: s16(11), unit: 'm' }, 'crsf.gps.horizontalAccuracy': { label: 'Yatay GPS doğruluğu', value: u16(13) / 100, unit: 'm' }, 'crsf.gps.verticalAccuracy': { label: 'Dikey GPS doğruluğu', value: u16(15) / 100, unit: 'm' }, 'crsf.gps.hdop': { label: 'HDOP', value: p[18] / 10 }, 'crsf.gps.vdop': { label: 'VDOP', value: p[19] / 10 } } };
    case 0x07:
      if (p.length < 2) return;
      return { verticalSpeedMps: s16(0) / 100 };
    case 0x09: {
      if (p.length < 3) return;
      const packed = u16(0); const altitude = packed & 0x8000 ? (packed & 0x7fff) : (packed - 10000) / 10;
      const packedSpeed = p[2] > 127 ? p[2] - 256 : p[2];
      return { barometricAltitudeM: altitude, verticalSpeedMps: Math.sign(packedSpeed) * (Math.exp(Math.abs(packedSpeed) * 0.026) - 1) };
    }
    case 0x0a:
      if (p.length < 2) return;
      return { airspeedKmh: u16(0) / 10 };
    case 0x0c:
      if (p.length < 4) return;
      return { rpm: ((p[1] << 16) | (p[2] << 8) | p[3]) << 8 >> 8,
        fields: Object.fromEntries(Array.from({ length: Math.floor((p.length - 1) / 3) }, (_, i) => { const raw = ((p[1 + i * 3] << 16) | (p[2 + i * 3] << 8) | p[3 + i * 3]) << 8 >> 8; return [`crsf.rpm.${p[0]}.${i + 1}`, { label: `RPM kaynak ${p[0]} motor ${i + 1}`, value: raw, unit: 'rpm' }]; })) };
    case 0x0d:
      if (p.length < 3) return;
      return { temperatureC: s16(1) / 10, fields: Object.fromEntries(Array.from({ length: Math.floor((p.length - 1) / 2) }, (_, i) => [`crsf.temp.${i + 1}`, { label: `CRSF sıcaklık ${i + 1}`, value: s16(1 + i * 2) / 10, unit: '°C' }])) };
    case 0x0e: {
      if (p.length < 3) return;
      const source = p[0]; const values = Array.from({ length: Math.floor((p.length - 1) / 2) }, (_, i) => ({ label: `CRSF ${source < 128 ? `batarya ${source + 1} hücre ${i + 1}` : `voltaj kaynağı ${source - 127} / çıkış ${i + 1}`}`, value: u16(1 + i * 2) / 1000, unit: 'V' }));
      return { fields: Object.fromEntries(values.map((v, i) => [`crsf.voltage.${source}.${i + 1}`, v])) };
    }
    case 0x10:
      if (p.length < 5) return;
      return { fields: { 'crsf.vtx.power': { label: 'VTX gücü', value: p[1], unit: 'dBm' }, 'crsf.vtx.frequency': { label: 'VTX frekansı', value: u16(2), unit: 'MHz' }, 'crsf.vtx.pit': { label: 'VTX pit mode', value: Boolean(p[4] & 1) ? 'Açık' : 'Kapalı' } } };
    case 0x11:
      if (p.length < 8) return;
      return { pressurePa: u32(0), barometerTempC: s32(4) / 100, fields: { 'crsf.baro.pressure': { label: 'Barometrik basınç', value: u32(0), unit: 'Pa' }, 'crsf.baro.temperature': { label: 'Barometre sıcaklığı', value: s32(4) / 100, unit: '°C' } } };
    case 0x12:
      if (p.length < 6) return;
      return { magnetometerX: s16(0) / 3, magnetometerY: s16(2) / 3, magnetometerZ: s16(4) / 3, fields: { 'crsf.mag.x': { label: 'Manyetik alan X', value: s16(0) / 3, unit: 'mG' }, 'crsf.mag.y': { label: 'Manyetik alan Y', value: s16(2) / 3, unit: 'mG' }, 'crsf.mag.z': { label: 'Manyetik alan Z', value: s16(4) / 3, unit: 'mG' } } };
    case 0x13:
      if (p.length < 18) return;
      return { temperatureC: s16(16) / 100, fields: { 'crsf.imu.sampleTime': { label: 'IMU örnek zamanı', value: u32(0), unit: 'µs' }, 'crsf.imu.gyroX': { label: 'Jiroskop X', value: s16(4) * 2000 / 32767, unit: '°/s' }, 'crsf.imu.gyroY': { label: 'Jiroskop Y', value: s16(6) * 2000 / 32767, unit: '°/s' }, 'crsf.imu.gyroZ': { label: 'Jiroskop Z', value: s16(8) * 2000 / 32767, unit: '°/s' }, 'crsf.imu.accX': { label: 'İvme X', value: s16(10) * 16 / 32767, unit: 'g' }, 'crsf.imu.accY': { label: 'İvme Y', value: s16(12) * 16 / 32767, unit: 'g' }, 'crsf.imu.accZ': { label: 'İvme Z', value: s16(14) * 16 / 32767, unit: 'g' }, 'crsf.imu.temperature': { label: 'Jiroskop sıcaklığı', value: s16(16) / 100, unit: '°C' } } };
    case 0x1f:
      if (p.length < 9) return;
      return { airspeedKmh: s16(0) * 0.036, armed: (p[2] & 128) !== 0, fields: { 'crsf.mavlink.airspeed': { label: 'MAVLink hava hızı', value: s16(0) / 100, unit: 'm/s' }, 'crsf.mavlink.baseMode': { label: 'MAVLink base mode', value: p[2] }, 'crsf.mavlink.customMode': { label: 'MAVLink custom mode', value: u32(3) }, 'crsf.mavlink.autopilot': { label: 'MAVLink autopilot türü', value: p[7] }, 'crsf.mavlink.vehicleType': { label: 'MAVLink araç türü', value: p[8] } } };
    case 0xac:
      if (p.length < 12) return;
      return { fields: { 'crsf.mavlink.sensors.present': { label: 'MAVLink sensörler mevcut maskesi', value: u32(0) }, 'crsf.mavlink.sensors.enabled': { label: 'MAVLink sensörler etkin maskesi', value: u32(4) }, 'crsf.mavlink.sensors.health': { label: 'MAVLink sensör sağlık maskesi', value: u32(8) } } };
    case 0x23:
      if (p.length < 10) return;
      return { homeLatitude: s32(0) * 1e-7, homeLongitude: s32(4) * 1e-7, fields: { 'crsf.home.latitude': { label: 'Eve dönüş enlemi', value: s32(0) * 1e-7, unit: '°' }, 'crsf.home.longitude': { label: 'Eve dönüş boylamı', value: s32(4) * 1e-7, unit: '°' }, 'crsf.home.altitude': { label: 'Eve dönüş irtifası', value: u16(8) - 1000, unit: 'm' } } };
    case 0x14:
    case 0x15:
      if (p.length < 10) return;
      return { rssiDbm: -p[0], linkQuality: p[2], snrDb: p[3] > 127 ? p[3] - 256 : p[3], txPowerMw: [0, 10, 25, 100, 500, 1000, 2000, 250, 50][p[6]] ?? 0,
        fields: { 'crsf.link.up_rssi_ant1': { label: 'Uplink RSSI anten 1', value: -p[0], unit: 'dBm' }, 'crsf.link.up_rssi_ant2': { label: 'Uplink RSSI anten 2', value: -p[1], unit: 'dBm' }, 'crsf.link.up_lq': { label: 'Uplink LQ', value: p[2], unit: '%' }, 'crsf.link.up_snr': { label: 'Uplink SNR', value: p[3] > 127 ? p[3] - 256 : p[3], unit: 'dB' }, 'crsf.link.antenna': { label: 'Aktif anten', value: p[4] }, 'crsf.link.rf_profile': { label: 'RF profili', value: p[5] }, 'crsf.link.tx_power': { label: 'TX gücü', value: [0, 10, 25, 100, 500, 1000, 2000, 250, 50][p[6]] ?? 0, unit: 'mW' }, 'crsf.link.down_rssi': { label: 'Downlink RSSI', value: -p[7], unit: 'dBm' }, 'crsf.link.down_lq': { label: 'Downlink LQ', value: p[8], unit: '%' }, 'crsf.link.down_snr': { label: 'Downlink SNR', value: p[9] > 127 ? p[9] - 256 : p[9], unit: 'dB' } } };
    case 0x1e:
      if (p.length < 6) return;
      return { pitchDeg: s16(0) * (180 / Math.PI / 10000), rollDeg: s16(2) * (180 / Math.PI / 10000), yawDeg: s16(4) * (180 / Math.PI / 10000) };
    case 0x21:
      return { flightMode: new TextDecoder().decode(p).replace(/\0/g, '').trim() };
    default: return { fields: { [`crsf_0x${type.toString(16).padStart(2, '0')}`]: { label: `CRSF frame 0x${type.toString(16)}`, value: Array.from(p).map((b) => b.toString(16).padStart(2, '0')).join(' ') } } };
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
