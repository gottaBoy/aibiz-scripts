import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import Module from 'node:module';
import { basename, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { FROZEN, LIMITS, PrototypeLoader, assertFrozen, freshRoot, tools, esmProvenance,
  fixtureDefinitions, planOutputs, validateOutputs, inspectSystem, pin, runPrototype,
  describeGraph, convert, memory } from '../probe-vue3-module-preservation.mjs';

const workspace = resolve(import.meta.dirname, '../..');
let measured, output;
const originalResolve = Module._resolveFilename, originalHostNames = Object.getOwnPropertyNames(globalThis);
after(() => {
  assert.equal(Module._resolveFilename, originalResolve);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), originalHostNames);
  if (!measured) return;
  const result = { command: 'node --max-old-space-size=192 --test scripts/tests/probe-vue3-module-preservation.test.mjs scripts/tests/plm-manual-reference.test.mjs',
    scope: 'post-test-image-and-retained-tiny-receipts-not-kernel-cgroup-monitor',
    memory: memory(), actualResult: pin(join(output, 'result.private.json')),
    rawStarControl: pin(join(output, 'raw-star-control.private.json')),
    providerContract: pin(join(output, 'exact-provider-contract/result.private.json')),
    hostGlobalNamesAndModuleResolverRestored: true };
  fs.writeFileSync(join(output, 'light-checks.private.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ finalLightEvidence: pin(join(output, 'light-checks.private.json')), memory: result.memory }));
});
test('import is inert; all four prior linked deliverables retain exact archived bytes', () => {
  assertFrozen();
  assert.equal(Object.keys(FROZEN).length, 4);
  assert.equal(LIMITS.rssKiB, 448 * 1024);
  assert.equal(fixtureDefinitions().length, 9);
});
test('fresh tiny output refuses escapes, old paths and foreign task prefixes', () => {
  assert.throws(() => freshRoot(workspace), /Assertion/);
  assert.throws(() => freshRoot(join(workspace, '.artifacts/l02-unrelated-test')), /Assertion/);
  const root = freshRoot(join(workspace, '.artifacts/l02-module-preservation-contract-' + randomUUID()));
  assert.throws(() => freshRoot(root), /OUTPUT_NOT_FRESH/);
  fs.rmdirSync(root);
});
test('exact planned identity retains original extensions and refuses duplicate source/output/missing rows', () => {
  const graph = { root: '/owned', nodes: [{ file: '/owned/a.ts' }, { file: '/owned/a.js' }] };
  const plan = planOutputs(graph, '/output');
  assert.notEqual(plan.get('/owned/a.ts'), plan.get('/owned/a.js'));
  assert.ok(plan.get('/owned/a.ts').endsWith('a.ts.system.js'));
  assert.throws(() => planOutputs({ ...graph, nodes: [...graph.nodes, graph.nodes[0]] }, '/output'),
    /DUPLICATE/);
  assert.throws(() => validateOutputs(new Map([['a', '/missing']]), []), /MISSING_PLANNED_OUTPUT/);
  assert.throws(() => validateOutputs(new Map([['a', '/same'], ['b', '/same']]), []), /DUPLICATE/);
});
test('actual ESM binding resolution distinguishes same-origin diamonds, different origins and explicit overrides', async () => {
  const t = await tools();
  const node = (file, code, targets = {}) => ({ file, code, edges: Object.entries(targets).map(([source, target]) =>
    ({ source, target, kind: 'static' })) });
  const graph = { entry: '/entry.js', nodes: [
    node('/entry.js', `export * from './left';export * from './right';`, { './left': '/left', './right': '/right' }),
    node('/left', `export {x} from './shared';`, { './shared': '/shared' }),
    node('/right', `export * from './shared';`, { './shared': '/shared' }),
    node('/shared', `export let x=1;`),
  ] };
  assert.deepEqual(esmProvenance(t, graph).exports(), {
    bindings: [{ name: 'x', origin: { module: '/shared', binding: 'x' } }], ambiguous: [],
  });
  graph.nodes[2] = node('/right', `export const x=2;`);
  assert.deepEqual(esmProvenance(t, graph).exports(), { bindings: [], ambiguous: ['x'] });
  graph.nodes[0].code += `export {x} from './left';`;
  assert.deepEqual(esmProvenance(t, graph).exports().bindings,
    [{ name: 'x', origin: { module: '/shared', binding: 'x' } }]);
  graph.nodes[0].code = `export * from './left';export * from './right';`;
  graph.nodes[1].code = `import {x as original} from './shared';export const x=original;`;
  graph.nodes[2] = node('/right', `import {x as original} from './shared';export const x=original;`,
    { './shared': '/shared' });
  assert.deepEqual(esmProvenance(t, graph).exports(), { bindings: [], ambiguous: ['x'] });
});
test('tiny pinned baseline and per-module real conversions retain every mismatch and independent proof', async () => {
  output = freshRoot(join(workspace, '.artifacts/l02-module-preservation-20261203-light-' + randomUUID()));
  measured = await runPrototype(output);
  console.log(JSON.stringify({ output, receipt: pin(join(output, 'result.private.json')),
    status: measured.status, results: measured.results, memory: measured.memory }));
  assert.equal(measured.results.length, 11);
  assert.equal(measured.noNativeNamespaceServerBrowser, true);
  assert.equal(measured.targetLoweringProven, false);
  assert.equal(measured.fullGraphAccepted, false);
  for (const result of measured.results) {
    assert.ok(['MATCH', 'MISMATCH', 'ERROR_MATCH_PROVENANCE_UNEXECUTED'].includes(result.status));
    const receipt = JSON.parse(fs.readFileSync(join(output, result.name, 'result.private.json')));
    assert.equal(receipt.convertedCodeInspections.length, receipt.alternative.chunks.length);
    assert.ok(receipt.alternative.chunks.every(row => row.resolutions.every(edge =>
      ['provider', 'owned-module'].includes(edge.classification))));
  }
  const mismatch = measured.results.find(row => row.name === 'ambiguous-stars');
  assert.equal(mismatch.status, 'MISMATCH');
  assert.deepEqual(mismatch.baseline.names, ['onlyX', 'onlyY']);
  assert.deepEqual(mismatch.alternative.names, ['collision', 'onlyX', 'onlyY']);
  assert.equal(mismatch.alternative.result.collision, 'Y');
  assert.equal(mismatch.provenanceMatches, false);
  const copies = measured.results.find(row => row.name === 'ambiguous-copied-bindings');
  assert.equal(copies.status, 'MISMATCH');
  assert.deepEqual(copies.baseline.names, []);
  assert.deepEqual(copies.alternative.names, ['copy']);
  assert.equal(copies.provenanceMatches, false);
  for (const row of measured.results.filter(row => !['ambiguous-stars', 'ambiguous-copied-bindings',
    'dayjs-missing-default'].includes(row.name)))
    assert.equal(row.status, 'MATCH', row.name);
  assert.equal(measured.results.find(row => row.name === 'dayjs-missing-default').status,
    'ERROR_MATCH_PROVENANCE_UNEXECUTED');
});
test('actual converted declarations/setters/export calls are inspected and output tampering fails before execution', async () => {
  assert.ok(measured);
  const t = await tools(), row = JSON.parse(fs.readFileSync(join(output, 'shared-static-dynamic/result.private.json')));
  const files = row.alternative.chunks.map(item => item.output.file);
  const inspection = inspectSystem(t, row.alternative.entry);
  assert.ok(inspection.raw.exportSites.some(site => site.names.includes('run')));
  const plan = new Map(row.alternative.chunks.map(chunk => [chunk.input.file, chunk.output.file]));
  assert.throws(() => validateOutputs(plan, [...row.alternative.chunks, row.alternative.chunks[0]]),
    /DUPLICATE_ACTUAL_OUTPUT/);
  const loader = new PrototypeLoader(t, files.filter(file => basename(file) !== 'shared.js.system.js'));
  await assert.rejects(() => loader.load(row.alternative.entry), /MISSING_ACTUAL_MODULE/);
  assert.equal(Module._resolveFilename, originalResolve);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), originalHostNames);
});
test('map chains bind exact Unicode original realpath, line and contents and eager CSS keeps dynamic root', async () => {
  assert.ok(measured);
  for (const map of measured.maps) {
    assert.equal(map.originalSourceMatches, true); assert.equal(map.originalLineMatches, true);
    assert.equal(map.originalContentsHashMatches, true);
  }
  assert.equal(measured.styleManifest.cssMatches, true);
  assert.equal(measured.styleManifest.reverseDiffers, true);
  assert.equal(measured.styleManifest.roots.filter(row => row.dynamic).length, 1);
  assert.equal(measured.styleManifest.legacyTimingEquivalent, false);
  const t = await tools(), proof = measured.maps[0], original = proof.expectedOrigin;
  const foreign = join(output, 'wrong-root', basename(original));
  fs.mkdirSync(join(output, 'wrong-root')); fs.writeFileSync(foreign, fs.readFileSync(original));
  const wrongRoot = t.parity.canonicalMapOrigin({ source: foreign, line: 3 },
    fs.readFileSync(original, 'utf8'), original, 3, proof.code.file);
  assert.equal(wrongRoot.originalSourceMatches, false);
  const wrongContents = t.parity.canonicalMapOrigin({ source: original, line: 3 },
    'different', original, 3, proof.code.file);
  assert.equal(wrongContents.originalContentsHashMatches, false);
});
test('real conversion separates exact38 providers from normally resolved unlisted subpaths', async () => {
  const t = await tools(), root = join(output, 'exact-provider-contract'), source = join(root, 'source');
  const definitions = {
    'entry.js': `import 'vue';export {value} from 'vue/subpath';export const lazy=()=>import('vue');`,
    'node_modules/vue/package.json': JSON.stringify({ name: 'vue', type: 'module',
      exports: { '.': './must-not-load.js', './subpath': './subpath.js' } }),
    'node_modules/vue/subpath.js': `export const value='owned-subpath';`,
    'node_modules/vue/must-not-load.js': `throw Error('exact provider must stay external');`,
  };
  const allowed = new Set();
  for (const [part, code] of Object.entries(definitions)) {
    const file = join(source, part); fs.mkdirSync(resolve(file, '..'), { recursive: true });
    fs.writeFileSync(file, code, { flag: 'wx' }); allowed.add(file);
  }
  const graph = await describeGraph(t, join(source, 'entry.js'), source, allowed);
  assert.equal(graph.nodes.length, 2);
  assert.ok(graph.nodes.every(row => !row.file.endsWith('must-not-load.js')));
  const result = await convert(t, graph, join(root, 'alternative'));
  const inspection = inspectSystem(t, result.entry);
  assert.ok(inspection.raw.dependencies.includes('vue'));
  assert.ok(inspection.raw.dynamicImports.includes('vue'));
  assert.ok(result.edgeProof.some(row => row.static.includes('vue')));
  assert.ok(result.chunks.flatMap(row => row.resolutions).some(row =>
    row.source === 'vue/subpath' && row.classification === 'owned-module'));
  fs.writeFileSync(join(root, 'result.private.json'), JSON.stringify({ graph: graph.nodes.map(({ code, ...node }) => node),
    chunks: result.chunks, inspection: inspection.raw, edgeProof: result.edgeProof }, null, 2) + '\n', { flag: 'wx' });
});
test('unmodified frozen fixture loader independently reproduces raw ambiguous-star mismatch', async () => {
  const t = await tools(), result = JSON.parse(fs.readFileSync(join(output, 'ambiguous-stars/result.private.json')));
  const observed = [];
  for (const descriptor of [result.baseline, result.alternative]) {
    const loader = new t.parity.FixtureSystemLoader(new Set(descriptor.chunks.map(row => row.output.file)));
    const namespace = await loader.load(descriptor.entry);
    observed.push({ names: Object.keys(namespace).sort(), collision: namespace.collision ?? null });
  }
  assert.deepEqual(observed, [
    { names: ['onlyX', 'onlyY'], collision: null },
    { names: ['collision', 'onlyX', 'onlyY'], collision: 'Y' },
  ]);
  fs.writeFileSync(join(output, 'raw-star-control.private.json'), JSON.stringify(observed, null, 2) + '\n', { flag: 'wx' });
});
