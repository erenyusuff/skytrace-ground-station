# Skytrace Ground Station

ELRS/CRSF and MAVLink ground station for the browser and desktop. Telemetry is decoded locally. MAVLink control messages, parameter writes, and mission transfers are available only after an explicit vehicle connection and each state-changing action requires confirmation.

## Features

- CRSF over USB serial in Chrome/Edge and Electron.
- ELRS TX Backpack Wi-Fi MAVLink over UDP port 14550 in Electron, with a local UDP-to-WebSocket bridge for the web app.
- Raw ELRS MAVLink over a USB serial connection at 460800 baud.
- ELRS MAVLink over the CRSF `0xAA` chunk envelope on a serial CRSF link, including MAVLink packet reassembly.
- MAVLink v1/v2 parsing using generated ArduPilotMega dialect definitions, with decoded message fields available in the telemetry picker.
- Vehicle profiles for ArduPilot and INAV, arbitrary numeric `MAV_CMD` through `COMMAND_LONG` or `COMMAND_INT`, confirmed command sending, ACK display, ArduPilot parameter list/read/write, and basic integer-waypoint mission upload/download/clear.
- INAV 10+ MAVLink2 `TUNNEL` MSP console for supported links, plus a direct USB serial INAV CLI workspace for `get`, `set`, `diff all`, configuration dumps, and `save`. The CLI workspace enters INAV CLI with `#`, uses the FC's configured MSP baud rate (115200 by default), and confirms settings-changing commands. CLI settings vary by firmware/target; `save` stores changes and can reboot the FC.
- Developer mode with sensor/message field inspection, serial/system identifiers, CRC counts, round-trip latency in seconds, and a generic outgoing ArduPilotMega MAVLink message editor.
- CRSF GPS, extended GPS, battery, link, attitude, flight mode, variometer, barometric altitude, airspeed, RPM, temperature, voltage groups, VTX, barometer, magnetometer, and home-position decoding. Unknown CRSF packets remain visible as raw hex fields.
- Selectable dashboard cards, live map and trail, attitude and link panels, CSV export, and demo mode.
- Local lifetime flight duration and energy history. MAVLink armed state starts/stops flight timing automatically; CRSF sessions can be started and ended manually. Energy is integrated from voltage × current samples; when current samples are unavailable, consumed mAh is used as an estimate.
- Restrained light industrial interface with mobile layout.

## Run in WebStorm

```sh
npm install
npm run dev
```

Open the printed address in Chrome or Edge. USB serial is available from localhost/HTTPS. MAVLink in the browser requires the local bridge in a second terminal:

```sh
npm run bridge
```

The bridge listens on UDP `0.0.0.0:14550` and forwards received packets to the local web app at `127.0.0.1:8787`. It accepts only local WebSocket connections. Configure the Backpack/GCS to send to the computer's current Wi-Fi address and UDP port `14550`.

## ELRS Backpack Wi-Fi

1. Join the transmitter's `ExpressLRS TX Backpack` Wi-Fi from the computer's normal network settings. The usual default password is `expresslrs`; hardware/firmware may differ.
2. On the radio, choose **Backpack → Telemetry → WiFi**. The MAVLink forwarding feature requires Backpack firmware 1.5.0 or newer.
3. Set its ground-station UDP destination to the computer's address and port `14550`, then use **ELRS Backpack · MAVLink** in Skytrace.

The computer joins the Backpack network at the operating-system level; Skytrace does not change Wi-Fi networks. Do not use the Backpack Wi-Fi option under Wi-Fi Connectivity when seeking telemetry forwarding: that option is for firmware update mode. If the transmitter is configured as a Wi-Fi station on a home network, use the computer's address on that same network.

For the wired ELRS MAVLink option, connect the supported transmitter module to USB and select its serial device at `460800` baud. ELRS MAVLink uses MAVLink on this serial connection, while classic ELRS serial remains a separate CRSF telemetry option.

## Desktop application

```sh
npm run desktop:dev
npm run desktop:build
```

Electron listens for MAVLink UDP directly on port `14550`. Packaged artifacts are written to `release/`. Build for each target operating system on a matching host.

## Notes and limits

- CRSF exposes the telemetry frames the flight controller sends to the radio; it is not equivalent to a full MAVLink stream. The classic CRSF serial profile remains receive-only.
- MAVLink command support depends on the firmware. INAV implements a selected set of commands, has no MAVLink parameter API, and its mission support is partial; the MSP tunnel requires a MAVLink2-capable INAV target. Use direct USB CLI for broad INAV setting access. It exposes the firmware CLI rather than reproducing every native Configurator page or device-specific GUI; the generic message editor can send messages that the vehicle may ignore or reject.
- Mission tools currently cover waypoint-style mission items; they do not reproduce the full Mission Planner mission editor, fences, rally points, or every autopilot-specific workflow.
- Browser applications cannot bind UDP sockets directly, so the web MAVLink mode requires `npm run bridge`. The desktop app does not.
- Lifetime statistics are stored in this browser/app profile using local storage. Clearing app data resets them. Flight counts are based on MAVLink armed transitions or manual session start/stop for CRSF.
- Wh values are estimates from the telemetry actually received. Accuracy depends on the FC's current/voltage sensors and update rate.
- USB UART wiring, voltage levels, and flight-controller configuration vary. Verify the correct UART and 3.3V signal levels for your equipment.
- The map uses OpenStreetMap tiles and needs internet access.

## Development

```sh
npm run build
```

## References

- [ExpressLRS MAVLink mode](https://www.expresslrs.org/software/mavlink/)
- [ExpressLRS receiver serial setup](https://www.expresslrs.org/quick-start/receivers/configuring-fc/)
- [CRSF protocol specification](https://github.com/tbs-fpv/tbs-crsf-spec/blob/main/crsf.md)
- [MAVLink serialization guide](https://mavlink.io/en/guide/serialization.html)
- [MAVLink parser package](https://github.com/aircast-one/aircast-mavlink)

## License

MIT. See [LICENSE](LICENSE).
