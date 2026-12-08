import { CrsfParser, decodeFrame, initialTelemetry, type Telemetry } from './crsf';

declare global {
  interface Window {
    skytraceDesktop?: {
      listPorts: () => Promise<Array<{ devicePath: string; manufacturer?: string; vendorId?: string; productId?: string }>>;
      openPort: (settings: { devicePath: string; baudRate: number }) => Promise<boolean>;
      closePort: () => Promise<boolean>;
      onData: (callback: (base64: string) => void) => () => void;
      onError: (callback: (message: string) => void) => () => void;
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
  private port?: { open: (options: object) => Promise<void>; readable?: ReadableStream<Uint8Array>; close: () => Promise<void> };
  private stopDesktopData?: () => void;
  private stopDesktopError?: () => void;

  subscribe(fn: Listener) { this.listeners.add(fn); fn(this.state); return () => this.listeners.delete(fn); }
  onError(fn: (message: string) => void) { this.errorListeners.add(fn); return () => this.errorListeners.delete(fn); }
  private publish(patch?: Partial<Telemetry>) {
    this.state = { ...this.state, ...patch, packets: this.state.packets + (patch ? 1 : 0), crcErrors: this.parser.crcErrors, lastFrameAt: Date.now() };
    for (const fn of this.listeners) fn(this.state);
  }
  private consume(bytes: Uint8Array) { for (const frame of this.parser.push(bytes)) { const value = decodeFrame(frame.type, frame.payload); if (value) this.publish(value); } }

  async connectWeb(baudRate: number) {
    const serial = (navigator as Navigator & { serial?: { requestPort: () => Promise<{ open: (options: object) => Promise<void>; readable?: ReadableStream<Uint8Array>; close: () => Promise<void> }> } }).serial;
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

  async disconnect() {
    this.stopDesktopData?.(); this.stopDesktopError?.(); this.stopDesktopData = undefined; this.stopDesktopError = undefined;
    if (this.reader) { const current = this.reader; this.reader = undefined; try { await current.cancel(); } catch { /* stream already closed */ } current.releaseLock(); }
    if (this.port) { const port = this.port; this.port = undefined; try { await port.close(); } catch { /* port already closed */ } }
    if (window.skytraceDesktop) await window.skytraceDesktop.closePort();
  }
  reportError(message: string) { for (const fn of this.errorListeners) fn(message); }
}
