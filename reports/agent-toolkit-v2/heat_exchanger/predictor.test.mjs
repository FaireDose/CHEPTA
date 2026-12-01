import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// Use a data URL so the tests also run in folders with CommonJS package defaults.
const source = await readFile(new URL('./duty-predictor.js', import.meta.url), 'utf8');
const { predictDuty } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('constant heat capacities: both limiting-end possibilities', () => {
  for (const [Ch,Cc] of [[2,5],[5,2]]) {
    const hot={T_K:400,H_kW:400*Ch}, cold={T_K:300,H_kW:300*Cc};
    const q=predictDuty(hot,cold,10,(side,T) => T*(side==='hot'?Ch:Cc));
    assert.ok(Math.abs(q-Math.min(Ch,Cc)*90)<1e-8);
  }
});

test('piecewise heat capacities: minimum at an internal breakpoint', () => {
  const heat = (side,T) => side==='hot'? 3*T : (T<330 ? T : 330+(T-330)*6);
  const hot={T_K:400,H_kW:heat('hot',400)},cold={T_K:300,H_kW:heat('cold',300)};
  // At cold 330 K, hot 340 K, maximum allowed heat = 3*(400-340)+(330-300).
  assert.ok(Math.abs(predictDuty(hot,cold,10,heat)-210)<0.01);
});

test('no temperature headroom gives no candidate', () => {
  assert.equal(predictDuty({T_K:320},{T_K:315},6,()=>{throw Error('unused')}),null);
});
