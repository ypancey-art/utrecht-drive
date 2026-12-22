import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadMapData } from './world';

test('the first 75 ramps never move (rare eggs and tracks depend on them); 130 are free', () => {
  const ramps = loadMapData().ramps!;
  assert.equal(createHash('sha1').update(JSON.stringify(ramps.slice(0, 75))).digest('hex'), '3563e075f72154f469f4e2b5b411558a76e48c82');
  assert.equal(ramps.filter((r) => !r.build).length, 130);
});
