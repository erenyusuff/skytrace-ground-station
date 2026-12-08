import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, BatteryCharging, ChevronDown, CircleHelp, Compass, Crosshair, Download, Gauge, History, Map as MapIcon, Menu, Radio, Satellite, Settings2, ShieldCheck, Signal, SlidersHorizontal, Square, Target, Waypoints, Wifi, X } from 'lucide-react';
import FlightMap from './FlightMap';
import { TelemetryClient } from '../lib/transport';
import type { Telemetry } from '../lib/crsf';

type Mode = 'demo' | 'live' | 'offline';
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

function Metric({ icon: Icon, label, value, unit, tone = 'mint', foot }: { icon: typeof Gauge; label: string; value: string; unit?: string; tone?: string; foot?: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon size={17} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}<small>{unit}</small></div>{foot && <div className="metric-foot">{foot}</div>}</div>;
}

export default function App() {
  const [telemetry, setTelemetry] = useState<Telemetry>(() => demoTelemetry(0));
  const [mode, setMode] = useState<Mode>('demo');
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState(false);
  const [tab, setTab] = useState('flight');
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [ports, setPorts] = useState<Array<{ devicePath: string; manufacturer?: string }>>([]);
  const [baudRate, setBaudRate] = useState(420000);
  const [error, setError] = useState('');
  const [trail, setTrail] = useState<[number, number][]>([]);
  const [samples, setSamples] = useState<Telemetry[]>([]);
  const [centerToken, setCenterToken] = useState(0);
  const startRef = useRef(Date.now());
  const mAh = telemetry.consumedMah ?? Math.round(elapsed * 22);
  const isLive = mode === 'live';

  useEffect(() => {
    const unsubscribe = client.subscribe(setTelemetry); const unError = client.onError((message) => setError(message));
    return () => { unsubscribe(); unError(); void client.disconnect(); };
  }, []);
  useEffect(() => {
    if (mode !== 'demo') return;
    const tick = () => {
      const secs = (Date.now() - startRef.current) / 1000; setElapsed(secs); const data = demoTelemetry(secs);
      setTelemetry(data); setTrail((old) => { const point: [number, number] = [data.latitude!, data.longitude!]; return [...old, point].slice(-400); });
      if (recording) setSamples((old) => [...old, data]);
    };
    tick(); const timer = window.setInterval(tick, 1000); return () => window.clearInterval(timer);
  }, [mode, recording]);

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
      setError(''); await client.disconnect();
      if (window.skytraceDesktop) {
        if (!portPath) throw new Error('Bir USB seri port seçin.');
        await client.connectDesktop(portPath, baudRate);
      } else await client.connectWeb(baudRate);
      setMode('live'); setTrail([]); setElapsed(0); startRef.current = Date.now(); setConnectionOpen(false);
    } catch (e) { await client.disconnect().catch(() => undefined); setError(e instanceof Error ? e.message : String(e)); }
  }
  async function disconnect() { await client.disconnect(); setMode('offline'); setTrail([]); }
  function startDemo() { void client.disconnect(); setError(''); setMode('demo'); setTrail([]); setElapsed(0); startRef.current = Date.now(); }
  function exportLog() {
    const rows = samples.length ? samples : [telemetry];
    const csv = ['time,latitude,longitude,altitude_m,speed_kmh,heading_deg,voltage_v,current_a,mah,rssi_dbm,lq_percent,flight_mode', ...rows.map((s) => [new Date(s.lastFrameAt ?? Date.now()).toISOString(), s.latitude, s.longitude, s.gpsAltitudeM, s.groundSpeedKmh, s.headingDeg, s.voltageV, s.currentA, s.consumedMah, s.rssiDbm, s.linkQuality, s.flightMode].join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `skytrace-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  function recenter() { setCenterToken((value) => value + 1); }

  return <div className="app-shell">
    <aside className="rail"><div className="brand-mark"><Waypoints size={21} strokeWidth={2.4} /></div><div className="rail-line" />
      <button className={`rail-button ${tab === 'flight' ? 'active' : ''}`} title="Uçuş" onClick={() => setTab('flight')}><MapIcon /></button>
      <button className={`rail-button ${tab === 'telemetry' ? 'active' : ''}`} title="Telemetri" onClick={() => setTab('telemetry')}><Activity /></button>
      <button className={`rail-button ${tab === 'logs' ? 'active' : ''}`} title="Kayıtlar" onClick={() => setTab('logs')}><History /></button>
      <div className="rail-spacer" /><button className={`rail-button ${tab === 'settings' ? 'active' : ''}`} title="Ayarlar" onClick={() => setTab('settings')}><Settings2 /></button>
      <div className="avatar">ST</div>
    </aside>
    <main className="workspace">
      <header className="topbar"><div className="project-crumb"><div className="crumb-icon"><Crosshair size={16} /></div><div><b>SKYTRACE <span>GROUND STATION</span></b><small>Workspace <i>›</i> Field session 04</small></div><ChevronDown size={15} className="crumb-chevron" /></div>
        <div className="top-actions"><div className={`connection-pill ${mode}`}><i />{mode === 'live' ? 'LIVE LINK' : mode === 'demo' ? 'SIMULATOR' : 'OFFLINE'}</div><div className="top-divider" />
          {mode === 'live' ? <button className="connect-button connected" onClick={disconnect}><Square size={14} fill="currentColor" /> Bağlantıyı kes</button> : <button className="connect-button" onClick={showConnection}><Radio size={15} /> Bağlan <span>⌄</span></button>}
          <button className="icon-button" title="Yardım"><CircleHelp size={18} /></button><button className="icon-button"><Menu size={19} /></button>
        </div>
      </header>
      {error && <div className="error-banner"><AlertTriangle size={16} /><span>{error}</span><button onClick={() => setError('')}><X size={16} /></button></div>}
      <div className="content">
        <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-pip" /> FIELD OPERATIONS <span className="eyebrow-slash">/</span> {tab === 'flight' ? 'FLIGHT VIEW' : tab.toUpperCase()}</div><h1>{tab === 'flight' ? <>Flight <em>overview</em></> : tab === 'telemetry' ? <>Live <em>telemetry</em></> : tab === 'logs' ? <>Flight <em>logs</em></> : <>System <em>settings</em></>}</h1><p className="subtitle">Uçuş bağlantınızı ve telemetri akışınızı tek merkezden izleyin.</p></div>
          <div className="heading-tools"><div className="flight-tag"><span className="tag-icon"><Target size={15} /></span><span>FRAME <b>ELRS-01</b></span><i /></div><button className="export-button" onClick={exportLog}><Download size={15} /> Dışa aktar</button></div>
        </section>
        {tab === 'flight' || tab === 'telemetry' ? <>
          <div className="metric-grid"><Metric icon={Gauge} label="YER HIZI" value={fmt(telemetry.groundSpeedKmh)} unit="km/h" tone="mint" foot="GROUND SPEED" />
            <Metric icon={Satellite} label="İRTİFA" value={fmt(telemetry.gpsAltitudeM, 0)} unit="m" tone="blue" foot="GPS ALTITUDE" />
            <Metric icon={BatteryCharging} label="BATARYA" value={fmt(telemetry.voltageV)} unit="V" tone="amber" foot={`${fmt(telemetry.currentA)} A · ${mAh} mAh`} />
            <Metric icon={Signal} label="LINK QUALITY" value={fmt(telemetry.linkQuality, 0)} unit="%" tone="violet" foot={`${telemetry.rssiDbm ?? '—'} dBm · ${telemetry.snrDb ?? '—'} dB SNR`} />
          </div>
          <div className="flight-layout">
            <section className="map-card"><div className="card-head"><div><div className="section-kicker">TACTICAL DISPLAY</div><h2>Uçuş haritası <span className="live-indicator"><i />{isLive ? 'CANLI' : 'DEMO'}</span></h2></div><div className="map-actions"><span><i className="tiny-green" />GNSS {telemetry.satellites ?? '—'}</span><button onClick={recenter} title="Ortala"><Crosshair size={16} /></button><button title="Katmanlar"><SlidersHorizontal size={15} /></button></div></div>
              <FlightMap telemetry={telemetry} trail={trail} demo={mode === 'demo'} centerToken={centerToken} />
              <div className="map-footer"><div><span>LATITUDE</span><b>{fmt(telemetry.latitude, 5)}°</b></div><div><span>LONGITUDE</span><b>{fmt(telemetry.longitude, 5)}°</b></div><div><span>HEADING</span><b>{fmt(telemetry.headingDeg, 0)}° <Compass size={13} /></b></div><div className="map-scale"><span>MAP SCALE</span><b>100 m</b></div></div>
            </section>
            <section className="side-column"><div className="status-card"><div className="card-head compact"><div><div className="section-kicker">AIRCRAFT STATUS</div><h2>Bağlantı <span className="quiet-label">● STABLE</span></h2></div><div className="live-icon"><Wifi size={17} /></div></div>
                <div className="link-visual"><div className="link-endpoint"><div className="endpoint-icon"><Radio size={19} /></div><small>TX MODULE</small><b>ELRS 2.4</b><span>{telemetry.txPowerMw ?? '—'} mW</span></div><div className="link-beam"><i /><span /><i /></div><div className="link-endpoint"><div className="endpoint-icon rx"><Target size={19} /></div><small>RECEIVER</small><b>{mode === 'live' ? 'CONNECTED' : 'RX · DEMO'}</b><span>{telemetry.linkQuality ?? '—'}% LQ</span></div></div>
                <div className="signal-row"><div className="signal-title"><span>LINK STRENGTH</span><b>{telemetry.rssiDbm ?? '—'} <small>dBm</small></b></div><div className="signal-bars">{Array.from({ length: 18 }, (_, i) => <i key={i} className={i < Math.round(signalBars / 6) ? 'on' : ''} />)}</div><div className="signal-foot"><span>LOW</span><span>{telemetry.snrDb ?? '—'} dB SNR</span><span>OPTIMAL</span></div></div>
              </div>
              <div className="attitude-card"><div className="card-head compact"><div><div className="section-kicker">ORIENTATION</div><h2>Attitude <span className="mode-chip">{telemetry.flightMode ?? '—'}</span></h2></div><span className="orientation-label">AHRS</span></div>
                <div className="attitude-content"><div className="attitude-ball" style={{ '--roll': `${telemetry.rollDeg ?? 0}deg`, '--pitch': `${(telemetry.pitchDeg ?? 0) * 1.3}px` } as React.CSSProperties}><div className="ball-sky" /><div className="ball-ground" /><div className="ball-horizon" /><div className="ball-reticle">+</div><span className="pitch-mark p1">10</span><span className="pitch-mark p2">10</span></div><div className="attitude-readouts"><div><span>ROLL</span><b>{fmt(telemetry.rollDeg, 0)}<small>°</small></b></div><div><span>PITCH</span><b>{fmt(telemetry.pitchDeg, 0)}<small>°</small></b></div><div><span>YAW</span><b>{fmt(telemetry.yawDeg, 0)}<small>°</small></b></div></div></div>
              </div>
            </section>
          </div>
          <div className="bottom-grid"><section className="telemetry-strip"><div className="strip-title"><span className="strip-icon"><Activity size={16} /></span><div><b>TELEMETRY STREAM</b><small>CRSF · {telemetry.packets} frames received</small></div></div><div className="strip-stat"><span>UPTIME</span><b>{duration}</b></div><div className="strip-stat"><span>GPS FIX</span><b className="green-text">{telemetry.satellites ? '3D FIX' : 'NO FIX'}</b></div><div className="strip-stat"><span>CRC ERRORS</span><b>{telemetry.crcErrors}</b></div><div className="strip-stat"><span>PACKET RATE</span><b>{mode === 'demo' ? '10.0' : '—'} <small>Hz</small></b></div></section>
            <button className={`record-button ${recording ? 'recording' : ''}`} onClick={() => { if (recording) setRecording(false); else { setSamples([]); setRecording(true); } }}><span className="record-dot" />{recording ? 'KAYIT DURDUR' : 'UÇUŞ KAYDI'}</button>
          </div>
        </> : <section className="placeholder-panel"><div className="placeholder-icon">{tab === 'logs' ? <History /> : <Settings2 />}</div><div className="section-kicker">{tab.toUpperCase()}</div><h2>{tab === 'logs' ? 'Uçuş kayıtları' : 'Sistem ayarları'}</h2><p>{tab === 'logs' ? 'Telemetri kaydını başlatın; CSV dosyasıyla uçuş verilerini dışa aktarın.' : 'Seri bağlantı hızı ve veri akışı ayarlarını bağlantı penceresinden seçebilirsiniz.'}</p><button className="export-button" onClick={tab === 'logs' ? exportLog : showConnection}>{tab === 'logs' ? 'CSV dışa aktar' : 'Bağlantı ayarları'}</button></section>}
        <footer className="page-footer"><div><ShieldCheck size={13} /> READ-ONLY TELEMETRY <span>•</span> No flight commands are sent</div><div>SKYTRACE <b>v0.1.0</b><span className="footer-dot">●</span>CRSF DECODER ACTIVE</div></footer>
      </div>
    </main>
    {connectionOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setConnectionOpen(false); }}><section className="connect-modal"><button className="modal-close" onClick={() => setConnectionOpen(false)}><X size={18} /></button><div className="modal-emblem"><Radio size={22} /></div><div className="section-kicker">TELEMETRY INPUT</div><h2>Bağlantı kur</h2><p>Flight controller’ın CRSF UART hattından gelen telemetriyi oku.</p>
      {window.skytraceDesktop ? <div className="device-list">{ports.length ? ports.map((port) => <button key={port.devicePath} onClick={() => void connect(port.devicePath)}><span className="device-dot" /><span><b>{port.devicePath}</b><small>{port.manufacturer ?? 'USB serial device'}</small></span><span className="device-arrow">↗</span></button>) : <div className="no-devices">USB seri port bulunamadı. Adaptörü bağlayıp yeniden deneyin.</div>}</div> : <div className="browser-note"><Wifi size={17} /><span><b>Web Serial</b><small>Chrome veya Edge · USB seri adaptör</small></span></div>}
      <label className="baud-label">BAUD RATE<select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))}><option value={420000}>420,000 baud · CRSF default</option><option value={400000}>400,000 baud</option><option value={115200}>115,200 baud</option><option value={921600}>921,600 baud</option></select></label>
      {!window.skytraceDesktop && <button className="modal-connect" onClick={() => void connect()}><Radio size={16} /> USB bağlantısı seç</button>}
      <button className="demo-link" onClick={() => { setConnectionOpen(false); startDemo(); }}>Simülasyon modunda devam et</button>
      <div className="modal-tip"><AlertTriangle size={14} /><span>CRSF UART RX/TX ve GND’yi USB–UART adaptörüne bağlayın. Sinyal seviyesinin 3.3V uyumlu olduğundan emin olun.</span></div>
    </section></div>}
  </div>;
}
