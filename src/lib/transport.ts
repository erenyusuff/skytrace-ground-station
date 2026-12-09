import { CrsfParser, decodeFrame, initialTelemetry, type Telemetry } from './crsf';

declare global {
  interface Window {
    skytraceDesktop?: {
      listPorts: () => Promise<Array<{ devicePath: string; manufacturer?: string; vendorId?: string; productId?: string }>>;
      openPort: (settings: { devicePath: string; baudRate: number }) => Promise<boolean>;
      closePort: () => Promise<boolean>;
      onData: (callback: (base64: string) => void) => () => void;
      onError: (callback: (message: string) => void) => () => void;
      openMavlinkUdp: (settings: { port: number }) => Promise<boolean>;
      closeMavlinkUdp?: () => Promise<boolean>;
      onMavlinkData: (callback: (base64: string) => void) => () => void;
      sendMavlink: (encoded: string) => Promise<boolean>;
      writeSerial: (encoded: string) => Promise<boolean>;
    };
  }
}

type Listener = (state: Telemetry) => void;
export class TelemetryClient {
  private parser = new CrsfParser();
  private state = initialTelemetry();
  private listeners = new Set<Listener>();
  private errorListeners = new Set<(message: string) => void>();
  private reader?: ReadableStreamDefaultReader<Uint8Array>;
  private port?: { open: (options: object) => Promise<void>; readable?: ReadableStream<Uint8Array>; writable?: WritableStream<Uint8Array>; close: () => Promise<void> };
  private stopDesktopData?: () => void;
  private stopDesktopError?: () => void;
  private socket?: WebSocket;
  private mavlinkDecoder?: (bytes: Uint8Array) => Array<Partial<Telemetry>>;
  private mavlinkChunks: { total: number; parts: Array<Uint8Array | undefined> } | undefined;
  private rawMavlinkSerial = false;
  private rawInavConsole = false;
  private consoleListeners = new Set<(text: string) => void>();
  private consoleDecoder = new TextDecoder();
  private heartbeatTimer?: number;
  private pingTimer?: number;
  private pingSequence = 0;

  subscribe(fn: Listener) { this.listeners.add(fn); fn(this.state); return () => this.listeners.delete(fn); }
  subscribeConsole(fn: (text: string) => void) { this.consoleListeners.add(fn); return () => this.consoleListeners.delete(fn); }
  onError(fn: (message: string) => void) { this.errorListeners.add(fn); return () => this.errorListeners.delete(fn); }
  private publish(patch?: Partial<Telemetry>) {
    this.state = { ...this.state, ...patch, fields: patch?.fields ? { ...this.state.fields, ...patch.fields } : this.state.fields, parameters: patch?.parameters ? { ...this.state.parameters, ...patch.parameters } : this.state.parameters, packets: this.state.packets + (patch ? 1 : 0), crcErrors: this.parser.crcErrors, lastFrameAt: Date.now() };
    for (const fn of this.listeners) fn(this.state);
  }
  private consume(bytes: Uint8Array) {
    if (this.rawInavConsole) { const text = this.consoleDecoder.decode(bytes, { stream: true }); if (text) for (const fn of this.consoleListeners) fn(text); return; }
    if (this.rawMavlinkSerial) { this.consumeMavlink(bytes); return; }
    for (const frame of this.parser.push(bytes)) {
      if (frame.type === 0xaa) { this.consumeMavlinkChunk(frame.payload); continue; }
      const value = decodeFrame(frame.type, frame.payload); if (value) this.publish(value);
    }
  }
  private consumeMavlink(bytes: Uint8Array) { if (this.mavlinkDecoder) for (const value of this.mavlinkDecoder(bytes)) this.publish(value); }
  async enableCrsfMavlink() { this.mavlinkDecoder = (await import('./mavlink')).decodeMavlink; this.mavlinkChunks = undefined; }
  async enableMavlinkSerial() { this.mavlinkDecoder = (await import('./mavlink')).decodeMavlink; this.rawMavlinkSerial = true; }
  enableInavConsole() { this.rawMavlinkSerial = false; this.rawInavConsole = true; this.consoleDecoder = new TextDecoder(); }
  async sendSerialText(text: string) {
    const bytes = new TextEncoder().encode(text);
    if (window.skytraceDesktop) return window.skytraceDesktop.writeSerial(btoa(String.fromCharCode(...bytes)));
    if (this.port?.writable) { const writer = this.port.writable.getWriter(); try { await writer.write(bytes); } finally { writer.releaseLock(); } return true; }
    throw new Error('INAV seri bağlantısı açık değil.');
  }
  private consumeMavlinkChunk(payload: Uint8Array) {
    if (!this.mavlinkDecoder || payload.length < 2) return;
    const total = (payload[0] >> 4) & 0x0f; const current = payload[0] & 0x0f; const size = Math.min(payload[1], payload.length - 2);
    if (current === 0 || !this.mavlinkChunks || this.mavlinkChunks.total !== total) this.mavlinkChunks = { total, parts: Array(total + 1) };
    this.mavlinkChunks.parts[current] = payload.slice(2, 2 + size);
    if (this.mavlinkChunks.parts.every((part) => part !== undefined)) {
      const length = this.mavlinkChunks.parts.reduce((sum, part) => sum + (part?.length ?? 0), 0); const complete = new Uint8Array(length); let offset = 0;
      for (const part of this.mavlinkChunks.parts) { if (!part) return; complete.set(part, offset); offset += part.length; }
      this.mavlinkChunks = undefined; this.consumeMavlink(complete);
    }
  }

  async connectMavlink() {
    await this.enableCrsfMavlink(); this.rawMavlinkSerial = false;
    if (window.skytraceDesktop) {
      const api = window.skytraceDesktop;
      this.stopDesktopData = api.onMavlinkData((encoded) => this.consumeMavlink(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))));
      this.stopDesktopError = api.onError((message) => this.reportError(message));
      await api.openMavlinkUdp({ port: 14550 });
      return;
    }
    const socket = new WebSocket('ws://127.0.0.1:8787'); this.socket = socket; socket.binaryType = 'arraybuffer';
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('MAVLink köprüsü bulunamadı. Web sürümünde önce `npm run bridge` komutunu çalıştırın.')), 4000);
      socket.onopen = () => { window.clearTimeout(timeout); resolve(); };
      socket.onerror = () => { window.clearTimeout(timeout); reject(new Error('Yerel MAVLink köprüsüne bağlanılamadı. `npm run bridge` çalışıyor mu?')); };
    });
    socket.onmessage = (event) => { if (event.data instanceof ArrayBuffer) this.consumeMavlink(new Uint8Array(event.data)); };
  }

  async connectWeb(baudRate: number) {
    const serial = (navigator as Navigator & { serial?: { requestPort: () => Promise<{ open: (options: object) => Promise<void>; readable?: ReadableStream<Uint8Array>; writable?: WritableStream<Uint8Array>; close: () => Promise<void> }> } }).serial;
    if (!serial) throw new Error('Web Serial kullanılamıyor. Chrome veya Edge ile localhost/HTTPS üzerinden açın.');
    this.port = await serial.requestPort(); await this.port.open({ baudRate, bufferSize: 4096 });
    if (!this.port.readable) throw new Error('USB seri bağlantısı veri akışı açmadı.');
    this.reader = this.port.readable.getReader();
    void this.readLoop();
  }

  private async readLoop() {
    try { while (this.reader) { const { value, done } = await this.reader.read(); if (done) break; if (value) this.consume(value); } }
    catch (error) { this.reportError(error instanceof Error ? error.message : String(error)); }
  }

  async connectDesktop(devicePath: string, baudRate: number) {
    const api = window.skytraceDesktop; if (!api) throw new Error('Masaüstü seri port bağlantısı bulunamadı.');
    this.stopDesktopData = api.onData((encoded) => this.consume(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))));
    this.stopDesktopError = api.onError((message) => this.reportError(message));
    await api.openPort({ devicePath, baudRate });
  }

  async sendMavlinkMessage(name: string, payload: Record<string, unknown>) {
    const { encodeMavlink } = await import('./mavlink'); const bytes = encodeMavlink(name, payload);
    const buffer = new ArrayBuffer(bytes.byteLength); const copy = new Uint8Array(buffer); copy.set(bytes);
    if (this.rawMavlinkSerial) {
      if (window.skytraceDesktop) return window.skytraceDesktop.writeSerial(btoa(String.fromCharCode(...bytes)));
      if (this.port?.writable) { const writer = this.port.writable.getWriter(); try { await writer.write(copy); } finally { writer.releaseLock(); } return true; }
      throw new Error('MAVLink seri bağlantısı yazmaya hazır değil.');
    }
    if (window.skytraceDesktop) return window.skytraceDesktop.sendMavlink(btoa(String.fromCharCode(...bytes)));
    if (this.socket?.readyState === WebSocket.OPEN) { this.socket.send(buffer); return true; }
    throw new Error('MAVLink bağlantısı açık değil.');
  }

  startMavlinkProbes() {
    window.clearInterval(this.pingTimer); this.pingTimer = window.setInterval(() => {
      void this.sendMavlinkMessage('PING', { time_usec: Date.now() * 1000, seq: this.pingSequence++ & 0xffff, target_system: this.state.targetSystem ?? 0, target_component: this.state.targetComponent ?? 0 }).catch((error) => this.reportError(error instanceof Error ? error.message : String(error)));
    }, 2000);
  }
  startGcsHeartbeat() {
    window.clearInterval(this.heartbeatTimer);
    const send = () => { void this.sendMavlinkMessage('HEARTBEAT', { type: 6, autopilot: 8, base_mode: 0, custom_mode: 0, system_status: 4, mavlink_version: 3 }).catch((error) => this.reportError(error instanceof Error ? error.message : String(error))); };
    send(); this.heartbeatTimer = window.setInterval(send, 1000);
  }

  async disconnect() {
    window.clearInterval(this.heartbeatTimer); window.clearInterval(this.pingTimer); this.heartbeatTimer = undefined; this.pingTimer = undefined;
    this.rawMavlinkSerial = false;
    this.rawInavConsole = false;
    this.socket?.close(); this.socket = undefined;
    this.stopDesktopData?.(); this.stopDesktopError?.(); this.stopDesktopData = undefined; this.stopDesktopError = undefined;
    if (this.reader) { const current = this.reader; this.reader = undefined; try { await current.cancel(); } catch { /* stream already closed */ } current.releaseLock(); }
    if (this.port) { const port = this.port; this.port = undefined; try { await port.close(); } catch { /* port already closed */ } }
    if (window.skytraceDesktop) { await window.skytraceDesktop.closePort(); await window.skytraceDesktop.closeMavlinkUdp?.(); }
  }
  reportError(message: string) { for (const fn of this.errorListeners) fn(message); }
}
