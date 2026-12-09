import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, BatteryCharging, ChevronDown, Compass, Crosshair, Download, Gauge, History, Map as MapIcon, Radio, Satellite, Settings2, ShieldCheck, Signal, SlidersHorizontal, Square, Target, Waypoints, Wifi, X, Terminal, Send, Cpu, Languages, Trash2 } from 'lucide-react';
import FlightMap from './FlightMap';
import { TelemetryClient } from '../lib/transport';
import type { Telemetry } from '../lib/crsf';
import { buildMspV1Request, parseHexBytes } from '../lib/inavMsp';
import { deleteLog as removeStoredLog, loadLogs, saveLog, type SavedLog } from '../lib/logStore';

type Mode = 'demo' | 'live' | 'offline';
type ConnectionProtocol = 'crsf' | 'mavlink' | 'elrs-mavlink' | 'inav-cli';
const client = new TelemetryClient();
const DEMO_ORIGIN: [number, number] = [39.7202, 32.8117];
const fmt = (value: number | undefined, digits = 1) => value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(digits);
const demoTelemetry = (t: number): Telemetry => ({
  latitude: DEMO_ORIGIN[0] + Math.sin(t / 13) * 0.0012 + Math.sin(t / 4) * 0.00018,
  longitude: DEMO_ORIGIN[1] + Math.cos(t / 13) * 0.0016 + Math.sin(t / 6) * 0.00015,
  groundSpeedKmh: 31.4 + Math.sin(t / 3) * 4.1, headingDeg: (225 + Math.sin(t / 9) * 48 + 360) % 360,
  gpsAltitudeM: 67 + Math.sin(t / 7) * 5, satellites: 17, voltageV: 15.5 - t * 0.003,
  currentA: 8.2 + Math.sin(t / 3) * 2.4, consumedMah: Math.round(t * 22), batteryRemaining: Math.max(0, 84 - Math.round(t * 0.12)),
  rollDeg: Math.sin(t / 4) * 13, pitchDeg: Math.cos(t / 5) * 4, yawDeg: (225 + Math.sin(t / 9) * 48) % 360,
  flightMode: 'ANGLE', rssiDbm: -51 - Math.round(Math.abs(Math.sin(t / 6)) * 12), linkQuality: 99 - Math.round(Math.abs(Math.sin(t / 6)) * 5),
  snrDb: 11 - Math.round(Math.abs(Math.sin(t / 6)) * 4), txPowerMw: 100, packets: Math.floor(t * 10), crcErrors: 0, lastFrameAt: Date.now()
});

const TELEMETRY_CATALOG: Array<{ key: string; label: string; unit?: string; icon: typeof Gauge }> = [
  { key: 'groundSpeedKmh', label: 'Yer hızı', unit: 'km/h', icon: Gauge }, { key: 'gpsAltitudeM', label: 'GPS irtifası', unit: 'm', icon: Satellite },
  { key: 'voltageV', label: 'Batarya gerilimi', unit: 'V', icon: BatteryCharging }, { key: 'currentA', label: 'Akım', unit: 'A', icon: Activity },
  { key: 'linkQuality', label: 'Link kalitesi', unit: '%', icon: Signal }, { key: 'rssiDbm', label: 'RSSI', unit: 'dBm', icon: Radio },
  { key: 'snrDb', label: 'SNR', unit: 'dB', icon: Signal }, { key: 'consumedMah', label: 'Harcanan kapasite', unit: 'mAh', icon: BatteryCharging },
  { key: 'batteryRemaining', label: 'Batarya seviyesi', unit: '%', icon: BatteryCharging }, { key: 'airspeedKmh', label: 'Hava hızı', unit: 'km/h', icon: Gauge },
  { key: 'verticalSpeedMps', label: 'Dikey hız', unit: 'm/s', icon: Activity }, { key: 'headingDeg', label: 'Baş yönü', unit: '°', icon: Compass },
  { key: 'satellites', label: 'Uydu sayısı', unit: 'uydu', icon: Satellite }, { key: 'gpsAccuracyM', label: 'GPS doğruluğu', unit: 'm', icon: Target },
  { key: 'homeDistanceM', label: 'Eve mesafe', unit: 'm', icon: Crosshair }, { key: 'rpm', label: 'RPM', unit: 'rpm', icon: Gauge },
  { key: 'rollDeg', label: 'Roll', unit: '°', icon: Compass }, { key: 'pitchDeg', label: 'Pitch', unit: '°', icon: Compass }, { key: 'yawDeg', label: 'Yaw', unit: '°', icon: Compass },
  { key: 'flightMode', label: 'Uçuş modu', icon: Waypoints }, { key: 'armed', label: 'Arm durumu', icon: ShieldCheck }, { key: 'systemStatus', label: 'Sistem durumu', icon: Cpu },
  { key: 'latencyMs', label: 'MAVLink gidiş dönüş', unit: 's', icon: Activity },
  { key: 'temperatureC', label: 'Sıcaklık', unit: '°C', icon: Activity }, { key: 'powerW', label: 'Anlık güç', unit: 'W', icon: Activity },
  { key: 'flightDuration', label: 'Toplam uçuş süresi', unit: 'saat', icon: History }, { key: 'averageWh', label: 'Uçuş başına ort. enerji', unit: 'Wh', icon: BatteryCharging },
  { key: 'lifetimeEnergyWh', label: 'Toplam enerji tüketimi', unit: 'Wh', icon: BatteryCharging },
];
const DEFAULT_WIDGETS = ['groundSpeedKmh', 'gpsAltitudeM', 'voltageV', 'linkQuality'];
const METRIC_EN: Record<string, string> = { groundSpeedKmh: 'Ground speed', gpsAltitudeM: 'GPS altitude', voltageV: 'Battery voltage', currentA: 'Current', linkQuality: 'Link quality', rssiDbm: 'RSSI', snrDb: 'SNR', consumedMah: 'Consumed capacity', batteryRemaining: 'Battery remaining', airspeedKmh: 'Airspeed', verticalSpeedMps: 'Vertical speed', headingDeg: 'Heading', satellites: 'Satellites', gpsAccuracyM: 'GPS accuracy', homeDistanceM: 'Distance to home', rpm: 'RPM', temperatureC: 'Temperature', powerW: 'Instant power', flightDuration: 'Total flight time', averageWh: 'Average energy per flight', lifetimeEnergyWh: 'Lifetime energy consumed', flightMode: 'Flight mode', armed: 'Armed status', systemStatus: 'System status', latencyMs: 'MAVLink round-trip time' };
type MissionPoint = { lat: number; lon: number; alt: number; radius: number };
type MissionTransfer = { kind: 'upload' | 'download'; points: MissionPoint[]; count?: number };

function Metric({ icon: Icon, label, value, unit, tone = 'mint', foot }: { icon: typeof Gauge; label: string; value: string; unit?: string; tone?: string; foot?: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon size={17} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}<small>{unit}</small></div>{foot && <div className="metric-foot">{foot}</div>}</div>;
}

export default function App() {
  const [telemetry, setTelemetry] = useState<Telemetry>(() => demoTelemetry(0));
  const [mode, setMode] = useState<Mode>('demo');
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState(false);
  const [savedLogs, setSavedLogs] = useState<SavedLog[]>([]);
  const [tab, setTab] = useState('flight');
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [ports, setPorts] = useState<Array<{ devicePath: string; manufacturer?: string }>>([]);
  const [baudRate, setBaudRate] = useState(420000);
  const [error, setError] = useState('');
  const [trail, setTrail] = useState<[number, number][]>([]);
  const [samples, setSamples] = useState<Telemetry[]>([]);
  const [centerToken, setCenterToken] = useState(0);
  const [connectionProtocol, setConnectionProtocol] = useState<ConnectionProtocol>('crsf');
  const [profile, setProfile] = useState<'ardupilot' | 'inav'>(() => localStorage.getItem('skytrace.profile') === 'inav' ? 'inav' : 'ardupilot');
  const [language, setLanguage] = useState<'tr' | 'en'>(() => localStorage.getItem('skytrace.language') === 'en' ? 'en' : 'tr');
  const [developerMode, setDeveloperMode] = useState(() => localStorage.getItem('skytrace.developerMode') === 'true');
  const [clockNow, setClockNow] = useState(Date.now());
  const [commandId, setCommandId] = useState(22);
  const [commandParams, setCommandParams] = useState<number[]>(Array(7).fill(0));
  const [commandMode, setCommandMode] = useState<'long' | 'int'>('long');
  const [commandLat, setCommandLat] = useState(0);
  const [commandLon, setCommandLon] = useState(0);
  const [commandAlt, setCommandAlt] = useState(0);
  const [parameterName, setParameterName] = useState('');
  const [parameterValue, setParameterValue] = useState('');
  const [commandStatus, setCommandStatus] = useState('');
  const [rawMavlinkName, setRawMavlinkName] = useState('COMMAND_LONG');
  const [rawMavlinkPayload, setRawMavlinkPayload] = useState('{\n  "target_system": 1,\n  "target_component": 1,\n  "command": 22,\n  "confirmation": 0,\n  "param1": 0, "param2": 0, "param3": 0, "param4": 0,\n  "param5": 0, "param6": 0, "param7": 20\n}');
  const [rawMavlinkStatus, setRawMavlinkStatus] = useState('');
  const [parameterType, setParameterType] = useState(9);
  const [missionPoints, setMissionPoints] = useState<MissionPoint[]>(() => { try { return JSON.parse(localStorage.getItem('skytrace.mission') || '[]'); } catch { return []; } });
  const [missionStatus, setMissionStatus] = useState('');
  const [inavMspCommand, setInavMspCommand] = useState('1');
  const [inavMspPayload, setInavMspPayload] = useState('');
  const [inavMspResponse, setInavMspResponse] = useState('');
  const [inavCliCommand, setInavCliCommand] = useState('get');
  const [inavSettingName, setInavSettingName] = useState('');
  const [inavSettingValue, setInavSettingValue] = useState('');
  const [inavCliOutput, setInavCliOutput] = useState('');
  const inavMspBufferRef = useRef<number[]>([]);
  const [missionTransfer, setMissionTransfer] = useState<MissionTransfer | null>(null);
  const missionTransferRef = useRef<MissionTransfer | null>(null);
  const [waypointLat, setWaypointLat] = useState('');
  const [waypointLon, setWaypointLon] = useState('');
  const [waypointAlt, setWaypointAlt] = useState('30');
  const [showWidgetPicker, setShowWidgetPicker] = useState(false);
  const [widgets, setWidgets] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('skytrace.widgets') || 'null') ?? DEFAULT_WIDGETS; } catch { return DEFAULT_WIDGETS; } });
  const [flightActive, setFlightActive] = useState(false);
  const recordingStartRef = useRef<number | null>(null);
  const [flightSeconds, setFlightSeconds] = useState(0);
  const [lifetimeFlightSeconds, setLifetimeFlightSeconds] = useState(() => Number(localStorage.getItem('skytrace.totalFlightSeconds') || 0));
  const [flightCount, setFlightCount] = useState(() => Number(localStorage.getItem('skytrace.flightCount') || 0));
  const [lifetimeWh, setLifetimeWh] = useState(() => Number(localStorage.getItem('skytrace.lifetimeWh') || 0));
  const flightStartRef = useRef<number | null>(null);
  const flightEnergyStartRef = useRef<number | null>(null);
  const flightEnergyWhRef = useRef(0);
  const lastPowerSampleRef = useRef<{ at: number; watts: number } | null>(null);
  const lastLogAtRef = useRef(0);
  const startRef = useRef(Date.now());
  const mAh = telemetry.consumedMah ?? Math.round(elapsed * 22);
  const isLive = mode === 'live';
  const mavlinkConnected = mode === 'live' && (connectionProtocol === 'mavlink' || connectionProtocol === 'elrs-mavlink');
  const latencySeconds = telemetry.latencyMs !== undefined ? telemetry.latencyMs / 1000 : telemetry.lastFrameAt ? Math.max(0, (clockNow - telemetry.lastFrameAt) / 1000) : undefined;
  const t = (tr: string, en: string) => language === 'tr' ? tr : en;
  const metricLabel = (key: string, label: string) => language === 'en' ? (METRIC_EN[key] ?? label) : label;
  const targetSystem = telemetry.targetSystem ?? 1; const targetComponent = telemetry.targetComponent ?? 1;
  const totalFlightSecondsNow = lifetimeFlightSeconds + (flightActive ? flightSeconds : 0);
  const avgWhPerFlight = flightCount ? lifetimeWh / flightCount : 0;
  const extraFields = Object.entries(telemetry.fields ?? {}).map(([key, item]) => ({ key, label: item.label, unit: item.unit, value: item.value, icon: Activity }));
  const catalog = [...TELEMETRY_CATALOG, ...extraFields.filter((entry) => !TELEMETRY_CATALOG.some((base) => base.key === entry.key))];
  function metricValue(key: string) {
    const item = catalog.find((entry) => entry.key === key) ?? { key, label: key, icon: Activity };
    if (key === 'powerW') return { value: telemetry.voltageV === undefined || telemetry.currentA === undefined ? '—' : fmt(telemetry.voltageV * telemetry.currentA, 0), unit: 'W', label: metricLabel(key, item.label), icon: item.icon };
    if (key === 'flightDuration') return { value: (totalFlightSecondsNow / 3600).toFixed(1), unit: t('saat', 'hr'), label: metricLabel(key, item.label), icon: item.icon };
    if (key === 'averageWh') return { value: fmt(avgWhPerFlight, 1), unit: 'Wh', label: metricLabel(key, item.label), icon: item.icon };
    if (key === 'lifetimeEnergyWh') return { value: fmt(lifetimeWh + (flightActive ? flightEnergyWhRef.current : 0), 1), unit: 'Wh', label: metricLabel(key, item.label), icon: item.icon };
    if (key === 'latencyMs') return { value: telemetry.latencyMs === undefined ? '—' : fmt(telemetry.latencyMs / 1000, 2), unit: 's', label: metricLabel(key, item.label), icon: item.icon };
    if (key === 'homeDistanceM' && telemetry.latitude !== undefined && telemetry.longitude !== undefined && telemetry.homeLatitude !== undefined && telemetry.homeLongitude !== undefined) {
      const toRad = Math.PI / 180; const lat1 = telemetry.latitude * toRad; const lat2 = telemetry.homeLatitude * toRad; const dLat = (telemetry.homeLatitude - telemetry.latitude) * toRad; const dLon = (telemetry.homeLongitude - telemetry.longitude) * toRad;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
      return { value: fmt(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 0), unit: 'm', label: metricLabel(key, item.label), icon: item.icon };
    }
    const dynamic = telemetry.fields?.[key]?.value;
    const raw = (telemetry as unknown as Record<string, unknown>)[key] ?? dynamic;
    return { value: typeof raw === 'number' ? fmt(raw, ['satellites', 'rpm', 'linkQuality', 'batteryRemaining'].includes(key) ? 0 : 1) : raw === undefined ? '—' : String(raw), unit: key === 'satellites' && language === 'en' ? 'sats' : item.unit, label: metricLabel(key, item.label), icon: item.icon };
  }
  function finishFlight() {
    if (!flightActive || flightStartRef.current === null) return;
    const seconds = Math.max(0, (Date.now() - flightStartRef.current) / 1000);
    const startMah = flightEnergyStartRef.current;
    const energyWh = flightEnergyWhRef.current || (telemetry.voltageV && telemetry.consumedMah !== undefined && startMah !== null ? Math.max(0, telemetry.consumedMah - startMah) * telemetry.voltageV / 1000 : 0);
    const nextSeconds = lifetimeFlightSeconds + seconds; const nextWh = lifetimeWh + energyWh; const nextCount = flightCount + 1;
    setLifetimeFlightSeconds(nextSeconds); setLifetimeWh(nextWh); setFlightCount(nextCount);
    localStorage.setItem('skytrace.totalFlightSeconds', String(nextSeconds)); localStorage.setItem('skytrace.lifetimeWh', String(nextWh)); localStorage.setItem('skytrace.flightCount', String(nextCount));
    flightStartRef.current = null; flightEnergyStartRef.current = null; flightEnergyWhRef.current = 0; lastPowerSampleRef.current = null; setFlightActive(false); setFlightSeconds(0);
  }
  function beginFlight() { if (flightActive) return; flightStartRef.current = Date.now(); flightEnergyStartRef.current = telemetry.consumedMah ?? null; flightEnergyWhRef.current = 0; lastPowerSampleRef.current = null; setFlightActive(true); }
  function toggleWidget(key: string) { setWidgets((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]); }
  async function sendCommand(command: number, params = commandParams, label = `MAV_CMD ${command}`) {
    if (!mavlinkConnected) { setCommandStatus(t('Önce MAVLink bağlantısı kur.', 'Connect to MAVLink first.')); return; }
    const confirmation = `${profile.toUpperCase()} · ${label} (MAV_CMD ${command})\n${t('Araç hareketini etkileyebilir. Göndermek istiyor musun?', 'This may affect vehicle behavior. Send this command?')}`;
    if (!window.confirm(confirmation)) return;
    const base = { command, target_system: targetSystem, target_component: targetComponent, confirmation: 0, ...Object.fromEntries(params.map((value, index) => [`param${index + 1}`, value])) };
    try {
      if (commandMode === 'int') await client.sendMavlinkMessage('COMMAND_INT', { ...base, frame: 6, current: 0, autocontinue: 0, x: Math.round(commandLat * 1e7), y: Math.round(commandLon * 1e7), z: commandAlt });
      else await client.sendMavlinkMessage('COMMAND_LONG', base);
      setCommandStatus(`${t('Gönderildi', 'Sent')}: ${label} · ${new Date().toLocaleTimeString()}`);
    } catch (e) { setCommandStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function sendRawMavlink() {
    if (!mavlinkConnected) { setRawMavlinkStatus(t('Önce MAVLink bağlantısı kur.', 'Connect to MAVLink first.')); return; }
    try {
      const payload = JSON.parse(rawMavlinkPayload) as Record<string, unknown>;
      if (!payload || Array.isArray(payload) || typeof payload !== 'object') throw new Error('MAVLink payload must be a JSON object.');
      if (!window.confirm(`${t('Ham MAVLink iletisi gönder', 'Send raw MAVLink message')} · ${rawMavlinkName}? ${t('Bu mesaj araç davranışını değiştirebilir.', 'This message may change vehicle behavior.')}`)) return;
      await client.sendMavlinkMessage(rawMavlinkName.trim().toUpperCase(), payload); setRawMavlinkStatus(`${t('Gönderildi', 'Sent')} · ${rawMavlinkName.toUpperCase()}`);
    } catch (e) { setRawMavlinkStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function requestParameters() {
    if (profile === 'inav') { setCommandStatus(t('iNav MAVLink parametre API sunmuyor. iNav yapılandırıcısı gerekir.', 'INAV does not expose a MAVLink parameter API. Use INAV Configurator.')); return; }
    try { await client.sendMavlinkMessage('PARAM_REQUEST_LIST', { target_system: targetSystem, target_component: targetComponent }); setCommandStatus(t('Parametre listesi istendi.', 'Parameter list requested.')); }
    catch (e) { setCommandStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function readParameter() {
    if (!parameterName.trim()) return;
    try { await client.sendMavlinkMessage('PARAM_REQUEST_READ', { target_system: targetSystem, target_component: targetComponent, param_id: parameterName.trim(), param_index: -1 }); setCommandStatus(`${t('Okuma istendi', 'Read requested')}: ${parameterName}`); }
    catch (e) { setCommandStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function writeParameter() {
    if (profile === 'inav') { setCommandStatus(t('iNav MAVLink parametre yazımını desteklemiyor.', 'INAV does not support parameter writes over MAVLink.')); return; }
    if (!parameterName.trim() || !Number.isFinite(Number(parameterValue))) return;
    if (!window.confirm(`${t('Parametre yaz', 'Write parameter')} ${parameterName} = ${parameterValue}?`)) return;
    try { await client.sendMavlinkMessage('PARAM_SET', { target_system: targetSystem, target_component: targetComponent, param_id: parameterName.trim(), param_value: Number(parameterValue), param_type: parameterType }); setCommandStatus(`${t('Parametre gönderildi', 'Parameter sent')}: ${parameterName}`); }
    catch (e) { setCommandStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function sendInavMsp(commandId = Number(inavMspCommand), payloadHex = inavMspPayload) {
    if (profile !== 'inav' || !mavlinkConnected) { setInavMspResponse(t('Önce canlı iNav MAVLink bağlantısı kur.', 'Connect to live INAV MAVLink first.')); return; }
    try {
      const payload = parseHexBytes(payloadHex); const bytes = buildMspV1Request(commandId, payload); inavMspBufferRef.current = [];
      if (!window.confirm(`${t('iNav MSP isteği gönder', 'Send INAV MSP request')} · ID ${commandId}\n${t('Yazma komutları ayarları değiştirebilir. Devam edilsin mi?', 'Write commands may change settings. Continue?')}`)) return;
      await client.sendMavlinkMessage('TUNNEL', { target_system: targetSystem, target_component: targetComponent, payload_type: 0x8001, payload_length: bytes.length, payload: Array.from(bytes) });
      setInavMspResponse(t('MSP isteği gönderildi; yanıt bekleniyor…', 'MSP request sent; waiting for response…'));
    } catch (e) { setInavMspResponse(e instanceof Error ? e.message : String(e)); }
  }
  async function sendInavCli(command = inavCliCommand) {
    if (!isLive || connectionProtocol !== 'inav-cli') { setInavCliOutput(t('Önce INAV USB seri bağlantısı kur.', 'Connect to INAV over USB serial first.')); return; }
    const line = command.trim(); if (!line) return;
    const isWrite = /^(set|save|defaults|feature|serial|resource|smix|mixer|map|aux)\b/i.test(line);
    if (isWrite && !window.confirm(`${t('INAV CLI komutu', 'INAV CLI command')}: ${line}\n${t('Bu komut araç ayarlarını değiştirebilir. Devam edilsin mi?', 'This command can change flight-controller settings. Continue?')}`)) return;
    try { await client.sendSerialText(`${line}\n`); setInavCliOutput((old) => `${old}\n> ${line}`.slice(-24000)); }
    catch (e) { setInavCliOutput(e instanceof Error ? e.message : String(e)); }
  }
  function exportInavCliOutput() {
    const url = URL.createObjectURL(new Blob([inavCliOutput], { type: 'text/plain;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = `inav-config-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function requestMission() {
    const transfer: MissionTransfer = { kind: 'download', points: [] }; missionTransferRef.current = transfer; setMissionTransfer(transfer); setMissionStatus(t('Görev listesi isteniyor…', 'Requesting mission list…'));
    try { await client.sendMavlinkMessage('MISSION_REQUEST_LIST', { target_system: targetSystem, target_component: targetComponent, mission_type: 0 }); }
    catch (e) { missionTransferRef.current = null; setMissionTransfer(null); setMissionStatus(e instanceof Error ? e.message : String(e)); }
  }
  async function uploadMission() {
    if (!missionPoints.length) { setMissionStatus(t('Önce en az bir görev noktası ekle.', 'Add at least one waypoint first.')); return; }
    if (!window.confirm(`${t('Görevi araca yükle', 'Upload mission')} · ${missionPoints.length} ${t('nokta', 'waypoints')}? ${t('Araç üzerindeki mevcut görev değiştirilebilir.', 'The current vehicle mission may be replaced.')}`)) return;
    const anchor = { lat: telemetry.homeLatitude ?? telemetry.latitude ?? missionPoints[0].lat, lon: telemetry.homeLongitude ?? telemetry.longitude ?? missionPoints[0].lon, alt: telemetry.gpsAltitudeM ?? 0, radius: 2 };
    const transfer: MissionTransfer = { kind: 'upload', points: [anchor, ...missionPoints] }; missionTransferRef.current = transfer; setMissionTransfer(transfer); setMissionStatus(t('Araçtan görev isteği bekleniyor…', 'Waiting for vehicle mission requests…'));
    try { await client.sendMavlinkMessage('MISSION_COUNT', { target_system: targetSystem, target_component: targetComponent, count: transfer.points.length, mission_type: 0 }); }
    catch (e) { missionTransferRef.current = null; setMissionTransfer(null); setMissionStatus(e instanceof Error ? e.message : String(e)); }
  }
  function addWaypoint() {
    const lat = Number(waypointLat || telemetry.latitude); const lon = Number(waypointLon || telemetry.longitude); const alt = Number(waypointAlt);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !Number.isFinite(alt)) { setMissionStatus(t('Geçerli enlem/boylam ve irtifa gir.', 'Enter a valid latitude, longitude, and altitude.')); return; }
    setMissionPoints((points) => [...points, { lat, lon, alt, radius: 2 }]); setWaypointLat(''); setWaypointLon(''); setMissionStatus(t('Nokta yerel görev planına eklendi.', 'Waypoint added to the local mission plan.'));
  }

  useEffect(() => {
    const unsubscribe = client.subscribe(setTelemetry); const unError = client.onError((message) => setError(message));
    return () => { unsubscribe(); unError(); void client.disconnect(); };
  }, []);
  useEffect(() => { const unsubscribe = client.subscribeConsole((text) => setInavCliOutput((old) => `${old}${text}`.slice(-24000))); return () => { unsubscribe(); }; }, []);
  useEffect(() => { localStorage.setItem('skytrace.widgets', JSON.stringify(widgets)); }, [widgets]);
  useEffect(() => { localStorage.setItem('skytrace.mission', JSON.stringify(missionPoints)); }, [missionPoints]);
  useEffect(() => { localStorage.setItem('skytrace.profile', profile); }, [profile]);
  useEffect(() => { localStorage.setItem('skytrace.language', language); }, [language]);
  useEffect(() => { localStorage.setItem('skytrace.developerMode', String(developerMode)); }, [developerMode]);
  useEffect(() => { let mounted = true; void loadLogs().then((logs) => { if (mounted) setSavedLogs(logs); }).catch((e: unknown) => { if (mounted) setError(e instanceof Error ? e.message : String(e)); }); return () => { mounted = false; }; }, []);
  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 250); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    const message = telemetry.lastMavlinkMessage; if (message?.name !== 'COMMAND_ACK') return;
    const ack = ['ACCEPTED', 'TEMPORARILY_REJECTED', 'DENIED', 'UNSUPPORTED', 'FAILED', 'IN_PROGRESS', 'CANCELLED'][Number(message.payload.result)] ?? `RESULT ${message.payload.result}`;
    setCommandStatus(`${t('MAVLink yanıtı', 'MAVLink ACK')} · MAV_CMD ${message.payload.command}: ${ack}`);
  }, [telemetry.lastMavlinkMessage]);
  useEffect(() => {
    if (mode !== 'live' || telemetry.armed === undefined) return;
    if (telemetry.armed && !flightActive) beginFlight();
    if (!telemetry.armed && flightActive) finishFlight();
  }, [telemetry.armed, mode, flightActive]);
  useEffect(() => {
    if (!flightActive) return;
    const timer = window.setInterval(() => { if (flightStartRef.current !== null) setFlightSeconds((Date.now() - flightStartRef.current) / 1000); }, 1000);
    return () => window.clearInterval(timer);
  }, [flightActive]);
  useEffect(() => {
    if (!flightActive || telemetry.voltageV === undefined || telemetry.currentA === undefined) return;
    const now = Date.now(); const watts = telemetry.voltageV * telemetry.currentA; const previous = lastPowerSampleRef.current;
    if (previous && now > previous.at) flightEnergyWhRef.current += ((previous.watts + watts) / 2) * ((now - previous.at) / 3_600_000);
    lastPowerSampleRef.current = { at: now, watts };
  }, [telemetry, flightActive]);
  useEffect(() => {
    if (!recording || mode !== 'live' || Date.now() - lastLogAtRef.current < 1000) return;
    lastLogAtRef.current = Date.now(); setSamples((old) => [...old, telemetry]);
  }, [telemetry, recording, mode]);
  useEffect(() => {
    const message = telemetry.lastMavlinkMessage;
    if (!message || !missionTransferRef.current) return;
    const transfer = missionTransferRef.current; const p = message.payload;
    if (transfer.kind === 'upload' && (message.name === 'MISSION_REQUEST_INT' || message.name === 'MISSION_REQUEST')) {
      const seq = Number(p.seq); const point = transfer.points[seq]; if (!point) return;
      setMissionStatus(`${t('Görev öğesi gönderiliyor', 'Sending mission item')} ${seq + 1}/${transfer.points.length}`);
      void client.sendMavlinkMessage('MISSION_ITEM_INT', { target_system: targetSystem, target_component: targetComponent, seq, command: 16, frame: 6, current: 0, autocontinue: 1, param1: point.radius, param2: 0, param3: 0, param4: 0, x: Math.round(point.lat * 1e7), y: Math.round(point.lon * 1e7), z: point.alt, mission_type: 0 }).catch((e) => setMissionStatus(String(e)));
    }
    if (transfer.kind === 'upload' && message.name === 'MISSION_ACK') {
      const accepted = Number(p.type) === 0; setMissionStatus(accepted ? t('Görev yüklendi.', 'Mission uploaded.') : `${t('Görev reddedildi', 'Mission rejected')} · ACK ${p.type}`); missionTransferRef.current = null; setMissionTransfer(null);
    }
    if (transfer.kind === 'download' && message.name === 'MISSION_COUNT') {
      const count = Number(p.count); const next = { ...transfer, count, points: [] }; missionTransferRef.current = next; setMissionTransfer(next);
      if (count === 0) { setMissionPoints([]); setMissionStatus(t('Araçta görev yok.', 'Vehicle has no mission.')); missionTransferRef.current = null; setMissionTransfer(null); }
      else void client.sendMavlinkMessage('MISSION_REQUEST_INT', { target_system: targetSystem, target_component: targetComponent, seq: 0, mission_type: 0 }).catch((e) => setMissionStatus(String(e)));
    }
    if (transfer.kind === 'download' && (message.name === 'MISSION_ITEM_INT' || message.name === 'MISSION_ITEM')) {
      const seq = Number(p.seq); const scale = message.name === 'MISSION_ITEM_INT' ? 1e7 : 1; const point = { lat: Number(p.x) / scale, lon: Number(p.y) / scale, alt: Number(p.z), radius: Number(p.param1) || 2 };
      const points = [...transfer.points]; points[seq] = point; const next = { ...transfer, points }; missionTransferRef.current = next; setMissionTransfer(next);
      if (transfer.count !== undefined && seq + 1 < transfer.count) void client.sendMavlinkMessage('MISSION_REQUEST_INT', { target_system: targetSystem, target_component: targetComponent, seq: seq + 1, mission_type: 0 }).catch((e) => setMissionStatus(String(e)));
      else if (transfer.count !== undefined) { setMissionPoints(points); setMissionStatus(`${t('Görev indirildi', 'Mission downloaded')}: ${points.length} ${t('nokta', 'items')}`); void client.sendMavlinkMessage('MISSION_ACK', { target_system: targetSystem, target_component: targetComponent, type: 0, mission_type: 0 }).catch(() => undefined); missionTransferRef.current = null; setMissionTransfer(null); }
    }
  }, [telemetry.lastMavlinkMessage]);
  useEffect(() => {
    const message = telemetry.lastMavlinkMessage;
    if (message?.name !== 'TUNNEL' || Number(message.payload.payload_type) !== 0x8001) return;
    try {
      const bytes = JSON.parse(String(message.payload.payload)) as number[]; inavMspBufferRef.current.push(...bytes);
      const buffer = inavMspBufferRef.current;
      while (buffer.length >= 6) {
        const start = buffer.findIndex((byte, index) => byte === 0x24 && buffer[index + 1] === 0x4d && buffer[index + 2] === 0x3e);
        if (start < 0) { if (buffer.length > 2) buffer.splice(0, buffer.length - 2); break; }
        if (start > 0) buffer.splice(0, start);
        const frameLength = buffer[3] + 6; if (buffer.length < frameLength) break;
        const frame = buffer.splice(0, frameLength); setInavMspResponse(`MSP ${frame[4]} · ${frame.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')}`);
      }
    }
    catch { setInavMspResponse(String(message.payload.payload)); }
  }, [telemetry.lastMavlinkMessage]);
  useEffect(() => {
    if (mode !== 'demo') return;
    const tick = () => {
      const secs = (Date.now() - startRef.current) / 1000; setElapsed(secs); const data = demoTelemetry(secs);
      setTelemetry(data); setTrail((old) => { const point: [number, number] = [data.latitude!, data.longitude!]; return [...old, point].slice(-400); });
      if (recording) setSamples((old) => [...old, data]);
    };
    tick(); const timer = window.setInterval(tick, 1000); return () => window.clearInterval(timer);
  }, [mode, recording]);

  function startRecording() {
    recordingStartRef.current = Date.now(); setSamples([telemetry]); lastLogAtRef.current = Date.now(); setRecording(true);
  }
  function stopRecording() {
    if (!recording) return;
    setRecording(false);
    const startedAt = recordingStartRef.current; recordingStartRef.current = null;
    if (!samples.length) return;
    const log: SavedLog = { id: crypto.randomUUID(), date: new Date().toISOString(), profile: profile === 'ardupilot' ? 'ArduPilot' : 'INAV', protocol: mode === 'demo' ? 'Simulator' : connectionProtocol, samples, durationSeconds: startedAt === null ? 0 : (Date.now() - startedAt) / 1000 };
    void saveLog(log).then(() => loadLogs()).then(setSavedLogs).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    setTab('logs');
  }

  const duration = useMemo(() => `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`, [elapsed]);
  const signalBars = telemetry.linkQuality ?? 0;

  async function showConnection() {
    setError('');
    if (window.skytraceDesktop) {
      try { const devices = await window.skytraceDesktop.listPorts(); setPorts(devices); setConnectionOpen(true); }
      catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    } else setConnectionOpen(true);
  }
  async function connect(portPath?: string) {
    try {
      if (flightActive) finishFlight();
      setError(''); await client.disconnect();
      if (connectionProtocol === 'mavlink') await client.connectMavlink();
      else {
        if (connectionProtocol === 'elrs-mavlink') await client.enableMavlinkSerial();
        if (connectionProtocol === 'inav-cli') client.enableInavConsole();
        if (window.skytraceDesktop) {
        if (!portPath) throw new Error('Bir USB seri port seçin.');
        await client.connectDesktop(portPath, baudRate);
        } else await client.connectWeb(baudRate);
      }
      if (connectionProtocol === 'inav-cli') { await client.sendSerialText('#'); setInavCliOutput(''); }
      if (connectionProtocol === 'mavlink') client.startMavlinkProbes();
      if (connectionProtocol === 'elrs-mavlink') { client.startMavlinkProbes(); client.startGcsHeartbeat(); }
      setMode('live'); setTrail([]); setElapsed(0); startRef.current = Date.now(); setConnectionOpen(false);
    } catch (e) { await client.disconnect().catch(() => undefined); setError(e instanceof Error ? e.message : String(e)); }
  }
  async function disconnect() { if (flightActive) finishFlight(); await client.disconnect(); setMode('offline'); setTrail([]); }
  function startDemo() { if (flightActive) finishFlight(); void client.disconnect(); setError(''); setMode('demo'); setTrail([]); setElapsed(0); startRef.current = Date.now(); }
  function exportLog(rows: Telemetry[] = samples.length ? samples : [telemetry], filename = 'skytrace') {
    const fixed = [...new Set(rows.flatMap((row) => Object.keys(row).filter((key) => key !== 'fields')))];
    const dynamic = [...new Set(rows.flatMap((row) => Object.keys(row.fields ?? {})))];
    const columns = [...fixed, ...dynamic]; const escape = (value: unknown) => { const text = value === undefined || value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
    const csv = [columns.join(','), ...rows.map((row) => columns.map((key) => key in (row.fields ?? {}) ? row.fields?.[key]?.value : (row as unknown as Record<string, unknown>)[key]).map(escape).join(','))].join('\n');
    const a = document.createElement('a'); const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })); a.href = url; a.download = `${filename}-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportSavedLog(log: SavedLog) { exportLog(log.samples, `skytrace-${log.profile.toLowerCase()}-${log.date.slice(0, 10)}`); }
  function recenter() { setCenterToken((value) => value + 1); }

  return <div className="app-shell">
    <aside className="rail"><div className="brand-mark"><Waypoints size={21} strokeWidth={2.4} /></div><div className="rail-line" />
      <div className="rail-nav">
      <button className={`rail-button ${tab === 'flight' ? 'active' : ''}`} title={t('Genel bakış', 'Overview')} onClick={() => setTab('flight')}><MapIcon /><span>{t('Genel bakış', 'Overview')}</span></button>
      <button className={`rail-button ${tab === 'telemetry' ? 'active' : ''}`} title={t('Telemetri', 'Telemetry')} onClick={() => setTab('telemetry')}><Activity /><span>{t('Telemetri', 'Telemetry')}</span></button>
      <button className={`rail-button ${tab === 'commands' ? 'active' : ''}`} title={t('Araç kontrolü', 'Vehicle')} onClick={() => setTab('commands')}><Terminal /><span>{t('Araç', 'Vehicle')}</span></button>
      <button className={`rail-button ${tab === 'logs' ? 'active' : ''}`} title={t('Kayıtlar', 'Logs')} onClick={() => setTab('logs')}><History /><span>{t('Kayıtlar', 'Logs')}</span></button>
      </div>
      <div className="rail-spacer" /><button className={`rail-button ${tab === 'settings' ? 'active' : ''}`} title={t('Ayarlar', 'Settings')} onClick={() => setTab('settings')}><Settings2 /><span>{t('Ayarlar', 'Settings')}</span></button>
      <label className="rail-language" title={t('Görüntüleme dili', 'Display language')}><Languages size={15} /><select value={language} aria-label={t('Dil', 'Language')} onChange={(e) => setLanguage(e.target.value as 'tr' | 'en')}><option value="tr">TR</option><option value="en">EN</option></select></label>
    </aside>
    <main className="workspace">
      <header className="topbar"><div className="project-crumb"><div className="crumb-icon"><Crosshair size={16} /></div><div><b>SKYTRACE <span>{t('YER İSTASYONU', 'GROUND STATION')}</span></b><small>{t('Yerel oturum', 'Local session')} <i>›</i> {profile === 'ardupilot' ? 'ArduPilot' : 'INAV'}</small></div></div>
        <div className="top-actions"><div className={`connection-pill ${mode}`}><i />{mode === 'live' ? t('CANLI BAĞLANTI', 'LIVE LINK') : mode === 'demo' ? t('BENZETİM', 'SIMULATOR') : t('ÇEVRİMDIŞI', 'OFFLINE')}</div><div className="top-divider" />
          {mode === 'live' ? <button className="connect-button connected" onClick={disconnect}><Square size={14} fill="currentColor" /> {t('Bağlantıyı kes', 'Disconnect')}</button> : <button className="connect-button" onClick={showConnection}><Radio size={15} /> {t('Bağlan', 'Connect')} <span>⌄</span></button>}
        </div>
      </header>
      {error && <div className="error-banner"><AlertTriangle size={16} /><span>{error}</span><button onClick={() => setError('')}><X size={16} /></button></div>}
      <div className="content">
        <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-pip" /> SKYTRACE <span className="eyebrow-slash">/</span> {tab.toUpperCase()}</div><h1>{tab === 'flight' ? <>{t('Uçuş', 'Flight')} <em>{t('genel bakış', 'overview')}</em></> : tab === 'telemetry' ? <>{t('Canlı', 'Live')} <em>{t('telemetri', 'telemetry')}</em></> : tab === 'logs' ? <>{t('Uçuş', 'Flight')} <em>{t('kayıtları', 'logs')}</em></> : tab === 'commands' ? <>{t('Araç', 'Vehicle')} <em>{t('kontrolü', 'control')}</em></> : <>{t('Sistem', 'System')} <em>{t('ayarları', 'settings')}</em></>}</h1><p className="subtitle">{tab === 'flight' ? t('Bağlantı durumunu, konumu ve uçuş verilerini tek ekranda izleyin.', 'Monitor connection, position, and flight data in one place.') : tab === 'telemetry' ? t('Canlı telemetri alanlarını ve çözümlenen sensör değerlerini inceleyin.', 'Inspect live telemetry fields and decoded sensor values.') : tab === 'commands' ? t('MAVLink komutlarını, görev aktarımını ve uçuş kontrolcüsü ayarlarını yönetin.', 'Manage MAVLink commands, mission transfer, and flight controller settings.') : tab === 'logs' ? t('Kaydedilen telemetri oturumlarını görüntüleyin ve dışa aktarın.', 'Review and export recorded telemetry sessions.') : t('Uygulama dilini, araç profilini ve gösterge tercihlerini düzenleyin.', 'Set the interface language, vehicle profile, and dashboard preferences.')}</p></div>
          <div className="heading-tools"><div className="flight-tag"><span className="tag-icon"><Target size={15} /></span><span>{t('ARAÇ PROFİLİ', 'VEHICLE PROFILE')} <b>{profile === 'ardupilot' ? 'ArduPilot' : 'INAV'}</b></span><i /></div>{(tab === 'flight' || tab === 'telemetry') && <button className="export-button" onClick={() => exportLog()}><Download size={15} /> {t('CSV dışa aktar', 'Export CSV')}</button>}{tab === 'logs' && savedLogs.length > 0 && <button className="export-button" onClick={() => exportSavedLog(savedLogs[0])}><Download size={15} /> {t('Son kaydı indir', 'Download latest')}</button>}</div>
        </section>
        {tab === 'flight' || tab === 'telemetry' ? <>
          <div className="metric-grid">{widgets.map((key, index) => { const metric = metricValue(key); return <Metric key={key} icon={metric.icon} label={metric.label.toLocaleUpperCase(language === 'tr' ? 'tr-TR' : 'en-US')} value={metric.value} unit={metric.unit} tone={['mint', 'blue', 'amber', 'violet'][index % 4]} />; })}
            <button className="widget-picker-button" onClick={() => setShowWidgetPicker((value) => !value)}><SlidersHorizontal size={15} /> {t('Göstergeleri düzenle', 'Edit dashboard')}</button>
          </div>
          {showWidgetPicker && <section className="widget-picker"><div className="picker-head"><div><b>{t('Gösterge seçimi', 'Choose dashboard metrics')}</b><small>{t('Kartlarda görmek istediğin telemetrileri seç.', 'Select telemetry values for the dashboard cards.')}</small></div><button onClick={() => setShowWidgetPicker(false)}><X size={15} /></button></div><div className="picker-grid">{catalog.map((item) => <label key={item.key}><input type="checkbox" checked={widgets.includes(item.key)} onChange={() => toggleWidget(item.key)} /><span>{metricLabel(item.key, item.label)}</span><small>{item.unit ?? t('değer', 'value')}</small></label>)}</div></section>}
          <div className="flight-layout">
            <section className="map-card"><div className="card-head"><div><div className="section-kicker">{t('UÇUŞ TAKİBİ', 'FLIGHT TRACKING')}</div><h2>{t('Harita ve rota', 'Map and track')} <span className="live-indicator"><i />{isLive ? t('CANLI', 'LIVE') : mode === 'demo' ? t('BENZETİM', 'SIM') : t('VERİ YOK', 'NO DATA')}</span></h2></div><div className="map-actions"><span><i className="tiny-green" />GNSS {telemetry.satellites ?? '—'}</span><button disabled={telemetry.latitude === undefined || telemetry.longitude === undefined} onClick={recenter} title={t('Araca ortala', 'Center on vehicle')} aria-label={t('Araca ortala', 'Center on vehicle')}><Crosshair size={16} /></button></div></div>
              <FlightMap telemetry={telemetry} trail={trail} demo={mode === 'demo'} centerToken={centerToken} language={language} />
              <div className="map-footer"><div><span>{t('ENLEM', 'LATITUDE')}</span><b>{fmt(telemetry.latitude, 5)}°</b></div><div><span>{t('BOYLAM', 'LONGITUDE')}</span><b>{fmt(telemetry.longitude, 5)}°</b></div><div><span>{t('BAŞ YÖNÜ', 'HEADING')}</span><b>{fmt(telemetry.headingDeg, 0)}° <Compass size={13} /></b></div></div>
            </section>
            <section className="side-column"><div className="status-card"><div className="card-head compact"><div><div className="section-kicker">{t('ARAÇ DURUMU', 'VEHICLE STATUS')}</div><h2>{t('Bağlantı', 'Connection')} <span className="quiet-label">● {mode === 'live' ? t('CANLI', 'LIVE') : mode === 'demo' ? t('BENZETİM', 'SIMULATED') : t('ÇEVRİMDIŞI', 'OFFLINE')}</span></h2></div><div className="live-icon"><Wifi size={17} /></div></div>
                <div className="link-visual"><div className="link-endpoint"><div className="endpoint-icon"><Radio size={19} /></div><small>{t('BAĞLANTI TÜRÜ', 'LINK TYPE')}</small><b>{mode === 'live' ? connectionProtocol === 'crsf' ? 'CRSF' : connectionProtocol === 'mavlink' ? 'Backpack Wi‑Fi' : connectionProtocol === 'inav-cli' ? 'INAV USB CLI' : 'ELRS MAVLink' : mode === 'demo' ? t('BENZETİM', 'SIMULATOR') : '—'}</b><span>{telemetry.txPowerMw !== undefined ? `${telemetry.txPowerMw} mW` : '—'}</span></div><div className="link-beam"><i /><span /><i /></div><div className="link-endpoint"><div className="endpoint-icon rx"><Target size={19} /></div><small>{t('ALICI', 'RECEIVER')}</small><b>{mode === 'live' ? t('BAĞLI', 'CONNECTED') : mode === 'demo' ? t('BENZETİM', 'SIMULATED') : t('BAĞLI DEĞİL', 'DISCONNECTED')}</b><span>{telemetry.linkQuality ?? '—'}% LQ</span></div></div>
                <div className="signal-row"><div className="signal-title"><span>{t('SİNYAL GÜCÜ', 'LINK STRENGTH')}</span><b>{telemetry.rssiDbm ?? '—'} <small>dBm</small></b></div><div className="signal-bars">{Array.from({ length: 18 }, (_, i) => <i key={i} className={i < Math.round(signalBars / 6) ? 'on' : ''} />)}</div><div className="signal-foot"><span>{t('DÜŞÜK', 'LOW')}</span><span>{telemetry.snrDb ?? '—'} dB SNR</span><span>{t('İYİ', 'GOOD')}</span></div></div>
              </div>
              <div className="attitude-card"><div className="card-head compact"><div><div className="section-kicker">{t('YÖNELİM', 'ORIENTATION')}</div><h2>{t('Tutum', 'Attitude')} <span className="mode-chip">{telemetry.flightMode ?? '—'}</span></h2></div><span className="orientation-label">AHRS</span></div>
                <div className="attitude-content"><div className="attitude-ball" style={{ '--roll': `${telemetry.rollDeg ?? 0}deg`, '--pitch': `${(telemetry.pitchDeg ?? 0) * 1.3}px` } as React.CSSProperties}><div className="ball-sky" /><div className="ball-ground" /><div className="ball-horizon" /><div className="ball-reticle">+</div><span className="pitch-mark p1">10</span><span className="pitch-mark p2">10</span></div><div className="attitude-readouts"><div><span>ROLL</span><b>{fmt(telemetry.rollDeg, 0)}<small>°</small></b></div><div><span>PITCH</span><b>{fmt(telemetry.pitchDeg, 0)}<small>°</small></b></div><div><span>YAW</span><b>{fmt(telemetry.yawDeg, 0)}<small>°</small></b></div></div></div>
              </div>
            </section>
          </div>
          <div className="bottom-grid"><section className="telemetry-strip"><div className="strip-title"><span className="strip-icon"><Activity size={16} /></span><div><b>{t('TELEMETRİ AKIŞI', 'TELEMETRY STREAM')}</b><small>{telemetry.mavlink ? 'MAVLink · ' : 'CRSF · '}{telemetry.packets} {t('paket', 'packets')}</small></div></div><div className="strip-stat"><span>{t('TOPLAM UÇUŞ', 'TOTAL FLIGHT TIME')}</span><b>{Math.floor(totalFlightSecondsNow / 3600)} {t('sa', 'hr')} {Math.floor(totalFlightSecondsNow % 3600 / 60)} {t('dk', 'min')}</b></div><div className="strip-stat"><span>{t('ORT. ENERJİ / UÇUŞ', 'AVG ENERGY / FLIGHT')}</span><b>{fmt(avgWhPerFlight, 1)} <small>Wh</small></b></div><div className="strip-stat"><span>{telemetry.latencyMs !== undefined ? 'MAVLINK RTT' : t('VERİ YAŞI', 'DATA AGE')}</span><b>{latencySeconds === undefined ? '—' : <>{latencySeconds.toFixed(2)} <small>s</small></>}</b></div><div className="strip-stat"><span>{t('UÇUŞ SAYISI', 'FLIGHTS')}</span><b>{flightCount}</b></div><div className="strip-stat"><span>CRC</span><b>{telemetry.crcErrors}</b></div></section>
          </div>
          <div className="flight-session-row"><span>{flightActive ? `${t('Uçuş zamanlayıcısı', 'Flight timer')} · ${Math.floor(flightSeconds / 60)}:${String(Math.floor(flightSeconds % 60)).padStart(2, '0')} · ${telemetry.armed === undefined ? t('elle başlatıldı', 'manual') : t('arm durumundan otomatik', 'automatic from armed state')}` : telemetry.armed !== undefined && mode === 'live' ? t('Zamanlayıcı, araç arm olduğunda otomatik başlar.', 'Timer starts automatically when the vehicle is armed.') : mode === 'live' ? t('CRSF zamanlayıcısını elle başlat. İstatistikler bu cihazda saklanır.', 'Start the CRSF timer manually. Statistics stay on this device.') : t('Benzetim modunda uçuş zamanlayıcısı kapalıdır. Canlı bağlantı veya telemetri kaydı için bağlan.', 'Flight timing is off in the simulator. Connect for live flight timing or record a simulation.')}</span>{mode === 'live' && telemetry.armed === undefined && <button disabled={recording} onClick={() => flightActive ? finishFlight() : beginFlight()}>{flightActive ? t('Zamanlayıcıyı bitir', 'Stop timer') : t('Zamanlayıcıyı başlat', 'Start timer')}</button>}</div>
          {tab === 'telemetry' && <section className="control-panel telemetry-detail"><div className="section-kicker">{t('DECODE EDİLEN VERİLER', 'DECODED VALUES')}</div><h2>{t('Telemetri alanları', 'Telemetry fields')}</h2><p>{t('Uçuş kontrolcüsünden alınan bütün çözümlenmiş değerler. Kart görünümünü yukarıdaki gösterge seçicisinden düzenle.', 'All decoded values received from the flight controller. Choose dashboard cards with the selector above.')}</p><div className="sensor-table">{[...TELEMETRY_CATALOG.filter((item) => !['flightDuration', 'averageWh', 'lifetimeEnergyWh'].includes(item.key)).map((item) => { const m = metricValue(item.key); return { key: item.key, label: m.label, value: m.value, unit: m.unit }; }), ...extraFields.map((item) => ({ key: item.key, label: item.label, value: String(item.value), unit: item.unit }))].map((item) => <div key={item.key}><code>{item.key}</code><span>{item.label}</span><b>{item.value} {item.unit ?? ''}</b></div>)}</div></section>}
          <div className="recording-control"><div><div className="section-kicker">{t('TELEMETRİ OTURUMU', 'TELEMETRY SESSION')}</div><b>{recording ? t('Kaydediliyor', 'Recording') : t('Kayıt kapalı', 'Recording off')}</b><small>{recording ? `${samples.length} ${t('örnek toplandı', 'samples captured')}` : t('Başlatınca alınan telemetri örnekleri kayıt geçmişine eklenir.', 'Captured telemetry samples appear in the log history when stopped.')}</small></div><button className={`record-button ${recording ? 'recording' : ''}`} onClick={() => recording ? stopRecording() : startRecording()}><span className="record-dot" />{recording ? t('Kaydı durdur ve kaydet', 'Stop and save') : t('Telemetri kaydını başlat', 'Start telemetry log')}</button></div>
        </> : tab === 'commands' ? <section className="control-layout">
          <div className="control-panel"><div className="section-kicker">{t('MAVLINK KOMUT MERKEZİ', 'MAVLINK COMMAND CONSOLE')}</div><h2>{t('Uçuş kontrol komutları', 'Vehicle commands')}</h2><p>{t('ArduPilot ve iNav için MAVLink COMMAND_LONG / COMMAND_INT gönder. Araç yanıtı ve destek durumu firmware’e bağlıdır.', 'Send MAVLink COMMAND_LONG / COMMAND_INT for ArduPilot and INAV. Support and responses depend on firmware.')}</p>
            <div className="profile-ribbon"><Cpu size={17} /><span>{profile === 'ardupilot' ? 'ArduPilot' : 'iNav'} · SYS {targetSystem} / COMP {targetComponent}</span><small>{telemetry.mavlink ? t('MAVLink akışı alınıyor', 'MAVLink stream active') : t('Telemetri bekleniyor', 'Waiting for telemetry')}</small></div>
            <div className="preset-grid"><button disabled={!mavlinkConnected} onClick={() => void sendCommand(400, [1, 0, 0, 0, 0, 0, 0], t('Arm et', 'Arm'))}>{t('Arm et', 'Arm')}</button><button disabled={!mavlinkConnected} onClick={() => void sendCommand(400, [0, 0, 0, 0, 0, 0, 0], t('Disarm et', 'Disarm'))}>{t('Disarm et', 'Disarm')}</button><button disabled={!mavlinkConnected} onClick={() => void sendCommand(20, [0, 0, 0, 0, 0, 0, 0], 'RTL / RTH')}>RTL / RTH</button><button disabled={!mavlinkConnected} onClick={() => void sendCommand(21, [0, 0, 0, 0, 0, 0, 0], t('İniş', 'Land'))}>{t('İniş', 'Land')}</button><button disabled={!mavlinkConnected} onClick={() => void sendCommand(22, [0, 0, 0, 0, 0, 0, Math.max(5, telemetry.gpsAltitudeM ?? 20)], t('Kalkış', 'Takeoff'))}>{t('Kalkış', 'Takeoff')}</button></div>
            <div className="control-form"><label>{t('MAV_CMD numarası', 'MAV_CMD id')}<input type="number" value={commandId} onChange={(e) => setCommandId(Number(e.target.value))} /></label><label>{t('İleti biçimi', 'Message type')}<select value={commandMode} onChange={(e) => setCommandMode(e.target.value as 'long' | 'int')}><option value="long">COMMAND_LONG</option><option value="int">COMMAND_INT · position</option></select></label></div>
            <div className="param-grid">{commandParams.map((value, index) => <label key={index}>param{index + 1}<input type="number" step="any" value={value} onChange={(e) => setCommandParams((all) => all.map((old, i) => i === index ? Number(e.target.value) : old))} /></label>)}</div>
            {commandMode === 'int' && <div className="control-form"><label>Latitude<input type="number" step="any" value={commandLat} onChange={(e) => setCommandLat(Number(e.target.value))} /></label><label>Longitude<input type="number" step="any" value={commandLon} onChange={(e) => setCommandLon(Number(e.target.value))} /></label><label>Altitude (m)<input type="number" step="any" value={commandAlt} onChange={(e) => setCommandAlt(Number(e.target.value))} /></label></div>}
            <button className="send-command" disabled={!mavlinkConnected} onClick={() => void sendCommand(commandId)}><Send size={15} />{t('Komutu gönder', 'Send command')}</button>
            <small className="command-status">{commandStatus || t('Her gönderimden önce onay istenir. Komut ACK ve yanıtlarını Geliştirici Modu’nda incele.', 'Every send requires confirmation. Inspect ACKs and responses in Developer Mode.')}</small>
          </div>
          <div className="control-panel mission-panel"><div className="section-kicker">{t('GÖREV PLANI', 'MISSION PLANNER')}</div><h2>{t('Noktalar', 'Waypoints')}</h2><p>{t('MAVLink görev aktarımı; araç ve firmware desteğine bağlıdır. Uçuş öncesi aracı emniyete al.', 'MAVLink mission transfer depends on vehicle firmware. Secure the aircraft before uploading.')}</p>
            <div className="waypoint-form"><input aria-label={t('Enlem', 'Latitude')} placeholder={t('Enlem', 'Latitude')} value={waypointLat} onChange={(e) => setWaypointLat(e.target.value)} /><input aria-label={t('Boylam', 'Longitude')} placeholder={t('Boylam', 'Longitude')} value={waypointLon} onChange={(e) => setWaypointLon(e.target.value)} /><input aria-label={t('İrtifa', 'Altitude')} type="number" placeholder={t('İrtifa m', 'Altitude m')} value={waypointAlt} onChange={(e) => setWaypointAlt(e.target.value)} /><button onClick={addWaypoint}>+ {t('Nokta', 'Add')}</button></div>
            <div className="waypoint-list">{missionPoints.map((point, i) => <div key={i}><b>{String(i + 1).padStart(2, '0')}</b><span>{point.lat.toFixed(6)}, {point.lon.toFixed(6)}</span><small>{point.alt} m</small><button title={t('Sil', 'Remove')} onClick={() => setMissionPoints((items) => items.filter((_, index) => index !== i))}>×</button></div>)}</div>
            <div className="mission-actions"><button disabled={!mavlinkConnected || Boolean(missionTransfer)} onClick={() => void requestMission()}>{t('Araçtan indir', 'Download')}</button><button disabled={!mavlinkConnected || Boolean(missionTransfer) || !missionPoints.length} onClick={() => void uploadMission()}>{t('Araca yükle', 'Upload')}</button><button disabled={!mavlinkConnected} onClick={() => { if (window.confirm(t('Araçtaki görevi silmek istiyor musun?', 'Clear the mission from the vehicle?'))) void client.sendMavlinkMessage('MISSION_CLEAR_ALL', { target_system: targetSystem, target_component: targetComponent, mission_type: 0 }).then(() => setMissionStatus(t('Görev silme isteği gönderildi.', 'Mission clear request sent.'))).catch((e) => setMissionStatus(String(e))); }}>{t('Araç görevini sil', 'Clear vehicle')}</button></div><small className="command-status">{missionStatus || (missionTransfer ? t('Görev aktarımı sürüyor…', 'Mission transfer in progress…') : t('Görev planı bu cihazda saklanır.', 'Mission plan is stored on this device.'))}</small>
          </div>
          {profile === 'inav' && <div className="inav-note"><b>{t('INAV uyumluluk notu', 'INAV compatibility')}</b><span>{t('iNav MAVLink’te parametre API’si yoktur ve komutlar seçmelidir. Görev aktarımı iNav 10.x’te kısmi desteklidir; uçuş kartı ve sürümünü kontrol et.', 'INAV has no MAVLink parameter API and only implements selected commands. Mission transfer is partial in INAV 10.x; verify board and firmware support.')}</span></div>}
        </section> : tab === 'settings' ? <section className="settings-layout">
          <div className="control-panel"><div className="section-kicker">{t('KİŞİSELLEŞTİRME', 'PREFERENCES')}</div><h2>{t('Arayüz ayarları', 'Interface')}</h2><div className="settings-row"><label>{t('Dil', 'Language')}<select value={language} onChange={(e) => setLanguage(e.target.value as 'tr' | 'en')}><option value="tr">Türkçe</option><option value="en">English</option></select></label><label>{t('Uçuş kontrolcüsü', 'Flight controller')}<select value={profile} onChange={(e) => setProfile(e.target.value as 'ardupilot' | 'inav')}><option value="ardupilot">ArduPilot</option><option value="inav">iNav</option></select></label></div><label className="dev-toggle"><input type="checkbox" checked={developerMode} onChange={(e) => setDeveloperMode(e.target.checked)} /><span><b>{t('Geliştirici Modu', 'Developer Mode')}</b><small>{t('Ham MAVLink alanlarını, sensör durumlarını, sistem kimliklerini ve gecikmeyi göster.', 'Show raw MAVLink fields, sensor status, system IDs and latency.')}</small></span></label><button className="export-button" onClick={() => { setTab('flight'); setShowWidgetPicker(true); }}>{t('Gösterge kartlarını özelleştir', 'Customize dashboard cards')}</button></div>
          <div className="control-panel"><div className="section-kicker">{profile.toUpperCase()} · {t('AYARLAR', 'SETUP')}</div><h2>{t('Bağlantı ve yapılandırma', 'Connection and configuration')}</h2><p>{profile === 'ardupilot' ? t('ArduPilot MAVLink parametrelerini okuyabilir ve yazabilirsin. Her yazım ayrı onay ister.', 'Read and write ArduPilot MAVLink parameters. Each write requires confirmation.') : t('iNav MAVLink parametre protokolünü desteklemez. Bu menü telemetri ve desteklenen komutları sunar; ayar değişiklikleri iNav Configurator/CLI üzerinden yapılmalıdır.', 'INAV does not implement the MAVLink parameter API. This panel supports telemetry and selected commands; configure settings through INAV Configurator/CLI.')}</p>
            {profile === 'ardupilot' ? <><button className="export-button" disabled={!mavlinkConnected} onClick={() => void requestParameters()}>{t('Tüm parametreleri oku', 'Read all parameters')}</button><div className="parameter-form"><input placeholder="PARAM_ID" value={parameterName} onChange={(e) => setParameterName(e.target.value)} /><input placeholder="Value" type="number" step="any" value={parameterValue} onChange={(e) => setParameterValue(e.target.value)} /><select aria-label="MAV_PARAM_TYPE" value={parameterType} onChange={(e) => setParameterType(Number(e.target.value))}><option value={1}>UINT8</option><option value={2}>INT8</option><option value={3}>UINT16</option><option value={4}>INT16</option><option value={5}>UINT32</option><option value={6}>INT32</option><option value={9}>REAL32</option></select><button disabled={!mavlinkConnected} onClick={() => void readParameter()}>{t('Oku', 'Read')}</button><button disabled={!mavlinkConnected} onClick={() => void writeParameter()}>{t('Yaz', 'Write')}</button></div><div className="parameter-list">{Object.entries(telemetry.parameters ?? {}).map(([id, item]) => <button key={id} onClick={() => { setParameterName(id); setParameterValue(String(item.value)); setParameterType(item.type); }}><span>{id}</span><b>{item.value}</b><small>{item.index + 1}/{item.count}</small></button>)}</div></> : <><div className="inav-note"><b>INAV MAVLink / MSP</b><span>{t('MAVLink üzerinden tüm INAV ayarlarına erişim yoktur. INAV USB Config modunda CLI; get, set, diff all ve save komutlarıyla firmware’in sunduğu ayarları yönet.', 'MAVLink does not expose all INAV settings. Connect through INAV USB Config to use CLI commands such as get, set, diff all, and save for firmware-supported settings.')}</span></div><div className="msp-presets"><button disabled={!mavlinkConnected} onClick={() => void sendInavMsp(1, '')}>API version</button><button disabled={!mavlinkConnected} onClick={() => void sendInavMsp(3, '')}>FC version</button><button disabled={!mavlinkConnected} onClick={() => void sendInavMsp(4, '')}>Board info</button><button disabled={!mavlinkConnected} onClick={() => void sendInavMsp(10, '')}>Craft name</button></div><div className="parameter-form"><input aria-label="MSP command ID" type="number" min="0" max="255" value={inavMspCommand} onChange={(e) => setInavMspCommand(e.target.value)} /><input aria-label="MSP payload hex" placeholder="Payload HEX: 01 00 FF" value={inavMspPayload} onChange={(e) => setInavMspPayload(e.target.value)} /><button disabled={!mavlinkConnected} onClick={() => void sendInavMsp()}>{t('MSP gönder', 'Send MSP')}</button></div><div className="msp-response"><b>{t('Son MSP yanıtı', 'Last MSP response')}</b><code>{inavMspResponse || '—'}</code></div><section className="inav-cli-panel"><div className="section-kicker">INAV CONFIG · USB SERIAL</div><h3>{t('INAV ayar konsolu', 'INAV settings console')}</h3><p>{t('USB üzerinden INAV CLI’ye doğrudan bağlan. “get” tüm ayar adlarını arar; “diff all” değişenleri listeler. “save” ayarları kaydeder ve kontrol kartını yeniden başlatabilir.', 'Connect directly to INAV CLI over USB. “get” searches setting names; “diff all” lists changes. “save” stores changes and may reboot the controller.')}</p>{connectionProtocol !== 'inav-cli' || !isLive ? <button className="export-button" onClick={() => { setConnectionProtocol('inav-cli'); setBaudRate(115200); void showConnection(); }}><Radio size={15} /> {t('INAV USB ile bağlan', 'Connect to INAV USB')}</button> : <><div className="msp-presets">{[['get','All'],['get nav_','Navigation'],['get failsafe','Failsafe'],['get serial','Ports'],['get battery','Battery'],['get osd','OSD'],['diff all','Modified']].map(([cmd,label])=><button key={cmd} onClick={() => void sendInavCli(cmd)}>{t(label==='All'?'Tüm ayarlar':label==='Modified'?'Değişenler':label,label)}</button>)}<button onClick={() => void sendInavCli('dump')}>{t('Yedek dökümü','Backup dump')}</button><button onClick={() => void sendInavCli('save')}>{t('Kaydet ve yeniden başlat', 'Save & reboot')}</button></div><div className="parameter-form"><input aria-label={t('Ayar adı', 'Setting name')} placeholder="nav_rth_altitude" value={inavSettingName} onChange={(e) => setInavSettingName(e.target.value)} /><input aria-label={t('Ayar değeri', 'Setting value')} placeholder="1000" value={inavSettingValue} onChange={(e) => setInavSettingValue(e.target.value)} /><button disabled={!inavSettingName.trim()||!inavSettingValue.trim()} onClick={() => void sendInavCli(`set ${inavSettingName.trim()} = ${inavSettingValue.trim()}`)}>{t('Değeri yaz', 'Set value')}</button></div><div className="raw-mavlink-row"><input aria-label={t('INAV CLI komutu', 'INAV CLI command')} value={inavCliCommand} onChange={(e) => setInavCliCommand(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void sendInavCli(); }} placeholder="get nav_" /><button onClick={() => void sendInavCli()}><Send size={14} /> {t('Komutu gönder', 'Send command')}</button><button onClick={exportInavCliOutput}><Download size={14} /> {t('Çıktıyı dışa aktar', 'Export output')}</button></div><pre className="inav-cli-output">{inavCliOutput || t('INAV CLI yanıtı burada görünür.', 'INAV CLI response appears here.')}</pre></>}</section></>}
          </div>
          {developerMode && <div className="control-panel dev-panel"><div className="section-kicker">DEVELOPER TELEMETRY INSPECTOR</div><h2>{t('Sistem ve sensör verileri', 'System and sensor data')}</h2><div className="dev-summary"><span>SYS / COMP <b>{targetSystem} / {targetComponent}</b></span><span>PACKETS <b>{telemetry.packets}</b></span><span>CRC <b>{telemetry.crcErrors}</b></span><span>LATENCY <b>{latencySeconds === undefined ? '—' : `${latencySeconds.toFixed(2)} s`}</b></span><span>AP <b>{telemetry.autopilotType ?? '—'}</b></span></div><div className="sensor-table">{Object.entries(telemetry.fields ?? {}).map(([key, item]) => <div key={key}><code>{key}</code><span>{item.label}</span><b>{item.value} {item.unit ?? ''}</b></div>)}</div><div className="raw-mavlink"><b>{t('Ham MAVLink mesajı', 'Raw MAVLink message')}</b><div className="raw-mavlink-row"><input value={rawMavlinkName} onChange={(e) => setRawMavlinkName(e.target.value)} aria-label="MAVLink message name" /><button disabled={!mavlinkConnected} onClick={() => void sendRawMavlink()}>{t('Mesajı gönder', 'Send message')}</button></div><textarea spellCheck={false} value={rawMavlinkPayload} onChange={(e) => setRawMavlinkPayload(e.target.value)} aria-label="MAVLink payload JSON" /><small>{rawMavlinkStatus || t('ArduPilotMega diyalektindeki herhangi bir giden mesajı JSON alanlarıyla gönderebilirsin. Gönderim öncesi onay istenir.', 'Send any outgoing message from the ArduPilotMega dialect by entering its JSON fields. Confirmation is required.')}</small></div></div>}
        </section> : <section className="logs-page"><div className="logs-intro"><div><div className="section-kicker">{t('OTURUM ARŞİVİ', 'SESSION ARCHIVE')}</div><h2>{t('Telemetri kayıtları', 'Telemetry logs')}</h2><p>{t('Kaydettiğin oturumları bu cihazda görüntüle veya CSV olarak indir. Son 10 kayıt saklanır.', 'Review sessions saved on this device or download them as CSV. The latest 10 logs are kept.')}</p></div>{recording && <span className="recording-badge"><i />{t('KAYITTA', 'RECORDING')}</span>}</div>
          {savedLogs.length ? <div className="log-list">{savedLogs.map((log) => <article className="log-card" key={log.id}><div className="log-icon"><History size={18} /></div><div className="log-meta"><b>{log.profile} · {log.protocol === 'Simulator' ? t('Benzetim', 'Simulator') : log.protocol.toUpperCase()}</b><span>{new Date(log.date).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')} · {log.samples.length} {t('telemetri örneği', 'samples')}</span></div><div className="log-stats"><span>{t('Süre', 'Duration')} <b>{Math.floor(log.durationSeconds / 60)}:{String(Math.floor(log.durationSeconds % 60)).padStart(2, '0')}</b></span><span>{t('Son hız', 'Last speed')} <b>{fmt(log.samples.at(-1)?.groundSpeedKmh, 1)} km/h</b></span></div><button className="icon-button" title={t('CSV indir', 'Download CSV')} aria-label={t('CSV indir', 'Download CSV')} onClick={() => exportSavedLog(log)}><Download size={17} /></button><button className="icon-button" title={t('Kaydı sil', 'Delete log')} aria-label={t('Kaydı sil', 'Delete log')} onClick={() => { void removeStoredLog(log.id).then(() => loadLogs()).then(setSavedLogs).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))); }}><Trash2 size={16} /></button></article>)}</div> : <div className="logs-empty"><div className="placeholder-icon"><History /></div><h3>{t('Henüz kayıt yok', 'No logs yet')}</h3><p>{t('Genel bakış sayfasında “Telemetri kaydını başlat” düğmesini kullan. Kayıt tamamlanınca bu listede görünür.', 'Use “Start telemetry log” on the overview page. Completed recordings will appear here.')}</p><button className="export-button" onClick={() => setTab('flight')}>{t('Genel bakışa git', 'Go to overview')}</button></div>}
        </section>}
        <footer className="page-footer"><div><ShieldCheck size={13} /> {mavlinkConnected ? t('MAVLINK KONTROL AKTİF', 'MAVLINK CONTROL ENABLED') : t('TELEMETRİ OKUMA', 'READ-ONLY TELEMETRY')} <span>•</span> {t('Her komut onay gerektirir', 'Commands require confirmation')}</div><div>SKYTRACE <b>v0.2.0</b><span className="footer-dot">●</span>{telemetry.mavlink ? 'MAVLink / CRSF' : 'CRSF'}</div></footer>
      </div>
    </main>
    {connectionOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setConnectionOpen(false); }}><section className="connect-modal"><button className="modal-close" aria-label={t('Kapat', 'Close')} title={t('Kapat', 'Close')} onClick={() => setConnectionOpen(false)}><X size={18} /></button><div className="modal-emblem"><Radio size={22} /></div><div className="section-kicker">{t('TELEMETRİ GİRİŞİ', 'TELEMETRY INPUT')}</div><h2>{t('Bağlantı kur', 'Connect')}</h2><p>{t('Uçuş kontrolcüsünden gelen telemetri akışını seç.', 'Choose the telemetry stream from the flight controller.')}</p>
      <div className="protocol-tabs"><button className={connectionProtocol === 'crsf' ? 'selected' : ''} onClick={() => { setConnectionProtocol('crsf'); setBaudRate(420000); }}>CRSF {t('telemetri', 'telemetry')}</button><button className={connectionProtocol === 'elrs-mavlink' ? 'selected' : ''} onClick={() => { setConnectionProtocol('elrs-mavlink'); setBaudRate(460800); }}>ELRS MAVLink · USB</button><button className={connectionProtocol === 'mavlink' ? 'selected' : ''} onClick={() => setConnectionProtocol('mavlink')}>Backpack Wi‑Fi</button><button className={connectionProtocol === 'inav-cli' ? 'selected' : ''} onClick={() => { setConnectionProtocol('inav-cli'); setProfile('inav'); setBaudRate(115200); }}>INAV Config · USB</button></div>
      {connectionProtocol === 'mavlink' ? <><div className="wifi-steps"><b>{t('Backpack Wi‑Fi bağlantısı', 'Backpack Wi-Fi connection')}</b><ol><li>{t('Bilgisayarın Wi‑Fi ayarlarından', 'Join')} <code>ExpressLRS TX Backpack</code> {t('ağına bağlan. Varsayılan parola', 'from your computer Wi-Fi settings. Default password')} <code>expresslrs</code>.</li><li>{t('Kumandada', 'On the radio select')} <code>Backpack → Telemetry → WiFi</code>. {t('Firmware 1.5.0+ gerekir.', 'Backpack firmware 1.5.0+ is required.')}</li><li>{t('GCS hedef UDP portu', 'Set the GCS UDP port to')} <code>14550</code>. {t('Firmware güncelleme için olan “Backpack WiFi” modunu seçme.', 'Do not select the firmware update “Backpack WiFi” mode.')}</li></ol><small>{t('MAVLink komutları da aynı UDP bağlantısından gönderilebilir; gönderim öncesi onay istenir.', 'MAVLink commands can also use this UDP link; each send requires confirmation.')}</small></div><button className="modal-connect" onClick={() => void connect()}><Wifi size={16} /> {t('UDP 14550 dinlemeye başla', 'Listen on UDP 14550')}</button>{!window.skytraceDesktop && <small className="bridge-note">{t('Web sürümü: başka bir terminalde', 'Web app: run')} <code>npm run bridge</code> {t('çalıştır.', 'in a second terminal.')}</small>}</> : <>
      <p className="protocol-description">{connectionProtocol === 'elrs-mavlink' ? t('ELRS TX modülünü USB ile bağla; seri hızı 460800 baud. Gelen MAVLink akışı çözümlenir.', 'Connect the ELRS TX module over USB at 460800 baud to receive MAVLink.') : connectionProtocol === 'inav-cli' ? t('INAV Configurator uyumlu CLI bağlantısı. USB/VCP üzerinden 115200 baud kullan; ayarlar yalnızca CLI modunda gönderilir.', 'INAV Configurator style CLI connection. Use USB/VCP at 115200 baud; settings are sent only in CLI mode.') : t('Uçuş kontrolcüsünden CRSF telemetri çerçevelerini oku.', 'Read CRSF telemetry frames from the flight controller.')}</p>
      {window.skytraceDesktop ? <div className="device-list">{ports.length ? ports.map((port) => <button key={port.devicePath} onClick={() => void connect(port.devicePath)}><span className="device-dot" /><span><b>{port.devicePath}</b><small>{port.manufacturer ?? 'USB serial device'}</small></span><span className="device-arrow">↗</span></button>) : <div className="no-devices">{t('USB seri port bulunamadı. Adaptörü bağlayıp yeniden deneyin.', 'No USB serial port found. Connect the adapter and retry.')}</div>}</div> : <div className="browser-note"><Wifi size={17} /><span><b>Web Serial</b><small>Chrome or Edge · USB serial adapter</small></span></div>}
      <label className="baud-label">{t('SERİ HIZI', 'BAUD RATE')}<select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))}><option value={460800}>460,800 baud · ELRS MAVLink</option><option value={420000}>420,000 baud · CRSF</option><option value={115200}>115,200 baud · INAV CLI / USB</option><option value={400000}>400,000 baud</option><option value={921600}>921,600 baud</option></select></label>
      {!window.skytraceDesktop && <button className="modal-connect" onClick={() => void connect()}><Radio size={16} /> {t('USB bağlantısı seç', 'Choose USB device')}</button>}
      <div className="modal-tip"><AlertTriangle size={14} /><span>{t('UART ve adaptör kullanıyorsan ortak GND ve 3.3V uyumlu sinyal seviyesini kontrol et.', 'For UART adapters, verify common ground and 3.3V compatible signal levels.')}</span></div></>}
      <button className="demo-link" onClick={() => { setConnectionOpen(false); startDemo(); }}>{t('Simülasyon modunda devam et', 'Continue in simulator')}</button>
    </section></div>}
  </div>;
}
