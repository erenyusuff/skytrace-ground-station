import { ArdupilotmegaParser, ArdupilotmegaSerializer } from '@aircast-one/mavlink/ardupilotmega';
import type { Telemetry } from './crsf';

type MavMessage = { message_name: string; message_id: number; system_id: number; component_id: number; crc_ok: boolean; payload: Record<string, unknown> };

const parser = new ArdupilotmegaParser();
const serializer = new ArdupilotmegaSerializer();
let txSequence = 0;
const rad = 180 / Math.PI;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function number(payload: Record<string, unknown>, key: string): number | undefined {
  const value = payload[key]; return isNumber(value) ? value : typeof value === 'bigint' && Number.isSafeInteger(Number(value)) ? Number(value) : undefined;
}

export function decodeMavlink(bytes: Uint8Array): Array<Partial<Telemetry>> {
  return (parser.parseBytes(bytes) as MavMessage[]).filter((message) => message.crc_ok).map((message) => {
    const p = message.payload; const fields: NonNullable<Telemetry['fields']> = {};
    for (const [key, value] of Object.entries(p)) {
      if (isNumber(value) || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'bigint') fields[`mav.${message.message_name}.${key}`] = { label: `${message.message_name} · ${key}`, value: typeof value === 'boolean' || typeof value === 'bigint' ? String(value) : value };
      else if (Array.isArray(value)) value.forEach((item, index) => { if (isNumber(item) || typeof item === 'string' || typeof item === 'bigint') fields[`mav.${message.message_name}.${key}[${index}]`] = { label: `${message.message_name} · ${key}[${index}]`, value: typeof item === 'bigint' ? String(item) : item }; });
    }
    const safePayload = Object.fromEntries(Object.entries(p).map(([key, value]) => [key, typeof value === 'bigint' ? String(value) : isNumber(value) || typeof value === 'string' || typeof value === 'boolean' ? value : JSON.stringify(value) ?? String(value)]));
    const patch: Partial<Telemetry> = { mavlink: true, fields, targetSystem: message.system_id, targetComponent: message.component_id, lastMavlinkMessage: { name: message.message_name, id: message.message_id, payload: safePayload, receivedAt: Date.now() } };
    const set = (key: keyof Telemetry, value: number | undefined) => { if (value !== undefined) (patch as Record<string, unknown>)[key] = value; };
    if (message.message_name === 'GLOBAL_POSITION_INT' || message.message_name === 'GPS_RAW_INT') {
      set('latitude', number(p, 'lat') !== undefined ? number(p, 'lat')! / 1e7 : undefined);
      set('longitude', number(p, 'lon') !== undefined ? number(p, 'lon')! / 1e7 : undefined);
      set('gpsAltitudeM', number(p, 'relative_alt') !== undefined ? number(p, 'relative_alt')! / 1000 : number(p, 'alt') !== undefined ? number(p, 'alt')! / 1000 : undefined);
      set('groundSpeedKmh', number(p, 'vel') !== undefined ? number(p, 'vel')! * 0.036 : undefined);
      set('headingDeg', number(p, 'hdg') !== undefined && number(p, 'hdg')! < 36000 ? number(p, 'hdg')! / 100 : number(p, 'cog') !== undefined && number(p, 'cog')! < 36000 ? number(p, 'cog')! / 100 : undefined);
      set('satellites', number(p, 'satellites_visible') !== 255 ? number(p, 'satellites_visible') : undefined);
      set('gpsFixType', number(p, 'fix_type'));
      set('hdop', number(p, 'eph') !== undefined && number(p, 'eph')! < 65535 ? number(p, 'eph')! / 100 : undefined);
    }
    if (message.message_name === 'VFR_HUD') {
      set('groundSpeedKmh', number(p, 'groundspeed') !== undefined ? number(p, 'groundspeed')! * 3.6 : undefined);
      set('airspeedKmh', number(p, 'airspeed') !== undefined ? number(p, 'airspeed')! * 3.6 : undefined);
      set('gpsAltitudeM', number(p, 'alt')); set('headingDeg', number(p, 'heading')); set('verticalSpeedMps', number(p, 'climb'));
    }
    if (message.message_name === 'ATTITUDE') {
      set('rollDeg', number(p, 'roll') !== undefined ? number(p, 'roll')! * rad : undefined);
      set('pitchDeg', number(p, 'pitch') !== undefined ? number(p, 'pitch')! * rad : undefined);
      set('yawDeg', number(p, 'yaw') !== undefined ? number(p, 'yaw')! * rad : undefined);
    }
    if (message.message_name === 'SYS_STATUS' || message.message_name === 'BATTERY_STATUS') {
      set('voltageV', number(p, 'voltage_battery') !== undefined && number(p, 'voltage_battery')! < 65535 ? number(p, 'voltage_battery')! / 1000 : undefined);
      set('currentA', number(p, 'current_battery') !== undefined && number(p, 'current_battery')! >= 0 ? number(p, 'current_battery')! / 100 : undefined);
      set('consumedMah', number(p, 'current_consumed') ?? number(p, 'current_consumed'));
      set('batteryRemaining', number(p, 'battery_remaining') !== undefined && number(p, 'battery_remaining')! >= 0 ? number(p, 'battery_remaining') : undefined);
    }
    if (message.message_name === 'HEARTBEAT') {
      if (number(p, 'autopilot') !== undefined) patch.autopilotType = number(p, 'autopilot');
      const baseMode = number(p, 'base_mode'); if (baseMode !== undefined) (patch as Record<string, unknown>).armed = (baseMode & 128) !== 0;
      const customMode = number(p, 'custom_mode'); if (customMode !== undefined) patch.flightMode = `MODE ${customMode}`;
      const state = number(p, 'system_status'); if (state !== undefined) (patch as Record<string, unknown>).systemStatus = ['UNINIT', 'BOOT', 'CALIBRATING', 'STANDBY', 'ACTIVE', 'CRITICAL', 'EMERGENCY', 'POWEROFF', 'FLIGHT_TERMINATION'][state] ?? `STATE ${state}`;
    }
    if (message.message_name === 'HOME_POSITION') {
      set('latitude', number(p, 'latitude') !== undefined ? number(p, 'latitude')! / 1e7 : undefined);
      set('longitude', number(p, 'longitude') !== undefined ? number(p, 'longitude')! / 1e7 : undefined);
    }
    if (message.message_name === 'PARAM_VALUE' && typeof p.param_id === 'string' && number(p, 'param_value') !== undefined) {
      const paramId = p.param_id.trim(); patch.parameters = { [paramId]: { value: number(p, 'param_value')!, type: number(p, 'param_type') ?? 9, index: number(p, 'param_index') ?? -1, count: number(p, 'param_count') ?? 0 } };
    }
    if (message.message_name === 'PING' && number(p, 'time_usec') !== undefined) {
      const sentAt = number(p, 'time_usec')! / 1000; const roundTrip = Date.now() - sentAt;
      if (roundTrip >= 0 && roundTrip < 120_000) patch.latencyMs = roundTrip;
    }
    return patch;
  });
}

export function encodeMavlink(messageName: string, payload: Record<string, unknown>, systemId = 255, componentId = 190): Uint8Array {
  const bytes = serializer.serialize(messageName, payload, { system_id: systemId, component_id: componentId, sequence: txSequence++ & 0xff, protocol_version: 2 });
  return bytes;
}
