#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = resolve(import.meta.dirname, '..'), self = fileURLToPath(import.meta.url);
const read = file => fs.readFileSync(file, 'utf8'), json = file => JSON.parse(read(file));
const hash = value => createHash('sha256').update(value).digest('hex');
const inside = (root, file) => {
  const part = relative(root, file);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};
const name = node => node.name ?? node.value;
function write(file, bytes) {
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
}
function receipt(file, value) { write(file, JSON.stringify(value, null, 2) + '\n'); }
function fail(code, detail) { const error = new Error(`${code}: ${detail}`); error.code = code; throw error; }
function need(value, code, detail) { if (!value) fail(code, detail); }
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const FROZEN = Object.freeze({
  'scripts/probe-vue3-star-resolution.mjs': '246ecad6b3a638bf6eec5877ea90edd238cff7a2921b890193f3613db98ee5a9',
  'scripts/tests/probe-vue3-star-resolution.test.mjs': '0db7e4a02d0def73b00c67ca36192a4edad690cfca4fad2424ae80e7ec5fb274',
  'scripts/docs/L02-STAR-RESOLUTION-20261203.md': 'b218673febb8ab2bfa28f23f8ff600d643198faed45a715dc2a1b0a365427511',
  'scripts/records/l02-star-resolution-20261203.json': 'a10be3a0f5be343dfd4a1579aec23e08098bace392f0930fd4d4efa827d9eef7',
});
export function assertFrozen() {
  for (const [file, expected] of Object.entries(FROZEN))
    assert.equal(hash(fs.readFileSync(join(workspace, file))), expected, `FROZEN_STAR_CONTROL_DRIFT: ${file}`);
}
export function freshRoot(file) {
  const root = resolve(file);
  assert.equal(dirname(root), fs.realpathSync(join(workspace, '.artifacts')));
  assert.match(basename(root), /^l02-forwarding-maps-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(root), false, 'OUTPUT_NOT_FRESH');
  fs.mkdirSync(root, { mode: 0o700 }); return root;
}
export async function loadTools() {
  assertFrozen();
  const star = await import('./probe-vue3-star-resolution.mjs'), t = await star.loadTools();
  const entry = t.selected.find(row => row.name === 'source-map-js').file;
  const vlq = createRequire(entry)('./lib/base64-vlq.js');
  return { ...t, star, vlq };
}
function parse(t, code, file) {
  return t.babel.parseSync(code, { filename: file, configFile: false, babelrc: false, sourceType: 'module' });
}
function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) =>
    !['start', 'end', 'loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(key))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, clean(item)]));
}
function canonical(mapFile, source) {
  if (source.startsWith('file:')) return fs.realpathSync(fileURLToPath(source));
  need(!/^[a-zA-Z]+:/.test(source), 'UNSUPPORTED_MAP_SOURCE_URL', source);
  return fs.realpathSync(resolve(dirname(mapFile), source));
}
function point(t, map, mapFile, generated, original, originalPoint) {
  const consumer = new t.SourceMapConsumer(map), origin = consumer.originalPositionFor(generated);
  need(origin.source && canonical(mapFile, origin.source) === original.file &&
    origin.line === originalPoint.line && origin.column === originalPoint.column,
  'UNPROVED_STAR_MAP_CHAIN', JSON.stringify({ generated, origin, originalPoint }));
  const content = consumer.sourceContentFor(origin.source);
  need(hash(content) === original.sha256, 'MAP_CONTENT_SUBSTITUTION', original.file);
  return { origin, contentSha256: hash(content), mapSha256: hash(JSON.stringify(map)) };
}

export function auditRewrite(t, originalGraph, correction) {
  const checked = t.star.validateOriginalGraph(t, originalGraph), plan = t.star.verifyCorrection(t, correction);
  need(equal(plan.sourceProofs, checked.proofs), 'REWRITE_PROOF_SUBSTITUTION', plan.entry);
  const relations = new Map();
  for (const node of originalGraph.nodes) {
    const originalAst = checked.asts.get(node.file), rewritten = correction.graph.nodes.find(row => row.file === node.file);
    need(rewritten, 'MISSING_REWRITTEN_MODULE', node.file);
    const actual = parse(t, rewritten.code, node.file), expected = [], selected = new Map(), seen = new Set();
    const edits = plan.edits.filter(row => row.file === node.file), module = checked.provenance.modules.get(node.file);
    let editIndex = 0;
    for (const statement of originalAst.program.body) {
      if (statement.type !== 'ExportAllDeclaration') { expected.push(statement); continue; }
      const edge = node.edges.find(row => row.source === statement.source.value), chosen = [];
      for (const exported of checked.provenance.names(edge.target)) {
        const origin = checked.provenance.binding(node.file, exported);
        const targetOrigin = checked.provenance.binding(edge.target, exported);
        if (exported === 'default' || module.explicit.has(exported) || seen.has(exported) ||
            !origin || origin === 'AMBIGUOUS' || !targetOrigin || targetOrigin === 'AMBIGUOUS') continue;
        need(equal(origin, targetOrigin), 'UNKNOWN_FORWARDING_ORIGIN', exported);
        seen.add(exported); chosen.push({ name: exported, origin, via: edge.target });
      }
      const edit = edits[editIndex++];
      need(edit && edit.source === statement.source.value && edit.target === edge.target &&
        edit.originalLine === statement.loc.start.line && equal(edit.selected, chosen) &&
        edit.sideEffectImportRetained === true, 'WRONG_STAR_RELATION', node.file);
      const importNode = t.babel.types.importDeclaration([], t.babel.types.cloneNode(statement.source));
      const cursor = expected.length; expected.push(importNode);
      if (chosen.length) {
        expected.push(t.babel.types.exportNamedDeclaration(null, chosen.map(row =>
          t.babel.types.exportSpecifier(t.babel.types.identifier(row.name), t.babel.types.identifier(row.name))),
        t.babel.types.cloneNode(statement.source)));
        const forwarding = actual.program.body[cursor + 1];
        need(forwarding?.type === 'ExportNamedDeclaration' && forwarding.source.value === edge.source,
          'MISSING_FORWARDING_DECLARATION', node.file);
        for (const row of chosen) {
          const specifier = forwarding.specifiers.find(spec => name(spec.exported) === row.name);
          need(specifier && name(specifier.local) === row.name && !selected.has(row.name),
            'AMBIGUOUS_FORWARDING_DECLARATION', row.name);
          const originalPoint = { line: statement.loc.start.line, column: statement.loc.start.column };
          const incoming = point(t, node.inputMap, node.incomingMap.file, originalPoint, node.input, originalPoint);
          const babel = point(t, rewritten.inputMap, rewritten.transformed.map.file,
            { line: specifier.local.loc.start.line, column: specifier.local.loc.start.column }, node.input, originalPoint);
          selected.set(row.name, { exported: row.name, target: edge.target, origin: row.origin,
            original: node.input, originalPoint, starRange: { start: statement.start, end: statement.end },
            sourceSpecifier: edge.source, incomingMap: node.incomingMap, babelMap: rewritten.transformed.map,
            chain: { incoming, babel } });
        }
      }
    }
    need(editIndex === edits.length && equal(clean(expected), clean(actual.program.body)),
      'TRANSFORMED_AST_OUTSIDE_STAR', node.file);
    relations.set(node.file, selected);
  }
  return { plan, relations, originalProofs: checked.proofs };
}
export function descriptorPlan(t, graph, descriptor, root) {
  const plan = new Map(), outputs = new Set();
  for (const row of descriptor.chunks) {
    need(!plan.has(row.input.file) && !outputs.has(row.output.file), 'DUPLICATE_OUTPUT_IDENTITY', row.output.file);
    plan.set(row.input.file, row.output.file); outputs.add(row.output.file);
  }
  const expected = t.base.planOutputs(graph, root);
  need(equal([...plan], [...expected]), 'OUTPUT_MODULE_SUBSTITUTION', root);
  t.base.validateOutputs(plan, descriptor.chunks);
  const converted = { ...descriptor, plan };
  t.base.validateOutputGraph(t, graph, converted);
  return converted;
}
function tokenSpan(code, node, kind) {
  let start = node.start, end = node.end;
  if (node.type === 'StringLiteral') {
    need(code.slice(start + 1, end - 1) === node.value, 'UNSUPPORTED_ESCAPED_TOKEN', node.value);
    start++; end--;
  } else need(node.type === 'Identifier' && code.slice(start, end) === node.name,
    'UNSUPPORTED_FORWARDING_TOKEN', node.type);
  const prefix = code.slice(0, start).split('\n');
  need(!code.slice(start, end).includes('\n') && end > start, 'UNSUPPORTED_TOKEN_RANGE', start);
  return { start, end, line: prefix.length, column: prefix.at(-1).length,
    endColumn: prefix.at(-1).length + end - start, kind, token: code.slice(start, end) };
}
export function forwardingSpans(t, input, chunk, converted, relations) {
  const code = read(chunk.output.file), inspected = t.base.inspectSystem(t, chunk.output.file);
  const files = new Set(converted.plan.values()), reverse = new Map([...converted.plan].map(([source, output]) => [output, source]));
  const wanted = relations.get(input), found = new Map(), spans = [];
  const sites = new Map(inspected.sites.map(site => [site.start, site]));
  function target(setter) {
    const dependency = inspected.raw.dependencies[setter];
    need(typeof dependency === 'string' && (dependency.startsWith('.') || isAbsolute(dependency)),
      'UNSUPPORTED_FORWARDING_PROVIDER', dependency);
    const output = resolve(dirname(chunk.output.file), dependency);
    need(files.has(output) && reverse.has(output), 'UNKNOWN_FORWARDING_DEPENDENCY', output);
    return reverse.get(output);
  }
  t.babel.traverse(inspected.ast, { CallExpression(path) {
    const site = sites.get(path.node.start);
    if (!site || site.setter < 0 || site.kind !== 'named') return;
    const args = path.node.arguments, values = [];
    if (args[0].type === 'StringLiteral' && args.length === 2)
      values.push({ exported: args[0].value, key: args[0], value: args[1] });
    else if (args.length === 1 && args[0].type === 'ObjectExpression')
      for (const property of args[0].properties) {
        need(property.type === 'ObjectProperty' && !property.computed, 'UNSUPPORTED_EXPORT_OBJECT', input);
        values.push({ exported: name(property.key), key: property.key, value: property.value });
      }
    else fail('UNSUPPORTED_NAMED_FORWARDING_SITE', input);
    for (const value of values) {
      const relation = wanted.get(value.exported); if (!relation) continue;
      const member = value.value, parameter = inspected.setters[site.setter]?.params[0];
      need(member.type === 'MemberExpression' && !member.computed && member.object.type === 'Identifier' &&
        member.property.type === 'Identifier' && member.object.name === parameter?.name &&
        path.scope.getBinding(member.object.name)?.identifier === parameter,
      'UNSUPPORTED_FORWARDING_MEMBER', value.exported);
      need(member.property.name === value.exported && target(site.setter) === relation.target,
        'WRONG_FORWARDING_TARGET', value.exported);
      need(!found.has(value.exported), 'AMBIGUOUS_FORWARDING_SITE', value.exported);
      found.set(value.exported, site.id);
      for (const [node, kind] of [[value.key, 'export-name'], [member.property, 'dependency-member']])
        spans.push({ ...tokenSpan(code, node, kind), ...relation, site: site.id, setter: site.setter,
          dependency: inspected.raw.dependencies[site.setter],
          provenance: 'supplemental-compiler-provenance-from-original-export-star' });
    }
  } });
  need(found.size === wanted.size, 'MISSING_FORWARDING_SITE', input);
  const ordered = spans.sort((a, b) => a.start - b.start);
  for (let index = 1; index < ordered.length; index++)
    need(ordered[index - 1].end <= ordered[index].start, 'OVERLAPPING_FORWARDING_SPANS', input);
  return { spans: ordered, inspection: inspected.raw };
}
const empty = () => ({ source: null, line: null, column: null, name: null });
const signature = row => JSON.stringify([row.source, row.line, row.column, row.name]);
function oldSegments(t, map) {
  need(map.version === 3 && !map.sections && !map.sourceRoot, 'UNSUPPORTED_COMPILER_MAP', 'version/root/sections');
  const consumer = new t.SourceMapConsumer(map), rows = [], unique = new Map(); let duplicates = 0;
  consumer.eachMapping(mapping => {
    const row = { generatedLine: mapping.generatedLine, generatedColumn: mapping.generatedColumn,
      source: mapping.source, line: mapping.originalLine, column: mapping.originalColumn, name: mapping.name };
    const key = `${row.generatedLine}:${row.generatedColumn}`, prior = unique.get(key);
    if (prior) {
      need(signature(prior) === signature(row), 'CONFLICTING_DUPLICATE_POSITION', key); duplicates++;
    } else unique.set(key, row);
    rows.push(row);
  }, null, t.SourceMapConsumer.GENERATED_ORDER);
  return { consumer, rows, unique, duplicates };
}
function encodeMap(t, original, records, sources, contents, lineCount) {
  const output = { ...original, sources, sourcesContent: contents, names: [...original.names] };
  const byLine = new Map();
  for (const row of records.values()) {
    const values = byLine.get(row.generatedLine) ?? []; values.push(row); byLine.set(row.generatedLine, values);
  }
  let sourceIndex = 0, originalLine = 0, originalColumn = 0, nameIndex = 0;
  const lines = [];
  for (let line = 1; line <= lineCount; line++) {
    const values = (byLine.get(line) ?? []).sort((a, b) => a.generatedColumn - b.generatedColumn);
    let column = 0;
    lines.push(values.map(row => {
      let segment = t.vlq.encode(row.generatedColumn - column); column = row.generatedColumn;
      if (row.source !== null) {
        const source = sources.indexOf(row.source); need(source >= 0, 'MISSING_MAP_SOURCE_PATH', row.source);
        segment += t.vlq.encode(source - sourceIndex) + t.vlq.encode(row.line - 1 - originalLine) +
          t.vlq.encode(row.column - originalColumn);
        sourceIndex = source; originalLine = row.line - 1; originalColumn = row.column;
        if (row.name !== null) {
          const index = output.names.indexOf(row.name); need(index >= 0, 'MISSING_COMPILER_NAME', row.name);
          segment += t.vlq.encode(index - nameIndex); nameIndex = index;
        }
      }
      return segment;
    }).join(','));
  }
  output.mappings = lines.join(';'); return output;
}
export function supplementMap(t, code, map, mapFile, spans) {
  const old = oldSegments(t, map), records = new Map(old.unique), sources = [...map.sources];
  const contents = [...(map.sourcesContent ?? sources.map(() => null))];
  need(contents.length === sources.length, 'COMPILER_CONTENT_COUNT', mapFile);
  const positionSpans = new Map(), newPoints = new Map(), restore = new Map();
  let supplementedPositions = 0, preservedNativePositions = 0;
  for (const span of spans) {
    const sourceMatches = sources.map((source, index) => ({ source, index }))
      .filter(({ source }) => canonical(mapFile, source) === span.original.file);
    need(sourceMatches.length <= 1, 'AMBIGUOUS_ORIGINAL_SOURCE_PATH', span.original.file);
    let source;
    if (sourceMatches.length) {
      source = sourceMatches[0].source;
      need(typeof contents[sourceMatches[0].index] === 'string' &&
        hash(contents[sourceMatches[0].index]) === span.original.sha256, 'COMPILER_SOURCE_CONTENT_CONFLICT', source);
    } else {
      source = relative(dirname(mapFile), span.original.file).split(sep).join('/');
      sources.push(source); contents.push(read(span.original.file));
      need(hash(contents.at(-1)) === span.original.sha256, 'ORIGINAL_SOURCE_SUBSTITUTION', source);
    }
    for (let column = span.column; column < span.endColumn; column++) {
      const key = `${span.line}:${column}`;
      need(!positionSpans.has(key), 'OVERLAPPING_FORWARDING_SPANS', key); positionSpans.set(key, span);
      const prior = old.consumer.originalPositionFor({ line: span.line, column });
      if (prior.source) {
        need(canonical(mapFile, prior.source) === span.original.file && prior.line === span.originalPoint.line &&
          prior.column === span.originalPoint.column, 'CONFLICTING_VALID_MAPPING', key);
        preservedNativePositions++;
      } else {
        newPoints.set(key, { generatedLine: span.line, generatedColumn: column, source,
          line: span.originalPoint.line, column: span.originalPoint.column, name: null });
        supplementedPositions++;
      }
    }
    const end = { line: span.line, column: span.endColumn };
    restore.set(`${end.line}:${end.column}`, { generatedLine: end.line, generatedColumn: end.column,
      ...old.consumer.originalPositionFor(end) });
  }
  for (const [key, row] of restore) if (!positionSpans.has(key)) records.set(key, row);
  for (const [key, row] of newPoints) records.set(key, row);
  const lineCount = Math.max(map.mappings.split(';').length, code.split('\n').length,
    ...[...records.values()].map(row => row.generatedLine));
  const result = supplementedPositions ? encodeMap(t, map, records, sources, contents, lineCount) : map;
  const consumer = new t.SourceMapConsumer(result);
  let outsidePositions = 0, insidePositions = 0, oldValidSegments = 0, oldUnmappedSegments = 0;
  for (const row of old.rows) {
    const pos = { line: row.generatedLine, column: row.generatedColumn }, actual = consumer.originalPositionFor(pos);
    if (row.source !== null) {
      need(signature(actual) === signature(row), 'COMPILER_SEGMENT_CHANGED', JSON.stringify(pos)); oldValidSegments++;
    } else if (!positionSpans.has(`${pos.line}:${pos.column}`)) {
      need(signature(actual) === signature(empty()), 'UNMAPPED_SEGMENT_CHANGED', JSON.stringify(pos)); oldUnmappedSegments++;
    }
  }
  code.split('\n').forEach((text, index) => {
    for (let column = 0; column <= text.length; column++) {
      const pos = { line: index + 1, column }, span = positionSpans.get(`${pos.line}:${column}`);
      const prior = old.consumer.originalPositionFor(pos), actual = consumer.originalPositionFor(pos);
      if (!span) {
        need(signature(prior) === signature(actual), 'OUTSIDE_SPAN_POSITION_CHANGED', JSON.stringify(pos));
        outsidePositions++;
      } else {
        need(actual.source && canonical(mapFile, actual.source) === span.original.file &&
          actual.line === span.originalPoint.line && actual.column === span.originalPoint.column &&
          hash(consumer.sourceContentFor(actual.source)) === span.original.sha256,
        'SUPPLEMENTAL_ORIGIN_NOT_PROVED', JSON.stringify(pos));
        insidePositions++;
      }
    }
  });
  need(map.sources.every((source, index) => result.sources.includes(source) &&
    result.sourcesContent[result.sources.indexOf(source)] === map.sourcesContent[index]),
  'COMPILER_SOURCE_OR_CONTENT_CHANGED', mapFile);
  return { map: result, validation: { outsidePositions, insidePositions, oldValidSegments, oldUnmappedSegments,
    supplementedPositions, preservedNativePositions, identicalDuplicatePositions: old.duplicates,
    duplicatePositionsCanonicalized: supplementedPositions ? old.duplicates : 0,
    allGeneratedOutsidePositionsCompared: true, allCompilerSegmentsCompared: true } };
}
async function executionProof(t, graph, converted, fixture) {
  const loader = new t.base.PrototypeLoader(t, converted.chunks.map(row => row.output.file));
  const namespace = await loader.load(converted.entry);
  const observation = { names: Object.keys(namespace).sort(),
    result: JSON.parse(JSON.stringify(await fixture.observe(namespace))), trace: [...loader.trace] };
  for (const file of converted.plan.values()) await loader.load(file);
  const original = t.base.esmProvenance(t, graph);
  const proofs = graph.nodes.map(node => ({ file: node.file,
    ...t.base.convertedProvenance(loader, graph, { ...converted, entry: converted.plan.get(node.file) },
      original.exports(node.file)) }));
  need(proofs.every(row => row.matches), 'EMITTED_BINDING_PROVENANCE_MISMATCH', graph.entry);
  return { observation, proofs, executions: [...loader.records].map(([file, row]) => ({ file, count: row.executions })) };
}
export async function prepareStage(t, graph, correction, descriptor, rawRoot, destination, fixture) {
  need(!fs.existsSync(destination), 'DESTINATION_NOT_FRESH', destination);
  const rewrite = auditRewrite(t, graph, correction), converted = descriptorPlan(t, correction.graph, descriptor, rawRoot);
  const before = await executionProof(t, graph, converted, fixture), jobs = [];
  const known = new Map(graph.nodes.map(node => [node.file, node.input]));
  for (const chunk of converted.chunks) {
    const code = read(chunk.output.file), map = json(chunk.map.file);
    const inspected = t.base.inspectSystem(t, chunk.output.file);
    need(inspected.ast.comments.some(comment =>
      comment.value.trim() === '# sourceMappingURL=' + basename(chunk.map.file)),
    'SOURCEMAP_BASENAME_CONFLICT', chunk.output.file);
    need(!map.sourceRoot, 'UNSUPPORTED_COMPILER_SOURCE_ROOT', chunk.map.file);
    map.sources.forEach((source, index) => {
      const file = canonical(chunk.map.file, source);
      need(known.has(file) && hash(map.sourcesContent[index]) === known.get(file).sha256,
        'UNKNOWN_COMPILER_MAP_SOURCE', source);
    });
    const found = forwardingSpans(t, chunk.input.file, chunk, converted, rewrite.relations);
    const patched = supplementMap(t, code, map, chunk.map.file, found.spans);
    const output = join(destination, relative(rawRoot, chunk.output.file));
    need(inside(destination, output) && basename(output) === basename(chunk.output.file), 'OUTPUT_TOPOLOGY_CHANGED', output);
    jobs.push({ chunk, output, code, rawMap: read(chunk.map.file), map: patched.map,
      spans: found.spans, inspection: found.inspection, validation: patched.validation });
  }
  return { graph, correction, converted, before, jobs, destination, rawRoot };
}
export async function publishStage(t, prepared, fixture) {
  need(!fs.existsSync(prepared.destination), 'DESTINATION_NOT_FRESH', prepared.destination);
  // Every source, target, AST relation, map segment and outside position was checked before any copied artifact.
  const rewrite = auditRewrite(t, prepared.graph, prepared.correction);
  const original = descriptorPlan(t, prepared.correction.graph, prepared.converted, prepared.rawRoot);
  need(prepared.jobs.length === original.chunks.length, 'PREPARED_JOB_COUNT_SUBSTITUTION', prepared.destination);
  const inputs = new Set();
  for (const job of prepared.jobs) {
    const chunk = original.chunks.find(row => row.input.file === job.chunk.input.file);
    need(chunk && equal(chunk, job.chunk) && !inputs.has(chunk.input.file),
      'PREPARED_CHUNK_SUBSTITUTION', job.chunk.input.file); inputs.add(chunk.input.file);
    need(job.output === join(prepared.destination, relative(prepared.rawRoot, chunk.output.file)) &&
      hash(job.code) === chunk.output.sha256 && hash(job.rawMap) === chunk.map.sha256,
    'PREPARED_CODE_OR_TOPOLOGY_SUBSTITUTION', job.output);
    const found = forwardingSpans(t, chunk.input.file, chunk, original, rewrite.relations);
    need(equal(found.spans, job.spans), 'PREPARED_SPAN_SUBSTITUTION', chunk.input.file);
    const computed = supplementMap(t, job.code, json(chunk.map.file), chunk.map.file, found.spans);
    need(equal(computed.map, job.map) && equal(computed.validation, job.validation),
      'PREPARED_MAP_SUBSTITUTION', chunk.input.file);
  }
  const chunks = [];
  for (const job of prepared.jobs) {
    write(job.output, job.code);
    write(job.output + '.map', job.validation.supplementedPositions ?
      JSON.stringify(job.map) + '\n' : job.rawMap);
    need(t.base.pin(job.output).sha256 === job.chunk.output.sha256, 'FINAL_CODE_BYTES_CHANGED', job.output);
    chunks.push({ ...job.chunk, output: t.base.pin(job.output), map: t.base.pin(job.output + '.map') });
  }
  const plan = new Map(prepared.jobs.map(job => [job.chunk.input.file, job.output]));
  const converted = { entry: plan.get(prepared.graph.entry), plan, chunks };
  t.base.validateOutputs(plan, chunks); t.base.validateOutputGraph(t, prepared.correction.graph, converted);
  const after = await executionProof(t, prepared.graph, converted, fixture);
  need(equal(after.observation, prepared.before.observation), 'SUPPLEMENTED_EXECUTION_CHANGED', fixture.name);
  const result = { provenance: 'supplemental-compiler-provenance-from-original-export-star',
    codeBytesUnchanged: true, topologyUnchanged: true, before: prepared.before, after,
    rawCompiler: prepared.converted.chunks, supplemented: chunks,
    mappingModules: prepared.jobs.map(job => ({ input: job.chunk.input, rawCode: job.chunk.output, rawMap: job.chunk.map,
      output: t.base.pin(job.output), map: t.base.pin(job.output + '.map'),
      spans: job.spans, validation: job.validation, inspection: job.inspection })) };
  receipt(join(prepared.destination, 'supplement.private.json'), result); return result;
}
export function extraFixtures() {
  return [{ name: 'same-line-unicode-multiple-forwardings', files: {
    'entry.ts': `const prefix='😀é';export * from './a.js';export * from './b.js';export * from './a.js';export const text='中文 é';`,
    'a.js': `TRACE.push('A');export const a1='a1',a2='a2',collision='A';`,
    'b.js': `TRACE.push('B');export const b1='b1',b2='b2',collision='B';`,
  }, observe: async namespace => ({ names: Object.keys(namespace).sort(), text: namespace.text }) }];
}
export async function mappingControls(t, root, example) {
  const job = example.jobs.find(job => job.spans.length), span = job.spans[0], controls = [];
  const originalMap = json(job.chunk.map.file);
  const source = relative(dirname(job.chunk.map.file), span.original.file).split(sep).join('/');
  function seeded(origin) {
    const generator = new t.SourceMapGenerator({ file: originalMap.file });
    generator.addMapping({ generated: { line: span.line, column: span.column },
      source, original: origin });
    generator.addMapping({ generated: { line: span.line, column: span.endColumn } });
    generator.setSourceContent(source, read(span.original.file));
    const map = generator.toJSON();
    return map;
  }
  const valid = seeded(span.originalPoint), preserved = supplementMap(t, job.code, valid, job.chunk.map.file, [span]);
  need(equal(valid, preserved.map) && preserved.validation.supplementedPositions === 0,
    'NATIVE_VALID_MAP_NOT_PREFERRED', job.output);
  controls.push({ name: 'prefer-valid-map', ...preserved.validation });
  const duplicates = JSON.parse(JSON.stringify(valid));
  const lines = duplicates.mappings.split(';');
  const line = lines[span.line - 1].split(','); line.splice(1, 0, 'AAAA');
  lines[span.line - 1] = line.join(','); duplicates.mappings = lines.join(';');
  const duplicate = supplementMap(t, job.code, duplicates, job.chunk.map.file, [span]);
  controls.push({ name: 'identical-duplicate-position', ...duplicate.validation });
  const conflicting = JSON.parse(JSON.stringify(valid)), conflictingLines = conflicting.mappings.split(';');
  const segments = conflictingLines[span.line - 1].split(',');
  segments.splice(1, 0, [0, 0, 0, 1].map(value => t.vlq.encode(value)).join(''));
  conflictingLines[span.line - 1] = segments.join(','); conflicting.mappings = conflictingLines.join(';');
  let duplicateError;
  try { supplementMap(t, job.code, conflicting, job.chunk.map.file, [span]); } catch (caught) { duplicateError = caught; }
  need(duplicateError?.code === 'CONFLICTING_DUPLICATE_POSITION', 'NEGATIVE_CONTROL_FAILED', 'conflicting duplicates');
  controls.push({ name: 'conflicting-duplicate-position', code: duplicateError.code, beforeOutput: true });
  let error;
  try { supplementMap(t, job.code, seeded({ line: span.originalPoint.line, column: span.originalPoint.column + 1 }),
    job.chunk.map.file, [span]); } catch (caught) { error = caught; }
  need(error?.code === 'CONFLICTING_VALID_MAPPING', 'NEGATIVE_CONTROL_FAILED', error?.message);
  controls.push({ name: 'conflicting-valid-map', code: error.code, beforeOutput: true });
  receipt(join(root, 'mapping-controls.private.json'), controls); return controls;
}
export async function negativeControls(t, root, example, fixture) {
  const controls = [];
  async function run(name, action, expected) {
    const destination = join(root, 'negative-output', name);
    let error; try { await action(destination); } catch (caught) { error = caught; }
    need(error?.code === expected && !fs.existsSync(destination), 'NEGATIVE_CONTROL_FAILED', `${name}: ${error?.message}`);
    controls.push({ name, code: error.code, beforeOutput: true, destinationAbsent: true });
  }
  const input = { graph: example.graph, correction: example.correction, descriptor: example.descriptor, rawRoot: example.rawRoot };
  const prepare = (value, output) => prepareStage(t, value.graph, value.correction, value.descriptor,
    value.rawRoot, output, fixture);
  await run('code-substitution', output => {
    const descriptor = structuredClone(input.descriptor); descriptor.chunks[0].output.sha256 = '0'.repeat(64);
    return prepare({ ...input, descriptor }, output);
  }, 'ERR_ASSERTION');
  await run('duplicate-output', output => {
    const descriptor = structuredClone(input.descriptor); descriptor.chunks.push(descriptor.chunks[0]);
    return prepare({ ...input, descriptor }, output);
  }, 'DUPLICATE_OUTPUT_IDENTITY');
  await run('missing-output', output => {
    const descriptor = structuredClone(input.descriptor); descriptor.chunks.pop();
    return prepare({ ...input, descriptor }, output);
  }, 'OUTPUT_MODULE_SUBSTITUTION');
  await run('source-substitution', output => {
    const graph = structuredClone(input.graph); graph.nodes[0].code += '\n';
    return prepare({ ...input, graph }, output);
  }, 'SOURCE_SUBSTITUTION');
  await run('map-substitution', output => {
    const descriptor = structuredClone(input.descriptor); descriptor.chunks[0].map.sha256 = '0'.repeat(64);
    return prepare({ ...input, descriptor }, output);
  }, 'ERR_ASSERTION');
  await run('wrong-target-plan', output => {
    const plan = json(input.correction.plan.file), edit = plan.edits.find(row => row.selected.length);
    edit.selected[0].via = input.graph.entry;
    const file = join(root, 'negative-plan.private.json'); receipt(file, plan);
    return prepare({ ...input, correction: { ...input.correction, plan: t.base.pin(file) } }, output);
  }, 'WRONG_STAR_RELATION');
  await run('plan-byte-substitution', output => prepare({ ...input,
    correction: { ...input.correction, plan: { ...input.correction.plan, sha256: '0'.repeat(64) } } }, output),
  'REWRITE_PLAN_SUBSTITUTION');
  await run('unsupported-member-form', () => {
    const job = example.jobs.find(row => row.spans.length), ast = parse(t, job.code, job.chunk.output.file);
    let changed = false;
    t.babel.traverse(ast, { MemberExpression(path) {
      if (changed || path.node.computed || path.node.property.name !== job.spans[0].exported) return;
      path.node.property = t.babel.types.stringLiteral(path.node.property.name); path.node.computed = true; changed = true;
    } });
    need(changed, 'NEGATIVE_CONTROL_FAILED', 'no member');
    const code = t.babel.transformFromAstSync(ast, job.code, { configFile: false, babelrc: false }).code;
    const file = join(root, 'unsupported-control-input', basename(job.chunk.output.file)); write(file, code);
    const chunk = { ...job.chunk, output: t.base.pin(file) };
    forwardingSpans(t, chunk.input.file, chunk, example.converted, auditRewrite(t, example.graph, example.correction).relations);
  }, 'UNSUPPORTED_FORWARDING_MEMBER');
  await run('prepared-map-substitution', async output => {
    const prepared = await prepare({ ...input }, output);
    prepared.jobs[0].map = { ...prepared.jobs[0].map, names: [...prepared.jobs[0].map.names, 'substitution'] };
    return publishStage(t, prepared, fixture);
  }, 'PREPARED_MAP_SUBSTITUTION');
  await run('prepared-span-substitution', async output => {
    const prepared = await prepare({ ...input }, output), job = prepared.jobs.find(row => row.spans.length);
    job.spans[0].originalPoint.column++;
    return publishStage(t, prepared, fixture);
  }, 'PREPARED_SPAN_SUBSTITUTION');
  receipt(join(root, 'negative-controls.private.json'), controls); return controls;
}
function inventory(t, root) {
  const rows = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name); need(!entry.isSymbolicLink(), 'OUTPUT_SYMLINK', file);
      if (entry.isDirectory()) visit(file);
      else { const value = t.base.pin(file); rows.push({ file: relative(root, file), bytes: value.bytes, sha256: value.sha256 }); }
      need(rows.length <= 4096, 'TINY_FILE_BOUND', rows.length);
    }
  }
  visit(root); rows.sort((a, b) => a.file.localeCompare(b.file));
  need(rows.reduce((sum, row) => sum + row.bytes, 0) <= 24 * 1024 ** 2, 'TINY_OUTPUT_BOUND', root);
  return rows;
}
export async function runProbe(root) {
  assert.equal(fs.readdirSync(root).length, 0);
  const startedAt = new Date().toISOString(), results = [];
  write(join(root, 'executor.private.mjs'), read(self));
  try {
    const t = await loadTools();
    receipt(join(root, 'inputs.private.json'), { runner: t.base.pin(self),
      test: t.base.pin(join(workspace, 'scripts/tests/probe-vue3-forwarding-maps.test.mjs')),
      frozen: FROZEN, tools: t.selected, node: t.base.pin(process.execPath), loadedToolFiles: t.auditToolClosure() });
    let example, exampleFixture;
    for (const fixture of [...t.star.fixtures(t.base), ...extraFixtures()]) {
      const compared = await t.star.compareFixture(t, root, fixture);
      const rawRoot = join(root, fixture.name, 'corrected'), destination = join(root, fixture.name, 'supplemented');
      const prepared = await prepareStage(t, compared.graph, compared.correction, compared.result.corrected,
        rawRoot, destination, fixture);
      const result = await publishStage(t, prepared, fixture);
      need(equal(result.after.observation, compared.result.baseline.observation), 'BASELINE_EXECUTION_DIFFERENCE', fixture.name);
      if (fixture.name === 'ambiguous-stars') {
        example = { ...compared, ...prepared, descriptor: compared.result.corrected, rawRoot }; exampleFixture = fixture;
      }
      results.push({ name: fixture.name, rawMatches: compared.result.rawMatches, correctedMatches: true,
        supplementedMatches: true, moduleProofs: result.after.proofs.length,
        supplement: t.base.pin(join(destination, 'supplement.private.json')),
        mappingModules: result.mappingModules.map(row => ({ input: row.input, output: row.output, map: row.map,
          spans: row.spans, validation: row.validation })) });
      t.base.memory();
    }
    const mapping = await mappingControls(t, root, example);
    const refused = await negativeControls(t, root, example, exampleFixture);
    const output = { startedAt, finishedAt: new Date().toISOString(), status: 'TINY_SUPPLEMENTAL_FORWARDING_MAPS_VERIFIED',
      results, mappingControls: mapping, negativeControls: refused,
      image: t.base.memory(), tools: t.auditToolClosure(), inventory: inventory(t, root),
      rawCompilerMapsRetainedUnchanged: true, finalCodeBytesIdentical: true,
      supplementalProvenanceLabelledSeparately: true, full194NativeRuntimeAccepted: false };
    receipt(join(root, 'result.private.json'), output); return output;
  } catch (error) {
    receipt(join(root, 'failure.private.json'), { startedAt, finishedAt: new Date().toISOString(),
      completed: results.map(row => row.name),
      error: { code: error.code, name: error.name, message: error.message, stack: error.stack }, acceptance: false });
    throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const { values } = parseArgs({ options: { execute: { type: 'boolean' }, output: { type: 'string' } } });
  need(values.execute && values.output, 'EXPLICIT_TINY_EXECUTION_REQUIRED', '--execute --output');
  const root = freshRoot(values.output), result = await runProbe(root);
  console.log(JSON.stringify({ root, status: result.status, cases: result.results.length, image: result.image }));
}
