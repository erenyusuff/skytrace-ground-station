export function buildMspV1Request(command: number, payload: number[] = []): Uint8Array {
  if (!Number.isInteger(command) || command < 0 || command > 255) throw new Error('MSPv1 command must be between 0 and 255.');
  if (payload.length > 120) throw new Error('MSP request is too large for one INAV MAVLink tunnel packet.');
  const bytes = new Uint8Array(payload.length + 6); bytes.set([0x24, 0x4d, 0x3c, payload.length, command], 0); bytes.set(payload, 5);
  let checksum = payload.length ^ command; for (const byte of payload) checksum ^= byte; bytes[bytes.length - 1] = checksum;
  return bytes;
}

export function parseHexBytes(input: string): number[] {
  const cleaned = input.trim().replace(/^(0x|hex:)/i, '').replace(/[\s,:-]/g, '');
  if (!cleaned) return [];
  if (!/^(?:[\da-f]{2})+$/i.test(cleaned)) throw new Error('Enter payload as pairs of hex bytes, for example: 01 00 FF.');
  return cleaned.match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16));
}
