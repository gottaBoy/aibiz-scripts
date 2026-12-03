#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';

const workspace = resolve(import.meta.dirname, '..');
const self = fileURLToPath(import.meta.url);
export const LIMITS = Object.freeze({ modules: 32, bytes: 512 * 1024, outputs: 256,
  outputBytes: 4 * 1024 ** 2, rssKiB: 448 * 1024, vmMs: 1000, steps: 20000 });
export const FROZEN = Object.freeze({
  'scripts/build-vue3-components-linked-candidate.mjs': 'ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706',
  'scripts/tests/build-vue3-components-linked-candidate.test.mjs': '96f085c2bf5afe41be7b1f84b79cd11b70f565f2b06b17e7b849e49d4838bd68',
  'scripts/docs/L02-LINKED-CANDIDATE-20261203.md': '8c587b3c4045ce92994172993dbe1cf832e7c8204e8d92d1661906b6a0aac877',
  'scripts/records/l02-linked-candidate-20261203.json': 'fa991462f9099e3377b15636eebf589df77ef336770dd92969fd3dacaee83c87',
});
const BASIS = '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json';
const BASIS_HASH = '0eaabb72b211e5c77f794f7635df2211c56b4efefa8a5520e4cc80e9b2e25bb1';
const hash = value => createHash('sha256').update(value).digest('hex');
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const local = (from, to) => {
  const value = relative(dirname(from), to).split(sep).join('/');
  return value.startsWith('.') ? value : './' + value;
};
const inside = (root, file) => {
  const value = relative(root, file);
  return value === '' || (!isAbsolute(value) && value !== '..' && !value.startsWith('..' + sep));
};
export function pin(file) {
  const real = fs.realpathSync(file), bytes = fs.statSync(real).size, digest = createHash('sha256');
  const fd = fs.openSync(real, 'r'), buffer = Buffer.alloc(65536);
  try {
    let count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) digest.update(buffer.subarray(0, count));
  } finally { fs.closeSync(fd); }
  return { file: real, bytes, sha256: digest.digest('hex') };
}
function write(file, body) {
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, body, { flag: 'wx', mode: 0o600 });
}
function receipt(file, body) { write(file, JSON.stringify(body, null, 2) + '\n'); }
export function assertFrozen() {
  for (const [file, expected] of Object.entries(FROZEN))
    assert.equal(pin(join(workspace, file)).sha256, expected, `FROZEN_DRIFT: ${file}`);
}
export function memory() {
  const status = read('/proc/self/status');
  const rssKiB = Number(status.match(/^VmRSS:\s+(\d+)/m)[1]);
  const hwmKiB = Number(status.match(/^VmHWM:\s+(\d+)/m)[1]);
  assert.ok(Math.max(rssKiB, hwmKiB) <= LIMITS.rssKiB, 'LIGHT_RSS_LIMIT');
  return { rssKiB, hwmKiB, heapUsed: process.memoryUsage().heapUsed };
}
export function freshRoot(file) {
  const root = resolve(file);
  assert.equal(dirname(root), fs.realpathSync(join(workspace, '.artifacts')));
  assert.match(basename(root), /^l02-module-preservation-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(root), false, 'OUTPUT_NOT_FRESH');
  fs.mkdirSync(root, { mode: 0o700 });
  return root;
}
export async function tools() {
  assertFrozen();
  const heap = process.execArgv.find(value => value.startsWith('--max-old-space-size='))?.split('=')[1];
  assert.ok(heap && Number(heap) <= 192, 'EXPLICIT_LIGHT_HEAP_AT_MOST_192_REQUIRED');
  const file = join(workspace, BASIS);
  assert.equal(pin(file).sha256, BASIS_HASH);
  const manifest = json(file), selected = [], used = new Map(), deniedOptionalToolRequires = [];
  const seals = new Map(manifest.files.map(row => [row.file, row])), roots = [];
  assert.equal(fs.realpathSync(process.execPath), manifest.node.file, 'PINNED_NODE_PATH_REQUIRED');
  assert.equal(pin(process.execPath).sha256, manifest.node.sha256, 'PINNED_NODE_DRIFT');
  function auditClosure(req, entry) {
    const seen = new Set();
    function visit(module) {
      if (!module || seen.has(module.id)) return; seen.add(module.id);
      const file = fs.realpathSync(module.filename), seal = seals.get(file);
      assert.ok(seal, `UNSEALED_LOADED_TOOL: ${file}`);
      const current = pin(file); assert.equal(current.sha256, seal.sha256, `LOADED_TOOL_DRIFT: ${file}`);
      used.set(file, current); module.children.forEach(visit);
    }
    visit(req.cache[entry]);
  }
  function load(name) {
    const row = manifest.toolEntries.find(item => item.name === name);
    assert.ok(row, `UNPINNED_TOOL: ${name}`);
    const entry = pin(row.entry); assert.equal(entry.sha256, row.entrySha256);
    selected.push({ name, ...entry });
    const req = createRequire(row.entry), original = Module._resolveFilename;
    let value;
    Module._resolveFilename = function (specifier, parent, ...rest) {
      const found = Reflect.apply(original, this, [specifier, parent, ...rest]);
      if (Module.isBuiltin(found)) return found;
      if (!seals.has(fs.realpathSync(found))) {
        deniedOptionalToolRequires.push({ specifier, parent: parent?.filename, resolved: found });
        const error = new Error(`UNSEALED_TOOL_REQUIRE_REFUSED: ${found}`); error.code = 'MODULE_NOT_FOUND'; throw error;
      }
      return found;
    };
    try { value = req(row.entry); } finally { Module._resolveFilename = original; }
    roots.push([req, row.entry]); auditClosure(req, row.entry); return value;
  }
  const result = { manifest, selected, rollup: load('rollup'), babel: load('@babel/core'),
    resolver: load('@rollup/plugin-node-resolve'), commonjs: load('@rollup/plugin-commonjs'),
    json: load('@rollup/plugin-json'), sass: load('sass') };
  const map = manifest.manifests.find(item => item.name === 'source-map-js');
  const entry = createRequire(map.file).resolve(map.root);
  const mapPin = manifest.files.find(item => item.file === entry);
  assert.ok(mapPin); assert.equal(pin(entry).sha256, mapPin.sha256);
  result.SourceMapConsumer = createRequire(entry)(entry).SourceMapConsumer;
  auditClosure(createRequire(entry), entry);
  roots.push([createRequire(entry), entry]);
  selected.push({ name: 'source-map-js', ...pin(entry) });
  const linked = await import('./build-vue3-components-linked-candidate.mjs');
  linked.assertFrozen();
  const parity = await import('./probe-vue3-linker-parity.mjs');
  return { ...result, linked, parity, deniedOptionalToolRequires,
    auditToolClosure() {
      for (const [req, entry] of roots) auditClosure(req, entry);
      return [...used.values()].sort((a, b) => a.file.localeCompare(b.file));
    } };
}
function parse(babel, code, filename) {
  return babel.parseSync(code, { filename, configFile: false, babelrc: false, sourceType: 'module' });
}
function name(node) { return node.name ?? node.value; }
function normalizeMap(map, file, parity) {
  return parity.normalizeMap(typeof map === 'string' ? JSON.parse(map) : map, file);
}
export function fixtureDefinitions() {
  return [
    { name: 'cycle-live-order', files: {
      'entry.ts': `export {count,increment,peer} from './a.js'; import './side.js';`,
      'a.js': `import {getB} from './b.js';TRACE.push('A');export let count=1;
export function increment(){count++;}export const peer=()=>getB();export const getA=()=>count;`,
      'b.js': `import {getA} from './a.js';TRACE.push('B');export const getB=()=>getA()+10;`,
      'side.js': `TRACE.push('side');`,
    }, observe: async ns => { const before = ns.count; ns.increment(); return { before, after: ns.count, peer: ns.peer() }; } },
    { name: 'diamond-same-binding', files: {
      'entry.js': `export * from './left.js';export * from './right.js';`,
      'left.js': `export {value,increment} from './shared.js';`,
      'right.js': `export * from './shared.js';`,
      'shared.js': `TRACE.push('shared');export let value=3;export function increment(){value++;}`,
    }, observe: async ns => { const before = ns.value; ns.increment(); return { before, after: ns.value }; } },
    { name: 'ambiguous-stars', files: {
      'entry.js': `export * from './x.js';export * from './y.js';`,
      'x.js': `export const collision='X',onlyX='x';`,
      'y.js': `export const collision='Y',onlyY='y';`,
    }, observe: async ns => ({ collision: ns.collision ?? null, onlyX: ns.onlyX, onlyY: ns.onlyY }) },
    { name: 'ambiguous-copied-bindings', files: {
      'entry.js': `export * from './left.js';export * from './right.js';`,
      'left.js': `import {object} from './shared.js';export const copy=object;`,
      'right.js': `import {object} from './shared.js';export const copy=object;`,
      'shared.js': `TRACE.push('shared');export const object={id:1};`,
    }, observe: async ns => ({ copy: ns.copy ?? null }) },
    { name: 'explicit-star-override', files: {
      'entry.js': `export * from './x.js';export * from './y.js';export {collision} from './x.js';`,
      'x.js': `export const collision='X',onlyX='x';`,
      'y.js': `export const collision='Y',onlyY='y';`,
    }, observe: async ns => ({ collision: ns.collision, onlyX: ns.onlyX, onlyY: ns.onlyY }) },
    { name: 'namespace-default-alias', files: {
      'entry.js': `export {default,default as alias,token as renamed} from './value.js';export * as space from './value.js';`,
      'value.js': `TRACE.push('value');export const token={text:'中文 😀 é'};export default token;`,
    }, observe: async ns => ({ same: ns.default === ns.alias && ns.default === ns.renamed &&
      ns.default === ns.space.default && ns.default === ns.space.token, text: ns.default.text }) },
    { name: 'shared-static-dynamic', files: {
      'entry.js': `import {token} from './shared.js';export async function run(){const d=await import('./lazy.js');
return {same:token===d.token&&token===d.space.token,text:d.token.text};}`,
      'lazy.js': `export {token} from './shared.js';export * as space from './shared.js';TRACE.push('lazy');`,
      'shared.js': `TRACE.push('shared');export const token={text:'唯一 😀'};`,
    }, observe: async ns => ns.run() },
    { name: 'dynamic-cross-cycle', files: {
      'entry.js': `export const token={id:1};export async function run(){const b=await import('./b.js');
return {same:token===await b.back(),again:b===await import('./b.js')};}TRACE.push('entry');`,
      'b.js': `TRACE.push('B');export async function back(){return (await import('./entry.js')).token;}`,
    }, observe: async ns => ns.run() },
    { name: 'import-only-and-extension-identity', files: {
      'entry.js': `import './side.js';import {token as a} from './same.ts';import {token as b} from './same.js';
export const distinct=a!==b;export {text} from './unicode.js';`,
      'side.js': `TRACE.push('side');`,
      'same.ts': `TRACE.push('ts');export const token={};`,
      'same.js': `TRACE.push('js');export const token={};`,
      'unicode.js': `// original first line\n\nexport const text='中文 😀 é " \\\\';`,
    }, observe: async ns => ({ distinct: ns.distinct, text: ns.text }) },
  ];
}
export async function describeGraph(t, entry, root, allowed) {
  const nodes = new Map(), oracle = t.linked.resolverOracle(t.manifest, file => {
    assert.ok(allowed.has(file), `UNPLANNED_RESOLVER_INPUT: ${file}`);
  });
  let bytes = 0;
  async function visit(file) {
    file = fs.realpathSync(file);
    if (nodes.has(file)) return;
    assert.ok(inside(root, file) && allowed.has(file), `GRAPH_ESCAPE: ${file}`);
    assert.ok(nodes.size < LIMITS.modules, 'TINY_MODULE_BOUND');
    const code = read(file); bytes += Buffer.byteLength(code);
    assert.ok(bytes <= LIMITS.bytes, 'TINY_INPUT_BOUND');
    const ast = parse(t.babel, code, file), edges = [];
    t.babel.traverse(ast, {
      ImportDeclaration(p) { edges.push({ source: p.node.source.value, kind: 'static' }); },
      ExportNamedDeclaration(p) { if (p.node.source) edges.push({ source: p.node.source.value, kind: 'static' }); },
      ExportAllDeclaration(p) { edges.push({ source: p.node.source.value, kind: 'static' }); },
      CallExpression(p) {
        if (p.node.callee.type === 'Import') {
          assert.equal(p.node.arguments.length, 1);
          assert.equal(p.node.arguments[0].type, 'StringLiteral', 'NONLITERAL_DYNAMIC_UNSUPPORTED');
          edges.push({ source: p.node.arguments[0].value, kind: 'dynamic' });
        }
        assert.ok(!(p.node.callee.name === 'require' && !p.scope.getBinding('require')),
          'RESIDUAL_UNSHADOWED_REQUIRE');
      },
      AwaitExpression(p) { assert.ok(p.getFunctionParent(), 'TOP_LEVEL_AWAIT_UNSUPPORTED'); },
    });
    const row = { file, input: pin(file), code, edges };
    nodes.set(file, row);
    for (const edge of edges) {
      if (t.manifest.external.includes(edge.source)) { edge.target = edge.source; edge.external = true; }
      else { edge.target = (await oracle.resolve(edge.source, file)).id; edge.external = false; await visit(edge.target); }
    }
  }
  try { await visit(entry); } finally { oracle.close(); }
  return { entry: fs.realpathSync(entry), root, nodes: [...nodes.values()], originalResolutions: oracle.decisions };
}
export function esmProvenance(t, graph) {
  const modules = new Map();
  for (const node of graph.nodes) {
    const ast = parse(t.babel, node.code, node.file), imports = new Map(), explicit = new Map(), stars = [];
    const edge = source => {
      const found = node.edges.find(item => item.source === source);
      assert.ok(found, `MISSING_EXPORT_PROOF_EDGE: ${source}`);
      return found.target;
    };
    for (const item of ast.program.body) {
      if (item.type === 'ImportDeclaration') for (const spec of item.specifiers)
        imports.set(spec.local.name, { module: edge(item.source.value),
          name: spec.type === 'ImportNamespaceSpecifier' ? '*' :
            spec.type === 'ImportDefaultSpecifier' ? 'default' : name(spec.imported) });
      if (item.type === 'ExportAllDeclaration') stars.push(edge(item.source.value));
      if (item.type === 'ExportDefaultDeclaration') explicit.set('default', { local:
        item.declaration.id?.name ?? '*default*' });
      if (item.type === 'ExportNamedDeclaration') {
        if (item.declaration) for (const binding of Object.keys(t.babel.types.getOuterBindingIdentifiers(item.declaration)))
          explicit.set(binding, { local: binding });
        for (const spec of item.specifiers) explicit.set(name(spec.exported), item.source
          ? { module: edge(item.source.value), name: spec.type === 'ExportNamespaceSpecifier' ? '*' : name(spec.local) }
          : { local: name(spec.local) });
      }
    }
    modules.set(node.file, { imports, explicit, stars });
  }
  function names(file, seen = new Set()) {
    if (seen.has(file)) return new Set();
    const next = new Set(seen).add(file), module = modules.get(file);
    assert.ok(module, `PROVIDER_STAR_PROOF_UNSUPPORTED: ${file}`);
    const out = new Set(module.explicit.keys());
    for (const target of module.stars) for (const value of names(target, next)) if (value !== 'default') out.add(value);
    return out;
  }
  function binding(file, exported, seen = new Set()) {
    if (exported === '*') return { module: file, binding: '*namespace*' };
    const key = file + '\0' + exported; if (seen.has(key)) return null;
    const next = new Set(seen).add(key), module = modules.get(file);
    if (!module) {
      assert.ok(t.manifest.external.includes(file), `MISSING_ESM_MODULE: ${file}`);
      return { module: file, binding: exported };
    }
    let value = module.explicit.get(exported);
    if (value) {
      if (value.local) value = module.imports.get(value.local) ?? { origin: { module: file, binding: value.local } };
      return value.origin ?? binding(value.module, value.name, next);
    }
    if (exported === 'default') return null;
    let resolved = null;
    for (const target of module.stars) {
      const candidate = binding(target, exported, next);
      if (candidate === 'AMBIGUOUS') return candidate;
      if (candidate) {
        if (resolved && JSON.stringify(resolved) !== JSON.stringify(candidate)) return 'AMBIGUOUS';
        resolved = candidate;
      }
    }
    return resolved;
  }
  return { modules, names, binding, exports(file = graph.entry) {
    const found = [], ambiguous = [];
    for (const exported of [...names(file)].sort()) {
      const origin = binding(file, exported);
      if (origin === 'AMBIGUOUS') ambiguous.push(exported);
      else if (origin) found.push({ name: exported, origin });
    }
    return { bindings: found, ambiguous };
  } };
}
export function planOutputs(graph, root) {
  const outputs = new Map(), seen = new Set();
  for (const node of graph.nodes) {
    const file = join(root, 'modules', relative(graph.root, node.file) + '.system.js');
    assert.ok(inside(root, file), 'OUTPUT_ESCAPE');
    assert.ok(!seen.has(file), 'DUPLICATE_PLANNED_OUTPUT'); seen.add(file);
    assert.ok(!outputs.has(node.file), 'DUPLICATE_MODULE_IDENTITY'); outputs.set(node.file, file);
  }
  return outputs;
}
export function validateOutputs(plan, rows) {
  const expected = new Set(plan.values()), actual = new Set();
  assert.equal(expected.size, plan.size, 'DUPLICATE_PLANNED_OUTPUT');
  assert.ok(rows.length <= LIMITS.outputs, 'TINY_OUTPUT_COUNT_BOUND');
  for (const row of rows) {
    assert.ok(expected.has(row.output.file), 'UNPLANNED_OUTPUT');
    assert.ok(!actual.has(row.output.file), 'DUPLICATE_ACTUAL_OUTPUT'); actual.add(row.output.file);
    assert.equal(pin(row.output.file).sha256, row.output.sha256, 'OUTPUT_HASH_DRIFT');
    assert.equal(row.map.file, row.output.file + '.map', 'OUTPUT_MAP_IDENTITY');
    assert.equal(pin(row.map.file).sha256, row.map.sha256, 'OUTPUT_MAP_DRIFT');
  }
  assert.equal(actual.size, expected.size, 'MISSING_PLANNED_OUTPUT');
  assert.ok(rows.reduce((sum, row) => sum + row.output.bytes + row.map.bytes, 0) <= LIMITS.outputBytes,
    'TINY_OUTPUT_BYTE_BOUND');
}
function sourceLoad(t, graph) {
  const nodes = new Map(graph.nodes.map(node => [node.file, node]));
  return { name: 'exact-owned-source-and-map', load(file) {
    const node = nodes.get(file); assert.ok(node, `UNPLANNED_MODULE_LOAD: ${file}`);
    const transformed = t.babel.transformSync(node.code, { filename: file, sourceFileName: file,
      configFile: false, babelrc: false, sourceMaps: true, inputSourceMap: node.inputMap ?? false });
    return { code: transformed.code, map: transformed.map };
  } };
}
function resolveEdge(t, graph, source, importer) {
  assert.ok(importer);
  const node = graph.nodes.find(item => item.file === importer);
  const edge = node?.edges.find(item => item.source === source ||
    (isAbsolute(source) && item.target === source));
  assert.ok(edge, `UNKNOWN_GRAPH_REFERENCE: ${source} from ${importer}`);
  return edge;
}
export async function baseline(t, graph, root) {
  const warnings = [], resolutions = [], bundle = await t.rollup.rollup({ input: graph.entry,
    external: id => t.manifest.external.includes(id),
    preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
    plugins: [sourceLoad(t, graph), { name: 'observe-real-baseline-resolution', async resolveId(source, importer, options) {
      if (!importer) return null;
      const edge = resolveEdge(t, graph, source, importer);
      const actual = await this.resolve(source, importer, { ...options, skipSelf: true });
      assert.ok(actual && actual.id === edge.target && Boolean(actual.external) === edge.external,
        'UNPLANNED_REAL_BASELINE_RESOLUTION');
      resolutions.push({ source, importer, id: actual.id, external: Boolean(actual.external) }); return actual;
    } }, (t.json.default ?? t.json)(),
    t.resolver.nodeResolve({ browser: false, extensions: ['.cjs', '.mjs', '.js', '.ts', '.tsx'] }),
    (t.commonjs.default ?? t.commonjs)()], onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
      assert.notEqual(warning.code, 'UNRESOLVED_IMPORT'); } });
  try {
    const emitted = await bundle.write({ format: 'system', dir: root, sourcemap: true,
      entryFileNames: 'entry.system.js', chunkFileNames: 'chunks/[name]-[hash].system.js' });
    const chunks = emitted.output.filter(row => row.type === 'chunk');
    const entry = chunks.find(row => row.facadeModuleId === graph.entry); assert.ok(entry);
    return { entry: join(root, entry.fileName), warnings, resolutions, chunks: chunks.map(row => ({
      output: pin(join(root, row.fileName)), map: pin(join(root, row.fileName + '.map')),
      imports: row.imports, dynamicImports: row.dynamicImports, exports: row.exports })) };
  } finally { await bundle.close(); }
}
async function originalDayjsBaseline(t, graph, bridge, source, root) {
  const warnings = [], nodes = new Map(graph.nodes.map(node => [node.file, node]));
  const bundle = await t.rollup.rollup({ input: graph.entry,
    preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
    external: id => t.manifest.external.includes(id),
    plugins: [{ name: 'exact-original-dayjs-and-owned-wrappers',
      resolveId(specifier, importer) {
        if (!importer || importer.startsWith('\0') || importer === source.file) return null;
        const edge = nodes.get(importer)?.edges.find(edge => edge.source === specifier);
        if (!edge) return null;
        return edge.target === bridge.entry ? source.file : { id: edge.target, external: edge.external };
      },
      load(file) {
        if (file.startsWith('\0') || file === source.file + '?commonjs-entry') return null;
        if (file === source.file) { assert.equal(pin(file).sha256, source.sha256); return null; }
        const node = nodes.get(file); assert.ok(node && !inside(dirname(bridge.entry), file),
          `ORIGINAL_CJS_BASELINE_ESCAPE: ${file}`);
        const result = t.babel.transformSync(node.code, { filename: file, sourceFileName: file,
          configFile: false, babelrc: false, sourceMaps: true });
        return { code: result.code, map: result.map };
      } },
    (t.json.default ?? t.json)(),
    t.resolver.nodeResolve({ browser: false, extensions: ['.cjs', '.mjs', '.js', '.ts', '.tsx'] }),
    (t.commonjs.default ?? t.commonjs)()],
    onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
      assert.notEqual(warning.code, 'UNRESOLVED_IMPORT'); } });
  try {
    const emitted = await bundle.write({ format: 'system', dir: root, sourcemap: true,
      entryFileNames: 'entry.system.js', chunkFileNames: 'chunks/[name]-[hash].system.js' });
    const chunks = emitted.output.filter(row => row.type === 'chunk');
    const entry = chunks.find(row => row.facadeModuleId === graph.entry);
    assert.ok(entry);
    return { entry: join(root, entry.fileName), originalInstalledCjsBaseline: true, warnings,
      chunks: chunks.map(row => ({ output: pin(join(root, row.fileName)), map: pin(join(root, row.fileName + '.map')),
        imports: row.imports, dynamicImports: row.dynamicImports, exports: row.exports })) };
  } finally { await bundle.close(); }
}
export async function convert(t, graph, root) {
  const plan = planOutputs(graph, root), rows = [], ids = t.parity.providerIds(t.manifest.external);
  for (const node of graph.nodes) {
    const destination = plan.get(node.file), warnings = [], resolutions = [];
    const bundle = await t.rollup.rollup({ input: node.file, treeshake: false,
      preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
      plugins: [sourceLoad(t, { nodes: [node] }), { name: 'exact-graph-deferred-links',
        resolveId(source, importer) {
          if (!importer) return null;
          const edge = resolveEdge(t, graph, source, importer);
          const id = edge.external ? ids.forward.get(edge.target) : edge.target;
          assert.ok(edge.external || plan.has(id), 'MISSING_INTERNAL_PLAN');
          resolutions.push({ source, kind: edge.kind, classification: edge.external ? 'provider' : 'owned-module', id });
          return { id, external: true };
        } }], onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
          assert.notEqual(warning.code, 'UNRESOLVED_IMPORT'); } });
    try {
      const emitted = await bundle.write({ format: 'system', file: destination, sourcemap: true,
        paths(id) { return ids.reverse.has(id) ? ids.reverse.get(id) : local(destination, plan.get(id)); } });
      assert.equal(emitted.output.filter(row => row.type === 'chunk').length, 1);
      const chunk = emitted.output.find(row => row.type === 'chunk');
      assert.ok(!chunk.code.includes(t.parity.PROVIDER_PREFIX), 'PRIVATE_PROVIDER_ID_IN_FINAL');
      rows.push({ input: node.input, output: pin(destination), map: pin(destination + '.map'),
        exports: chunk.exports, imports: chunk.imports, dynamicImports: chunk.dynamicImports, resolutions, warnings });
    } finally { await bundle.close(); }
  }
  validateOutputs(plan, rows);
  const result = { entry: plan.get(graph.entry), plan, chunks: rows };
  result.edgeProof = validateOutputGraph(t, graph, result);
  return result;
}

// This inspector reads emitted code, independently of ESM export declarations.
export function inspectSystem(t, file) {
  const ast = parse(t.babel, read(file), file);
  const statements = ast.program.body.filter(node => node.type !== 'EmptyStatement');
  const registration = statements.find(node => node.type === 'ExpressionStatement' &&
    node.expression.type === 'CallExpression' && node.expression.callee.type === 'MemberExpression' &&
    node.expression.callee.object.name === 'System' && node.expression.callee.property.name === 'register')?.expression;
  assert.ok(registration && registration.arguments.length === 2, 'ONE_ANONYMOUS_SYSTEM_REGISTER_REQUIRED');
  assert.equal(statements.length, 1, 'UNSUPPORTED_SYSTEM_TOPLEVEL');
  const dependencies = registration.arguments[0].elements.map(node => {
    assert.equal(node.type, 'StringLiteral'); return node.value;
  });
  const declaration = registration.arguments[1], publish = declaration.params[0]?.name;
  const returned = declaration.body.body.find(node => node.type === 'ReturnStatement')?.argument;
  assert.equal(returned?.type, 'ObjectExpression', 'SYSTEM_DECLARATION_RETURN');
  const setters = returned.properties.find(node => name(node.key) === 'setters')?.value.elements ?? [];
  assert.equal(setters.length, dependencies.length, 'SYSTEM_SETTER_COUNT');
  const sites = [], imports = [], stars = [], locals = new Map(), parents = new WeakMap(), dynamicImports = [];
  const exportCalls = new Set(), contextName = declaration.params[1]?.name;
  t.babel.traverse(ast, { CallExpression(path) {
    if (typeof publish === 'string' && path.node.callee.type === 'Identifier' &&
        path.node.callee.name === publish && path.scope.getBinding(publish)?.identifier === declaration.params[0])
      exportCalls.add(path.node.start);
    const callee = path.node.callee;
    if (contextName && callee.type === 'MemberExpression' && callee.object.name === contextName &&
        name(callee.property) === 'import' &&
        path.scope.getBinding(contextName)?.identifier === declaration.params[1]) {
      assert.equal(path.node.arguments.length, 1);
      assert.equal(path.node.arguments[0].type, 'StringLiteral', 'SYSTEM_DYNAMIC_NONLITERAL');
      dynamicImports.push(path.node.arguments[0].value);
    }
  } });
  function walk(node, visit, parent) {
    if (!node || typeof node !== 'object') return;
    if (node.type && parent) parents.set(node, parent);
    if (node.type) visit(node);
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(item => walk(item, visit, node));
      else if (value && typeof value === 'object') walk(value, visit, node);
    }
  }
  const setterOf = node => setters.findIndex(setter => node.start >= setter.start && node.end <= setter.end);
  walk(declaration.body, node => {
    if (node.type === 'VariableDeclarator') for (const id of Object.values(t.babel.types.getOuterBindingIdentifiers(node.id)))
      locals.set(id.name, { line: id.loc.start.line, column: id.loc.start.column });
    if (['FunctionDeclaration', 'ClassDeclaration'].includes(node.type) && node.id)
      locals.set(node.id.name, { line: node.id.loc.start.line, column: node.id.loc.start.column });
    const setter = setterOf(node), param = setters[setter]?.params?.[0]?.name;
    if (setter >= 0 && node.type === 'AssignmentExpression' && node.left.type === 'Identifier' &&
        node.right.type === 'MemberExpression' && node.right.object.name === param && !node.right.computed)
      imports.push({ local: node.left.name, dependency: setter, imported: name(node.right.property) });
    if (setter >= 0 && node.type === 'AssignmentExpression' && node.left.type === 'Identifier' &&
        node.right.type === 'Identifier' && node.right.name === param)
      imports.push({ local: node.left.name, dependency: setter, imported: '*' });
    if (node.type === 'CallExpression' && exportCalls.has(node.start)) {
      const id = sites.length, args = node.arguments;
      const names = args[0]?.type === 'StringLiteral' ? [args[0].value] : args[0]?.type === 'ObjectExpression'
        ? args[0].properties.map(prop => name(prop.key)) : [];
      let owner = parents.get(node);
      while (owner && !['VariableDeclarator', 'ExpressionStatement', 'ReturnStatement'].includes(owner.type))
        owner = parents.get(owner);
      const localBinding = owner?.type === 'VariableDeclarator' && owner.id.type === 'Identifier' ? owner.id.name : null;
      sites.push({ id, start: node.start, end: node.end, setter, names, localBinding,
        kind: names.length ? 'named' : 'dynamic', expression: args[1] ?? args[0] });
      if (!names.length) {
        assert.ok(setter >= 0 && args[0].type === 'Identifier', 'UNSUPPORTED_DYNAMIC_EXPORT_SITE');
        const collector = args[0].name, loops = [];
        walk(setters[setter].body, candidate => {
          if (candidate.type === 'ForInStatement' && candidate.right.name === param) loops.push(candidate);
        });
        let copiesProperty = false;
        for (const loop of loops) walk(loop.body, candidate => {
          if (candidate.type === 'AssignmentExpression' && candidate.left.type === 'MemberExpression' &&
              candidate.left.object.name === collector && candidate.left.computed &&
              candidate.right.type === 'MemberExpression' && candidate.right.object.name === param &&
              candidate.right.computed && name(candidate.left.property) === name(candidate.right.property))
            copiesProperty = true;
        });
        assert.ok(copiesProperty, 'UNSUPPORTED_DYNAMIC_EXPORT_PROVENANCE');
        stars.push({ site: id, dependency: setter, collector, generatedForInCopyProven: true });
      }
    }
  });
  assert.equal(new Set(sites.map(site => site.start)).size, sites.length);
  const raw = { dependencies, dynamicImports, imports, stars, exportSites: sites.map(({ expression, ...site }) => ({
    ...site, expressionType: expression?.type })), locals: [...locals] };
  return { ast, registration, declaration, publish, setters, sites, imports, stars, locals, raw };
}
export function validateOutputGraph(t, graph, converted) {
  const files = new Set(converted.plan.values()), providers = new Set(t.manifest.external), proofs = [];
  for (const node of graph.nodes) {
    const output = converted.plan.get(node.file), inspected = inspectSystem(t, output);
    const expected = { static: new Set(), dynamic: new Set() }, actual = { static: new Set(), dynamic: new Set() };
    for (const edge of node.edges)
      expected[edge.kind].add(edge.external ? edge.target : converted.plan.get(edge.target));
    for (const [kind, references] of [['static', inspected.raw.dependencies], ['dynamic', inspected.raw.dynamicImports]])
      for (const source of references) actual[kind].add(resolveOutput(source, output, files, providers));
    for (const kind of ['static', 'dynamic'])
      assert.deepEqual([...actual[kind]].sort(), [...expected[kind]].sort(), `CONVERTED_EDGE_DIFFERENCE: ${output}`);
    proofs.push({ input: node.file, output, static: [...actual.static], dynamic: [...actual.dynamic] });
  }
  return proofs;
}
function resolveOutput(specifier, from, files, providers) {
  if (providers.has(specifier)) return specifier;
  assert.ok(specifier.startsWith('.') || isAbsolute(specifier), `UNKNOWN_BARE_MODULE: ${specifier}`);
  const target = resolve(dirname(from), specifier);
  assert.ok(files.has(target), `MISSING_ACTUAL_MODULE: ${target}`);
  return target;
}
function sameOrigin(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
export class PrototypeLoader {
  constructor(t, files, { providers = {}, globals = {}, sourceGraph } = {}) {
    this.t = t; this.files = new Set(files); this.providers = new Map(Object.entries(providers));
    this.records = new Map(); this.trace = []; this.events = []; this.steps = 0; this.site = null;
    this.sourceGraph = sourceGraph;
    this.context = vm.createContext({ TRACE: this.trace, ...globals });
  }
  resolve(source, from) { return resolveOutput(source, from, this.files, this.providers); }
  record(id) {
    if (this.providers.has(id)) return { id, namespace: this.providers.get(id), done: true, linked: true, importers: [] };
    if (this.records.has(id)) return this.records.get(id);
    assert.ok(this.files.has(id) && fs.existsSync(id), 'EXECUTION_OUTPUT_NOT_PRESENT');
    const inspection = inspectSystem(this.t, id);
    const record = { id, inspection, namespace: Object.create(null), provenance: new Map(), importers: [],
      linked: false, done: false, executing: false, executions: 0 };
    this.records.set(id, record);
    let registration;
    this.context.System = { register(dependencies, declare) {
      assert.equal(registration, undefined); registration = { dependencies, declare };
    } };
    const sites = new Map(inspection.sites.map(site => [site.start, site]));
    const babel = this.t.babel;
    const ast = babel.transformFromAstSync(inspection.ast, read(id), {
      configFile: false, babelrc: false, plugins: [() => ({ visitor: {
        CallExpression(p) {
          const site = sites.get(p.node.start);
          if (!site || p.node.callee.name !== inspection.publish) return;
          p.replaceWith(babel.types.callExpression(babel.types.identifier('__publishAt'), [
            babel.types.stringLiteral(id), babel.types.numericLiteral(site.id), ...p.node.arguments]));
          p.skip();
        },
      } })],
    });
    this.context.__publishAt = (file, site, ...args) => {
      const owner = this.records.get(file), prior = this.site;
      this.site = { owner, site: owner.inspection.sites[site] };
      try { return this.publish(owner, ...args); } finally { this.site = prior; }
    };
    // Instrumentation changes only the export function call boundary in this VM image.
    vm.runInContext(ast.code, this.context, { filename: id, timeout: LIMITS.vmMs });
    assert.ok(registration);
    const declaration = registration.declare((...args) => this.publish(record, ...args), {
      id, meta: { url: pathToFileURL(id).href }, import: source => this.load(this.resolve(source, id)),
    });
    record.dependencies = registration.dependencies;
    record.setters = declaration.setters ?? [];
    assert.equal(record.setters.length, record.dependencies.length);
    record.execute = declaration.execute;
    return record;
  }
  origin(record, exported, value) {
    const site = this.site?.owner === record ? this.site.site : null;
    if (!site) return { module: record.id, binding: 'UNINSPECTED:' + exported };
    if (site.localBinding) return { module: record.id, binding: site.localBinding };
    const imported = expression => {
      if (expression.type === 'AssignmentExpression') return imported(expression.right) ?? imported(expression.left);
      if (expression.type === 'MemberExpression' && site.setter >= 0 &&
          expression.object.name === record.inspection.setters[site.setter].params[0]?.name) {
        if (!expression.computed) return { dependency: site.setter, name: name(expression.property) };
        return { dependency: site.setter, name: exported };
      }
      if (expression.type === 'Identifier') {
        if (site.setter >= 0 && expression.name === record.inspection.setters[site.setter].params[0]?.name)
          return { dependency: site.setter, name: '*' };
        const found = record.inspection.imports.find(row => row.local === expression.name);
        if (found) return { dependency: found.dependency, name: found.imported };
      }
      return null;
    };
    const selectedExpression = site.expression.type === 'ObjectExpression'
      ? site.expression.properties.find(prop => name(prop.key) === exported)?.value ?? site.expression : site.expression;
    const reference = imported(selectedExpression) ??
      (site.kind === 'dynamic' && site.setter >= 0 ? { dependency: site.setter, name: exported } : null);
    if (reference) {
      const target = this.resolve(record.dependencies[reference.dependency], record.id);
      const dependency = this.records.get(target);
      return reference.name === '*' ? { module: target, binding: '*namespace*' } :
        dependency?.provenance.get(reference.name) ?? { module: target, binding: reference.name };
    }
    if (exported === 'default' && site.expression.type === 'ObjectExpression')
      return { module: record.id, binding: '*default*' };
    function binding(expression) {
      if (expression.type === 'Identifier') return expression.name;
      if (expression.type === 'AssignmentExpression') return binding(expression.left);
      if (expression.type === 'UpdateExpression') return binding(expression.argument);
      if (expression.type === 'SequenceExpression') return binding(expression.expressions.at(-1));
      if (expression.type === 'ObjectExpression') {
        const prop = expression.properties.find(prop => name(prop.key) === exported);
        return prop ? binding(prop.value) : null;
      }
      return null;
    }
    const localName = site.localBinding ?? binding(selectedExpression) ??
      (record.inspection.locals.has(exported) ? exported : null);
    return { module: record.id, binding: localName ?? 'UNRESOLVED_OUTPUT_BINDING:' + exported };
  }
  publish(record, exported, value) {
    assert.ok(++this.steps <= LIMITS.steps, 'LOADER_PUBLICATION_STEP_BOUND');
    if (typeof exported === 'object') {
      for (const [key, item] of Object.entries(exported)) this.publish(record, key, item);
      return exported;
    }
    const origin = this.origin(record, exported, value);
    const changed = !Object.hasOwn(record.namespace, exported) ||
      !Object.is(record.namespace[exported], value) || !sameOrigin(record.provenance.get(exported), origin);
    record.namespace[exported] = value; record.provenance.set(exported, origin);
    this.events.push({ module: record.id, name: exported, site: this.site?.site?.id, origin });
    if (changed) for (const setter of [...record.importers]) setter(record.namespace);
    return value;
  }
  link(record) {
    if (record.linked) return;
    record.linked = true; record.deps = [];
    for (let index = 0; index < record.dependencies.length; index++) {
      const dependency = this.record(this.resolve(record.dependencies[index], record.id));
      const setter = record.setters[index] ?? (() => {});
      assert.equal(typeof setter, 'function', 'SYSTEM_SETTER_SHAPE_UNSUPPORTED');
      // Completed dependencies must still notify importers when a live binding changes.
      dependency.importers.push(setter); setter(dependency.namespace);
      record.deps.push(dependency); this.link(dependency);
    }
  }
  async evaluate(record) {
    if (record.done || record.executing) return record.namespace;
    record.executing = true;
    try {
      for (const dependency of record.deps) await this.evaluate(dependency);
      assert.equal(record.executions++, 0, 'DUPLICATE_MODULE_EXECUTION');
      this.context.__executeOwned = record.execute;
      const result = vm.runInContext('__executeOwned()', this.context, { timeout: LIMITS.vmMs });
      assert.ok(!result || typeof result.then !== 'function', 'ASYNC_EXECUTE_LOADER_UNSUPPORTED');
      record.done = true; return record.namespace;
    } finally { record.executing = false; }
  }
  async load(id) {
    const record = this.record(id); if (record.done) return record.namespace;
    this.link(record); return this.evaluate(record);
  }
}

export function convertedProvenance(loader, graph, converted, expected) {
  const reverse = new Map([...converted.plan].map(([source, output]) => [output, source]));
  const record = loader.records.get(converted.entry), actual = [];
  for (const [exported, origin] of record.provenance) {
    const binding = origin.binding, module = reverse.get(origin.module) ?? origin.module;
    actual.push({ name: exported, origin: { module, binding } });
  }
  actual.sort((a, b) => a.name.localeCompare(b.name));
  const sourceBindings = [...expected.bindings].sort((a, b) => a.name.localeCompare(b.name));
  return { expected: sourceBindings, actual,
    matches: JSON.stringify(sourceBindings) === JSON.stringify(actual), ambiguous: expected.ambiguous,
    independentlyInspected: [...loader.records].map(([file, row]) => ({ file, inspection: row.inspection.raw })) };
}
function serial(value) { return JSON.parse(JSON.stringify(value)); }
async function execute(t, descriptor, observe, options = {}) {
  const settings = typeof options === 'function' ? options() : options;
  const loader = new PrototypeLoader(t, descriptor.chunks.map(row => row.output.file), settings);
  try {
    const ns = await loader.load(descriptor.entry);
    const result = serial(await observe(ns, loader));
    return { observation: { names: Object.keys(ns).sort(), result, trace: [...loader.trace] }, loader };
  } catch (error) {
    return { observation: { error: { name: error.name, message: error.message }, trace: [...loader.trace] },
      errorStack: error.stack, loader };
  }
}
export async function runFixture(t, root, fixture, existingGraph, baselineOverride) {
  const base = join(root, fixture.name), source = join(base, 'source'), allowed = new Set();
  if (!existingGraph) {
    for (const [part, code] of Object.entries(fixture.files)) {
      const file = join(source, part); assert.ok(inside(source, file)); write(file, code); allowed.add(file);
    }
  }
  const entry = join(source, Object.keys(fixture.files ?? {})[0] ?? 'entry.js');
  const graph = existingGraph ?? await describeGraph(t, entry, source, allowed);
  const expected = esmProvenance(t, graph).exports();
  const a = baselineOverride ?? await baseline(t, graph, join(base, 'baseline'));
  const b = await convert(t, graph, join(base, 'alternative'));
  const first = await execute(t, a, fixture.observe, fixture.options);
  const second = await execute(t, b, fixture.observe, fixture.options);
  const proof = second.loader.records.has(b.entry)
    ? convertedProvenance(second.loader, graph, b, expected) : { matches: false, expected };
  const result = { name: fixture.name, baseline: { ...a, observation: first.observation },
    alternative: { entry: b.entry, chunks: b.chunks, edgeProof: b.edgeProof, observation: second.observation },
    source: graph.nodes.map(({ code, inputMap, ...node }) => node), originalResolutions: graph.originalResolutions,
    provenance: proof, baselineErrorStack: first.errorStack, alternativeErrorStack: second.errorStack,
    baselineCodeInspections: a.chunks.map(row => ({ file: row.output.file, ...inspectSystem(t, row.output.file).raw })),
    convertedCodeInspections: b.chunks.map(row => ({ file: row.output.file, ...inspectSystem(t, row.output.file).raw })),
    runtimeMatches: JSON.stringify(first.observation) === JSON.stringify(second.observation),
    memory: memory() };
  result.status = result.runtimeMatches && first.observation.error ? 'ERROR_MATCH_PROVENANCE_UNEXECUTED' :
    result.runtimeMatches && proof.matches ? 'MATCH' : 'MISMATCH';
  receipt(join(base, 'result.private.json'), result);
  return { result, graph, baseline: a, alternative: b, loaders: { baseline: first.loader, alternative: second.loader } };
}

export async function unicodeMapProof(t, files, original, token, line) {
  return files.map(file => {
    const code = read(file), offset = code.indexOf(token); assert.ok(offset >= 0, 'MAP_TOKEN_MISSING');
    const prefix = code.slice(0, offset).split('\n');
    const consumer = new t.SourceMapConsumer(json(file + '.map'));
    const origin = consumer.originalPositionFor({ line: prefix.length, column: prefix.at(-1).length });
    const proof = t.parity.canonicalMapOrigin(origin, consumer.sourceContentFor(origin.source), original, line, file);
    assert.ok(proof.originalSourceMatches && proof.originalLineMatches && proof.originalContentsHashMatches);
    return { code: pin(file), map: pin(file + '.map'), ...proof };
  });
}
export async function dayjsFixture(t, root) {
  const base = join(root, 'installed-dayjs'), source = t.manifest.files.find(row => row.file.endsWith(t.linked.DAYJS.suffix));
  assert.ok(source); assert.equal(pin(source.file).sha256, t.linked.DAYJS.sha256);
  const bridge = await t.linked.dayjsBridge({ ...t.manifest, output: root }, source.file, join(base, 'bridge'));
  const fixtureRoot = join(base, 'source');
  const first = join(fixtureRoot, 'entry.js'), left = join(fixtureRoot, 'left.js'), right = join(fixtureRoot, 'right.js');
  write(first, `import a from './left.js';import b from './right.js';export const same=a===b;export const locale=a;
export async function run(){return {same:a===(await import('./right.js')).default,name:a.name};}`);
  write(left, `export {default} from '${local(left, bridge.entry)}';`);
  write(right, `export {default} from '${local(right, bridge.entry)}';`);
  const allowed = new Set([first, left, right, ...bridge.chunks.map(row => row.file)]);
  const graph = await describeGraph(t, first, base, allowed);
  for (const node of graph.nodes) if (bridge.chunks.some(row => row.file === node.file))
    node.inputMap = normalizeMap(json(node.file + '.map'), node.file, t.parity);
  const providerSource = t.manifest.files.find(row =>
    row.file.endsWith('dayjs@1.11.13/node_modules/dayjs/dayjs.min.js'));
  assert.ok(providerSource); assert.equal(pin(providerSource.file).sha256, providerSource.sha256);
  const providerInstances = [];
  function actualProvider(withDefault) {
    const module = { exports: {} }, context = vm.createContext({ module, exports: module.exports });
    vm.runInContext(read(providerSource.file), context, { filename: providerSource.file, timeout: LIMITS.vmMs });
    const actual = module.exports; assert.equal(typeof actual, 'function');
    assert.equal(actual.Ls['zh-cn'], undefined);
    const namespace = { ...actual, ...(withDefault ? { default: actual } : {}) };
    providerInstances.push(actual);
    return { providers: { dayjs: namespace } };
  }
  const cases = [];
  for (const withDefault of [true, false]) {
    const options = () => actualProvider(withDefault);
    const observe = async (ns, loader) => {
      const actual = loader.providers.get('dayjs').default, first = await ns.run(), second = await ns.run();
      return { same: ns.same && ns.locale === actual.Ls['zh-cn'], first, second,
        localeObjectStable: first.same && second.same && ns.locale === actual.Ls['zh-cn'],
        installedLocales: Object.keys(actual.Ls).sort(),
        everyLoadedModuleExecutedOnce: [...loader.records.values()].every(row => row.executions === 1) };
    };
    const fixture = { name: withDefault ? 'dayjs-actual-default' : 'dayjs-missing-default', observe, options };
    const directBaseline = await originalDayjsBaseline(t, graph, bridge, source, join(root, fixture.name, 'baseline'));
    const start = providerInstances.length, result = await runFixture(t, root, fixture, graph, directBaseline);
    const effects = providerInstances.slice(start).map(actual => ({ registered: Object.hasOwn(actual.Ls, 'zh-cn'),
      installedLocales: Object.keys(actual.Ls).sort() }));
    if (withDefault) {
      assert.deepEqual(effects, [{ registered: true, installedLocales: ['en', 'zh-cn'] },
        { registered: true, installedLocales: ['en', 'zh-cn'] }]);
      assert.equal(result.result.runtimeMatches, true);
    } else assert.ok(result.result.baseline.observation.error && result.result.alternative.observation.error);
    cases.push({ ...result, effects });
  }
  assert.equal(pin(source.file).sha256, source.sha256);
  const success = cases[0], all = success.baseline.chunks.map(row => row.output.file);
  const a = all.find(file => read(file).includes('"zh-cn"'));
  const b = success.alternative.chunks.find(row => read(row.output.file).includes('"zh-cn"')).output.file;
  const maps = await unicodeMapProof(t, [a, b], source.file, '"zh-cn"', 1);
  assert.equal(pin(providerSource.file).sha256, providerSource.sha256);
  return { source, providerSource, actualInstalledProviderWithoutExportMocks: true, bridge,
    cases: cases.map(row => row.result), maps, effects: cases.map(row => row.effects) };
}
export async function stylesFixture(t, root) {
  const base = join(root, 'styles'), source = join(base, 'source'), files = {
    'entry.js': `import './first.scss';import './shared.js';import('./lazy.js');`,
    'shared.js': `import './first.scss';`,
    'lazy.js': `import './last.scss';`,
    'first.scss': `@use './nested';@layer demo{.same{color:red}}@media screen{.same{color:red}}`,
    'last.scss': `@layer demo{.same{color:blue}}@media screen{.same{color:blue}}`,
    '_nested.scss': `.nested{content:"中文 😀"}`,
    'theme.scss': `$theme:green;.theme{color:$theme}`,
  };
  for (const [file, body] of Object.entries(files)) write(join(source, file), body);
  const seen = new Set(), roots = [], edges = [], oracle = t.linked.resolverOracle(t.manifest);
  async function visit(file, dynamic = false) {
    if (seen.has(file)) return; seen.add(file);
    if (file.endsWith('.scss')) { roots.push({ ...pin(file), dynamic }); return; }
    const analysis = t.linked.analyzeRuntime(t.babel, read(file), file);
    assert.equal(analysis.unsupported.length, 0);
    for (const edge of analysis.edges) {
      const target = (await oracle.resolve(edge.source, file)).id;
      edges.push({ from: file, target, kind: edge.kind });
      await visit(target, dynamic || edge.kind === 'dynamic');
    }
  }
  try { await visit(join(source, 'entry.js')); } finally { oracle.close(); }
  assert.deepEqual(roots.map(row => basename(row.file)), ['first.scss', 'last.scss']);
  assert.equal(roots[1].dynamic, true);
  const theme = pin(join(source, 'theme.scss'));
  function compile(ordered) {
    const data = `@import "${theme.file}";\n` + ordered.map(row => `@import "${row.file}";`).join('\n');
    const result = t.sass.renderSync({ data, sourceMap: true, outFile: join(base, 'style.css'),
      sourceMapContents: true, silenceDeprecations: ['legacy-js-api', 'import'] });
    return { css: result.css.toString(), map: result.map.toString(), included: result.stats.includedFiles.map(pin) };
  }
  const a = compile(roots), b = compile(roots), reverse = compile([...roots].reverse());
  assert.equal(a.css, b.css); assert.notEqual(a.css, reverse.css);
  for (const [prefix, emitted] of [['reference', a], ['alternative', b], ['reversed', reverse]]) {
    write(join(base, prefix + '.css'), emitted.css); write(join(base, prefix + '.css.map'), emitted.map);
  }
  const result = { policy: 'EAGER_DECLARATION_DFS_LITERAL_DYNAMIC_AT_LEXICAL_POSITION_REALPATH_DEDUP',
    intentionalPrivatePolicy: true, legacyTimingEquivalent: false, roots, edges, theme,
    nestedSassInPlace: true, cssMatches: true, reverseDiffers: true, included: a.included,
    outputs: ['reference', 'alternative', 'reversed'].flatMap(prefix =>
      [pin(join(base, prefix + '.css')), pin(join(base, prefix + '.css.map'))]) };
  receipt(join(base, 'result.private.json'), result);
  return result;
}
function inventory(root) {
  const rows = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name); assert.ok(!entry.isSymbolicLink());
      if (entry.isDirectory()) walk(file);
      else { rows.push({ ...pin(file), path: relative(root, file) }); assert.ok(rows.length <= 2048); }
    }
  }
  walk(root); assert.ok(rows.reduce((sum, row) => sum + row.bytes, 0) <= 32 * 1024 ** 2);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
export async function runPrototype(root) {
  assert.ok(fs.existsSync(root) && fs.readdirSync(root).length === 0);
  const startedAt = new Date().toISOString(), results = [];
  write(join(root, 'executor.private.mjs'), read(self));
  try {
    const t = await tools();
    receipt(join(root, 'inputs.private.json'), { builder: pin(self), retainedBuilder: pin(join(root, 'executor.private.mjs')),
      test: pin(join(workspace, 'scripts/tests/probe-vue3-module-preservation.test.mjs')),
      basis: pin(join(workspace, BASIS)), frozen: FROZEN, node: pin(process.execPath),
      tools: t.selected, usedToolClosure: t.auditToolClosure(), deniedOptionalToolRequires: t.deniedOptionalToolRequires,
      exactProviders: t.manifest.external, memory: memory() });
    for (const fixture of fixtureDefinitions()) {
      const row = await runFixture(t, root, fixture); results.push(row.result);
    }
    const unicode = results.find(row => row.name === 'import-only-and-extension-identity');
    const source = unicode.source.find(row => basename(row.file) === 'unicode.js').file;
    const baselineFile = unicode.baseline.chunks.find(row => read(row.output.file).includes('中文')).output.file;
    const alternativeFile = unicode.alternative.chunks.find(row => row.input.file === source).output.file;
    const maps = await unicodeMapProof(t, [baselineFile, alternativeFile], source, '中文', 3);
    receipt(join(root, 'unicode-maps.private.json'), maps);
    const dayjs = await dayjsFixture(t, root); results.push(...dayjs.cases);
    receipt(join(root, 'dayjs.private.json'), dayjs);
    const styles = await stylesFixture(t, root);
    const toolClosure = t.auditToolClosure();
    const result = { status: results.every(row => row.status === 'MATCH') ? 'TINY_SLICE_MATCH' : 'SEMANTIC_MISMATCH_RETAINED',
      startedAt, finishedAt: new Date().toISOString(), results: results.map(row => ({
        name: row.name, status: row.status, runtimeMatches: row.runtimeMatches,
        provenanceMatches: row.provenance.matches, baseline: row.baseline.observation,
        alternative: row.alternative.observation })), maps, styleManifest: styles,
      inputs: pin(join(root, 'inputs.private.json')), toolClosure, inventory: inventory(root), memory: memory(),
      noNativeNamespaceServerBrowser: true, targetLoweringProven: false, fullGraphAccepted: false };
    receipt(join(root, 'result.private.json'), result); return result;
  } catch (error) {
    receipt(join(root, 'failure.private.json'), { startedAt, finishedAt: new Date().toISOString(),
      error: { name: error.name, message: error.message, stack: error.stack }, memory: memory(),
      acceptance: false });
    throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const { values } = parseArgs({ options: { execute: { type: 'boolean' }, output: { type: 'string' } } });
  assert.ok(values.execute && values.output, 'EXPLICIT_TINY_EXECUTE_AND_OUTPUT_REQUIRED');
  const result = await runPrototype(freshRoot(values.output));
  console.log(JSON.stringify({ output: values.output, status: result.status, cases: result.results,
    memory: result.memory }));
}
