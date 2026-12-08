# Skytrace Ground Station

Modern, cross-platform **read-only** telemetry dashboard for ELRS/CRSF. The same React UI runs in Chrome/Edge with Web Serial and as a macOS, Windows, or Linux desktop app using Electron + `serialport`.

> Status: usable early release. The interface, demo stream, CRSF decoder, web serial path, desktop serial path, and CSV export are implemented. A live flight-controller hookup has not been hardware-validated yet. Do not treat the UI as a flight-control or safety-critical system.

## What it does

- Reads incoming CRSF frames from a USB UART adapter; it never transmits flight commands.
- Decodes GPS, battery, link statistics, attitude, and flight-mode frames.
- Shows a live map, position trail, link health, battery, attitude, and stream counters.
- Simulates a flight path without hardware so you can explore the interface.
- Records received telemetry in memory and exports it as CSV.
- Runs as a web app or an Electron desktop app.

The ELRS receiver normally communicates with a flight controller using CRSF. A ground station needs a separate serial tap/bridge from the flight-controller/receiver UART to the computer; this app does not connect to a DJI Neo or decode DJI video. CRSF telemetry is not a complete MAVLink stream, so this project intentionally focuses on values available in CRSF rather than claiming Mission Planner feature parity.

## Requirements

- Node.js 20 or newer and npm.
- Web: current Chrome or Edge, served from localhost or HTTPS, plus a USB-to-UART adapter.
- Desktop: macOS, Windows, or Linux, plus a USB-to-UART adapter.
- Flight controller configured for ELRS/CRSF telemetry and a serial tap appropriate to your hardware.

## Run in WebStorm

1. Open this folder in WebStorm.
2. In the built-in terminal run `npm install`.
3. Run `npm run dev` and open the printed localhost URL in Chrome or Edge.
4. Use **Bağlan** to choose the serial adapter, or choose **Simülasyon modunda devam et**.

In browser mode the browser asks you to pick a serial device each time. Browsers keep the port permission in the browser profile; the app does not save device credentials.

## Run as desktop app

```sh
npm install
npm run desktop:dev
```

To package for the current OS:

```sh
npm run desktop:build
```

Packaged artifacts are written to `release/`. Build each operating system on its matching runner/host. Serial adapters and native drivers vary by platform.

## Connection notes

- The default rate is 420000 baud. Some equipment uses 400000 or another configured CRSF rate; select the value matching the UART source.
- Connect common ground and UART TX from the telemetry source to adapter RX. Avoid wiring the adapter's TX unless a future feature explicitly needs bidirectional configuration.
- Check your FC/receiver documentation for electrical levels, UART routing, inversion, and whether telemetry is enabled. Use a proper 3.3V-compatible adapter; never connect RS-232 voltage levels directly to a flight controller.
- The parser ignores unrecognized frames and validates CRC-8/DVB-S2 before decoding. CRC failures increment the error count.
- The map uses OpenStreetMap tiles and needs an internet connection. Telemetry itself is processed locally in the app.

## Data decoded

| CRSF frame | ID | Values |
| --- | --- | --- |
| GPS | `0x02` | Latitude, longitude, speed, heading, altitude, satellite count |
| Battery sensor | `0x08` | Voltage, current, consumed mAh, remaining percent |
| Link statistics | `0x14` | RSSI, link quality, SNR, reported TX power |
| Attitude | `0x1E` | Roll, pitch, yaw |
| Flight mode | `0x21` | Mode text |

## Project layout

```text
electron/       desktop main process and safe serial bridge
src/lib/        CRSF parser and cross-platform serial transport
src/ui/         React dashboard and map
```

## References

- [ExpressLRS receiver serial protocol setup](https://www.expresslrs.org/quick-start/receivers/configuring-fc/)
- [CRSF Working Group protocol repository](https://github.com/crsf-wg/crsf)
- [TBS CRSF protocol specification](https://github.com/tbs-fpv/tbs-crsf-spec/blob/main/crsf.md)

## License

MIT. See [LICENSE](LICENSE).
