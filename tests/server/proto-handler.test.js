import test from 'node:test';
import assert from 'node:assert/strict';
import { loadProto, encode, decode } from '../../server/proto-handler.js';

test('encode accepts snake_case uplink payloads', async () => {
  await loadProto();

  const encoded = encode('SentryCtrlCommand', { command_id: 8 });
  const decoded = decode('SentryCtrlCommand', encoded);

  assert.equal(decoded.command_id, 8);
});

test('decode returns snake_case downlink payloads', async () => {
  await loadProto();

  const encoded = encode('GameStatus', {
    current_round: 2,
    total_rounds: 5,
    red_score: 88,
    blue_score: 77,
    current_stage: 4,
    stage_countdown_sec: 321,
    stage_elapsed_sec: 99,
    is_paused: false,
  });
  const decoded = decode('GameStatus', encoded);

  assert.deepEqual(decoded, {
    current_round: 2,
    total_rounds: 5,
    red_score: 88,
    blue_score: 77,
    current_stage: 4,
    stage_countdown_sec: 321,
    stage_elapsed_sec: 99,
    is_paused: false,
  });
});
