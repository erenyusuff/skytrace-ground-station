import dgram from 'node:dgram';
import { WebSocketServer } from 'ws';

const udpPort = Number(process.env.MAVLINK_UDP_PORT || 14550);
const wsPort = Number(process.env.MAVLINK_WS_PORT || 8787);
const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
const wss = new WebSocketServer({ host: '127.0.0.1', port: wsPort, verifyClient: ({ origin }) => {
  try { const url = new URL(origin); return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && ['5173', '4173'].includes(url.port); }
  catch { return false; }
} });
let peer;

udp.on('message', (message) => {
  for (const client of wss.clients) if (client.readyState === 1) client.send(message, { binary: true });
});
udp.on('message', (_message, remote) => { peer = { address: remote.address, port: remote.port }; });
udp.on('listening', () => console.log(`Skytrace MAVLink bridge: UDP :${udpPort} → WebSocket 127.0.0.1:${wsPort}`));
wss.on('connection', (client) => client.on('message', (message, isBinary) => {
  if (!isBinary || !peer) return;
  udp.send(message, peer.port, peer.address, (error) => { if (error) console.error(`MAVLink UDP send error: ${error.message}`); });
}));
udp.on('error', (error) => { console.error(`MAVLink UDP error: ${error.message}`); process.exitCode = 1; udp.close(); wss.close(); });
udp.bind(udpPort, '0.0.0.0');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { udp.close(); wss.close(); process.exit(); });
