import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { FROZEN, assertFrozen, freshRoot, runProbe, loadTools } from '../probe-vue3-star-resolution.mjs';

const workspace = resolve(import.meta.dirname, '../..'), originalResolver = Module._resolveFilename;
const originalGlobals = Object.getOwnPropertyNames(globalThis);
let output, measured;
after(async () => {
  assert.equal(Module._resolveFilename, originalResolver);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), originalGlobals);
  assertFrozen();
  if (!measured) return;
  const t = await loadTools(), result = { image: t.base.memory(),
    result: t.base.pin(join(output, 'result.private.json')), hostGlobalsAndResolverUnchanged: true };
  fs.writeFileSync(join(output, 'light-final.private.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ final: t.base.pin(join(output, 'light-final.private.json')), image: result.image }));
});
test('import is inert and all four archived module controls retain exact bytes', () => {
  assertFrozen(); assert.equal(Object.keys(FROZEN).length, 4);
  assert.throws(() => freshRoot(workspace));
  assert.throws(() => freshRoot(join(workspace, '.artifacts/l02-module-preservation-wrong-owner')));
});
test('real pinned linked/raw/corrected tiny fixtures retain raw failures and prove every corrected module', async () => {
  output = freshRoot(join(workspace, '.artifacts/l02-star-resolution-20261203-light-' + randomUUID()));
  measured = await runProbe(output);
  console.log(JSON.stringify({ output, status: measured.status, cases: measured.cases, image: measured.image }));
  assert.equal(measured.cases.length, 10);
  assert.ok(measured.cases.every(row => row.correctedMatches));
  assert.equal(measured.cases.find(row => row.name === 'ambiguous-stars').rawMatches, false);
  assert.equal(measured.cases.find(row => row.name === 'ambiguous-copied-bindings').rawMatches, false);
  assert.equal(measured.full194NativeRuntimeAccepted, false);
});
test('ambiguities are omitted, equal copied values stay distinct and same-origin diamonds forward once', () => {
  assert.ok(measured);
  const cases = new Map(measured.cases.map(row => [row.name, row]));
  assert.deepEqual(cases.get('ambiguous-stars').corrected.names, ['onlyX', 'onlyY']);
  assert.deepEqual(cases.get('ambiguous-copied-bindings').corrected.names, []);
  assert.deepEqual(cases.get('diamond-same-binding').corrected.result, { before: 3, after: 4 });
  const plan = JSON.parse(fs.readFileSync(join(output, 'diamond-same-binding/rewrite-plan.private.json')));
  const entry = plan.edits.filter(row => row.file === plan.entry);
  assert.equal(entry.flatMap(row => row.selected).filter(row => row.name === 'value').length, 1);
  assert.ok(entry.every(row => row.sideEffectImportRetained));
});
test('explicit override and import-only ambiguous stars preserve lexical side effects', () => {
  assert.ok(measured);
  const cases = new Map(measured.cases.map(row => [row.name, row]));
  assert.deepEqual(cases.get('explicit-override-lexical-order').corrected.trace,
    ['before', 'left', 'between', 'right', 'after']);
  assert.equal(cases.get('explicit-override-lexical-order').corrected.result.winner, 'R');
  assert.deepEqual(cases.get('all-ambiguous-side-effects').corrected, cases.get('all-ambiguous-side-effects').baseline);
  assert.deepEqual(cases.get('all-ambiguous-side-effects').corrected.trace, ['A', 'B']);
});
test('star cycles and empty cyclic graphs retain live updates, ordering and exact all-module origins', () => {
  assert.ok(measured);
  const cases = new Map(measured.cases.map(row => [row.name, row]));
  assert.deepEqual(cases.get('star-cycle-live').corrected.result, { before: 1, after: 2, peer: 12 });
  assert.deepEqual(cases.get('star-cycle-no-origin').corrected.names, []);
  for (const name of ['star-cycle-live', 'star-cycle-no-origin']) {
    const result = JSON.parse(fs.readFileSync(join(output, name, 'result.private.json')));
    assert.equal(result.corrected.moduleProofs.length, result.originalGraph.length);
    assert.ok(result.corrected.moduleProofs.every(row => row.matches));
  }
});
test('default is excluded only by exported name; named default/namespace aliases and dynamic identities survive', () => {
  assert.ok(measured);
  const cases = new Map(measured.cases.map(row => [row.name, row]));
  assert.deepEqual(cases.get('default-exclusion-and-aliases').corrected.result,
    { noDefault: true, same: true, value: 'default', named: 'named' });
  assert.deepEqual(cases.get('static-dynamic-extension-identity').corrected.result,
    { same: true, distinct: true, again: true });
  const result = JSON.parse(fs.readFileSync(join(output, 'static-dynamic-extension-identity/result.private.json')));
  const same = result.corrected.chunks.filter(row => /same\.[tj]s$/.test(row.input.file));
  assert.equal(same.length, 2); assert.notEqual(same[0].output.file, same[1].output.file);
});
test('Unicode and generated ESM forwarding map exactly while unmapped System setter remains a failed proof', () => {
  assert.ok(measured); assert.equal(measured.maps.length, 4);
  for (const proof of measured.maps.slice(0, 3)) {
    assert.equal(proof.originalSourceMatches, true); assert.equal(proof.originalLineMatches, true);
    assert.equal(proof.originalContentsHashMatches, true);
  }
  assert.deepEqual(measured.maps.map(row => row.expectedLine), [6, 6, 2, 2]);
  assert.equal(measured.maps[3].status, 'EMITTED_FORWARDING_MAP_REFUSED');
  assert.equal(measured.maps[3].requiredProofPassed, false);
  assert.equal(measured.allRequiredMapProofsPassed, false);
});
test('provider stars, no-origin explicit cycles and unsupported defaults/aliases refuse before conversion', () => {
  assert.ok(measured); assert.equal(measured.negativeControls.length, 12);
  assert.ok(measured.negativeControls.every(row => row.beforeConversion));
  assert.equal(measured.negativeControls.find(row => row.name === 'provider-star').actual.code, 'UNKNOWN_PROVIDER_STAR');
  assert.equal(measured.negativeControls.find(row => row.name === 'unresolved-explicit-cycle').actual.code,
    'UNRESOLVED_EXPLICIT_EXPORT');
  assert.equal(measured.negativeControls.find(row => row.name === 'self-star-empty').actual.code,
    'SELF_STAR_FROZEN_CONVERTER_UNSUPPORTED');
});
