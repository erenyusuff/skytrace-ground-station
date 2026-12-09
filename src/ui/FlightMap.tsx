import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Telemetry } from '../lib/crsf';

type Props = { telemetry: Telemetry; trail: [number, number][]; demo: boolean; centerToken: number; language: 'tr' | 'en' };
export default function FlightMap({ telemetry, trail, demo, centerToken, language }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const line = useRef<L.Polyline | null>(null);
  useEffect(() => {
    if (!host.current || map.current) return;
    const m = L.map(host.current, { zoomControl: false, attributionControl: false }).setView([39.72, 32.81], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(m);
    line.current = L.polyline([], { color: '#67e8d0', weight: 3, opacity: 0.92, dashArray: '1 7', lineCap: 'round' }).addTo(m);
    const plane = L.divIcon({ className: 'aircraft-icon', html: '<div class="plane-marker"><span>➤</span></div>', iconSize: [42, 42], iconAnchor: [21, 21] });
    marker.current = L.marker([39.72, 32.81], { icon: plane }).addTo(m);
    map.current = m;
    const resize = () => m.invalidateSize(); window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const points = trail.length ? trail : telemetry.latitude && telemetry.longitude ? [[telemetry.latitude, telemetry.longitude] as [number, number]] : [];
    if (points.length) {
      marker.current?.setLatLng(points[points.length - 1]);
      line.current?.setLatLngs(points);
      if (trail.length === 1) m.setView(points[0], 15);
    }
  }, [trail, telemetry.latitude, telemetry.longitude]);
  useEffect(() => {
    if (!centerToken || !map.current) return;
    const point = trail[trail.length - 1] ?? (telemetry.latitude !== undefined && telemetry.longitude !== undefined ? [telemetry.latitude, telemetry.longitude] as [number, number] : null);
    if (point) map.current.setView(point, Math.max(map.current.getZoom(), 15), { animate: true });
  }, [centerToken, trail, telemetry.latitude, telemetry.longitude]);
  return <div className="map-shell"><div className="map-canvas" ref={host} />
    <div className="map-hud"><span className="hud-dot" />{demo ? language === 'tr' ? 'SİMÜLASYON ROTASI' : 'SIMULATED TRACK' : language === 'tr' ? 'CANLI KONUM' : 'LIVE POSITION'}<span className="hud-divider" />{telemetry.satellites ?? '—'} GNSS</div>
    <button className="map-center" disabled={!trail.length && (telemetry.latitude === undefined || telemetry.longitude === undefined)} onClick={() => { const point = trail[trail.length - 1] ?? (telemetry.latitude !== undefined && telemetry.longitude !== undefined ? [telemetry.latitude, telemetry.longitude] as [number, number] : null); if (point) map.current?.setView(point, Math.max(map.current.getZoom(), 15), { animate: true }); }} title={language === 'tr' ? 'Aracı haritada ortala' : 'Center vehicle on map'}>⌖ <span>{language === 'tr' ? 'ORTALA' : 'CENTER'}</span></button>
    <div className="map-crosshair"><i /></div>
    {telemetry.latitude === undefined && <div className="map-empty"><span>⌖</span><b>{language === 'tr' ? 'Konum verisi bekleniyor' : 'Waiting for position data'}</b><small>{language === 'tr' ? 'CRSF GPS veya MAVLink konum verisi geldiğinde harita ortalanır.' : 'The map centers when CRSF GPS or MAVLink position data arrives.'}</small></div>}
  </div>;
}
