import test from 'node:test';
import assert from 'node:assert/strict';
import { createMp4InitSegmentCache } from '../../server/mp4-init-segment-cache.js';

function makeBox(type, payload = '') {
  const payloadBuffer = Buffer.from(payload);
  const box = Buffer.alloc(8 + payloadBuffer.length);
  box.writeUInt32BE(box.length, 0);
  box.write(type, 4, 4, 'ascii');
  payloadBuffer.copy(box, 8);
  return box;
}

test('captures init segment before the first moof box even when moof crosses chunks', () => {
  const cache = createMp4InitSegmentCache();
  const ftyp = makeBox('ftyp', 'init');
  const moov = makeBox('moov', 'meta');
  const moof = makeBox('moof', 'frag');
  const mdat = makeBox('mdat', 'video');

  const firstChunk = Buffer.concat([ftyp, moov, moof.subarray(0, 2)]);
  const secondChunk = Buffer.concat([moof.subarray(2), mdat]);

  assert.equal(cache.observe(firstChunk), null);
  const initSegment = cache.observe(secondChunk);

  assert.deepEqual(initSegment, Buffer.concat([ftyp, moov]));
  assert.deepEqual(cache.getInitSegment(), Buffer.concat([ftyp, moov]));
});

test('reset clears the cached init segment', () => {
  const cache = createMp4InitSegmentCache();
  const ftyp = makeBox('ftyp', 'init');
  const moov = makeBox('moov', 'meta');
  const moof = makeBox('moof', 'frag');

  cache.observe(Buffer.concat([ftyp, moov, moof]));
  assert.ok(cache.getInitSegment());

  cache.reset();

  assert.equal(cache.getInitSegment(), null);
});
