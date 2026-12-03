#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = resolve(import.meta.dirname, '..'), self = fileURLToPath(import.meta.url);
const hash = value => createHash('sha256').update(value).digest('hex');
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const name = node => node.name ?? node.value;
const inside = (root, file) => {
  const part = relative(root, file);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};
function write(file, body) {
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, body, { flag: 'wx', mode: 0o600 });
}
function receipt(file, body) { write(file, JSON.stringify(body, null, 2) + '\n'); }
function refuse(code, detail) { const error = new Error(`${code}: ${detail}`); error.code = code; throw error; }
function requireThat(value, code, detail) { if (!value) refuse(code, detail); }
export const FROZEN = Object.freeze({
  'scripts/probe-vue3-module-preservation.mjs': '8d3753ce14f301d369b10d3637edf05da651b8d69467d98edcd13cd9afe03b31',
  'scripts/tests/probe-vue3-module-preservation.test.mjs': '92786484b12b0f205fdaa01e8987956e1afd1c1e5984e766085851989c6d9d54',
  'scripts/docs/L02-MODULE-PRESERVATION-20261203.md': '7c7cfae5eb78af9687528024ccd721b68502004a84494ec0424cb1da77f8b515',
  'scripts/records/l02-module-preservation-20261203.json': '0ac2e4fc5d1e797859f98a172afd3c43fb0880b598a52923ef53731156b093e5',
});
export function assertFrozen() {
  for (const [file, expected] of Object.entries(FROZEN))
    assert.equal(hash(fs.readFileSync(join(workspace, file))), expected, `FROZEN_MODULE_CONTROL_DRIFT: ${file}`);
}
export function freshRoot(file) {
  const root = resolve(file);
  assert.equal(dirname(root), fs.realpathSync(join(workspace, '.artifacts')));
  assert.match(basename(root), /^l02-star-resolution-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(root), false, 'OUTPUT_NOT_FRESH');
  fs.mkdirSync(root, { mode: 0o700 }); return root;
}
export async function loadTools() {
  assertFrozen();
  const base = await import('./probe-vue3-module-preservation.mjs'), t = await base.tools();
  const mapEntry = t.selected.find(row => row.name === 'source-map-js').file;
  return { ...t, base, SourceMapGenerator: createRequire(mapEntry)(mapEntry).SourceMapGenerator };
}
function parse(t, code, file) {
  return t.babel.parseSync(code, { filename: file, configFile: false, babelrc: false, sourceType: 'module' });
}
function references(t, ast) {
  const result = [];
  t.babel.traverse(ast, {
    ImportDeclaration(p) { result.push({ source: p.node.source.value, kind: 'static' }); },
    ExportNamedDeclaration(p) { if (p.node.source) result.push({ source: p.node.source.value, kind: 'static' }); },
    ExportAllDeclaration(p) { result.push({ source: p.node.source.value, kind: 'static' }); },
    CallExpression(p) {
      if (p.node.callee.type !== 'Import') return;
      requireThat(p.node.arguments.length === 1 && p.node.arguments[0].type === 'StringLiteral',
        'NONLITERAL_DYNAMIC_UNSUPPORTED', p.node.loc.start.line);
      result.push({ source: p.node.arguments[0].value, kind: 'dynamic' });
    },
  });
  return result;
}
function identityMap(t, file, code) {
  const map = new t.SourceMapGenerator({ file });
  code.split('\n').forEach((line, index) => {
    for (let column = 0; column <= line.length; column++)
      map.addMapping({ generated: { line: index + 1, column }, original: { line: index + 1, column }, source: file });
  });
  map.setSourceContent(file, code);
  return map.toJSON();
}
export async function makeGraph(t, base, files) {
  const source = join(base, 'source'), allowed = new Set();
  for (const [part, code] of Object.entries(files)) {
    const file = join(source, part); requireThat(inside(source, file), 'SOURCE_ESCAPE', file);
    write(file, code); allowed.add(file);
  }
  const graph = await t.base.describeGraph(t, join(source, Object.keys(files)[0]), source, allowed);
  for (const node of graph.nodes) {
    const file = join(base, 'incoming', relative(source, node.file) + '.map');
    node.inputMap = identityMap(t, node.file, node.code);
    receipt(file, node.inputMap); node.incomingMap = t.base.pin(file);
  }
  return graph;
}
export function validateOriginalGraph(t, graph) {
  requireThat(graph.nodes.length <= 32, 'TINY_GRAPH_BOUND', graph.nodes.length);
  const nodes = new Map(), asts = new Map(), scopes = new Map();
  for (const node of graph.nodes) {
    requireThat(!nodes.has(node.file), 'DUPLICATE_SOURCE_IDENTITY', node.file);
    requireThat(inside(graph.root, node.file) && fs.realpathSync(node.file) === node.file,
      'SOURCE_IDENTITY_ESCAPE', node.file);
    requireThat(node.input.file === node.file && t.base.pin(node.file).sha256 === node.input.sha256 &&
      hash(node.code) === node.input.sha256, 'SOURCE_SUBSTITUTION', node.file);
    requireThat(node.incomingMap && t.base.pin(node.incomingMap.file).sha256 === node.incomingMap.sha256 &&
      hash(JSON.stringify(json(node.incomingMap.file))) === hash(JSON.stringify(node.inputMap)),
    'INCOMING_MAP_SUBSTITUTION', node.file);
    const map = node.inputMap;
    requireThat(map.sources.length === 1 && map.sources[0] === node.file &&
      hash(map.sourcesContent[0]) === node.input.sha256, 'UNKNOWN_INCOMING_MAP_ORIGIN', node.file);
    const ast = parse(t, node.code, node.file);
    requireThat(JSON.stringify(references(t, ast)) === JSON.stringify(node.edges.map(({ source, kind }) => ({ source, kind }))),
      'SOURCE_EDGE_SUBSTITUTION', node.file);
    let scope;
    t.babel.traverse(ast, { Program(p) { scope = p.scope; } });
    for (const item of ast.program.body) {
      if (item.type === 'ExportAllDeclaration') {
        const edge = node.edges.find(edge => edge.source === item.source.value);
        requireThat(edge && !edge.external, 'UNKNOWN_PROVIDER_STAR', item.source.value);
        requireThat(edge.target !== node.file, 'SELF_STAR_FROZEN_CONVERTER_UNSUPPORTED', node.file);
      }
      if (item.type === 'ExportDefaultDeclaration')
        requireThat(item.declaration.type === 'FunctionDeclaration' && item.declaration.id,
          'UNSUPPORTED_DEFAULT_PROVENANCE', node.file);
      if (item.type === 'ExportNamedDeclaration') {
        if (item.declaration?.type === 'VariableDeclaration') for (const declaration of item.declaration.declarations)
          requireThat(declaration.id.type === 'Identifier', 'UNSUPPORTED_DESTRUCTURED_EXPORT', node.file);
        for (const specifier of item.specifiers) {
          if (item.source) {
            requireThat(['ExportSpecifier', 'ExportNamespaceSpecifier'].includes(specifier.type),
              'UNSUPPORTED_REEXPORT_FORM', node.file); continue;
          }
          const local = name(specifier.local), exported = name(specifier.exported), binding = scope.getBinding(local);
          requireThat(binding, 'UNKNOWN_LOCAL_EXPORT', `${node.file} ${local}`);
          requireThat(exported !== 'default', 'UNSUPPORTED_LOCAL_DEFAULT_ALIAS', node.file);
          requireThat(!(['let', 'var'].includes(binding.kind) && local !== exported),
            'UNSUPPORTED_MUTABLE_ALIAS', `${node.file} ${local}`);
        }
      }
    }
    nodes.set(node.file, node); asts.set(node.file, ast); scopes.set(node.file, scope);
  }
  requireThat(nodes.has(graph.entry), 'MISSING_ORIGINAL_ENTRY', graph.entry);
  for (const node of graph.nodes) for (const edge of node.edges) {
    if (edge.external) {
      requireThat(t.manifest.external.includes(edge.source) && edge.target === edge.source,
        'UNKNOWN_PROVIDER_REFERENCE', edge.source);
    } else {
      requireThat(nodes.has(edge.target), 'MISSING_STAR_TARGET', edge.target);
      requireThat(graph.originalResolutions.some(row => row.importer === node.file &&
        row.specifier === edge.source && row.id === edge.target), 'RESOLVER_TARGET_SUBSTITUTION', edge.source);
    }
  }
  const visited = new Set();
  function visit(file) {
    if (visited.has(file)) return; visited.add(file);
    for (const edge of nodes.get(file).edges) if (!edge.external) visit(edge.target);
  }
  visit(graph.entry); requireThat(visited.size === nodes.size, 'UNREACHABLE_UNPLANNED_SOURCE', visited.size);
  const provenance = t.base.esmProvenance(t, graph), proofs = [];
  for (const node of graph.nodes) {
    const module = provenance.modules.get(node.file), scope = scopes.get(node.file);
    for (const [exported, value] of module.explicit) {
      requireThat(!value.local || scope.getBinding(value.local), 'UNKNOWN_ORIGIN_BINDING', `${node.file} ${exported}`);
      const origin = provenance.binding(node.file, exported);
      requireThat(origin && origin !== 'AMBIGUOUS', 'UNRESOLVED_EXPLICIT_EXPORT', `${node.file} ${exported}`);
    }
    for (const imported of module.imports.values()) {
      requireThat(nodes.has(imported.module), 'UNPROVED_PROVIDER_BINDING', imported.module);
      const origin = provenance.binding(imported.module, imported.name);
      requireThat(origin && origin !== 'AMBIGUOUS', 'UNRESOLVED_IMPORT_ORIGIN', `${node.file} ${imported.name}`);
    }
    const proof = provenance.exports(node.file);
    for (const { origin } of proof.bindings)
      requireThat(nodes.has(origin.module) && (origin.binding === '*namespace*' ||
        scopes.get(origin.module).getBinding(origin.binding)), 'UNKNOWN_RESOLVED_ORIGIN', JSON.stringify(origin));
    proofs.push({ file: node.file, ...proof });
  }
  return { nodes, asts, provenance, proofs };
}
export function correctStars(t, graph, output) {
  const checked = validateOriginalGraph(t, graph), nodes = [], edits = [], bindings = [];
  for (const node of graph.nodes) {
    const module = checked.provenance.modules.get(node.file), forwarded = new Set();
    const originalAst = checked.asts.get(node.file);
    const transformed = t.babel.transformFromAstSync(originalAst, node.code, {
      filename: node.file, sourceFileName: node.file, configFile: false, babelrc: false, sourceMaps: true,
      inputSourceMap: node.inputMap,
      plugins: [() => ({ visitor: { ExportAllDeclaration(path) {
        const old = path.node, edge = node.edges.find(edge => edge.source === old.source.value);
        const selected = [], omitted = [];
        for (const candidate of checked.provenance.names(edge.target)) {
          const origin = checked.provenance.binding(node.file, candidate);
          const targetOrigin = checked.provenance.binding(edge.target, candidate);
          if (candidate === 'default' || module.explicit.has(candidate) || forwarded.has(candidate) ||
              !origin || origin === 'AMBIGUOUS' || !targetOrigin || targetOrigin === 'AMBIGUOUS') {
            omitted.push(candidate); continue;
          }
          requireThat(JSON.stringify(origin) === JSON.stringify(targetOrigin),
            'FORWARDING_ORIGIN_SUBSTITUTION', `${node.file} ${candidate}`);
          requireThat(t.babel.types.isValidIdentifier(candidate), 'UNSUPPORTED_EXPORTED_STRING_NAME', candidate);
          forwarded.add(candidate); selected.push({ name: candidate, origin, via: edge.target });
        }
        const source = () => t.babel.types.cloneNode(old.source, true);
        const imported = t.babel.types.importDeclaration([], source());
        t.babel.types.inherits(imported, old);
        const replacement = [imported];
        if (selected.length) {
          const specifiers = selected.map(({ name: exported }) => {
            const id = t.babel.types.identifier(exported);
            id.loc = old.loc;
            return t.babel.types.exportSpecifier(id, t.babel.types.cloneNode(id));
          });
          const forwarded = t.babel.types.exportNamedDeclaration(null, specifiers, source());
          t.babel.types.inherits(forwarded, old); replacement.push(forwarded);
        }
        edits.push({ file: node.file, originalLine: old.loc.start.line, source: old.source.value,
          target: edge.target, selected, omitted, sideEffectImportRetained: true });
        path.replaceWithMultiple(replacement); path.skip();
      } } })],
    });
    const codeFile = join(output, 'transformed', relative(graph.root, node.file));
    write(codeFile, transformed.code + '\n'); receipt(codeFile + '.map', transformed.map);
    const ast = parse(t, transformed.code, node.file);
    const edges = references(t, ast).map(reference => {
      const original = node.edges.find(edge => edge.source === reference.source && edge.kind === reference.kind);
      requireThat(original, 'GENERATED_UNKNOWN_EDGE', reference.source); return { ...original };
    });
    const row = { ...node, code: transformed.code + '\n', inputMap: transformed.map, edges,
      transformed: { code: t.base.pin(codeFile), map: t.base.pin(codeFile + '.map') } };
    nodes.push(row);
    bindings.push({ original: node.input, originalMap: node.incomingMap, ...row.transformed,
      edgesSha256: hash(JSON.stringify(edges)) });
  }
  const corrected = { ...graph, nodes };
  const after = t.base.esmProvenance(t, corrected);
  for (const proof of checked.proofs)
    requireThat(JSON.stringify(proof.bindings) === JSON.stringify(after.exports(proof.file).bindings),
      'REWRITE_BINDING_DIFFERENCE', proof.file);
  const file = join(output, 'rewrite-plan.private.json');
  receipt(file, { sourceProofs: checked.proofs, edits, bindings, entry: graph.entry });
  return { graph: corrected, edits, proofs: checked.proofs, plan: t.base.pin(file) };
}
export function verifyCorrection(t, correction) {
  requireThat(t.base.pin(correction.plan.file).sha256 === correction.plan.sha256,
    'REWRITE_PLAN_SUBSTITUTION', correction.plan.file);
  const plan = json(correction.plan.file);
  requireThat(plan.bindings.length === correction.graph.nodes.length, 'MISSING_TRANSFORMED_TARGET', 'count');
  const seen = new Set();
  for (const node of correction.graph.nodes) {
    requireThat(!seen.has(node.file), 'DUPLICATE_TRANSFORMED_TARGET', node.file); seen.add(node.file);
    const row = plan.bindings.find(row => row.original.file === node.file);
    requireThat(row && t.base.pin(row.original.file).sha256 === row.original.sha256 &&
      t.base.pin(row.originalMap.file).sha256 === row.originalMap.sha256, 'ORIGINAL_INPUT_DRIFT', node.file);
    requireThat(t.base.pin(row.code.file).sha256 === row.code.sha256 && hash(node.code) === row.code.sha256 &&
      t.base.pin(row.map.file).sha256 === row.map.sha256 &&
      hash(JSON.stringify(json(row.map.file))) === hash(JSON.stringify(node.inputMap)) &&
      hash(JSON.stringify(node.edges)) === row.edgesSha256, 'TRANSFORMED_SUBSTITUTION', node.file);
  }
  return plan;
}
export function fixtures(base) {
  const original = base.fixtureDefinitions();
  return [
    ...original.filter(row => ['ambiguous-stars', 'ambiguous-copied-bindings', 'diamond-same-binding'].includes(row.name)),
    { name: 'explicit-override-lexical-order', files: {
      'entry.js': `import './before.js';export * from './left.js';import './between.js';
export {winner} from './right.js';export * from './right.js';import './after.js';`,
      'left.js': `TRACE.push('left');export const winner='L',onlyL='L';`,
      'right.js': `TRACE.push('right');export const winner='R',onlyR='R';`,
      'before.js': `TRACE.push('before');`,
      'between.js': `TRACE.push('between');`,
      'after.js': `TRACE.push('after');`,
    }, observe: async ns => ({ winner: ns.winner, onlyL: ns.onlyL, onlyR: ns.onlyR }) },
    { name: 'all-ambiguous-side-effects', files: {
      'entry.js': `export * from './a.js';export * from './b.js';`,
      'a.js': `TRACE.push('A');export const collision='A';`,
      'b.js': `TRACE.push('B');export const collision='B';`,
    }, observe: async ns => ({ names: Object.keys(ns).sort() }) },
    { name: 'star-cycle-live', files: {
      'entry.js': `export * from './a.js';`,
      'a.js': `import {read} from './b.js';export * from './b.js';TRACE.push('A');
export let count=1;export function increment(){count++;}export const peer=()=>read();export const readA=()=>count;`,
      'b.js': `import {readA} from './a.js';export * from './a.js';TRACE.push('B');export const read=()=>readA()+10;`,
    }, observe: async ns => { const before = ns.count; ns.increment(); return { before, after: ns.count, peer: ns.peer() }; } },
    { name: 'star-cycle-no-origin', files: {
      'entry.js': `export * from './a.js';`,
      'a.js': `export * from './b.js';TRACE.push('A');`,
      'b.js': `export * from './a.js';TRACE.push('B');`,
    }, observe: async ns => ({ names: Object.keys(ns).sort() }) },
    { name: 'default-exclusion-and-aliases', files: {
      'entry.js': `export * from './leaf.js';export * from './aliases.js';export * as space from './leaf.js';`,
      'leaf.js': `TRACE.push('leaf');export default function singleton(){return 'default';}export const named='named';`,
      'aliases.js': `export {default,default as Alias,default as Also} from './leaf.js';export * as ns from './leaf.js';`,
    }, observe: async ns => ({ noDefault: !Object.hasOwn(ns, 'default'), same: ns.Alias === ns.Also &&
      ns.Alias === ns.space.default && ns.Alias === ns.ns.default, value: ns.Alias(), named: ns.named }) },
    { name: 'static-dynamic-extension-identity', files: {
      'entry.js': `import {token as a} from './same.ts';import {token as b} from './same.js';export * from './same.ts';
export async function run(){const lazy=await import('./lazy.js');return {same:a===lazy.token,distinct:a!==b&&b===lazy.other,
again:lazy===await import('./lazy.js')};}`,
      'same.ts': `TRACE.push('TS');export const token={kind:'TS'};`,
      'same.js': `TRACE.push('JS');export const token={kind:'JS'};`,
      'lazy.js': `export * from './same.ts';export {token as other} from './same.js';TRACE.push('lazy');`,
    }, observe: async ns => ns.run() },
    { name: 'unicode-forwarding-map', files: {
      'entry.ts': `// 原始星号 😀\nexport * from './x.js';\nimport './side.js';\nexport * from './y.js';\n\nexport const text='中文 😀 é';`,
      'x.js': `export const collision='X',onlyX='x';`,
      'y.js': `export const collision='Y',onlyY='y';`,
      'side.js': `TRACE.push('side');`,
    }, observe: async ns => ({ text: ns.text, names: Object.keys(ns).sort() }) },
  ];
}
function descriptor(value) {
  return { entry: value.entry, chunks: value.chunks, edgeProof: value.edgeProof };
}
async function execute(t, graph, converted, fixture) {
  const loader = new t.base.PrototypeLoader(t, converted.chunks.map(row => row.output.file));
  try {
    const namespace = await loader.load(converted.entry);
    const result = JSON.parse(JSON.stringify(await fixture.observe(namespace)));
    const initial = { names: Object.keys(namespace).sort(), result, trace: [...loader.trace] };
    // Every selected tiny module is inspected, including modules not exported by the barrel.
    for (const file of graph.nodes.map(node => node.file))
      if (converted.plan?.has(file)) await loader.load(converted.plan.get(file));
    const expected = t.base.esmProvenance(t, graph);
    const moduleProofs = converted.plan ? graph.nodes.map(node => ({
      file: node.file, ...t.base.convertedProvenance(loader, graph,
        { ...converted, entry: converted.plan.get(node.file) }, expected.exports(node.file)),
    })) : [];
    return { observation: initial, moduleProofs,
      image: t.base.memory(), executions: [...loader.records].map(([file, row]) => ({ file, executions: row.executions })) };
  } catch (error) {
    return { observation: { error: { code: error.code, name: error.name, message: error.message }, trace: [...loader.trace] },
      errorStack: error.stack, moduleProofs: [], image: t.base.memory() };
  }
}
export async function compareFixture(t, root, fixture) {
  const base = join(root, fixture.name), graph = await makeGraph(t, base, fixture.files);
  const correction = correctStars(t, graph, base);
  verifyCorrection(t, correction);
  const baseline = await t.base.baseline(t, graph, join(base, 'baseline'));
  const raw = await t.base.convert(t, graph, join(base, 'raw'));
  const corrected = await t.base.convert(t, correction.graph, join(base, 'corrected'));
  const first = await execute(t, graph, baseline, fixture), second = await execute(t, graph, raw, fixture);
  const third = await execute(t, graph, corrected, fixture);
  const same = value => JSON.stringify(value.observation) === JSON.stringify(first.observation);
  const result = { name: fixture.name, baseline: { ...descriptor(baseline), ...first },
    raw: { ...descriptor(raw), ...second }, corrected: { ...descriptor(corrected), ...third },
    rawMatches: same(second) && second.moduleProofs.length === graph.nodes.length &&
      second.moduleProofs.every(row => row.matches),
    correctedMatches: same(third) && !third.observation.error && third.moduleProofs.length === graph.nodes.length &&
      third.moduleProofs.every(row => row.matches),
    originalGraph: graph.nodes.map(({ code, inputMap, ...node }) => node),
    originalResolutions: graph.originalResolutions, correction: correction.plan, edits: correction.edits,
    originalModuleProofs: correction.proofs, image: t.base.memory() };
  receipt(join(base, 'result.private.json'), result);
  requireThat(result.correctedMatches, 'CORRECTED_SEMANTICS_OR_PROVENANCE_MISMATCH', fixture.name);
  return { result, graph, correction };
}
export function mapProof(t, codeFile, mapFile, token, original, line, observeUnmapped = false) {
  const code = read(codeFile), offset = code.indexOf(token); requireThat(offset >= 0, 'MAP_TOKEN_MISSING', token);
  const prefix = code.slice(0, offset).split('\n');
  const consumer = new t.SourceMapConsumer(json(mapFile));
  const origin = consumer.originalPositionFor({ line: prefix.length, column: prefix.at(-1).length });
  if (!origin.source && observeUnmapped) return {
    code: t.base.pin(codeFile), map: t.base.pin(mapFile), token, expectedOriginal: original, expectedLine: line,
    generated: { line: prefix.length, column: prefix.at(-1).length }, actualOrigin: origin,
    status: 'EMITTED_FORWARDING_MAP_REFUSED', requiredProofPassed: false,
    reason: 'Pinned Rollup generated setter has no source mapping; original converter and maps retained',
  };
  requireThat(origin.source, 'MISSING_MAP_ORIGIN', `${codeFile}:${prefix.length}`);
  const proof = t.parity.canonicalMapOrigin(origin, consumer.sourceContentFor(origin.source), original, line, codeFile);
  requireThat(proof.originalSourceMatches && proof.originalLineMatches && proof.originalContentsHashMatches,
    'CANONICAL_MAP_CHAIN_DIFFERENCE', JSON.stringify(proof));
  return { code: t.base.pin(codeFile), map: t.base.pin(mapFile), token, expectedLine: line,
    status: 'EXACT_CANONICAL_ORIGIN_MATCH', requiredProofPassed: true, ...proof };
}
export async function negatives(t, root, good) {
  const cases = [
    { name: 'provider-star', files: { 'entry.js': `export * from 'vue';` }, code: 'UNKNOWN_PROVIDER_STAR' },
    { name: 'self-star-empty', files: { 'entry.js': `export * from './entry.js';TRACE.push('self');` },
      code: 'SELF_STAR_FROZEN_CONVERTER_UNSUPPORTED' },
    { name: 'unresolved-explicit-cycle', files: {
      'entry.js': `export {missing} from './a.js';`,
      'a.js': `export {missing} from './b.js';`,
      'b.js': `export {missing} from './a.js';`,
    }, code: 'UNRESOLVED_EXPLICIT_EXPORT' },
    { name: 'unproved-default-expression', files: { 'entry.js': `export default 42;` },
      code: 'UNSUPPORTED_DEFAULT_PROVENANCE' },
    { name: 'unproved-local-default-alias', files: { 'entry.js': `const x={};export {x as default};` },
      code: 'UNSUPPORTED_LOCAL_DEFAULT_ALIAS' },
    { name: 'unproved-mutable-alias', files: { 'entry.js': `let x=1;export {x as alias};` },
      code: 'UNSUPPORTED_MUTABLE_ALIAS' },
  ];
  const results = [];
  for (const item of cases) {
    const base = join(root, 'negative', item.name), graph = await makeGraph(t, base, item.files);
    let error;
    try { correctStars(t, graph, base); } catch (caught) { error = caught; }
    requireThat(error?.code === item.code, 'NEGATIVE_CONTROL_FAILED', `${item.name}: ${error?.message}`);
    results.push({ name: item.name, expected: item.code, actual: { code: error.code, message: error.message },
      beforeConversion: true });
  }
  for (const [name, mutate, code] of [
    ['duplicate-source', graph => graph.nodes.push(graph.nodes[0]), 'DUPLICATE_SOURCE_IDENTITY'],
    ['missing-target', graph => graph.nodes.splice(1, 1), 'MISSING_STAR_TARGET'],
    ['code-substitution', graph => { graph.nodes[0].code += '\n'; }, 'SOURCE_SUBSTITUTION'],
    ['map-substitution', graph => { graph.nodes[0].inputMap.sourcesContent[0] = 'substitution'; }, 'INCOMING_MAP_SUBSTITUTION'],
    ['resolver-substitution', graph => { graph.nodes[0].edges[0].target = graph.nodes[2].file; }, 'RESOLVER_TARGET_SUBSTITUTION'],
  ]) {
    const graph = structuredClone(good.graph); mutate(graph);
    let error;
    try { validateOriginalGraph(t, graph); } catch (caught) { error = caught; }
    requireThat(error?.code === code, 'NEGATIVE_CONTROL_FAILED', `${name}: ${error?.message}`);
    results.push({ name, expected: code, actual: { code: error.code, message: error.message }, beforeConversion: true });
  }
  const changed = { ...good.correction, graph: structuredClone(good.correction.graph) };
  changed.graph.nodes[0].code += '\n';
  let error;
  try { verifyCorrection(t, changed); } catch (caught) { error = caught; }
  requireThat(error?.code === 'TRANSFORMED_SUBSTITUTION', 'NEGATIVE_CONTROL_FAILED', 'transformed');
  results.push({ name: 'transformed-substitution', actual: { code: error.code, message: error.message },
    beforeConversion: true });
  receipt(join(root, 'negative-results.private.json'), results); return results;
}
function inventory(t, root) {
  const rows = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name); requireThat(!entry.isSymbolicLink(), 'OUTPUT_SYMLINK', file);
      if (entry.isDirectory()) visit(file);
      else rows.push({ file: relative(root, file), ...t.base.pin(file), relative: relative(root, file) });
      requireThat(rows.length <= 2048, 'TINY_FILE_BOUND', rows.length);
    }
  }
  visit(root);
  requireThat(rows.reduce((sum, row) => sum + row.bytes, 0) <= 16 * 1024 ** 2, 'TINY_OUTPUT_BYTE_BOUND', root);
  return rows.sort((a, b) => a.relative.localeCompare(b.relative));
}
export async function runProbe(root) {
  assert.equal(fs.readdirSync(root).length, 0);
  const startedAt = new Date().toISOString(); write(join(root, 'executor.private.mjs'), read(self));
  const results = [];
  try {
    const t = await loadTools();
    receipt(join(root, 'inputs.private.json'), { self: t.base.pin(self),
      test: t.base.pin(join(workspace, 'scripts/tests/probe-vue3-star-resolution.test.mjs')),
      frozen: FROZEN, tools: t.selected, loadedToolFiles: t.auditToolClosure(), node: t.base.pin(process.execPath) });
    let good, maps;
    for (const fixture of fixtures(t.base)) {
      const result = await compareFixture(t, root, fixture); results.push(result.result);
      if (fixture.name === 'ambiguous-stars') good = result;
      if (fixture.name === 'unicode-forwarding-map') {
        const node = result.correction.graph.nodes.find(node => node.file === result.graph.entry);
        const converted = result.result.corrected.chunks.find(row => row.input.file === node.file);
        maps = [mapProof(t, node.transformed.code.file, node.transformed.map.file, '中文', node.file, 6),
          mapProof(t, converted.output.file, converted.map.file, '中文', node.file, 6),
          mapProof(t, node.transformed.code.file, node.transformed.map.file, 'onlyX', node.file, 2),
          mapProof(t, converted.output.file, converted.map.file, 'onlyX', node.file, 2, true)];
        receipt(join(root, 'map-proofs.private.json'), maps);
      }
    }
    const refused = await negatives(t, root, good);
    const result = { startedAt, finishedAt: new Date().toISOString(),
      status: maps.every(row => row.requiredProofPassed) ? 'TINY_STAR_CORRECTION_MATCH' :
        'TINY_SEMANTICS_MATCH_EMITTED_FORWARDING_MAP_REFUSED', cases: results.map(row => ({
        name: row.name, rawMatches: row.rawMatches, correctedMatches: row.correctedMatches,
        moduleProofs: row.corrected.moduleProofs.length, baseline: row.baseline.observation,
        raw: row.raw.observation, corrected: row.corrected.observation })),
      negativeControls: refused, maps, tools: t.auditToolClosure(), image: t.base.memory(),
      inventory: inventory(t, root), allRequiredMapProofsPassed: maps.every(row => row.requiredProofPassed),
      full194NativeRuntimeAccepted: false };
    receipt(join(root, 'result.private.json'), result); return result;
  } catch (error) {
    receipt(join(root, 'failure.private.json'), { startedAt, finishedAt: new Date().toISOString(),
      completed: results.map(row => row.name), error: { code: error.code, name: error.name, message: error.message, stack: error.stack },
      acceptance: false });
    throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const { values } = parseArgs({ options: { execute: { type: 'boolean' }, output: { type: 'string' } } });
  requireThat(values.execute && values.output, 'EXPLICIT_TINY_EXECUTION_REQUIRED', '--execute --output');
  const root = freshRoot(values.output), result = await runProbe(root);
  console.log(JSON.stringify({ root, status: result.status, cases: result.cases, image: result.image }));
}
