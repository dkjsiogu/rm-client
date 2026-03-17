const DEFAULT_MAX_PROBE_BYTES = 512 * 1024;
const MOOF_TYPE = Buffer.from('moof');

function findBoxTypeOffset(buffer, boxType) {
  return buffer.indexOf(boxType);
}

export function createMp4InitSegmentCache(options = {}) {
  const maxProbeBytes =
    Number.parseInt(String(options.maxProbeBytes ?? DEFAULT_MAX_PROBE_BYTES), 10) ||
    DEFAULT_MAX_PROBE_BYTES;

  let initSegment = null;
  let probeBuffer = Buffer.alloc(0);

  return {
    observe(chunk) {
      if (initSegment) return initSegment;

      const payload = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      probeBuffer = Buffer.concat([probeBuffer, payload]);

      if (probeBuffer.length > maxProbeBytes) {
        probeBuffer = probeBuffer.subarray(probeBuffer.length - maxProbeBytes);
      }

      const moofTypeOffset = findBoxTypeOffset(probeBuffer, MOOF_TYPE);
      if (moofTypeOffset < 4) {
        return null;
      }

      const moofBoxStart = moofTypeOffset - 4;
      initSegment = Buffer.from(probeBuffer.subarray(0, moofBoxStart));
      probeBuffer = Buffer.alloc(0);
      return initSegment;
    },

    getInitSegment() {
      return initSegment;
    },

    reset() {
      initSegment = null;
      probeBuffer = Buffer.alloc(0);
    },
  };
}
