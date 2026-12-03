#!/usr/bin/env node
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire, syncBuiltinESMExports } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const self = fileURLToPath(import.meta.url);
const workspace = basename(dirname(self)).startsWith('l02-shared-components-linked-candidate-')
  ? resolve(dirname(self), '../..') : resolve(dirname(self), '..');
const read = fs.readFileSync.bind(fs), open = fs.openSync.bind(fs);
const hash = value => createHash('sha256').update(value).digest('hex');
const json = path => JSON.parse(read(path, 'utf8'));
const inside = (root, path) => {
  const part = relative(root, path);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith(`..${sep}`));
};
const local = (from, to) => {
  const value = relative(dirname(from), to).split(sep).join('/');
  return value.startsWith('.') ? value : './' + value;
};
const mkdir = path => fs.mkdirSync(path, { recursive: true, mode: 0o700 });
const write = (path, value) => {
  mkdir(dirname(path));
  fs.writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
};

export const FROZEN = Object.freeze({
  'scripts/build-vue3-components-runtime-candidate.mjs': '6b3e1ffa7afae22e88fafa62be767964b776015f8de9100ce7de5990f289fc14',
  'scripts/tests/build-vue3-components-runtime-candidate.test.mjs': 'f9cb097a261befbb451210fdac04c0afd063fd0eda9108601034571f8dbfa625',
  'scripts/docs/L02-SHARED-COMPONENTS-BUILD-20261203.md': '851ef3fa8d7b52db5806dcf5a7e59545500671b295a9a3d6b481b714e37eb8bb',
  'scripts/records/l02-shared-components-build-20261203.json': 'bdf2ffe5a0a49e11182b9253e4e22e4297ee1f25c3fc9c9dd9bc708648f0dc37',
  'scripts/probe-vue3-linker-parity.mjs': '876acf0886f507c2116dba2545a61874c9e940b7178b0136049672e1d85e4497',
  'scripts/tests/probe-vue3-linker-parity.test.mjs': 'b909102f37cfd69e98e698e71e6e89a0495f3a60911200009fda20185a3a0fe7',
  'scripts/docs/L02-LINKER-PARITY-20261203.md': '744a3f7844813e2189eb498c4c93fa1fadd6bd807103f4b72e249dfa89ea0642',
  'scripts/records/l02-linker-parity-20261203.json': '2979861a0aff8b4c3c885988db238e5c95d878daf1c18f9582cacc5264125ec4',
});
for (const path of [Object.keys(FROZEN)[0], 'scripts/probe-vue3-linker-parity.mjs'])
  assert.equal(hash(read(join(workspace, path))), FROZEN[path], 'Frozen helper drift');
const support = await import(pathToFileURL(join(workspace, Object.keys(FROZEN)[0])));
const parity = await import(pathToFileURL(join(workspace, 'scripts/probe-vue3-linker-parity.mjs')));
const { boundedHash, readModuleCache, parseStatus, RESOLVE_EXTENSIONS, controlBuild,
  verifyFinalInputs, runObserved, validateSandbox, networkInterfacesFromProc } = support;
export const BASIS = Object.freeze({
  commit: 'fc676e034f83bf680aae79f5d7eed8bbcb6ee41f',
  plan: '.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json',
  planSha256: 'b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc',
  cache: '.artifacts/l02-shared-components-build-20261203-attempt-r3',
  manifestSha256: '0eaabb72b211e5c77f794f7635df2211c56b4efefa8a5520e4cc80e9b2e25bb1',
  executedBuilderSha256: 'd94093d3dee7a96c7c13e580ad569b5c14365615d110539e76ec54b08f2295ba',
  prepassSha256: 'f594f4d8fc5275434ad1b48295636f11db1d0bd12c46f13017644a8b524f21d8',
  indexSha256: 'f2dbd319b15d964340d5f6baa1af404795bc79fc38ea7739858ec47e4665195f',
  cachePairsSha256: 'bb4cd5e7bf47bc023ab6a6c22680b70fbe3199357668fb253027fc8beaf5d6e0',
  entry: 'components/ibiz-next-vue3/src/index.ts',
  sourceFingerprint: '03a99b1a98b0d6197af0efb32ce932c1f693e87ae412b6914c943391d7c8d627',
});
export const LIMITS = Object.freeze({
  controller: 160 * 1024 ** 2, compile: 576 * 1024 ** 2, launcher: 32 * 1024 ** 2,
  aggregate: 768 * 1024 ** 2, mainHeap: 256, mainKiB: 448 * 1024,
  childHeap: 128, childKiB: 256 * 1024, processKiB: 512 * 1024,
  phaseDeadlineMs: 570000, controllerSeconds: 590, maxChildren: 1,
  modules: 4000, edges: 24000, moduleBytes: 2 * 1024 ** 2,
  outputBytes: 48 * 1024 ** 2, manifestBytes: 16 * 1024 ** 2, progressBytes: 4 * 1024 ** 2,
  batchModules: 32, shardBytes: 2 * 1024 ** 2, cleanupAttempts: 200, cleanupIntervalMs: 50,
});
export const DAYJS = Object.freeze({
  suffix: 'dayjs@1.11.13/node_modules/dayjs/locale/zh-cn.js',
  sha256: 'd93b074de4a1f0b5b7de810b1b4a7d180c6af6011b1f31a4455ca34e3411947b',
});
export const COREJS = Object.freeze({
  version: '3.45.1',
  manifestSha256: '61cc12895120a597ab3354061262204c4e2d0a6f6c4963640169973835ee6f18',
  promiseSha256: '6d9bcf129c947f056e4fa62cc75c7c5295d9018430084e782d8e2a21c374bad3',
  files: 384, bytes: 512 * 1024, perFile: 64 * 1024, entries: 32, outputs: 800,
});
export const EXACT_UMD = Object.freeze([
  { name: 'file-saver', suffix: 'file-saver@2.0.5/node_modules/file-saver/dist/FileSaver.min.js',
    sha256: 'c68874cbaa2fd1650b7d770b328680ea765fb3376023cc3608427fde4f0d0481' },
  { name: 'nprogress', suffix: 'nprogress@0.2.0/node_modules/nprogress/nprogress.js',
    sha256: '6b9611076ec2701c0115c4f9105fdfdc4e2fcc8ab21eb491f3bf27b1e358c3ae' },
  { name: 'amap-loader', suffix: '@amap+amap-jsapi-loader@1.0.1_patch_hash=73bpcwbs2m5ip4qppmz6a7epsa/node_modules/@amap/amap-jsapi-loader/dist/index.js',
    sha256: 'c720b71fba5d9dda81da6d97301b1ce42e7c340be8fe432e62fca0ef355aba0c' },
  { name: 'rgbcolor', suffix: 'rgbcolor@1.0.1/node_modules/rgbcolor/index.js',
    sha256: '93e1ad76e359a6fe995c80f9ba6817e77201dbadb5cb2252aad4b77e6f99a94b' },
]);
export const DIAGNOSTIC_BASIS = Object.freeze({
  path: '.artifacts/l02-shared-components-linked-candidate-20261203-r3-diagnostic/cjs-diagnostic.private.json',
  sha256: '9c1f5645e1a85cb5918787eb3dcf66da8b673591c40bcbbeea46623edf1f72c1',
});
export const RAF_CLOCK = Object.freeze({
  raf: {
    name: 'raf', version: '3.4.1', entry: 'index.js',
    sha256: 'd1c832044bbc136069aa4ec141d6d9932d1ee97a55b4846da9c88b1c4e1aaa24',
    manifestSha256: '839518865bab485a53bfcb202950125399fa910f1b22dd531e205353f30f04c2',
  },
  clock: {
    name: 'performance-now', version: '2.1.0', entry: 'lib/performance-now.js',
    sha256: '70412bccfc9f62a3e769ce3d6d172d471316c3d96d1e507d8f4e648719346967',
    manifestSha256: 'f3d96f0763c23c39fe57735770282227801a5c09424b3244c359431947f2420c',
  },
});
export function assertFrozen() {
  for (const [path, sha256] of Object.entries(FROZEN))
    assert.equal(boundedHash(join(workspace, path)).sha256, sha256, `FROZEN_INPUT_DRIFT: ${path}`);
}
function tool(manifest, name) {
  const record = manifest.toolEntries.find(row => row.name === name);
  assert.ok(record, `TOOL_NOT_PINNED: ${name}`);
  assert.equal(boundedHash(record.entry).sha256, record.entrySha256);
  return createRequire(record.entry)(record.entry);
}
function image() {
  return parseStatus(read('/proc/self/status', 'utf8'), read('/proc/self/stat', 'utf8'),
    fs.readlinkSync('/proc/self/exe'), read('/proc/self/cmdline', 'utf8'), process.pid);
}
function progress(output, phase, detail = {}) {
  const path = join(output, 'phase-progress.private.jsonl');
  assert.ok(!fs.existsSync(path) || fs.statSync(path).size < LIMITS.progressBytes);
  const current = image();
  assert.ok(current.rssKiB <= LIMITS.mainKiB && current.hwmKiB <= LIMITS.mainKiB);
  fs.appendFileSync(path, JSON.stringify({ at: new Date().toISOString(), phase, ...detail,
    image: current, imageVmHwmKiB: current.hwmKiB, heapUsed: process.memoryUsage().heapUsed }) + '\n',
  { mode: 0o600 });
}
export function freshOutput(path, root = join(workspace, '.artifacts')) {
  const target = resolve(path);
  assert.equal(dirname(target), fs.realpathSync(root), 'Output must be a direct .artifacts child');
  assert.match(basename(target), /^l02-shared-components-linked-candidate-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(target), false, 'OUTPUT_NOT_FRESH');
  return target;
}
export function assertPin(path, pins, maxBytes = LIMITS.moduleBytes) {
  const real = fs.realpathSync(path), pin = pins.get(real);
  assert.ok(pin, `UNSEALED_SELECTED_INPUT: ${real}`);
  assert.equal(boundedHash(real, maxBytes).sha256, pin.sha256, `SELECTED_INPUT_DRIFT: ${real}`);
  return pin;
}
export function verifyCache(cache, previous, indexBytes, expectedCount = 879) {
  const index = indexBytes.toString().trim().split('\n').map(JSON.parse);
  const byFile = new Map(index.map(row => [row.file, row]));
  assert.equal(index.length, expectedCount); assert.equal(byFile.size, expectedCount);
  assert.equal(previous.sourceCodeModules.length, expectedCount);
  const records = [], pins = [], compact = [];
  for (const source of previous.sourceCodeModules) {
    assert.equal(boundedHash(source.file).sha256, source.sha256);
    const record = readModuleCache(cache, source, previous.builderSha256), row = byFile.get(source.file);
    assert.ok(row, 'CACHE_INDEX_MISSING_SOURCE');
    assert.equal(row.sourceSha256, source.sha256); assert.equal(row.key, record.key);
    assert.equal(row.codeSha256, record.code.sha256); assert.equal(row.mapSha256, record.map.sha256);
    records.push(record);
    pins.push(record.code, record.map, boundedHash(join(cache, 'cache', record.key + '.module.json')));
    compact.push({ source: source.sha256, key: record.key, code: record.code.sha256, map: record.map.sha256 });
  }
  return { records, pins, pairsSha256: hash(JSON.stringify(compact)) };
}
export function loadBasis(planPath = join(workspace, BASIS.plan), cachePath = join(workspace, BASIS.cache)) {
  assertFrozen();
  assert.equal(fs.realpathSync(planPath), join(workspace, BASIS.plan));
  assert.equal(fs.realpathSync(cachePath), join(workspace, BASIS.cache));
  const files = ['build-inputs.private.json', 'executor.private.mjs',
    'source-prepass-result.private.json', 'source-cache-index.private.jsonl'];
  const expected = [BASIS.manifestSha256, BASIS.executedBuilderSha256, BASIS.prepassSha256, BASIS.indexSha256];
  const pins = files.map((name, index) => {
    const pin = boundedHash(join(cachePath, name), 8 * 1024 ** 2);
    assert.equal(pin.sha256, expected[index], `CACHE_BASIS_DRIFT: ${name}`); return pin;
  });
  const planPin = boundedHash(planPath, 6 * 1024 ** 2);
  assert.equal(planPin.sha256, BASIS.planSha256);
  const plan = json(planPath), previous = json(pins[0].file), prepass = json(pins[2].file);
  assert.equal(plan.sourceCommit, BASIS.commit); assert.equal(previous.basis.commit, BASIS.commit);
  assert.equal(plan.source.fingerprint, BASIS.sourceFingerprint);
  assert.equal(previous.builderSha256, BASIS.executedBuilderSha256);
  assert.equal(previous.files.length, 15970); assert.equal(previous.sources.length, 1165);
  assert.equal(prepass.status, 'SOURCE_PREPASS_COMPLETE'); assert.equal(prepass.completed, 879);
  assert.equal(previous.external.length, 38); assert.equal(new Set(previous.external).size, 38);
  assert.deepEqual(previous.external, plan.externalPolicy.values);
  assert.equal(plan.externalPolicy.originalNodeResolveBrowserOption, false);
  const cached = verifyCache(cachePath, previous, read(pins[3].file));
  assert.equal(cached.pairsSha256, BASIS.cachePairsSha256);
  return { plan, previous, cached, pins: [planPin, ...pins, ...cached.pins] };
}

// The oracle uses original importer paths, including their actual pnpm peer environment.
export function resolverOracle(manifest, inspect = () => {}) {
  const loaded = tool(manifest, '@rollup/plugin-node-resolve');
  const resolver = loaded.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS });
  const decisions = [], warnings = [];
  const context = {
    meta: { rollupVersion: '4.44.1' }, warn: value => warnings.push(value),
    resolve(id, importer, options) { return resolver.resolveId.handler.call(context, id, importer, options); },
  };
  resolver.buildStart.call(context, { preserveSymlinks: false });
  return {
    decisions, warnings,
    async resolve(specifier, importer, kind = 'import') {
      if (manifest.external.includes(specifier)) return { id: specifier, external: true };
      const value = await resolver.resolveId.handler.call(context, specifier, importer,
        { custom: { 'node-resolve': { isRequire: kind === 'require' } } });
      assert.ok(value && !value.external && typeof value.id === 'string',
        `PINNED_RESOLUTION_REFUSED: ${specifier} from ${importer}`);
      const id = fs.realpathSync(value.id); inspect(id);
      decisions.push({ specifier, importer, kind, id, moduleSideEffects: value.moduleSideEffects,
        conditions: ['default', 'module', kind === 'require' ? 'require' : 'import'], browser: false });
      assert.ok(decisions.length <= LIMITS.edges);
      return { ...value, id };
    },
    close() { resolver.generateBundle.call(context); },
  };
}
export function analyzeRuntime(babel, code, filename) {
  const ast = babel.parseSync(code, { filename, sourceType: 'unambiguous', configFile: false, babelrc: false });
  const edges = [], unsupported = [], commonjs = [], runtimeCode = [];
  const add = (path, node, kind) => edges.push({ source: node.value, kind, start: path.node.start,
    line: node.loc?.start.line ?? 0 });
  babel.traverse(ast, {
    ReferencedIdentifier(path) {
      const name = path.node.name;
      if (path.scope.getBinding(name)) return;
      if (['module', 'exports'].includes(name)) commonjs.push(name);
      if (name === 'require') {
        commonjs.push('require');
        if (!(path.parentPath.isCallExpression() && path.parent.callee === path.node))
          unsupported.push('UNBOUND_REQUIRE_REFERENCE');
      }
    },
    ImportDeclaration(path) { if (path.node.importKind !== 'type') add(path, path.node.source, 'import'); },
    ExportNamedDeclaration(path) { if (path.node.source) add(path, path.node.source, 'export'); },
    ExportAllDeclaration(path) { add(path, path.node.source, 'export'); },
    CallExpression(path) {
      const callee = path.node.callee, dynamic = callee.type === 'Import';
      if (callee.type === 'Identifier' && ['eval', 'Function', 'importScripts'].includes(callee.name) &&
          !path.scope.getBinding(callee.name)) runtimeCode.push({ name: callee.name,
        line: path.node.loc?.start.line, literal: path.node.arguments[0]?.type === 'StringLiteral'
          ? path.node.arguments[0].value : null });
      if (callee.type === 'MemberExpression' && callee.property.name === 'getBuiltinModule')
        runtimeCode.push({ name: 'getBuiltinModule', line: path.node.loc?.start.line });
      const required = callee.type === 'Identifier' && callee.name === 'require' && !path.scope.getBinding('require');
      if (!dynamic && !required) {
        if (callee.type === 'MemberExpression' && callee.object.name === 'require' &&
            !path.scope.getBinding('require')) unsupported.push('REQUIRE_MEMBER');
        return;
      }
      if (path.node.arguments.length !== 1 || path.node.arguments[0].type !== 'StringLiteral')
        unsupported.push(dynamic ? 'NONLITERAL_DYNAMIC_IMPORT' : 'NONLITERAL_REQUIRE');
      else add(path, path.node.arguments[0], dynamic ? 'dynamic' : 'require');
      if (required) commonjs.push('require');
    },
    MemberExpression(path) {
      const node = path.node;
      if (node.object.type === 'Identifier' && ['module', 'exports'].includes(node.object.name) &&
          !path.scope.getBinding(node.object.name)) commonjs.push(node.object.name);
    },
    AwaitExpression(path) { if (!path.getFunctionParent()) unsupported.push('TOP_LEVEL_AWAIT'); },
  });
  edges.sort((a, b) => a.start - b.start);
  assert.ok(edges.length <= LIMITS.edges);
  return { edges, unsupported: [...new Set(unsupported)], commonjs: [...new Set(commonjs)], runtimeCode };
}
export async function collectGraph({ babel, entry, readCode, resolveReference, inspect, sourceFile,
  requiredStyles = [], maxModules = LIMITS.modules, cjsBoundary = () => false,
  diagnosticCjs = false, onUnreviewedBoundary = () => {} }) {
  const nodes = new Map(), styles = [], edges = [], active = new Set(), cycles = [], unreviewedCjs = [];
  async function visit(path, viaDynamic = false) {
    const pin = inspect(path);
    if (active.has(path)) cycles.push({ target: path, viaDynamic });
    if (nodes.has(path)) return;
    assert.ok(nodes.size < maxModules, 'GRAPH_MODULE_BOUND');
    const style = /\.(?:scss|sass|css)$/.test(path), data = path.endsWith('.json');
    const node = { file: path, style, data, viaDynamic, edges: [] }; nodes.set(path, node);
    if (style) { styles.push(path); return; }
    if (data) return;
    assert.match(path, /\.[cm]?[jt]sx?$/, 'UNSUPPORTED_SELECTED_MODULE_KIND');
    const code = await readCode(path), analysis = analyzeRuntime(babel, code, path);
    const unknownCjs = !sourceFile(path) && analysis.commonjs.length &&
      !path.endsWith(DAYJS.suffix) && !cjsBoundary(path);
    if (diagnosticCjs && unknownCjs) {
      const finding = { file: path, ...(pin ? { bytes: pin.bytes, sha256: pin.sha256 } : {}),
        whyCjs: analysis.commonjs, unsupported: analysis.unsupported, viaDynamic, traversedClosure: false };
      unreviewedCjs.push(finding); node.unreviewedCjsBoundary = true;
      await onUnreviewedBoundary(finding); return;
    }
    assert.equal(analysis.unsupported.length, 0,
      `UNSUPPORTED_RUNTIME_MODULE: ${path} ${analysis.unsupported.join(',')}`);
    if (unknownCjs)
      throw new Error(`UNREVIEWED_INSTALLED_CJS: ${path} ${analysis.commonjs.join(',')}`);
    node.commonjs = analysis.commonjs;
    if (!sourceFile(path) && cjsBoundary(path)) {
      node.cjsBoundary = true;
      return;
    }
    active.add(path);
    for (const ref of analysis.edges) {
      const target = await resolveReference(ref.source, path, ref.kind === 'require' ? 'require' : 'import');
      assert.ok(target?.id, `MISSING_GRAPH_EDGE: ${path} ${ref.source}`);
      const edge = { ...ref, from: path, to: target.id, external: target.external === true };
      node.edges.push(edge); edges.push(edge); assert.ok(edges.length <= LIMITS.edges);
      if (!edge.external) await visit(edge.to, viaDynamic || edge.kind === 'dynamic');
    }
    active.delete(path);
  }
  await visit(entry);
  const styleSet = new Set(styles);
  for (const path of requiredStyles) assert.ok(styleSet.has(path), `MISSING_REQUIRED_STYLE_ROOT: ${path}`);
  return { entry, nodes: [...nodes.values()], edges, styles, cycles, diagnosticOnly: diagnosticCjs,
    unreviewedCjs, successfulCompilation: false,
    stylePolicy: 'EAGER_DECLARATION_ORDER_DFS_LITERAL_DYNAMIC_AT_LEXICAL_EDGE_REALPATH_DEDUP',
    dynamicStylesEager: true, legacyAsyncStyleEquivalence: false };
}
export function materializedPath(output, path, sourceRoot, packageRoots) {
  if (inside(sourceRoot, path)) return join(output, 'materialized/source', relative(sourceRoot, path));
  const root = [...packageRoots].sort((a, b) => b.length - a.length).find(root => inside(root, path));
  assert.ok(root, `NO_ORIGINAL_PACKAGE_IDENTITY: ${path}`);
  return join(output, 'materialized/packages', hash(root).slice(0, 24), relative(root, path));
}
export function identityMetadata(path, root, inspect) {
  assert.ok(inside(root, path));
  const result = []; let directory = dirname(path), count = 0;
  while (inside(root, directory)) {
    assert.ok(count++ < 40, 'PACKAGE_ANCESTOR_BOUND');
    const candidate = join(directory, 'package.json');
    if (fs.existsSync(candidate)) { inspect(candidate); result.push(candidate); }
    if (directory === root) break;
    directory = dirname(directory);
  }
  return result;
}
export async function rewriteResolved(babel, code, filename, destination, edges, targets, providers, inputMap) {
  const ids = parity.providerIds(providers), expected = new Map(edges.map(edge => [edge.start, edge]));
  const events = [];
  function change(path, owner) {
    const edge = expected.get(owner.node.start); assert.ok(edge, `MISSING_RESOLVED_AST_EDGE: ${filename}`);
    assert.equal(path.node.value, edge.source);
    const target = edge.external ? ids.forward.get(edge.source) : targets.get(edge.to);
    assert.ok(target, `MISSING_MATERIALIZED_TARGET: ${edge.to}`);
    path.replaceWith(babel.types.stringLiteral(edge.external ? target : local(destination, target)));
    expected.delete(owner.node.start); events.push({ from: edge.source, to: target, kind: edge.kind });
  }
  const transformed = babel.transformSync(code, { filename, configFile: false, babelrc: false,
    sourceType: 'unambiguous', sourceMaps: true, sourceFileName: filename, inputSourceMap: inputMap ?? false,
    plugins: [() => ({ visitor: {
      Program(path) { path.traverse({ StringLiteral(value) {
        assert.ok(!value.node.value.startsWith(parity.PROVIDER_PREFIX), 'PROVIDER_SENTINEL_COLLISION');
      } }); },
      ImportDeclaration(path) { change(path.get('source'), path); },
      ExportNamedDeclaration(path) { if (path.node.source) change(path.get('source'), path); },
      ExportAllDeclaration(path) { change(path.get('source'), path); },
      CallExpression(path) {
        if (path.node.callee.type === 'Import' ||
            (path.node.callee.name === 'require' && !path.scope.getBinding('require'))) {
          assert.ok(path.node.arguments.length === 1 && path.get('arguments.0').isStringLiteral(),
            'RESIDUAL_NONLITERAL_MODULE');
          assert.notEqual(path.node.callee.name, 'require', 'RESIDUAL_UNSHADOWED_REQUIRE');
          change(path.get('arguments.0'), path);
        }
      },
    } })],
    generatorOpts: { shouldPrintComment: text => !/^[#@]\s*sourceMappingURL=/.test(text.trim()) },
  });
  assert.equal(expected.size, 0, 'UNCONSUMED_GRAPH_EDGES');
  const map = parity.materializationMap(parity.normalizeMap(transformed.map, filename), destination);
  return { code: transformed.code, map, events };
}

export async function dayjsBridge(manifest, source, destination) {
  assert.ok(inside(manifest.output, destination)); assert.equal(fs.existsSync(destination), false);
  assert.ok(source.endsWith(DAYJS.suffix)); assert.equal(boundedHash(source).sha256, DAYJS.sha256);
  mkdir(destination);
  const rollup = tool(manifest, 'rollup'), resolver = tool(manifest, '@rollup/plugin-node-resolve');
  const common = tool(manifest, '@rollup/plugin-commonjs'), jp = tool(manifest, '@rollup/plugin-json');
  const babel = tool(manifest, '@babel/core'), proxies = new Map(), warnings = [];
  const bundle = await rollup.rollup({
    input: source, external: id => manifest.external.includes(id), preserveEntrySignatures: 'strict',
    maxParallelFileOps: 1, plugins: [{
      name: 'exact-reviewed-installed-dayjs-locale',
      load(id) {
        if (id.startsWith('\0')) return null;
        if (id === source + '?commonjs-entry') { proxies.set(id, source); return null; }
        assert.equal(fs.realpathSync(id), source, `DAYJS_CLOSURE_ESCAPE: ${id}`);
        assert.equal(boundedHash(id).sha256, DAYJS.sha256); return null;
      },
    }, (jp.default ?? jp)(), resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }),
    (common.default ?? common)()],
    onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
      assert.notEqual(warning.code, 'UNRESOLVED_IMPORT', warning.message); },
  });
  try {
    const result = await bundle.write({ format: 'es', dir: destination, preserveModules: true,
      entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs', sourcemap: true });
    const chunks = result.output.filter(row => row.type === 'chunk');
    assert.ok(chunks.length <= 16);
    const files = parity.ownedOutputSet(destination, chunks.map(row => join(destination, row.fileName)));
    for (const chunk of chunks) {
      const analysis = analyzeRuntime(babel, chunk.code, join(destination, chunk.fileName));
      assert.equal(analysis.unsupported.length, 0);
      assert.equal(analysis.edges.some(edge => edge.kind === 'require'), false, 'DAYJS_RESIDUAL_REQUIRE');
      for (const id of [...chunk.imports, ...chunk.dynamicImports])
        parity.exactImportPolicy(id, join(destination, chunk.fileName), files, manifest.external);
    }
    const entries = chunks.filter(row => row.isEntry && (row.facadeModuleId === source ||
      proxies.get(row.facadeModuleId) === source));
    assert.equal(entries.length, 1, 'MISSING_DAYJS_ENTRY_FACADE');
    return { source: boundedHash(source), entry: join(destination, entries[0].fileName),
      chunks: chunks.map(row => ({ file: join(destination, row.fileName), imports: row.imports,
        exports: row.exports, dynamicImports: row.dynamicImports, facadeModuleId: row.facadeModuleId })),
      proxies: [...proxies], warnings, defaultFallback: false };
  } finally { await bundle.close(); }
}

export function installedCjsScopes(manifest) {
  const pkg = manifest.manifests.find(row => row.name === 'core-js');
  assert.ok(pkg && pkg.version === COREJS.version);
  assert.equal(boundedHash(pkg.file).sha256, COREJS.manifestSha256);
  const pins = new Map(manifest.files.map(row => [row.file, row]));
  const scopes = [{ name: 'core-js', root: pkg.root, metadata: assertPin(pkg.file, pins),
    files: COREJS.files, bytes: COREJS.bytes, exactEntry: null }];
  for (const item of EXACT_UMD) {
    const matches = manifest.files.filter(row => row.file.endsWith(item.suffix));
    assert.equal(matches.length, 1, `EXACT_UMD_ENTRY_NOT_UNIQUE: ${item.name}`);
    assert.equal(matches[0].sha256, item.sha256);
    const owner = manifest.manifests.find(row => inside(row.root, matches[0].file));
    assert.ok(owner, `EXACT_UMD_METADATA_MISSING: ${item.name}`);
    scopes.push({ name: item.name, root: dirname(matches[0].file), exactEntry: matches[0].file,
      metadata: assertPin(owner.file, pins),
      entrySha256: item.sha256, files: 1, bytes: 16 * 1024 });
  }
  const clockRows = Object.values(RAF_CLOCK).map(item => {
    const owner = manifest.manifests.find(row => row.name === item.name);
    assert.ok(owner && owner.version === item.version, `RAF_CLOCK_PACKAGE_IDENTITY: ${item.name}`);
    assert.equal(boundedHash(owner.file).sha256, item.manifestSha256);
    const input = join(owner.root, item.entry), pin = assertPin(input, pins);
    assert.equal(pin.sha256, item.sha256);
    return { owner, input, pin, metadata: assertPin(owner.file, pins) };
  });
  scopes.push({ name: 'raf-clock', root: clockRows[0].owner.root,
    allowedFiles: clockRows.map(row => row.input), files: 2, bytes: 4096,
    metadata: clockRows.map(row => row.metadata),
    approvedBareEdge: { from: clockRows[0].input, source: 'performance-now', to: clockRows[1].input } });
  return scopes;
}
export function cjsScopeFor(path, scopes) {
  return scopes.find(scope => scope.allowedFiles ? scope.allowedFiles.includes(path)
    : scope.exactEntry ? path === scope.exactEntry : inside(scope.root, path));
}
export async function auditInstalledCjs(manifest, scope, entries) {
  assert.ok(entries.length > 0 && entries.length <= COREJS.entries);
  const babel = tool(manifest, '@babel/core'), pins = new Map(manifest.files.map(row => [row.file, row]));
  const inputs = new Map(), edges = [], runtimeCode = [], cycles = [], active = new Set();
  let bytes = 0;
  const inspect = path => {
    assert.ok(scope.allowedFiles ? scope.allowedFiles.includes(path)
      : scope.exactEntry ? path === scope.exactEntry : inside(scope.root, path),
      `INSTALLED_CJS_CLOSURE_ESCAPE: ${path}`);
    assert.match(path, /\.(?:js|json)$/, 'INSTALLED_CJS_MODULE_KIND');
    return assertPin(path, pins, COREJS.perFile);
  };
  const oracle = resolverOracle(manifest, inspect);
  async function visit(path) {
    const pin = inspect(path);
    if (active.has(path)) cycles.push(path);
    if (inputs.has(path)) return;
    inputs.set(path, pin); bytes += pin.bytes;
    assert.ok(inputs.size <= scope.files && bytes <= scope.bytes, 'INSTALLED_CJS_CLOSURE_BOUND');
    if (path.endsWith('.json')) return;
    const analysis = analyzeRuntime(babel, read(path, 'utf8'), path);
    assert.equal(analysis.unsupported.length, 0,
      `INSTALLED_CJS_SYNTAX_UNSUPPORTED: ${path} ${analysis.unsupported.join(',')}`);
    for (const call of analysis.runtimeCode) {
      assert.ok(scope.name !== 'core-js' || (call.name === 'Function' && call.literal === 'return this'),
        `INSTALLED_CJS_RUNTIME_LOADER_UNSUPPORTED: ${path}:${call.line} ${call.name}`);
      runtimeCode.push({ file: path, ...call });
    }
    active.add(path);
    for (const edge of analysis.edges) {
      assert.equal(edge.kind, 'require', `INSTALLED_CJS_NON_REQUIRE_EDGE: ${path}`);
      const approved = scope.approvedBareEdge;
      assert.ok(edge.source.startsWith('.') || (approved?.from === path && approved.source === edge.source),
        `INSTALLED_CJS_NEW_PACKAGE_OR_PROVIDER: ${path} ${edge.source}`);
      const target = await oracle.resolve(edge.source, path, 'require');
      assert.notEqual(target.external, true, 'INSTALLED_CJS_UNEXPECTED_EXTERNAL');
      if (!edge.source.startsWith('.')) assert.equal(target.id, approved.to, 'RAF_CLOCK_RESOLVER_EDGE_DRIFT');
      edges.push({ ...edge, from: path, to: target.id, conditions: ['default', 'module', 'require'] });
      await visit(target.id);
    }
    active.delete(path);
  }
  try {
    for (const path of entries) await visit(path);
    return { scope: scope.name, entries, inputs: [...inputs.values()], bytes, edges,
      cycles, runtimeCode, resolutions: oracle.decisions, warnings: oracle.warnings,
      metadata: scope.metadata ?? null, originalSideEffectsPreserved: true,
      externalProviders: [], moduleSideEffectsOverridden: false };
  } finally { oracle.close(); }
}
export async function installedCjsBridge(manifest, scope, entries, destination) {
  assert.ok(inside(manifest.output, destination)); assert.equal(fs.existsSync(destination), false);
  mkdir(destination);
  let audit;
  try {
    audit = await auditInstalledCjs(manifest, scope, entries);
    write(join(destination, 'closure.private.json'), audit);
  } catch (error) {
    write(join(destination, 'closure-failure.private.json'), { scope: scope.name, entries,
      failure: { message: error.message, stack: error.stack } }); throw error;
  }
  const allowed = new Map(audit.inputs.map(row => [row.file, row])), proxies = new Map(), decisions = [], warnings = [];
  const rollup = tool(manifest, 'rollup'), resolver = tool(manifest, '@rollup/plugin-node-resolve');
  const common = tool(manifest, '@rollup/plugin-commonjs'), jp = tool(manifest, '@rollup/plugin-json'), babel = tool(manifest, '@babel/core');
  const bundle = await rollup.rollup({
    input: entries, preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
    plugins: [{ name: 'exact-audited-installed-cjs-closure',
      async resolveId(source, importer, options) {
        if (source.startsWith('\0')) return null;
        const result = await this.resolve(source, importer, { ...options, skipSelf: true });
        assert.ok(result && !result.external, `INSTALLED_CJS_RESOLUTION_REFUSED: ${source}`);
        const underlying = result.id.startsWith('\0') ? null : result.id.replace(/\?commonjs-entry$/, '');
        if (underlying) assert.ok(allowed.has(fs.realpathSync(underlying)), `INSTALLED_CJS_UNAUDITED_RESOLUTION: ${result.id}`);
        decisions.push({ source, importer, result, require: options?.custom?.['node-resolve']?.isRequire === true });
        return result;
      },
      load(id) {
        if (id.startsWith('\0')) return null;
        if (id.endsWith('?commonjs-entry')) {
          const path = id.slice(0, -'?commonjs-entry'.length);
          assert.ok(entries.includes(path), `INSTALLED_CJS_UNKNOWN_PROXY: ${id}`);
          proxies.set(id, path); return null;
        }
        const path = fs.realpathSync(id), pin = allowed.get(path);
        assert.ok(pin, `INSTALLED_CJS_UNAUDITED_LOAD: ${path}`);
        assert.equal(boundedHash(path, COREJS.perFile).sha256, pin.sha256);
        return null;
      },
    }, (jp.default ?? jp)(), resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }), (common.default ?? common)()],
    onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
      assert.notEqual(warning.code, 'UNRESOLVED_IMPORT', warning.message); },
  });
  try {
    const generated = await bundle.write({ format: 'es', dir: destination, preserveModules: true,
      preserveModulesRoot: scope.root,
      entryFileNames: row => 'modules/' + hash(row.facadeModuleId ?? row.name).slice(0, 24) + '.mjs',
      chunkFileNames: 'chunks/[hash].mjs', sourcemap: true });
    const chunks = generated.output.filter(row => row.type === 'chunk');
    assert.ok(chunks.length <= COREJS.outputs, 'INSTALLED_CJS_OUTPUT_BOUND');
    const files = parity.ownedOutputSet(destination, chunks.map(row => join(destination, row.fileName)));
    const redirects = new Map();
    for (const chunk of chunks) {
      const analysis = analyzeRuntime(babel, chunk.code, join(destination, chunk.fileName));
      assert.equal(analysis.unsupported.length, 0, 'INSTALLED_CJS_RESIDUAL_UNSUPPORTED');
      assert.equal(analysis.edges.some(edge => edge.kind === 'require'), false, 'INSTALLED_CJS_RESIDUAL_REQUIRE');
      for (const specifier of [...chunk.imports, ...chunk.dynamicImports]) {
        const target = !specifier.startsWith('.') && !isAbsolute(specifier)
          ? resolve(destination, specifier) : resolve(dirname(join(destination, chunk.fileName)), specifier);
        assert.ok(files.has(target), `INSTALLED_CJS_UNKNOWN_EMITTED_METADATA: ${specifier}`);
      }
      if (chunk.isEntry) {
        const original = entries.includes(chunk.facadeModuleId) ? chunk.facadeModuleId : proxies.get(chunk.facadeModuleId);
        assert.ok(original && !redirects.has(original), `INSTALLED_CJS_MISSING_OR_DUPLICATE_FACADE: ${chunk.facadeModuleId}`);
        redirects.set(original, join(destination, chunk.fileName));
      }
    }
    assert.equal(redirects.size, entries.length, 'INSTALLED_CJS_MISSING_FACADE');
    const outputs = inventory(destination, 4 * 1024 ** 2);
    for (const row of audit.inputs) assert.equal(boundedHash(row.file).sha256, row.sha256);
    return { scope: scope.name, audit, redirects: [...redirects], chunks: chunks.map(row => ({
      file: join(destination, row.fileName), imports: row.imports, exports: row.exports,
      dynamicImports: row.dynamicImports, facadeModuleId: row.facadeModuleId })),
    decisions, proxies: [...proxies], warnings, outputs, sideEffectsPreserved: true,
    sideEffectsFalseInjected: false, noExternalProviders: true };
  } finally { await bundle.close(); }
}

// Conservatively enumerate every public source re-export; unresolved provider stars require review.
export function expectedPublicExports(babel, graph, readCode) {
  const nodes = new Map(graph.nodes.map(node => [node.file, node])), memo = new Map(), visiting = new Set();
  function names(file) {
    if (memo.has(file)) return memo.get(file);
    assert.ok(!visiting.has(file), `PUBLIC_STAR_CYCLE_REQUIRES_REVIEW: ${file}`);
    visiting.add(file);
    const node = nodes.get(file); assert.ok(node && !node.style && !node.data);
    const ast = babel.parseSync(readCode(file), { filename: file, configFile: false, babelrc: false,
      sourceType: 'unambiguous' });
    const explicit = new Set(), stars = new Map();
    for (const item of ast.program.body) {
      if (item.type === 'ExportDefaultDeclaration') explicit.add('default');
      if (item.type === 'ExportNamedDeclaration') {
        if (item.declaration) for (const name of Object.keys(babel.types.getOuterBindingIdentifiers(item.declaration))) explicit.add(name);
        for (const value of item.specifiers) explicit.add(value.exported.name ?? value.exported.value);
      }
      if (item.type === 'ExportAllDeclaration') {
        const edge = node.edges.find(edge => edge.source === item.source.value && edge.kind === 'export');
        assert.ok(edge && !edge.external, `PUBLIC_PROVIDER_STAR_REQUIRES_REVIEW: ${item.source.value}`);
        for (const name of names(edge.to)) if (name !== 'default') {
          const origins = stars.get(name) ?? new Set(); origins.add(edge.to); stars.set(name, origins);
        }
      }
    }
    for (const [name, origins] of stars) {
      assert.ok(explicit.has(name) || origins.size === 1, `PUBLIC_STAR_AMBIGUITY_REQUIRES_REVIEW: ${name}`);
      if (!explicit.has(name)) explicit.add(name);
    }
    visiting.delete(file); memo.set(file, explicit); return explicit;
  }
  return [...names(graph.entry)].sort();
}
export function compareExportSets(expected, native, converted) {
  const sorted = values => [...new Set(values)].sort();
  const diff = (left, right) => left.filter(value => !right.includes(value));
  const a = sorted(expected), b = sorted(native), c = sorted(converted);
  return { expected: a, native: b, converted: c, missingNative: diff(a, b), extraNative: diff(b, a),
    missingConverted: diff(b, c), extraConverted: diff(c, b) };
}
export function assertExportParity(value) {
  for (const name of ['missingNative', 'extraNative', 'missingConverted', 'extraConverted'])
    assert.equal(value[name].length, 0, `PUBLIC_EXPORT_DIFFERENCE: ${name} ${value[name].join(',')}`);
}
export function assertPhaseImage(current, child = false) {
  const limit = child ? LIMITS.childKiB : LIMITS.mainKiB;
  assert.ok(current.rssKiB <= limit && current.hwmKiB <= limit, child ? 'FINAL_CHILD_MEMORY_BOUND' : 'FINAL_PHASE_MEMORY_BOUND');
}
function readManifest(output) {
  const manifest = json(join(output, 'build-inputs.private.json'));
  assert.equal(manifest.output, output); assert.equal(manifest.mode, 'compile');
  assert.equal(boundedHash(join(output, 'executor.private.mjs')).sha256, manifest.builderSha256);
  assert.equal(boundedHash(join(output, 'r11-plan.private.json'), 6 * 1024 ** 2).sha256, BASIS.planSha256);
  const deadline = join(output, 'deadline.private.json');
  if (fs.existsSync(deadline)) manifest.deadlineAt = json(deadline).deadlineAt;
  return manifest;
}
function phaseBinding(output, manifest) {
  return { builderSha256: manifest.builderSha256,
    inputManifestSha256: boundedHash(join(output, 'build-inputs.private.json'), LIMITS.manifestBytes).sha256 };
}
export function writeCheckpoint(output, manifest, name, data, inputs = []) {
  assert.match(name, /^[a-z][a-z0-9-]+$/);
  const path = join(output, 'plans', name + '.private.json');
  const body = JSON.stringify({ binding: phaseBinding(output, manifest), data });
  assert.ok(Buffer.byteLength(body) <= LIMITS.manifestBytes, 'PHASE_PLAN_BYTE_BOUND');
  mkdir(dirname(path)); fs.writeFileSync(path, body, { flag: 'wx', mode: 0o600 });
  const pin = boundedHash(path, LIMITS.manifestBytes);
  write(join(output, 'checkpoints', name + '.private.json'), {
    binding: phaseBinding(output, manifest), output: pin, inputs,
  });
  return pin;
}
export function readCheckpoint(output, manifest, name) {
  const path = join(output, 'checkpoints', name + '.private.json');
  const checkpoint = json(path), binding = phaseBinding(output, manifest);
  assert.deepEqual(checkpoint.binding, binding, 'PHASE_CHECKPOINT_BASIS_DRIFT');
  assert.equal(checkpoint.output.file, join(output, 'plans', name + '.private.json'));
  assert.equal(boundedHash(checkpoint.output.file, LIMITS.manifestBytes).sha256, checkpoint.output.sha256,
    'PHASE_PLAN_DRIFT');
  for (const pin of checkpoint.inputs)
    assert.equal(boundedHash(pin.file, LIMITS.manifestBytes).sha256, pin.sha256, `PHASE_INPUT_DRIFT: ${pin.file}`);
  const record = json(checkpoint.output.file);
  assert.deepEqual(record.binding, binding, 'PHASE_DATA_BASIS_DRIFT');
  return { data: record.data, pin: checkpoint.output };
}
export function writeRecordIndex(output, name, records, keyOf = row => row.file) {
  assert.match(name, /^[a-z][a-z0-9-]+$/);
  assert.ok(records.length <= LIMITS.modules * 4, 'RECORD_COUNT_BOUND');
  const shards = [], seen = new Set();
  for (let start = 0; start < records.length; start += LIMITS.batchModules) {
    const rows = records.slice(start, start + LIMITS.batchModules).map((data, offset) => {
      const key = keyOf(data, start + offset); assert.equal(typeof key, 'string');
      assert.ok(!seen.has(key), `DUPLICATE_RECORD_IDENTITY: ${key}`); seen.add(key);
      return { index: start + offset, key, sha256: hash(JSON.stringify(data)), data };
    });
    const path = join(output, 'records', name, String(shards.length).padStart(5, '0') + '.private.json');
    const body = JSON.stringify(rows);
    assert.ok(Buffer.byteLength(body) <= LIMITS.shardBytes, 'RECORD_SHARD_BYTE_BOUND');
    mkdir(dirname(path)); fs.writeFileSync(path, body, { flag: 'wx', mode: 0o600 });
    shards.push({ ...boundedHash(path, LIMITS.shardBytes), start, count: rows.length });
  }
  return { name, count: records.length, batchSize: LIMITS.batchModules, shards };
}
export function readRecordBatch(output, index, batch) {
  assert.match(index.name, /^[a-z][a-z0-9-]+$/);
  assert.equal(index.batchSize, LIMITS.batchModules);
  assert.equal(index.shards.length, Math.ceil(index.count / LIMITS.batchModules));
  const shard = index.shards[batch]; assert.ok(shard, 'RECORD_BATCH_MISSING');
  assert.equal(shard.start, batch * LIMITS.batchModules);
  assert.equal(shard.count, Math.min(LIMITS.batchModules, index.count - shard.start));
  assert.equal(shard.file, join(output, 'records', index.name, String(batch).padStart(5, '0') + '.private.json'));
  assert.equal(fs.realpathSync(shard.file), shard.file, 'RECORD_SHARD_SYMLINK');
  assert.equal(boundedHash(shard.file, LIMITS.shardBytes).sha256, shard.sha256, 'RECORD_SHARD_DRIFT');
  const rows = json(shard.file); assert.equal(rows.length, shard.count);
  rows.forEach((row, offset) => {
    assert.equal(row.index, shard.start + offset, 'RECORD_INDEX_SEQUENCE');
    assert.equal(hash(JSON.stringify(row.data)), row.sha256, 'RECORD_CONTENT_DRIFT');
  });
  return rows;
}
export function* readRecords(output, index) {
  const seen = new Set(); let count = 0;
  for (let batch = 0; batch < index.shards.length; batch += 1)
    for (const row of readRecordBatch(output, index, batch)) {
      assert.ok(!seen.has(row.key), `DUPLICATE_RECORD_IDENTITY: ${row.key}`);
      seen.add(row.key); count += 1; yield row;
    }
  assert.equal(count, index.count, 'RECORD_COMPLETENESS');
}
function installGuards(manifest, used) {
  const pins = new Map([...manifest.files, ...manifest.sources, manifest.node, manifest.guard].map(row => [row.file, row]));
  const checked = new Map();
  const inspect = path => {
    if (typeof path === 'number') return;
    if (path instanceof URL) path = fileURLToPath(path);
    if (Buffer.isBuffer(path)) path = path.toString();
    if (typeof path !== 'string' || path.startsWith('/proc/') || path.startsWith('/sys/')) return;
    if (!fs.existsSync(path) || !fs.statSync(path).isFile()) return;
    const real = fs.realpathSync(path);
    if (inside(manifest.output, real)) return;
    const pin = pins.get(real); assert.ok(pin, `UNSEALED_FILE_READ: ${real}`);
    const stat = fs.statSync(real), before = checked.get(real);
    if (before) { assert.equal(stat.size, before.size); assert.equal(stat.mtimeMs, before.mtimeMs); return; }
    assert.equal(boundedHash(real, real === manifest.node.file ? 256 * 1024 ** 2 : 32 * 1024 ** 2).sha256, pin.sha256);
    checked.set(real, stat); used.set(real, pin);
  };
  fs.readFileSync = function (path, ...args) { inspect(path); return read(path, ...args); };
  fs.openSync = function (path, ...args) { inspect(path); return open(path, ...args); };
  for (const key of ['readFile', 'open']) {
    const original = fs[key].bind(fs), promise = fs.promises[key].bind(fs.promises);
    fs[key] = function (path, ...args) { inspect(path); return original(path, ...args); };
    fs.promises[key] = function (path, ...args) { inspect(path); return promise(path, ...args); };
  }
  for (const ext of ['.js', '.json', '.node']) {
    const previous = Module._extensions[ext];
    Module._extensions[ext] = (module, path) => { inspect(path); return previous(module, path); };
  }
  const refuse = () => { throw new Error('UNEXPECTED_TOOL_WORKER_OR_PROCESS'); };
  for (const key of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[key] = refuse;
  createRequire(import.meta.url)('node:worker_threads').Worker = class { constructor() { refuse(); } };
  syncBuiltinESMExports();
  return inspect;
}
function assertIsolated(manifest) {
  return validateSandbox(read('/proc/self/status', 'utf8'), read('/proc/self/mountinfo', 'utf8'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    manifest, read('/proc/net/route', 'utf8'), networkInterfacesFromProc(read('/proc/net/dev', 'utf8')));
}
export function prepare(output, planPath, cachePath, diagnosticOnly = false) {
  const directory = freshOutput(output), report = { status: 'PREPARATION_FAILED', acceptance: false,
    startedAt: new Date().toISOString() };
  mkdir(directory);
  try {
    const { plan, previous, cached, pins } = loadBasis(planPath, cachePath);
    for (const name of ['empty', 'tmp', 'jobs', 'materialized', 'native', 'output', 'receipts']) mkdir(join(directory, name));
    fs.writeFileSync(join(directory, 'executor.private.mjs'), read(self), { flag: 'wx', mode: 0o400 });
    fs.writeFileSync(join(directory, 'r11-plan.private.json'), read(join(workspace, BASIS.plan)), { flag: 'wx', mode: 0o400 });
    const retainedSources = [];
    for (const row of previous.sources) {
      assert.equal(boundedHash(row.file).sha256, row.sha256, 'ORIGINAL_SOURCE_DRIFT');
      const target = join(directory, 'source', relative(join(cachePath, 'source'), row.file));
      assert.ok(inside(join(directory, 'source'), target));
      mkdir(dirname(target)); fs.writeFileSync(target, read(row.file), { flag: 'wx', mode: 0o400 });
      retainedSources.push({ ...boundedHash(target), origin: 'RETAINED_IMMUTABLE_SOURCE_COPY' });
    }
    const frozen = Object.entries(FROZEN).map(([path, sha256]) => ({ ...boundedHash(join(workspace, path)), sha256 }));
    const id = randomUUID().replaceAll('-', '');
    const manifest = { ...previous, output: directory, workspace, mode: 'compile',
      builderSha256: boundedHash(join(directory, 'executor.private.mjs')).sha256,
      compileUnit: `aibiz-l02-linked-${id}.service`, controllerUnit: `aibiz-l02-linked-controller-${id}.service`,
      sources: [...previous.sources, ...pins, ...frozen, ...retainedSources],
      retainedSources,
      launcherImage: image(),
      cacheRecords: cached.records.map(record => ({ file: record.file, sourceSha256: record.sourceSha256,
        code: record.code, map: record.map, key: record.key })),
      priorCache: join(workspace, BASIS.cache), cachePairsSha256: cached.pairsSha256,
      sourceRoot: join(workspace, BASIS.cache, 'source'), originalSourceEntry: previous.sourceEntry,
      expectedStyles: previous.styleInputs, planSourceInputs: plan.source.inputs,
      outerNamespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
      sourcePrepassReplayed: false, stylePolicy: 'INTENTIONAL_PRIVATE_EAGER_DECLARATION_ORDER_DFS',
      diagnosticOnly,
    };
    assert.equal(manifest.files.length, 15970);
    write(join(directory, 'build-inputs.private.json'), manifest);
    Object.assign(report, { status: 'PREPARED_NOT_EXECUTED', manifest: boundedHash(join(directory, 'build-inputs.private.json')),
      originalEntry: manifest.originalSourceEntry, cachePairsSha256: cached.pairsSha256 });
    return manifest;
  } catch (error) {
    report.failure = { message: error.message, stack: error.stack }; throw error;
  } finally { report.finishedAt = new Date().toISOString(); write(join(directory, 'preparation.private.json'), report); }
}
function execPhase(output, phase) {
  const manifest = readManifest(output); progress(output, phase, { event: 'exec-fresh-image' });
  process.execve(manifest.node.file, [manifest.node.file, '--max-old-space-size=256',
    join(output, 'executor.private.mjs'), '--phase', phase, '--phase-output', output], process.env);
}
function originalReader(manifest) {
  const pins = new Map([...manifest.files, ...manifest.sources].map(row => [row.file, row]));
  const cache = new Map(manifest.cacheRecords.map(row => [row.file, row]));
  const inspect = path => assertPin(path, pins);
  return { pins, cache, inspect, readCode(path) {
    const row = cache.get(path); inspect(path);
    if (!row) return read(path, 'utf8');
    assertPin(row.code.file, pins, 8 * 1024 ** 2); assertPin(row.map.file, pins, 8 * 1024 ** 2);
    return read(row.code.file, 'utf8');
  } };
}
export async function discoverGraph(output, manifest) {
  const original = originalReader(manifest), scopes = installedCjsScopes(manifest);
  const oracle = resolverOracle(manifest, original.inspect);
  try {
    const graph = await collectGraph({ babel: tool(manifest, '@babel/core'), entry: manifest.originalSourceEntry,
      readCode: original.readCode, inspect: original.inspect,
      sourceFile: path => inside(manifest.sourceRoot, path), resolveReference: oracle.resolve,
      requiredStyles: manifest.expectedStyles, cjsBoundary: path => !!cjsScopeFor(path, scopes) });
    const jobs = [];
    for (const node of graph.nodes.filter(row => row.file.endsWith(DAYJS.suffix)))
      jobs.push({ name: 'dayjs', entries: [node.file] });
    for (const scope of scopes) {
      const entries = graph.nodes.filter(node => node.cjsBoundary && cjsScopeFor(node.file, [scope])).map(row => row.file);
      if (entries.length) jobs.push({ name: scope.name, entries });
    }
    const nodes = writeRecordIndex(output, 'graph-nodes', graph.nodes);
    const resolutions = writeRecordIndex(output, 'original-resolutions', oracle.decisions,
      (row, index) => String(index));
    writeCheckpoint(output, manifest, 'discovery', { entry: graph.entry, nodes, resolutions,
      styles: graph.styles.map(original.inspect), cycles: graph.cycles, edges: graph.edges.length,
      bridgeJobs: jobs, warnings: oracle.warnings, allRequiredStylesPresent: true,
      stylePolicy: graph.stylePolicy }, graph.nodes.map(row => original.inspect(row.file)));
  } catch (error) {
    write(join(output, 'graph-failed.private.json'), { failure: { message: error.message, stack: error.stack },
      resolutions: oracle.decisions, warnings: oracle.warnings }); throw error;
  } finally { oracle.close(); }
}
export async function enumeratePublicPhase(output, manifest) {
  const discovery = readCheckpoint(output, manifest, 'discovery'), original = originalReader(manifest);
  const nodes = [...readRecords(output, discovery.data.nodes)].map(row => row.data);
  const expected = expectedPublicExports(tool(manifest, '@babel/core'),
    { entry: discovery.data.entry, nodes }, original.readCode);
  writeCheckpoint(output, manifest, 'public-exports', { expectedExports: expected }, [discovery.pin]);
}
export async function buildBridgePhase(output, manifest, index) {
  const discovery = readCheckpoint(output, manifest, 'discovery'), job = discovery.data.bridgeJobs[index];
  assert.ok(job, 'BRIDGE_JOB_INDEX');
  let bridge;
  if (job.name === 'dayjs') {
    assert.equal(job.entries.length, 1);
    bridge = await dayjsBridge(manifest, job.entries[0], join(output, 'dayjs-bridge'));
  } else {
    const scope = installedCjsScopes(manifest).find(row => row.name === job.name);
    assert.ok(scope, 'UNREVIEWED_BRIDGE_JOB');
    bridge = await installedCjsBridge(manifest, scope, job.entries, join(output, 'installed-cjs', scope.name));
  }
  const detail = join(output, job.name + '-bridge.private.json'); write(detail, bridge);
  const chunks = bridge.chunks.map(row => ({ file: row.file, code: boundedHash(row.file),
    map: boundedHash(row.file + '.map'), facadeModuleId: row.facadeModuleId }));
  const redirects = job.name === 'dayjs' ? [[job.entries[0], bridge.entry]] : bridge.redirects;
  const dependencies = [...(bridge.audit?.inputs ?? []), ...(bridge.audit?.metadata
    ? Array.isArray(bridge.audit.metadata) ? bridge.audit.metadata : [bridge.audit.metadata] : [])];
  writeCheckpoint(output, manifest, 'bridge-' + String(index).padStart(5, '0'),
    { name: job.name, redirects, chunks, detail: boundedHash(detail, LIMITS.manifestBytes) },
    [discovery.pin, boundedHash(detail, LIMITS.manifestBytes), ...dependencies,
      ...chunks.flatMap(row => [row.code, row.map])]);
}
export async function integrateBridgePlans(output, manifest) {
  const discovery = readCheckpoint(output, manifest, 'discovery');
  const original = originalReader(manifest), babel = tool(manifest, '@babel/core');
  const nodes = [...readRecords(output, discovery.data.nodes)].map(row => row.data);
  const targets = new Map(nodes.map(node => [node.file,
    materializedPath(output, node.file, manifest.sourceRoot, manifest.packageRoots)]));
  const dependencies = [discovery.pin], bridgeNodes = [], redirected = new Set();
  for (let index = 0; index < discovery.data.bridgeJobs.length; index += 1) {
    const bridge = readCheckpoint(output, manifest, 'bridge-' + String(index).padStart(5, '0'));
    dependencies.push(bridge.pin);
    const files = parity.ownedOutputSet(output, bridge.data.chunks.map(row => row.file));
    for (const chunk of bridge.data.chunks) {
      const analysis = analyzeRuntime(babel, read(chunk.file, 'utf8'), chunk.file);
      assert.equal(analysis.unsupported.length, 0); assert.equal(analysis.commonjs.length, 0);
      const edges = analysis.edges.map(ref => {
        const target = parity.exactImportPolicy(ref.source, chunk.file, files, manifest.external);
        return { ...ref, from: chunk.file, to: target.id, external: target.kind === 'provider' };
      });
      bridgeNodes.push({ file: chunk.file, bridge: true, code: chunk.code, map: chunk.map, edges });
      targets.set(chunk.file, materializedPath(output, chunk.file, output, []));
    }
    for (const [source, entry] of bridge.data.redirects) {
      assert.ok(targets.has(source) && targets.has(entry), 'BRIDGE_REDIRECT_MAPPING_MISSING');
      assert.ok(!redirected.has(source), 'DUPLICATE_BRIDGE_REDIRECT'); redirected.add(source);
      targets.set(source, targets.get(entry));
    }
  }
  const records = [], metadata = new Set(), destinations = new Set();
  function append(record) {
    assert.ok(!destinations.has(record.destination), 'MATERIALIZED_DESTINATION_COLLISION');
    destinations.add(record.destination); records.push(record);
  }
  for (const node of [...nodes, ...bridgeNodes]) {
    if (node.cjsBoundary || node.commonjs?.length) {
      assert.ok(redirected.has(node.file), `MISSING_CJS_REDIRECT: ${node.file}`); continue;
    }
    const originalPin = node.bridge ? node.code : original.inspect(node.file);
    const cached = original.cache.get(node.file);
    append({ ...node, kind: node.bridge ? 'bridge' : node.style ? 'style' : node.data ? 'json' : 'module',
      destination: targets.get(node.file), original: originalPin,
      code: node.code ?? cached?.code ?? originalPin, map: node.map ?? cached?.map ?? null });
    if (node.bridge) continue;
    const root = inside(manifest.sourceRoot, node.file) ? join(manifest.sourceRoot, 'components/ibiz-next-vue3')
      : [...manifest.packageRoots].sort((a, b) => b.length - a.length).find(path => inside(path, node.file));
    if (root) for (const path of identityMetadata(node.file, root, original.inspect)) metadata.add(path);
  }
  const config = join(manifest.sourceRoot, 'components/ibiz-next-vue3/tsconfig.json'); metadata.add(config);
  for (const path of metadata) append({ kind: 'metadata', file: path, original: original.inspect(path),
    code: original.inspect(path), destination: materializedPath(output, path, manifest.sourceRoot, manifest.packageRoots) });
  const index = writeRecordIndex(output, 'materialization-plan', records);
  const mapping = writeRecordIndex(output, 'target-mappings', [...targets].map(([file, destination]) => ({ file, destination })));
  writeCheckpoint(output, manifest, 'integration', { index, mapping, config,
    entry: targets.get(manifest.originalSourceEntry), originalEntry: manifest.originalSourceEntry,
    styles: discovery.data.styles, theme: original.inspect(manifest.theme), bridgeJobs: discovery.data.bridgeJobs,
    allRequiredStylesPresent: discovery.data.allRequiredStylesPresent }, dependencies);
}
export async function materializeBatch(output, manifest, batch) {
  const integration = readCheckpoint(output, manifest, 'integration');
  const rows = readRecordBatch(output, integration.data.index, batch);
  const targets = new Map([...readRecords(output, integration.data.mapping)].map(row => [row.data.file, row.data.destination]));
  const babel = tool(manifest, '@babel/core'), records = [];
  for (const row of rows) {
    const plan = row.data;
    for (const pin of [plan.original, plan.code, plan.map].filter(Boolean))
      assert.equal(boundedHash(pin.file, LIMITS.shardBytes * 4).sha256, pin.sha256, 'MATERIALIZE_PIN_DRIFT');
    assert.ok(inside(join(output, 'materialized'), plan.destination));
    mkdir(dirname(plan.destination));
    if (plan.kind === 'style') fs.writeFileSync(plan.destination, '', { flag: 'wx', mode: 0o600 });
    else if (['json', 'metadata'].includes(plan.kind))
      fs.writeFileSync(plan.destination, read(plan.code.file), { flag: 'wx', mode: 0o600 });
    else {
      const sourceMap = plan.map ? parity.normalizeMap(json(plan.map.file), plan.code.file) : undefined;
      const transformed = await rewriteResolved(babel, read(plan.code.file, 'utf8'), plan.file, plan.destination,
        plan.edges, targets, manifest.external, sourceMap);
      writeModule(plan.destination, transformed);
    }
    records.push({ index: row.index, key: row.key, planSha256: row.sha256, kind: plan.kind,
      original: plan.original, output: boundedHash(plan.destination),
      ...(fs.existsSync(plan.destination + '.map') ? { map: boundedHash(plan.destination + '.map') } : {}) });
  }
  const name = 'materialized-' + String(batch).padStart(5, '0');
  writeCheckpoint(output, manifest, name, { batch, records }, [integration.pin, integration.data.index.shards[batch]]);
  progress(output, 'materialize', { batch, completed: rows.at(-1)?.index + 1, total: integration.data.index.count });
}
export function finalizeAudit(output, manifest) {
  const integration = readCheckpoint(output, manifest, 'integration'), expected = readCheckpoint(output, manifest, 'public-exports');
  const modules = [], metadata = [], indexes = new Set(), destinations = new Set(), receipts = [];
  for (let batch = 0; batch < integration.data.index.shards.length; batch += 1) {
    const planRows = readRecordBatch(output, integration.data.index, batch);
    const completed = readCheckpoint(output, manifest, 'materialized-' + String(batch).padStart(5, '0'));
    assert.equal(completed.data.batch, batch); assert.equal(completed.data.records.length, planRows.length);
    receipts.push(completed.pin);
    completed.data.records.forEach((record, offset) => {
      const plan = planRows[offset];
      assert.equal(record.index, plan.index); assert.equal(record.key, plan.key);
      assert.equal(record.planSha256, plan.sha256); assert.equal(record.output.file, plan.data.destination);
      assert.ok(!indexes.has(record.index) && !destinations.has(record.output.file), 'MATERIALIZED_INDEX_DUPLICATE');
      indexes.add(record.index); destinations.add(record.output.file);
      for (const pin of [record.output, record.map].filter(Boolean))
        assert.equal(boundedHash(pin.file, LIMITS.shardBytes * 4).sha256, pin.sha256, 'MATERIALIZED_OUTPUT_DRIFT');
      (record.kind === 'metadata' ? metadata : modules).push(record);
    });
  }
  assert.equal(indexes.size, integration.data.index.count, 'MATERIALIZATION_INCOMPLETE');
  const moduleIndex = writeRecordIndex(output, 'materialized-modules', modules, row => row.output.file);
  const metadataIndex = writeRecordIndex(output, 'materialized-metadata', metadata, row => row.output.file);
  const config = metadata.find(row => row.original.file === integration.data.config);
  assert.ok(config, 'MATERIALIZED_TSCONFIG_MISSING');
  const audit = { originalEntry: integration.data.originalEntry, entry: integration.data.entry,
    expectedExports: expected.data.expectedExports, styles: integration.data.styles, theme: integration.data.theme,
    stylesEager: true, allRequired263SourceRootsPresent: integration.data.allRequiredStylesPresent,
    moduleIndex, metadataIndex, materializedTsconfig: config.output, originalTsconfig: config.original,
    providers: [...parity.providerIds(manifest.external).reverse], exactExternals: manifest.external,
    legacyCssEquivalence: false };
  writeCheckpoint(output, manifest, 'audit-complete', audit, [integration.pin, expected.pin, ...receipts]);
}
function readAudit(output, manifest) {
  return readCheckpoint(output, manifest, 'audit-complete').data;
}
export async function diagnoseCjs(output, manifest) {
  const pins = new Map([...manifest.files, ...manifest.sources].map(row => [row.file, row]));
  const cache = new Map(manifest.cacheRecords.map(row => [row.file, row]));
  const inspect = path => assertPin(path, pins);
  const readCode = path => {
    const row = cache.get(path);
    if (!row) return read(path, 'utf8');
    assertPin(row.code.file, pins, 8 * 1024 ** 2); assertPin(row.map.file, pins, 8 * 1024 ** 2);
    return read(row.code.file, 'utf8');
  };
  const scopes = installedCjsScopes(manifest), oracle = resolverOracle(manifest, inspect);
  const partial = join(output, 'cjs-boundaries.partial.private.jsonl');
  let graph;
  try {
    graph = await collectGraph({ babel: tool(manifest, '@babel/core'), entry: manifest.originalSourceEntry,
      inspect, readCode, sourceFile: path => inside(manifest.sourceRoot, path),
      resolveReference: oracle.resolve, cjsBoundary: path => !!cjsScopeFor(path, scopes),
      requiredStyles: manifest.expectedStyles, diagnosticCjs: true,
      onUnreviewedBoundary(finding) {
        const line = JSON.stringify(finding) + '\n';
        assert.ok((fs.existsSync(partial) ? fs.statSync(partial).size : 0) +
          Buffer.byteLength(line) <= LIMITS.progressBytes, 'DIAGNOSTIC_PARTIAL_BOUND');
        fs.appendFileSync(partial, line, { mode: 0o600 });
        progress(output, 'diagnose', { event: 'unreviewed-cjs-boundary', ...finding });
      } });
    const knownClosures = [];
    for (const scope of scopes) {
      const entries = graph.nodes.filter(node => node.cjsBoundary && cjsScopeFor(node.file, [scope])).map(node => node.file);
      if (entries.length) knownClosures.push(await auditInstalledCjs(manifest, scope, entries));
    }
    const result = { status: 'DIAGNOSTIC_ONLY_NOT_COMPILED', graph, knownClosures,
      resolutions: oracle.decisions, warnings: oracle.warnings, successfulCompilation: false,
      nativeLinkExecuted: false, opaqueCjsClosureTraversed: false, browserAcceptance: false,
      providerAcceptance: false, adopted: false };
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= LIMITS.manifestBytes, 'DIAGNOSTIC_REPORT_BOUND');
    write(join(output, 'cjs-diagnostic.private.json'), result);
    return result;
  } catch (error) {
    write(join(output, 'cjs-diagnostic-failure.private.json'), {
      status: 'DIAGNOSTIC_FAILED_NOT_COMPILED', failure: { message: error.message, stack: error.stack },
      resolutions: oracle.decisions, partialFindings: fs.existsSync(partial) ? boundedHash(partial) : null });
    throw error;
  } finally { oracle.close(); }
}
function writeModule(destination, value) {
  fs.writeFileSync(destination, value.code + '\n//# sourceMappingURL=' + basename(destination) + '.map\n', { flag: 'wx', mode: 0o600 });
  write(destination + '.map', value.map);
}
export function nativeArguments(output, audit) {
  return [audit.entry, '--bundle', '--format=esm', '--splitting', '--platform=neutral',
    '--main-fields=module,main', '--conditions=module', '--resolve-extensions=' + RESOLVE_EXTENSIONS.join(','),
    '--loader:.ts=js', '--loader:.tsx=js', '--loader:.scss=js', '--loader:.css=js', '--loader:.sass=js',
    '--target=es2020,edge79,firefox67,chrome64,safari12', '--charset=utf8', '--sourcemap=external',
    ...(audit.materializedTsconfig ? ['--tsconfig=' + audit.materializedTsconfig.file] : []),
    '--outdir=' + join(output, 'native'), '--entry-names=index', '--chunk-names=chunks/[name]-[hash]',
    '--metafile=' + join(output, 'native/metafile.json'),
    ...audit.providers.map(([id]) => '--external:' + id)];
}
export function inventory(root, limit = LIMITS.outputBytes) {
  const rows = [], queue = [root]; let bytes = 0;
  while (queue.length) for (const entry of fs.readdirSync(queue.pop(), { withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name); assert.equal(entry.isSymbolicLink(), false);
    if (entry.isDirectory()) queue.push(path);
    else {
      assert.ok(entry.isFile()); const pin = boundedHash(path, LIMITS.outputBytes);
      rows.push({ path: relative(root, path), ...pin }); bytes += pin.bytes;
      assert.ok(rows.length <= LIMITS.modules * 4 && bytes <= limit, 'OUTPUT_BOUND');
    }
  }
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
async function nativeLink(output, manifest) {
  const audit = readAudit(output, manifest), args = nativeArguments(output, audit);
  const processReceipt = await runObserved(manifest.esbuild.file, args, { output, label: 'native-esm-link',
    timeoutMs: Math.max(1, Math.min(180000, manifest.deadlineAt - Date.now())),
    env: { PATH: '/usr/bin:/bin', GOMAXPROCS: '2', TMPDIR: join(output, 'tmp') } });
  assert.equal(processReceipt.code, 0, 'NATIVE_ESM_LINK_FAILED'); assert.equal(processReceipt.signal, null);
  assert.equal(processReceipt.timedOut, false);
  const meta = json(join(output, 'native/metafile.json'));
  const materialized = new Set([...readRecords(output, audit.moduleIndex)].map(row => row.data.output.file));
  for (const input of Object.keys(meta.inputs)) {
    const path = resolve(output, input);
    assert.ok(materialized.has(path), `UNKNOWN_NATIVE_GRAPH_INPUT: ${path}`);
  }
  const outputs = inventory(join(output, 'native')), chunks = outputs.filter(row => row.path.endsWith('.js'));
  parity.ownedOutputSet(join(output, 'native'), chunks.map(row => row.file));
  write(join(output, 'native-result.private.json'), { command: [manifest.esbuild.file, ...args], processReceipt,
    audit: boundedHash(join(output, 'plans/audit-complete.private.json')), metafile: boundedHash(join(output, 'native/metafile.json')),
    cwd: output, inputs: Object.keys(meta.inputs), chunks: chunks.map(row => ({ ...row, metadata: meta.outputs[relative(output, row.file)] ??
      meta.outputs[row.file] })), outputs });
}
export async function convertChunk(manifest, input, nativeFiles, destination, ids) {
  const rollup = tool(manifest, 'rollup'), edges = [], warnings = [];
  const bundle = await rollup.rollup({
    input, preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
    external(id, importer) {
      if (!importer) return false;
      if (ids.reverse.has(id)) { edges.push({ source: id, kind: 'provider', id: ids.reverse.get(id) }); return true; }
      const edge = parity.exactImportPolicy(id, importer, nativeFiles, []);
      edges.push({ source: id, ...edge }); return true;
    },
    plugins: [{ name: 'exact-native-map-input', load(id) {
      assert.equal(id, input, 'UNEXPECTED_CONVERSION_LOAD');
      return { code: read(input, 'utf8'), map: parity.normalizeMap(json(input + '.map'), input) };
    } }],
    onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
      assert.notEqual(warning.code, 'UNRESOLVED_IMPORT', warning.message); },
  });
  try {
    mkdir(dirname(destination));
    const result = await bundle.write({ format: 'system', file: destination, sourcemap: true,
      paths(id) {
        if (ids.reverse.has(id)) return ids.reverse.get(id);
        const target = parity.exactImportPolicy(id, input, nativeFiles, []).id;
        const nativeRoot = join(manifest.output, 'native');
        return local(destination, join(manifest.output, 'output', relative(nativeRoot, target).replace(/\.js$/, '.system.js')));
      } });
    const chunk = result.output.find(row => row.type === 'chunk');
    assert.ok(!chunk.code.includes(parity.PROVIDER_PREFIX), 'PRIVATE_PROVIDER_ID_IN_FINAL');
    return { input: boundedHash(input), inputMap: boundedHash(input + '.map'), output: boundedHash(destination),
      map: boundedHash(destination + '.map'), imports: chunk.imports, dynamicImports: chunk.dynamicImports,
      exports: chunk.exports, edges, warnings };
  } finally { await bundle.close(); }
}
export function compareChunkEdges(output, native, converted, nativeFiles, convertedFiles, ids) {
  const convertedPath = path => join(output, 'output', relative(join(output, 'native'), path).replace(/\.js$/, '.system.js'));
  const expected = { static: [], dynamic: [] }, actual = { static: [], dynamic: [] };
  for (const edge of native.imports) {
    assert.ok(['import-statement', 'dynamic-import'].includes(edge.kind), `UNSUPPORTED_OUTPUT_EDGE: ${edge.kind}`);
    const key = edge.kind === 'dynamic-import' ? 'dynamic' : 'static';
    if (edge.external) {
      assert.ok(ids.reverse.has(edge.path), `UNKNOWN_NATIVE_PROVIDER: ${edge.path}`);
      expected[key].push(ids.reverse.get(edge.path));
    } else {
      const path = resolve(output, edge.path);
      assert.ok(nativeFiles.has(path), `MISSING_NATIVE_CHUNK_EDGE: ${path}`);
      expected[key].push(convertedPath(path));
    }
  }
  for (const [key, values] of [['static', converted.imports], ['dynamic', converted.dynamicImports]])
    for (const value of values) actual[key].push(parity.exactImportPolicy(value, converted.output.file,
      convertedFiles, [...ids.forward.keys()]).id);
  return { expected, actual };
}
export function verifyCanonicalMap(mapFile, pins, ownedFiles = new Set()) {
  const map = json(mapFile), normalized = parity.normalizeMap(map, mapFile), sources = [];
  assert.equal(normalized.sources.length, map.sourcesContent?.length, 'MAP_CONTENTS_MISSING');
  for (let index = 0; index < normalized.sources.length; index += 1) {
    const source = normalized.sources[index], pin = pins.get(source);
    assert.ok(pin || ownedFiles.has(source), `UNKNOWN_CANONICAL_MAP_SOURCE: ${source}`);
    assert.equal(fs.realpathSync(source), source, 'MAP_SOURCE_SYMLINK');
    const contents = map.sourcesContent[index]; assert.equal(typeof contents, 'string', 'MAP_SOURCE_CONTENT_MISSING');
    const sha256 = hash(Buffer.from(contents));
    assert.equal(sha256, (pin ?? boundedHash(source)).sha256, `MAP_SOURCE_CONTENT_DRIFT: ${source}`);
    sources.push({ file: source, sha256 });
  }
  return { map: boundedHash(mapFile), sources };
}
async function convertNext(output, manifest) {
  const native = json(join(output, 'native-result.private.json'));
  const completed = fs.readdirSync(join(output, 'receipts')).filter(name => /^convert-\d+\.json$/.test(name)).length;
  if (completed === native.chunks.length) return true;
  const chunk = native.chunks[completed], destination = join(output, 'output', chunk.path.replace(/\.js$/, '.system.js'));
  const files = parity.ownedOutputSet(join(output, 'native'), native.chunks.map(row => row.file));
  const result = await convertChunk(manifest, chunk.file, files, destination, parity.providerIds(manifest.external));
  write(join(output, 'receipts', `convert-${String(completed).padStart(5, '0')}.json`), result);
  progress(output, 'convert', { converted: completed + 1, total: native.chunks.length });
  return false;
}
export async function emitStyles(output, manifest, audit, sassAdapter) {
  const loaded = tool(manifest, 'rollup-plugin-scss');
  const plugin = (loaded.default ?? loaded)({ sass: sassAdapter, prefix: `@import "${manifest.theme}";`,
    fileName: 'index.css', sourceMap: true, outputStyle: 'compressed', failOnError: true });
  const order = [];
  for (const row of audit.styles) {
    assert.equal(boundedHash(row.file).sha256, row.sha256);
    const value = await plugin.transform.call({}, read(row.file, 'utf8'), row.file);
    assert.equal(value, ''); order.push(row);
  }
  await plugin.generateBundle.call({ emitFile(asset) {
    assert.ok(['index.css', 'index.css.map'].includes(asset.fileName));
    fs.writeFileSync(join(output, 'output', asset.fileName), asset.source, { flag: 'wx', mode: 0o600 });
  } }, {});
  return order;
}
async function stylesPhase(output, manifest) {
  const audit = readAudit(output, manifest);
  let receipt;
  await emitStyles(output, manifest, audit, { renderSync(options) {
    const job = join(output, 'jobs/sass.json');
    write(job, { options: { ...options, importer: undefined }, output });
    // Pinned SCSS uses a synchronous adapter; the direct observed child remains the only child.
    const run = childSass(output, manifest, job);
    receipt = json(join(output, 'jobs/sass-result.json'));
    assert.equal(run.code, 0, 'SASS_CHILD_FAILED'); assert.equal(receipt.ok, true);
    return { css: read(join(output, 'jobs/index.css')), map: read(join(output, 'jobs/index.css.map')) };
  } });
  write(join(output, 'styles-result.private.json'), { roots: audit.styles, eager: true, theme: audit.theme, receipt,
    css: boundedHash(join(output, 'output/index.css')), map: boundedHash(join(output, 'output/index.css.map')),
    originalUrlAssetsUnchanged: ['/assets/images/login-header.png', '/assets/images/login-avatar.png'] });
}
const spawnSync = childProcess.spawnSync.bind(childProcess);
function childSass(output, manifest, job) {
  const result = spawnSync(manifest.node.file, ['--max-old-space-size=128', join(output, 'executor.private.mjs'),
    '--transform', output, '--job', job], { timeout: Math.max(1, Math.min(60000, manifest.deadlineAt - Date.now())),
    maxBuffer: 1024 ** 2, encoding: 'utf8' });
  write(join(output, 'sass-child-process.private.json'), { code: result.status, signal: result.signal,
    error: result.error?.message, stdout: result.stdout, stderr: result.stderr,
    synchronousChildReturned: true });
  return { code: result.status };
}
async function sassJob(output, jobPath) {
  const manifest = readManifest(output); assertIsolated(manifest);
  assert.ok(inside(join(output, 'jobs'), jobPath));
  assert.ok(process.execArgv.includes('--max-old-space-size=128'));
  const used = new Map(); installGuards(manifest, used);
  const report = { ok: false };
  try {
    const sass = tool(manifest, 'sass'), spec = json(jobPath), pins = new Map([...manifest.files, ...manifest.sources].map(row => [row.file, row]));
    const result = sass.renderSync({ ...spec.options, sourceMap: true, outFile: join(output, 'output/index.css'),
      importer(url, previous) {
        if (url.startsWith('.') || url.startsWith('http') || url.startsWith('url')) return null;
        const clean = url.startsWith('~') ? url.slice(1) : url;
        const path = createRequire(previous === 'stdin' ? manifest.theme : previous).resolve(clean);
        assertPin(path, pins); return { file: path };
      } });
    report.includedFiles = result.stats.includedFiles.map(path => assertPin(path, pins));
    fs.writeFileSync(join(output, 'jobs/index.css'), result.css, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(join(output, 'jobs/index.css.map'), result.map, { flag: 'wx', mode: 0o600 });
    report.ok = true;
  } catch (error) { report.failure = { message: error.message, stack: error.stack }; process.exitCode = 1; }
  finally {
    report.image = image();
    try { assertPhaseImage(report.image, true); } catch (error) {
      report.failure ??= { message: error.message, stack: error.stack };
      report.ok = false; process.exitCode = 1;
    }
    report.usedInputs = [...used.values()]; write(join(output, 'jobs/sass-result.json'), report);
  }
}
async function verifyOutputs(output, manifest) {
  const audit = readAudit(output, manifest), native = json(join(output, 'native-result.private.json'));
  const receipts = fs.readdirSync(join(output, 'receipts')).filter(name => name.startsWith('convert-')).sort()
    .map(name => json(join(output, 'receipts', name)));
  assert.equal(receipts.length, native.chunks.length);
  const files = parity.ownedOutputSet(join(output, 'output'), receipts.map(row => row.output.file));
  for (const row of receipts) {
    assert.equal(boundedHash(row.input.file).sha256, row.input.sha256);
    assert.equal(boundedHash(row.output.file).sha256, row.output.sha256);
    for (const id of [...row.imports, ...row.dynamicImports])
      parity.exactImportPolicy(id, row.output.file, files, manifest.external);
  }
  const entry = native.chunks.find(row => row.metadata?.entryPoint && resolve(output, row.metadata.entryPoint) === audit.entry);
  assert.ok(entry, 'NATIVE_ENTRY_METADATA_MISSING');
  const conversion = receipts.find(row => row.input.file === entry.file);
  const exports = compareExportSets(audit.expectedExports, entry.metadata.exports, conversion.exports);
  write(join(output, 'exports-comparison.private.json'), exports); assertExportParity(exports);
  for (const chunk of native.chunks) {
    assert.ok(chunk.metadata, `NATIVE_OUTPUT_METADATA_MISSING: ${chunk.file}`);
    const converted = receipts.find(row => row.input.file === chunk.file);
    assertExportParity(compareExportSets(chunk.metadata.exports, chunk.metadata.exports, converted.exports));
    const edges = compareChunkEdges(output, chunk.metadata, converted,
      new Set(native.chunks.map(row => row.file)), files, parity.providerIds(manifest.external));
    write(join(output, 'receipts', 'edges-' + hash(chunk.file).slice(0, 16) + '.json'), edges);
    assert.deepEqual(edges.actual, edges.expected, `CONVERSION_IMPORT_TOPOLOGY_DIFFERENCE: ${chunk.file}`);
  }
  const pins = new Map([...manifest.files, ...manifest.sources].map(row => [row.file, row]));
  const owned = new Set([...readRecords(output, audit.moduleIndex)]
    .flatMap(row => [row.data.output.file, row.data.map?.file].filter(Boolean)));
  const maps = receipts.map(row => verifyCanonicalMap(row.map.file, pins, owned));
  write(join(output, 'canonical-maps.private.json'), maps);
  assert.ok(json(join(output, 'styles-result.private.json')).css.bytes > 0);
  return { status: 'PRIVATE_LINKED_CANDIDATE_COMPILED_NOT_ADOPTED', originalEntry: audit.originalEntry,
    inputAudit: boundedHash(join(output, 'plans/audit-complete.private.json')), native: boundedHash(join(output, 'native-result.private.json')),
    conversions: receipts, exports, style: boundedHash(join(output, 'styles-result.private.json')),
    outputs: inventory(join(output, 'output')), browserAcceptance: false, providerAcceptance: false, adopted: false };
}
export async function phaseMain(output, phase) {
  const manifest = readManifest(output); assertIsolated(manifest);
  process.chdir(output);
  assert.ok(Date.now() < manifest.deadlineAt, 'TOTAL_PHASE_DEADLINE');
  assert.ok(process.execArgv.includes('--max-old-space-size=256'));
  const used = new Map(); installGuards(manifest, used);
  const result = { phase, binding: phaseBinding(output, manifest), startedAt: new Date().toISOString(), ok: false };
  let next;
  try {
    progress(output, phase, { event: 'start' });
    if (phase === 'discover') { await discoverGraph(output, manifest); next = 'public-exports'; }
    else if (phase === 'public-exports') {
      await enumeratePublicPhase(output, manifest);
      next = readCheckpoint(output, manifest, 'discovery').data.bridgeJobs.length ? 'bridge-00000' : 'integrate';
    }
    else if (/^bridge-\d{5}$/.test(phase)) {
      const index = Number(phase.slice(7)); await buildBridgePhase(output, manifest, index);
      const count = readCheckpoint(output, manifest, 'discovery').data.bridgeJobs.length;
      next = index + 1 < count ? 'bridge-' + String(index + 1).padStart(5, '0') : 'integrate';
    }
    else if (phase === 'integrate') { await integrateBridgePlans(output, manifest); next = 'materialize-00000'; }
    else if (/^materialize-\d{5}$/.test(phase)) {
      const batch = Number(phase.slice(12)); await materializeBatch(output, manifest, batch);
      const count = readCheckpoint(output, manifest, 'integration').data.index.shards.length;
      next = batch + 1 < count ? 'materialize-' + String(batch + 1).padStart(5, '0') : 'audit-finalize';
    }
    else if (phase === 'audit-finalize') { finalizeAudit(output, manifest); next = 'link'; }
    else if (phase === 'diagnose') {
      assert.equal(manifest.diagnosticOnly, true, 'DIAGNOSTIC_MODE_NOT_SELECTED_AT_LAUNCH');
      const diagnostic = await diagnoseCjs(output, manifest);
      const count = diagnostic.graph.unreviewedCjs.length;
      write(join(output, 'compile-result.private.json'), { status: diagnostic.status,
        successfulCompilation: false, browserAcceptance: false, providerAcceptance: false, adopted: false,
        diagnostic: boundedHash(join(output, 'cjs-diagnostic.private.json')),
        ...(count ? { failure: { code: 'UNREVIEWED_CJS_BOUNDARIES',
          message: `${count} actual unreviewed CJS boundaries recorded; no compilation attempted` } } : {}) });
      if (count) process.exitCode = 1;
    }
    else if (phase === 'link') { await nativeLink(output, manifest); next = 'convert'; }
    else if (phase === 'convert') next = await convertNext(output, manifest) ? 'styles' : 'convert';
    else if (phase === 'styles') { await stylesPhase(output, manifest); next = 'verify'; }
    else if (phase === 'verify') {
      const completed = await verifyOutputs(output, manifest);
      assertPhaseImage(image());
      write(join(output, 'compile-result.private.json'), completed);
    } else throw new Error(`UNKNOWN_PHASE: ${phase}`);
    assertPhaseImage(image()); result.ok = true;
  } catch (error) {
    result.failure = { message: error.message, stack: error.stack };
    write(join(output, 'compile-result.private.json'), { status: 'FAILED', phase, failure: result.failure,
      browserAcceptance: false, providerAcceptance: false, adopted: false }); process.exitCode = 1;
  } finally {
    result.image = image(); result.usedInputs = [...used.values()]; result.finishedAt = new Date().toISOString();
    const receipt = join(output, 'receipts', `${phase}-${randomUUID()}.json`); write(receipt, result);
  }
  if (result.ok && next) execPhase(output, next);
}
async function inner(output) {
  const manifest = readManifest(output), isolation = assertIsolated(manifest);
  write(join(output, 'sandbox-ready.private.json'), { isolation, image: image() });
  const until = Date.now() + 12000;
  while (!fs.existsSync(join(output, 'compile-gate.private.json'))) {
    assert.ok(Date.now() < until, 'CONTROLLER_GATE_TIMEOUT');
    await new Promise(done => setTimeout(done, 20));
  }
  const gate = json(join(output, 'compile-gate.private.json'));
  assert.equal(gate.memoryMax, LIMITS.compile); assert.equal(gate.memorySwapMax, 0);
  execPhase(output, manifest.diagnosticOnly ? 'diagnose' : 'discover');
}
export function controllerArguments(output, manifest) {
  return ['--user', `--unit=${manifest.controllerUnit}`, '--wait', '--pipe', '--collect',
    `--property=MemoryMax=${LIMITS.controller}`, '--property=MemorySwapMax=0', '--property=TasksMax=48',
    '--property=LimitCORE=0', '--property=KillMode=control-group', '--property=TimeoutStopSec=5',
    '--property=RuntimeMaxSec=590', manifest.node.file, '--max-old-space-size=96',
    join(output, 'executor.private.mjs'), '--controller', output];
}
function unitState(unit) {
  const result = spawnSync('/usr/bin/systemctl', ['--user', 'show', unit, '--property=MainPID',
    '--property=ControlGroup', '--property=LoadState', '--property=ActiveState', '--property=Result'],
  { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
  if (result.error) throw result.error;
  assert.ok(result.status === 0 || (result.status === 1 && /^LoadState=not-found$/m.test(result.stdout)),
    'OWNED_UNIT_INSPECTION_FAILED: ' + result.stderr);
  return Object.fromEntries(result.stdout.trim().split('\n').map(line => {
    const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)];
  }));
}
function ownGroup() {
  const match = read('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/m);
  assert.ok(match); return '/sys/fs/cgroup' + match[1];
}
function processState(pid) {
  try {
    const stat = read(`/proc/${pid}/stat`, 'utf8'), fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    return { pid, startTicks: fields[19], state: fields[0], exe: fs.readlinkSync(`/proc/${pid}/exe`) };
  } catch (error) { if (['ENOENT', 'ESRCH'].includes(error.code)) return null; throw error; }
}
function cleanupDependencies() {
  const command = (action, unit) => {
    const value = spawnSync('/usr/bin/systemctl', ['--user', action, unit],
      { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
    if (value.error) throw value.error;
    assert.ok(value.status === 0 || unitState(unit).LoadState === 'not-found',
      `OWNED_UNIT_${action}_FAILED: ${unit}`);
  };
  return { inspectUnit: unitState, stopUnit: unit => command('stop', unit),
    unloadUnit: unit => command('reset-failed', unit),
    groupExists: path => fs.existsSync(path),
    groupPids: path => read(join(path, 'cgroup.procs'), 'utf8').trim().split('\n').filter(Boolean).map(Number),
    inspectProcess: processState, wait: ms => new Promise(done => setTimeout(done, ms)) };
}
export async function verifyOwnedCleanup(spec, dependencies = cleanupDependencies(),
  attempts = LIMITS.cleanupAttempts, intervalMs = LIMITS.cleanupIntervalMs) {
  assert.ok(Number.isInteger(attempts) && attempts > 0 && attempts <= LIMITS.cleanupAttempts);
  const observations = [], stopped = new Set(), unloaded = new Set();
  const identities = new Map(spec.images.filter(Boolean).map(row => [`${row.pid}:${row.startTicks}`, row]));
  const groupObservation = async path => {
    if (!await dependencies.groupExists(path)) return { path, exists: false, pids: [] };
    try { return { path, exists: true, pids: await dependencies.groupPids(path) }; }
    catch (error) {
      if (error.code !== 'ENOENT' || error.path !== join(path, 'cgroup.procs') ||
          await dependencies.groupExists(path)) throw error;
      return { path, exists: false, pids: [], removedDuringExactRead: true };
    }
  };
  try {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const observed = { attempt, units: [], groups: [], processes: [] }; observations.push(observed);
      let settled = true;
      for (const unit of spec.units) {
        const state = await dependencies.inspectUnit(unit); observed.units.push({ unit, state });
        assert.ok(/^\d+$/.test(String(state.MainPID)), 'INVALID_MAIN_PID_OBSERVATION');
        const inactive = Number(state.MainPID) === 0 && ['inactive', 'failed'].includes(state.ActiveState);
        if (!inactive) {
          settled = false;
          if (!stopped.has(unit)) { await dependencies.stopUnit(unit); stopped.add(unit); }
          continue;
        }
        if (state.ControlGroup) {
          const group = '/sys/fs/cgroup' + state.ControlGroup;
          assert.ok(spec.groups.includes(group), `UNEXPECTED_OWNED_CGROUP_PATH: ${group}`);
          const current = await groupObservation(group); observed.groups.push(current);
          if (current.pids.length) {
            settled = false;
            if (!stopped.has(unit)) { await dependencies.stopUnit(unit); stopped.add(unit); }
            continue;
          }
        }
        if (state.LoadState !== 'not-found') {
          settled = false;
          if (!unloaded.has(unit)) { await dependencies.unloadUnit(unit); unloaded.add(unit); }
        } else if (state.ControlGroup !== '') settled = false;
      }
      for (const path of spec.groups) {
        const current = await groupObservation(path); observed.groups.push(current);
        if (current.exists) settled = false;
      }
      for (const original of identities.values()) {
        const current = await dependencies.inspectProcess(original.pid);
        const exited = !current || String(current.startTicks) !== String(original.startTicks);
        observed.processes.push({ pid: original.pid, startTicks: original.startTicks, originalExe: original.exe,
          current, exited });
        if (!exited) settled = false;
      }
      if (settled) return { exactUnitsUnloaded: true, exactCgroupsAbsent: true,
        allRecordedProcessImagesExited: true, attempts: attempt + 1, observations,
        originalHistoricalCleanupFlagsUsedAsEvidence: false };
      if (attempt + 1 < attempts) await dependencies.wait(intervalMs);
    }
    throw new Error('OWNED_CLEANUP_NOT_CONFIRMED_WITHIN_BOUND');
  } catch (error) {
    error.cleanupEvidence = { confirmed: false, observations };
    throw error;
  }
}
export function linkedFailurePriority(original) {
  const monitor = original.monitorFailure ?? null;
  const resource = monitor && /RSS|VmHWM|memory|Aggregate|transform child/i.test(monitor.message) ? monitor : null;
  return { primaryFailure: resource ?? original.nativeCompileFailure ?? original.primaryFailure ?? original.failure ?? monitor,
    resourceViolation: resource, originalNativeCompileFailure: original.nativeCompileFailure ?? null,
    originalMonitorFailure: monitor, originalFailure: original.failure ?? null,
    originalCleanupFailure: original.cleanup?.failure ?? null, originalControllerStatus: original.status };
}
function cleanupSpec(output, manifest, original, includeController) {
  const gate = join(output, 'compile-gate.private.json');
  const linked = join(output, 'linked-controller-result.private.json');
  const compilePath = fs.existsSync(gate) ? json(gate).compileGroup
    : original.finalUnitState?.ControlGroup ? '/sys/fs/cgroup' + original.finalUnitState.ControlGroup
      : fs.existsSync(linked) ? json(linked).cleanupSpecification.groups[0]
        : !includeController ? join(dirname(ownGroup()), manifest.compileUnit) : null;
  assert.ok(typeof compilePath === 'string' && compilePath.startsWith('/sys/fs/cgroup/') &&
    basename(compilePath) === manifest.compileUnit, 'EXACT_COMPILE_CGROUP_IDENTITY_UNAVAILABLE');
  const groups = [compilePath];
  if (includeController) {
    // In the finalizer its own cgroup is not the task controller's parent.
    const known = groups[0]; groups.push(join(dirname(known), manifest.controllerUnit));
  }
  const images = Object.values(original.processImages ?? {});
  if (includeController) images.push(original.controllerImage, manifest.launcherImage);
  return { units: [manifest.compileUnit, ...(includeController ? [manifest.controllerUnit] : [])],
    groups, images };
}
export async function linkedControl(output) {
  const manifest = readManifest(output);
  let thrown;
  try { await controlBuild(output); } catch (error) { thrown = error; }
  assert.ok(fs.existsSync(join(output, 'controller-result.private.json')), 'MISSING_ORIGINAL_CONTROLLER_RECEIPT');
  const original = json(join(output, 'controller-result.private.json'));
  const report = { ...linkedFailurePriority(original), originalController: boundedHash(join(output, 'controller-result.private.json')),
    compileAccepted: false, cleanup: { confirmed: false }, startedAt: new Date().toISOString() };
  try {
    report.cleanupSpecification = cleanupSpec(output, manifest, original, false);
    report.cleanup = await verifyOwnedCleanup(report.cleanupSpecification);
    assert.equal(original.execution?.closeObserved, true, 'OWNED_COMPILE_WAITER_NOT_CLOSED');
    report.inputStability = verifyFinalInputs(output);
  } catch (error) {
    report.cleanupFailure = { message: error.message, evidence: error.cleanupEvidence ?? null };
    process.exitCode = 1;
  }
  if (thrown) report.controllerThrow = { message: thrown.message, stack: thrown.stack };
  report.status = report.cleanupFailure ? 'CLEANUP_UNCONFIRMED'
    : report.primaryFailure || thrown ? 'COMPILE_FAILED_CLEANUP_VERIFIED' : original.status;
  report.controllerImage = image(); assert.ok(report.controllerImage.hwmKiB <= LIMITS.controller / 1024);
  report.finishedAt = new Date().toISOString();
  write(join(output, 'linked-controller-result.private.json'), report);
  if (report.primaryFailure || report.cleanupFailure || thrown) process.exitCode = 1;
  return report;
}
export async function finalizeCleanupReceipt(output, original, spec, dependencies, inspectInputs,
  controllerPin = null) {
  assert.equal(fs.existsSync(join(output, 'final.private.json')), false, 'FINAL_RECEIPT_IMMUTABLE');
  const report = { ...linkedFailurePriority(original), compileAccepted: false,
    originalController: controllerPin,
    originalExecution: original.execution, startedAt: new Date().toISOString() };
  try {
    assert.equal(original.execution?.closeObserved, true, 'OWNED_COMPILE_WAITER_NOT_CLOSED');
    report.cleanupSpecification = spec;
    report.cleanup = await verifyOwnedCleanup(spec, dependencies);
    report.inputStability = await inspectInputs();
    assert.equal(report.inputStability.stable, true, 'FINAL_INPUT_STABILITY_NOT_CONFIRMED');
    report.allOwnedUnitsProcessesExited = true;
    report.compileStatus = original.status;
    report.cleanupIndependentOfCompileStatus = true;
    report.finishedAt = new Date().toISOString();
    write(join(output, 'final.private.json'), report);
    return report;
  } catch (error) {
    write(join(output, 'finalizer-failure-' + randomUUID() + '.private.json'), {
      ...report, failure: { message: error.message, evidence: error.cleanupEvidence ?? null },
      allOwnedUnitsProcessesExited: false, finishedAt: new Date().toISOString(),
    }); throw error;
  }
}
export async function linkedFinalize(output) {
  const manifest = readManifest(output), original = json(join(output, 'controller-result.private.json'));
  return finalizeCleanupReceipt(output, original, cleanupSpec(output, manifest, original, true),
    cleanupDependencies(), () => verifyFinalInputs(output),
    boundedHash(join(output, 'controller-result.private.json')));
}
export function launch(output, plan, cache, diagnosticOnly = false) {
  const manifest = prepare(output, plan, cache, diagnosticOnly);
  // Save the deadline in a separate immutable launch receipt, not by mutating the sealed input manifest.
  write(join(output, 'deadline.private.json'), { deadlineAt: Date.now() + LIMITS.phaseDeadlineMs });
  const args = controllerArguments(output, manifest);
  write(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  try {
    process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
      PATH: process.env.PATH, LANG: 'C.UTF-8', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
      DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
    });
  } catch (error) {
    write(join(output, 'launch-failure.private.json'), { accepted: false,
      failure: { message: error.message, stack: error.stack }, currentImage: image() }); throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  try {
    const { values } = parseArgs({ strict: true, options: {
      execute: { type: 'boolean' }, output: { type: 'string' }, plan: { type: 'string' },
      'diagnose-cjs': { type: 'boolean' },
      'reuse-cache': { type: 'string' }, finalize: { type: 'string' }, controller: { type: 'string' },
      inner: { type: 'string' }, phase: { type: 'string' }, 'phase-output': { type: 'string' },
      transform: { type: 'string' }, job: { type: 'string' },
    } });
    if (values.controller) await linkedControl(resolve(values.controller));
    else if (values.inner) await inner(resolve(values.inner));
    else if (values.phase) await phaseMain(resolve(values['phase-output']), values.phase);
    else if (values.transform) await sassJob(resolve(values.transform), resolve(values.job));
    else if (values.finalize) console.log(JSON.stringify(await linkedFinalize(resolve(values.finalize))));
    else {
      assert.equal(values.execute, true, 'Only explicit --execute may prepare/launch; no implicit preflight');
      assert.ok(values.output && values.plan && values['reuse-cache']);
      launch(resolve(values.output), resolve(values.plan), resolve(values['reuse-cache']), values['diagnose-cjs'] === true);
    }
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
