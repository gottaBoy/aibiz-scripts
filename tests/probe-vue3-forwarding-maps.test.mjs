import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { FROZEN, assertFrozen, freshRoot, loadTools, runProbe } from '../probe-vue3-forwarding-maps.mjs';

const workspace = resolve(import.meta.dirname, '../..'), originalResolver = Module._resolveFilename;
const originalGlobals = Object.getOwnPropertyNames(globalThis);
assert.ok(process.execArgv.includes('--test-isolation=none'), 'ONE_PROCESS_TEST_ISOLATION_REQUIRED');
const childFile = `/proc/self/task/${process.pid}/children`, initialChildren = fs.readFileSync(childFile, 'utf8').trim();
assert.equal(initialChildren, '', 'NO_CHILD_PROCESSES_ALLOWED');
let root, measured;
let sharedTools;
const tools = () => sharedTools ??= loadTools();
after(async () => {
  assertFrozen(); assert.equal(Module._resolveFilename, originalResolver);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), originalGlobals);
  if (!measured) return;
  const t = await tools(), children = fs.readFileSync(childFile, 'utf8').trim();
  assert.equal(children, '', 'NO_CHILD_PROCESSES_ALLOWED');
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), tail = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
  const final = { image: t.base.memory(), result: t.base.pin(join(root, 'result.private.json')),
    process: { pid: process.pid, startTicks: tail[19], exe: fs.realpathSync('/proc/self/exe'),
      execArgv: process.execArgv, initialChildren, finalChildren: children },
    scopedResolverAndHostGlobalsRestored: true };
  fs.writeFileSync(join(root, 'light-final.private.json'), JSON.stringify(final, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ final: t.base.pin(join(root, 'light-final.private.json')), image: final.image }));
});
test('import is inert and all archived star controls remain byte-identical', () => {
  assertFrozen(); assert.equal(Object.keys(FROZEN).length, 4);
  assert.throws(() => freshRoot(workspace));
  assert.throws(() => freshRoot(join(workspace, '.artifacts/l02-star-resolution-wrong-owner')));
});
test('actual frozen baseline/raw/corrected/supplemented graphs preserve code, execution and every original binding', async () => {
  root = freshRoot(join(workspace, '.artifacts/l02-forwarding-maps-20261203-light-' + randomUUID()));
  measured = await runProbe(root);
  console.log(JSON.stringify({ root, status: measured.status, cases: measured.results.map(row => ({
    name: row.name, modules: row.moduleProofs, rawMatches: row.rawMatches, supplementedMatches: row.supplementedMatches })),
  image: measured.image }));
  assert.equal(measured.results.length, 11);
  assert.equal(measured.results.reduce((sum, row) => sum + row.moduleProofs, 0), 40);
  assert.equal(measured.results.find(row => row.name === 'ambiguous-stars').rawMatches, false);
  assert.equal(measured.results.find(row => row.name === 'ambiguous-copied-bindings').rawMatches, false);
  assert.ok(measured.results.every(row => row.supplementedMatches));
  assert.equal(measured.full194NativeRuntimeAccepted, false);
});
test('every old segment and every generated position outside declared AST token spans is preserved', () => {
  assert.ok(measured);
  const modules = measured.results.flatMap(row => row.mappingModules);
  assert.equal(modules.length, 40);
  assert.ok(modules.every(row => row.validation.allCompilerSegmentsCompared &&
    row.validation.allGeneratedOutsidePositionsCompared));
  assert.ok(modules.some(row => row.validation.supplementedPositions > 0));
  assert.ok(modules.some(row => row.validation.oldValidSegments > 0));
  assert.ok(modules.some(row => row.validation.supplementedPositions === 0));
});
test('same-line Unicode stars resolve multiple targets by exact AST UTF16 columns and preserve local Unicode chain', async () => {
  assert.ok(measured);
  const t = await tools(), result = measured.results.find(row => row.name === 'same-line-unicode-multiple-forwardings');
  const module = result.mappingModules.find(row => row.spans.length);
  const points = module.spans.map(span => span.originalPoint);
  assert.ok(points.every(point => point.line === 1));
  assert.equal(new Set(points.map(point => point.column)).size, 2);
  const input = fs.readFileSync(module.input.file, 'utf8');
  const ast = t.babel.parseSync(input, { sourceType: 'module', configFile: false, babelrc: false });
  const stars = ast.program.body.filter(node => node.type === 'ExportAllDeclaration');
  assert.deepEqual([...new Set(points.map(point => point.column))], stars.slice(0, 2).map(node => node.loc.start.column));
  assert.ok(stars[0].loc.start.column > [...input.slice(0, stars[0].start)].length);
  for (const span of module.spans) {
    const map = new t.SourceMapConsumer(JSON.parse(fs.readFileSync(module.map.file)));
    const origin = map.originalPositionFor({ line: span.line, column: span.column });
    assert.equal(origin.line, span.originalPoint.line); assert.equal(origin.column, span.originalPoint.column);
  }
});
test('valid native map preference, identical duplicate positions and conflicting valid-map refusal are explicit', () => {
  assert.ok(measured);
  const controls = new Map(measured.mappingControls.map(row => [row.name, row]));
  assert.equal(controls.get('prefer-valid-map').supplementedPositions, 0);
  assert.ok(controls.get('identical-duplicate-position').identicalDuplicatePositions >= 1);
  assert.equal(controls.get('conflicting-duplicate-position').code, 'CONFLICTING_DUPLICATE_POSITION');
  assert.equal(controls.get('conflicting-valid-map').code, 'CONFLICTING_VALID_MAPPING');
});
test('code/map/plan/source substitutions, missing/duplicate targets and wrong target refuse before publishing', () => {
  assert.ok(measured); assert.equal(measured.negativeControls.length, 10);
  assert.ok(measured.negativeControls.every(row => row.beforeOutput && row.destinationAbsent));
  assert.equal(measured.negativeControls.find(row => row.name === 'wrong-target-plan').code, 'WRONG_STAR_RELATION');
});
test('independent saved-map sweep checks every compiler segment and UTF16 position, including unmapped neighbors', async () => {
  assert.ok(measured);
  const t = await tools(), stats = { positions: 0, outside: 0, tokens: 0, segments: 0, neighbors: 0 };
  const controls = [];
  const signature = row => [row.source, row.line, row.column, row.name];
  for (const result of measured.results) {
    const saved = JSON.parse(fs.readFileSync(result.supplement.file));
    for (const module of saved.mappingModules) {
      const beforeBytes = fs.readFileSync(module.rawCode.file), afterBytes = fs.readFileSync(module.output.file);
      assert.ok(beforeBytes.equals(afterBytes));
      const oldMap = JSON.parse(fs.readFileSync(module.rawMap.file)), newMap = JSON.parse(fs.readFileSync(module.map.file));
      assert.deepEqual(newMap.names, oldMap.names);
      assert.deepEqual(newMap.sources.slice(0, oldMap.sources.length), oldMap.sources);
      assert.deepEqual(newMap.sourcesContent.slice(0, oldMap.sources.length), oldMap.sourcesContent);
      const before = new t.SourceMapConsumer(oldMap), after = new t.SourceMapConsumer(newMap);
      before.eachMapping(mapping => {
        const generated = { line: mapping.generatedLine, column: mapping.generatedColumn };
        const inside = module.spans.some(span => span.line === generated.line &&
          span.column <= generated.column && span.endColumn > generated.column);
        if (mapping.source || !inside) assert.deepEqual(signature(after.originalPositionFor(generated)),
          [mapping.source, mapping.originalLine, mapping.originalColumn, mapping.name]);
        stats.segments++;
      });
      afterBytes.toString().split('\n').forEach((line, index) => {
        for (let column = 0; column <= line.length; column++) {
          const generated = { line: index + 1, column }, actual = after.originalPositionFor(generated);
          const span = module.spans.find(span => span.line === generated.line &&
            span.column <= column && column < span.endColumn);
          if (!span) {
            assert.deepEqual(signature(actual), signature(before.originalPositionFor(generated))); stats.outside++;
          } else {
            assert.equal(fs.realpathSync(resolve(module.map.file, '..', actual.source)), span.original.file);
            assert.equal(actual.line, span.originalPoint.line); assert.equal(actual.column, span.originalPoint.column);
            assert.equal(after.sourceContentFor(actual.source), fs.readFileSync(span.original.file, 'utf8')); stats.tokens++;
          }
          stats.positions++;
        }
      });
      for (const span of module.spans) for (const column of [span.column - 1, span.endColumn, span.endColumn + 1]) {
        if (column < 0 || module.spans.some(other => other.line === span.line &&
            other.column <= column && column < other.endColumn)) continue;
        const generated = { line: span.line, column };
        assert.deepEqual(signature(after.originalPositionFor(generated)), signature(before.originalPositionFor(generated)));
        stats.neighbors++;
      }
      for (const span of module.spans) {
        const generated = { line: span.line, column: span.column };
        controls.push({ case: result.name, module: module.input, rawCode: module.rawCode, rawMap: module.rawMap,
          output: module.output, map: module.map, kind: span.kind, exported: span.exported, generated,
          nativeOrigin: before.originalPositionFor(generated), supplementedOrigin: after.originalPositionFor(generated),
          originalStar: { file: span.original.file, ...span.originalPoint, contentsSha256: span.original.sha256 },
          label: 'supplemental-compiler-provenance-from-original-export-star' });
      }
    }
  }
  assert.ok(stats.tokens > 0 && stats.outside > stats.tokens && stats.segments > 0 && stats.neighbors > 0);
  const originalGap = controls.find(row => row.case === 'unicode-forwarding-map' &&
    row.exported === 'onlyX' && row.kind === 'export-name');
  assert.ok(originalGap);
  assert.deepEqual(originalGap.nativeOrigin, { source: null, line: null, column: null, name: null });
  assert.equal(originalGap.supplementedOrigin.line, 2);
  assert.equal(originalGap.supplementedOrigin.column, 0);
  assert.equal(originalGap.generated.line, 5);
  assert.equal(originalGap.generated.column, 12);
  fs.writeFileSync(join(root, 'independent-map-sweep.private.json'), JSON.stringify({ stats, controls, originalGap },
    null, 2) + '\n', { flag: 'wx' });
});
test('unaffected local Unicode literal keeps exact original source location and contents through both maps', async () => {
  assert.ok(measured);
  const t = await tools(), proofs = [];
  for (const name of ['unicode-forwarding-map', 'same-line-unicode-multiple-forwardings']) {
    const result = measured.results.find(row => row.name === name);
    const saved = JSON.parse(fs.readFileSync(result.supplement.file));
    const module = saved.mappingModules.find(row => row.spans.length && row.input.file.endsWith('entry.ts'));
    const code = fs.readFileSync(module.output.file, 'utf8'), inspected = t.base.inspectSystem(t, module.output.file);
    const original = t.babel.parseSync(fs.readFileSync(module.input.file, 'utf8'),
      { sourceType: 'module', configFile: false, babelrc: false });
    let generatedLiteral, originalLiteral;
    t.babel.traverse(inspected.ast, { StringLiteral(path) {
      if (path.node.value.includes('中文')) generatedLiteral = path.node;
    } });
    t.babel.traverse(original, { VariableDeclarator(path) {
      if (path.node.id.name === 'text') originalLiteral = path.node.init;
    } });
    assert.ok(generatedLiteral && originalLiteral);
    const generated = { line: generatedLiteral.loc.start.line, column: generatedLiteral.loc.start.column };
    for (const file of [module.rawMap.file, module.map.file]) {
      const consumer = new t.SourceMapConsumer(JSON.parse(fs.readFileSync(file)));
      const origin = consumer.originalPositionFor(generated);
      assert.equal(fs.realpathSync(resolve(file, '..', origin.source)), module.input.file);
      assert.equal(origin.line, originalLiteral.loc.start.line);
      assert.equal(origin.column, originalLiteral.loc.start.column);
      assert.equal(consumer.sourceContentFor(origin.source), fs.readFileSync(module.input.file, 'utf8'));
      proofs.push({ map: t.base.pin(file), generated, origin, originalContents: module.input });
    }
    assert.equal(code.slice(generatedLiteral.start + 1, generatedLiteral.end - 1), generatedLiteral.value);
  }
  fs.writeFileSync(join(root, 'local-unicode-maps.private.json'), JSON.stringify(proofs, null, 2) + '\n', { flag: 'wx' });
});
