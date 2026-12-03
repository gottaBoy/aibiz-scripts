#!/usr/bin/env node
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire, syncBuiltinESMExports } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';

const file = fileURLToPath(import.meta.url), here = dirname(file);
const workspace = basename(dirname(here)) === '.artifacts' ? resolve(here, '../..') : resolve(here, '..');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const FROZEN = Object.freeze({
  'scripts/build-vue3-components-runtime-candidate.mjs': '6b3e1ffa7afae22e88fafa62be767964b776015f8de9100ce7de5990f289fc14',
  'scripts/tests/build-vue3-components-runtime-candidate.test.mjs': 'f9cb097a261befbb451210fdac04c0afd063fd0eda9108601034571f8dbfa625',
  'scripts/docs/L02-SHARED-COMPONENTS-BUILD-20261203.md': '851ef3fa8d7b52db5806dcf5a7e59545500671b295a9a3d6b481b714e37eb8bb',
  'scripts/records/l02-shared-components-build-20261203.json': 'bdf2ffe5a0a49e11182b9253e4e22e4297ee1f25c3fc9c9dd9bc708648f0dc37',
});
const supportFile = join(workspace, Object.keys(FROZEN)[0]);
assert.equal(digest(fs.readFileSync(supportFile)), FROZEN[Object.keys(FROZEN)[0]]);
const { boundedHash, parseStatus, observeCompileCgroup, runObserved, validateSandbox,
  exportPinnedSources, RESOLVE_EXTENSIONS } = await import(pathToFileURL(supportFile));
export const BUDGET = Object.freeze({
  controller: 160 * 1024 ** 2, compile: 576 * 1024 ** 2, launcher: 32 * 1024 ** 2,
  aggregate: 768 * 1024 ** 2, mainKiB: 448 * 1024, childKiB: 256 * 1024,
  batchMs: 150000, sourceBytes: 256 * 1024, outputBytes: 4 * 1024 ** 2,
  fixtureFiles: 100, selectedFiles: 6000, selectedBytes: 96 * 1024 ** 2,
});
export const PROVIDER_PREFIX = 'aibiz-parity-provider:';
const read = fs.readFileSync.bind(fs), open = fs.openSync.bind(fs);
const spawnSync = childProcess.spawnSync.bind(childProcess);
const sleep = ms => new Promise(done => setTimeout(done, ms));
const json = path => JSON.parse(read(path, 'utf8'));
const inside = (root, path) => { const p = relative(root, path); return p === '' || (!isAbsolute(p) && p !== '..' && !p.startsWith(`..${sep}`)); };
const write = (path, value) => fs.writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
function mkdir(path) { fs.mkdirSync(path, { recursive: true, mode: 0o700 }); }
function image(pid = process.pid) {
  return parseStatus(read(`/proc/${pid}/status`, 'utf8'), read(`/proc/${pid}/stat`, 'utf8'),
    fs.readlinkSync(`/proc/${pid}/exe`), read(`/proc/${pid}/cmdline`, 'utf8'), pid);
}
function checkpoint(output, phase, detail = {}) {
  const path = join(output, 'progress.private.jsonl');
  assert.ok(!fs.existsSync(path) || fs.statSync(path).size < 1024 ** 2);
  fs.appendFileSync(path, JSON.stringify({ at: new Date().toISOString(), phase, ...detail,
    memory: process.memoryUsage(), image: image() }) + '\n', { mode: 0o600 });
}
export function fixtures() {
  return [
    { name: 'conditions', files: {
      'entry.ts': `import { branch as ordered } from 'fixture-ordered'; import { branch as imported } from 'fixture-kind';
import required from './require.cjs'; export const run = () => ({ordered, imported, required});`,
      'require.cjs': `module.exports = require('fixture-kind').branch;`,
      'node_modules/fixture-ordered/package.json': JSON.stringify({ name: 'fixture-ordered', type: 'module',
        exports: { '.': { production: './production.js', import: './import.js', require: './require.cjs', default: './default.js' } } }),
      'node_modules/fixture-ordered/production.js': `export const branch = 'production-first';`,
      'node_modules/fixture-ordered/import.js': `export const branch = 'import';`,
      'node_modules/fixture-ordered/require.cjs': `exports.branch = 'require';`,
      'node_modules/fixture-ordered/default.js': `export const branch = 'default';`,
      'node_modules/fixture-kind/package.json': JSON.stringify({ name: 'fixture-kind', type: 'module',
        exports: { '.': { import: './import.js', require: './require.cjs', default: './default.js' } } }),
      'node_modules/fixture-kind/import.js': `export const branch = 'esm-import';`,
      'node_modules/fixture-kind/require.cjs': `exports.branch = 'cjs-require';`,
      'node_modules/fixture-kind/default.js': `export const branch = 'default';`,
    } },
    { name: 'browser-false', files: {
      'entry.ts': `import { choice as string } from 'fixture-browser-string'; import { choice as object } from 'fixture-browser-object'; export const run = () => ({string, object});`,
      ...Object.fromEntries(['string', 'object'].flatMap(kind => [
        [`node_modules/fixture-browser-${kind}/package.json`, JSON.stringify({ name: `fixture-browser-${kind}`, type: 'module',
          main: './main.cjs', module: './module.js', browser: kind === 'string' ? './browser.js' : { './module.js': './browser.js' } })],
        [`node_modules/fixture-browser-${kind}/main.cjs`, `exports.choice = 'main';`],
        [`node_modules/fixture-browser-${kind}/module.js`, `export const choice = 'module';`],
        [`node_modules/fixture-browser-${kind}/browser.js`, `export const choice = 'browser';`],
      ])),
    } },
    { name: 'extensions', files: {
      'entry.ts': `import { choice } from './ambiguous'; import { directory } from './directory'; export const run = async () => ({choice, directory, dynamic: (await import('./dynamic')).dynamic});`,
      'ambiguous.ts': `export const choice = 'ts-before-tsx';`,
      'ambiguous.tsx': `export const choice = 'tsx-should-not-win';`,
      'directory/index.tsx': `export const directory = 'index-tsx';`,
      'dynamic.tsx': `export const dynamic = 'dynamic-tsx';`,
    } },
    { name: 'cjs-json', files: {
      'entry.ts': `import object, { count, increment } from './mutable.cjs'; import data, { text } from './value.json';
import typeOf from '@babel/runtime/helpers/typeof';
export function run() { const before = count; increment(); return {before, after:count, defaultCount:object.count,
jsonSame:data.text === text, text, type:typeOf(Symbol('fixture'))}; }`,
      'mutable.cjs': `exports.count = 0; exports.increment = function () { exports.count += 1; };`,
      'value.json': '{"text":"中文 😀 é","count":3}',
    }, dependency: '@babel/runtime' },
    { name: 'bindings-cycles-stars', files: {
      'entry.ts': `export * from './star'; import * as names from './star'; import { value, increment, peer } from './a';
export function run() { const before=value; increment(); return {before, after:value, peer:peer(), names:Object.keys(names).sort(), collision:names.collision ?? null}; }`,
      'a.ts': `import { getB } from './b'; export let value=1; export function increment(){value+=1;} export function getA(){return value;} export const peer=()=>getB();`,
      'b.ts': `import { getA } from './a'; export const getB=()=> 'B'+getA();`,
      'x.ts': `export const onlyX='x'; export const collision='x';`,
      'y.ts': `export const onlyY='y'; export const collision='y';`,
      'star.ts': `export * from './a'; export * from './b'; export * from './x'; export * from './y';`,
    } },
    { name: 'side-effects', files: {
      'entry.ts': `import './left'; import './right'; globalThis.TRACE.push('entry'); export const run=()=> [...globalThis.TRACE];`,
      'shared.ts': `globalThis.TRACE.push('shared'); export const value=1;`,
      'left.ts': `import {value} from './shared'; globalThis.TRACE.push('left:'+value);`,
      'right.ts': `import {value} from './shared'; globalThis.TRACE.push('right:'+value);`,
    } },
    { name: 'literal-chunks', files: {
      'entry.ts': `export const initial='entry'; export const run=async()=>({a:(await import('./lazy-a')).a,b:(await import('./lazy-b')).b});`,
      'lazy-a.ts': `import {shared} from './shared'; globalThis.TRACE.push('lazy-a'); export const a='a'+shared;`,
      'lazy-b.ts': `import {shared} from './shared'; globalThis.TRACE.push('lazy-b'); export const b='b'+shared;`,
      'shared.ts': `globalThis.TRACE.push('dynamic-shared'); export const shared='shared';`,
    }, multipleChunks: true },
    { name: 'provider-jsx-map', entry: 'entry.tsx', files: {
      'entry.tsx': `import * as Provider from 'vue';\nexport const label='中文 😀 é';\nexport const marker=()=> 'MAP_MARKER_中文';\nexport function run(){const node=<ion-test title={label}/>; return {same:Provider===globalThis.fixtureProvider,tag:node.tag,label,marker:marker()};}\n`,
    }, marker: { token: 'MAP_MARKER_', source: 'entry.tsx', line: 3 } },
    { name: 'exact-external-subpath', files: {
      'entry.ts': `import * as Provider from 'vue'; import {value} from 'vue/private-fixture'; export const run=()=>({same:Provider===globalThis.fixtureProvider,value});`,
      'node_modules/vue/package.json': JSON.stringify({ name: 'vue', type: 'module', exports: { './private-fixture': './private.js' } }),
      'node_modules/vue/private.js': `export const value='bundled-subpath';`,
    } },
    { name: 'shadowed-require-and-provider', files: {
      'entry.ts': `import * as Provider from 'vue'; export {fixtureToken} from 'vue';
export async function run(){function local(require){return require('vue');} const dynamic=await import('vue');
return {same:Provider===globalThis.fixtureProvider,dynamicSame:dynamic===Provider,shadow:local(value=>'shadow:'+value)};}`,
    } },
    { name: 'unlisted-provider', expect: 'unresolved-provider', files: {
      'entry.ts': `import {value} from 'fixture-unlisted-provider-that-is-absent'; export const run=()=>value;`,
    } },
    { name: 'sentinel-collision', expect: 'adapter-collision', files: {
      'entry.ts': `export const run=()=> '${PROVIDER_PREFIX}collision';`,
    } },
    { name: 'external-cjs-provider', files: {
      'entry.ts': `import * as Provider from 'vue'; import required from './external.cjs';
export const run=()=>({same:Provider===globalThis.fixtureProvider,requiredSame:required.same,token:required.token});`,
      'external.cjs': `const provider=require('vue'); module.exports={same:provider===globalThis.fixtureProvider,token:provider.fixtureToken};`,
    } },
    ...[
      ['cjs-named-namespace-only', 'namespace-only'],
      ['cjs-distinct-actual-default', 'distinct-default'],
      ['cjs-declared-interop-default', 'declared-interop'],
    ].map(([name, providerShape]) => ({ name, providerShape, cjsBridge: true,
      marker: { token: 'CJS_MAP_', source: 'owned.cjs', line: 5 }, files: {
      'entry.ts': `import * as Provider from 'vue'; import required from './owned.cjs';
export function run(){return {named:Provider.fixtureToken,defaultToken:Provider.default?.fixtureToken,
required:required.readToken(),sameDefault:required.same(Provider.default),conditionalFalse:required.when(false),shadow:required.shadow(value=>'shadow:'+value),marker:required.marker()};}`,
      'owned.cjs': `exports.readToken=function(){return require('vue').fixtureToken;};
exports.same=function(value){return require('vue')===value;};
exports.when=function(flag){if(flag)return require('vue').fixtureToken;return 'not-called';};
exports.shadow=function(require){return require('vue');};
exports.marker=()=> 'CJS_MAP_中文 😀';`,
    } })),
    { name: 'cjs-owned-cycle-conditional', providerShape: 'distinct-default', cjsBridge: true, files: {
      'entry.ts': `import a from './a.cjs'; export const run=()=>({values:a.read(),notCalled:a.when(false)});`,
      'a.cjs': `exports.value='A'; const b=require('./b.cjs');
exports.read=()=>[exports.value,b.read(),require('vue').fixtureToken];
exports.when=flag=>flag?require('vue').fixtureToken:'not-called';`,
      'b.cjs': `const a=require('./a.cjs'); exports.read=()=>a.value;`,
    } },
    { name: 'cjs-try-timing-unsupported', providerShape: 'distinct-default', cjsBridge: true, files: {
      'entry.ts': `import owned from './owned.cjs'; export const run=()=>owned.read();`,
      'owned.cjs': `exports.read=function(){try{return require('vue').fixtureToken;}catch(error){return {name:error.name,message:error.message};}};`,
    } },
    { name: 'transitive-package-provider', files: {
      'entry.ts': `import {check} from 'fixture-transitive-one'; export const run=()=>check();`,
      'node_modules/fixture-transitive-one/package.json': JSON.stringify({ name: 'fixture-transitive-one', type: 'module', exports: './index.js' }),
      'node_modules/fixture-transitive-one/index.js': `export {check} from 'fixture-transitive-two';`,
      'node_modules/fixture-transitive-two/package.json': JSON.stringify({ name: 'fixture-transitive-two', type: 'module', exports: './index.js' }),
      'node_modules/fixture-transitive-two/index.js': `import * as provider from 'vue'; export const check=()=>({same:provider===globalThis.fixtureProvider,token:provider.fixtureToken});`,
    } },
    { name: 'cascade-order-nested', files: {
      'entry.ts': `import './early.scss'; import './branch'; export const run=()=>({styles:'same-specificity+layer+media+nested'});`,
      'branch.ts': `import './late.scss';`,
      'early.scss': `@import './nested/early-inner'; .parity-cascade { color: red; }
@layer parity { .parity-cascade { color: red; } }
@media (min-width:1px) { .parity-cascade { color: red; } }`,
      'late.scss': `@import './nested/late-inner'; .parity-cascade { color: blue; }
@layer parity { .parity-cascade { color: blue; } }
@media (min-width:1px) { .parity-cascade { color: blue; } }`,
      'nested/_early-inner.scss': `.parity-nested { margin-left: 1px; }`,
      'nested/_late-inner.scss': `.parity-nested { margin-left: 2px; }`,
    }, styles: ['early.scss', 'late.scss'], needsRealStyle: false, compareReversedStyle: true },
    { name: 'real-style', files: {
      'entry.ts': `import './real-filter.scss'; import './fixture.scss'; export const run=()=>({style:'real-filter+fixture'});`,
      'fixture.scss': `@include b(parity-fixture) { @include e(label) { color: getCssVar(color,danger); content: "中文 😀"; background: url('/assets/parity image.png'); } }\n`,
    }, styles: ['real-filter.scss', 'fixture.scss'] },
  ];
}
export function exactImportPolicy(specifier, from, files, providers) {
  if (providers.includes(specifier)) return { kind: 'provider', id: specifier };
  const target = isAbsolute(specifier) ? resolve(specifier) : resolve(dirname(from), specifier);
  if (files.has(target)) return { kind: 'owned', id: target };
  assert.ok(specifier.startsWith('.') || isAbsolute(specifier), `UNAPPROVED_PROVIDER_IMPORT: ${specifier}`);
  assert.ok(files.has(target), `MISSING_OWNED_CHUNK: ${specifier}`);
  return { kind: 'owned', id: target };
}
export function ownedOutputSet(root, paths) {
  assert.equal(new Set(paths).size, paths.length, 'Duplicate owned output');
  for (const path of paths) {
    assert.ok(inside(root, path), 'Owned output escapes root');
    assert.equal(fs.realpathSync(path), path, 'Owned output symlink');
    assert.ok(fs.statSync(path).isFile(), 'Owned output is not a file');
  }
  return new Set(paths);
}
export function providerIds(providers) {
  const pairs = providers.map(name => [name, PROVIDER_PREFIX + digest(Buffer.from(name))]);
  assert.equal(new Set(pairs.map(row => row[0])).size, pairs.length);
  assert.equal(new Set(pairs.map(row => row[1])).size, pairs.length);
  return { forward: new Map(pairs), reverse: new Map(pairs.map(([name, id]) => [id, name])) };
}
export function adaptProviderSpecifiers(babel, code, filename, ids, inputSourceMap, ownedBridge = null) {
  const events = [];
  const plugin = ({ types: t }) => ({
    visitor: {
      Program(path) {
        path.traverse({ StringLiteral(literal) {
          assert.ok(!literal.node.value.startsWith(PROVIDER_PREFIX), 'PROVIDER_SENTINEL_COLLISION');
        } });
      },
      ImportDeclaration(path) { replace(path.get('source'), 'import'); },
      ExportNamedDeclaration(path) { if (path.node.source) replace(path.get('source'), 'export'); },
      ExportAllDeclaration(path) { replace(path.get('source'), 'export-all'); },
      CallExpression(path) {
        if (path.node.arguments.length !== 1) return;
        const target = path.get('arguments.0');
        if (!target.isStringLiteral()) return;
        if (path.node.callee.type === 'Import') replace(target, 'literal-dynamic');
        else if (t.isIdentifier(path.node.callee, { name: 'require' }) && !path.scope.getBinding('require'))
          replace(target, 'unshadowed-require');
      },
    },
  });
  function replace(path, kind) {
    const source = path.node.value, target = ids.forward.get(source);
    if (!target) {
      if (ownedBridge && source.startsWith('.') && source.endsWith('.cjs')) {
        const original = resolve(dirname(filename), source), redirected = ownedBridge.files.get(original);
        assert.ok(redirected, `OWNED_CJS_REDIRECT_MISSING: ${original}`);
        let local = relative(dirname(ownedBridge.materializedFilename), redirected).split(sep).join('/');
        if (!local.startsWith('.')) local = './' + local;
        events.push({ kind: 'owned-cjs-bridge-reference', syntax: kind, source, original, target: redirected });
        path.replaceWith(babel.types.stringLiteral(local));
      }
      return;
    }
    events.push({ kind, source, target });
    path.replaceWith(babel.types.stringLiteral(target));
  }
  const result = babel.transformSync(code, { filename, sourceFileName: filename, configFile: false, babelrc: false,
    sourceType: 'unambiguous', sourceMaps: true, inputSourceMap: inputSourceMap ?? false, plugins: [plugin],
    generatorOpts: { shouldPrintComment: value => !value.trimStart().startsWith('# sourceMappingURL=') &&
      !value.trimStart().startsWith('@ sourceMappingURL=') } });
  return { code: result.code, map: result.map, events };
}
export function assertOwnedCjsSyntax(babel, code, filename, phase, providers) {
  const ast = babel.parseSync(code, { filename, sourceType: 'unambiguous', configFile: false, babelrc: false });
  const references = [];
  babel.traverse(ast, { CallExpression(path) {
    const callee = path.node.callee;
    if (callee.type === 'Identifier' && ['eval', 'Function'].includes(callee.name))
      throw new Error('CJS_BRIDGE_RUNTIME_CODE_UNSUPPORTED');
    if (callee.type === 'Import') throw new Error('CJS_BRIDGE_DYNAMIC_IMPORT_UNSUPPORTED');
    if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier' &&
        callee.object.name === 'require' && !path.scope.getBinding('require'))
      throw new Error('CJS_BRIDGE_REQUIRE_MEMBER_UNSUPPORTED');
    if (callee.type !== 'Identifier' || callee.name !== 'require' || path.scope.getBinding('require')) return;
    assert.ok(phase === 'input', 'CJS_BRIDGE_RESIDUAL_REQUIRE_UNSUPPORTED');
    assert.ok(path.node.arguments.length === 1 && path.node.arguments[0].type === 'StringLiteral',
      'CJS_BRIDGE_NONLITERAL_REQUIRE_UNSUPPORTED');
    const source = path.node.arguments[0].value;
    assert.ok(providers.includes(source) || (source.startsWith('.') && /\.(?:cjs|json)$/.test(source)),
      `CJS_BRIDGE_REQUIRE_SCOPE_UNSUPPORTED: ${source}`);
    references.push({ source, conditional: !!path.findParent(parent =>
      parent.isFunction() || parent.isConditionalExpression() || parent.isIfStatement() || parent.isTryStatement()) });
  } });
  return references;
}
export async function buildOwnedCjsBridge(manifest, root, destination) {
  assert.ok(inside(manifest.output, root) && inside(manifest.output, destination));
  assert.equal(fs.existsSync(destination), false, 'CJS bridge output must be fresh');
  mkdir(destination);
  const roots = [], directories = [root], inputPins = new Map(), references = [];
  while (directories.length) for (const entry of fs.readdirSync(directories.pop(), { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(entry.parentPath, entry.name);
    assert.equal(entry.isSymbolicLink(), false, 'Owned CJS source symlink unsupported');
    if (entry.isDirectory()) directories.push(path);
    else if (entry.name.endsWith('.cjs')) roots.push(fs.realpathSync(path));
  }
  assert.ok(roots.length > 0 && roots.length <= 8, 'Owned CJS root bound');
  const rollup = tool(manifest, 'rollup'), resolver = tool(manifest, '@rollup/plugin-node-resolve'),
    common = tool(manifest, '@rollup/plugin-commonjs'), jp = tool(manifest, '@rollup/plugin-json'),
    babel = tool(manifest, '@babel/core');
  const warnings = [], entryProxies = new Map();
  let bundle;
  try {
    bundle = await rollup.rollup({
      input: roots, external: id => manifest.external.includes(id), preserveEntrySignatures: 'strict',
      maxParallelFileOps: 1,
      plugins: [{ name: 'owned-cjs-closure-proof', load(id) {
        if (id.startsWith('\0')) return null;
        if (id.endsWith('?commonjs-entry')) {
          const original = id.slice(0, -'?commonjs-entry'.length);
          assert.ok(roots.includes(original), `OWNED_CJS_UNKNOWN_ENTRY_PROXY: ${id}`);
          entryProxies.set(id, original);
          return null;
        }
        assert.ok(fs.existsSync(id), `OWNED_CJS_NONFILE_MODULE: ${id}`);
        const real = fs.realpathSync(id);
        assert.ok(inside(root, real) && /\.(?:cjs|json)$/.test(real), `OWNED_CJS_CLOSURE_ESCAPE_OR_SCHEMA: ${real}`);
        const pin = boundedHash(real, BUDGET.sourceBytes);
        inputPins.set(real, pin); assert.ok(inputPins.size <= 16, 'Owned CJS closure file bound');
        if (real.endsWith('.cjs')) references.push({ file: real,
          references: assertOwnedCjsSyntax(babel, read(real, 'utf8'), real, 'input', manifest.external) });
        return null;
      } }, (jp.default ?? jp)(), resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }),
      (common.default ?? common)()],
      onwarn(warning) { warnings.push({ code: warning.code, message: warning.message });
        if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message); },
    });
    const generated = await bundle.write({ format: 'es', dir: destination, preserveModules: true,
      preserveModulesRoot: root, entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs', sourcemap: true });
    const chunks = generated.output.filter(row => row.type === 'chunk');
    assert.ok(chunks.length <= 32, 'Owned CJS bridge chunk bound');
    const files = ownedOutputSet(destination, chunks.map(row => join(destination, row.fileName)));
    const redirects = new Map();
    for (const chunk of chunks) {
      const path = join(destination, chunk.fileName);
      assertOwnedCjsSyntax(babel, chunk.code, path, 'emitted', manifest.external);
      for (const specifier of [...chunk.imports, ...chunk.dynamicImports])
        exactImportPolicy(specifier, path, files, manifest.external);
      if (chunk.isEntry) {
        const original = roots.includes(chunk.facadeModuleId) ? chunk.facadeModuleId : entryProxies.get(chunk.facadeModuleId);
        assert.ok(original, `OWNED_CJS_MISSING_EXACT_FACADE: ${chunk.facadeModuleId}`);
        assert.equal(redirects.has(original), false, 'Duplicate CJS entry facade');
        redirects.set(original, path);
      }
    }
    assert.equal(redirects.size, roots.length, 'Missing CJS facade mapping');
    for (const pin of inputPins.values()) assert.equal(boundedHash(pin.file).sha256, pin.sha256);
    return { redirects, chunks: chunks.map(row => ({ file: join(destination, row.fileName),
      exports: row.exports, imports: row.imports, dynamicImports: row.dynamicImports, facadeModuleId: row.facadeModuleId })),
    inputs: [...inputPins.values()], references, warnings, entryProxyProvenance: [...entryProxies],
    outputs: inventoryOutput(destination), scope: 'OWNED_CJS_JSON_CLOSURE_ONLY_ACTUAL_PINNED_COMMONJS_DEFAULTS' };
  } finally { if (bundle) await bundle.close(); }
}
export function materializationMap(map, destination) {
  return { ...map, sourceRoot: '', sources: map.sources.map(source => {
    assert.ok(isAbsolute(source), 'Canonical source-map input required');
    return relative(dirname(destination), source).split(sep).join('/');
  }) };
}
export function writeDerivativeStyle(mirror, destination, code, original) {
  assert.ok(inside(mirror, destination), 'Style derivative escapes owned root');
  assert.equal(fs.realpathSync(destination), destination, 'Style derivative symlink');
  const target = fs.statSync(destination), source = fs.statSync(original);
  assert.ok(target.isFile(), 'Style derivative must be a file');
  assert.ok(target.dev !== source.dev || target.ino !== source.ino, 'Style derivative aliases original');
  fs.chmodSync(destination, 0o600);
  fs.writeFileSync(destination, code);
}
export class FixtureSystemLoader {
  constructor(files, providers = {}) {
    this.files = files; this.providers = providers; this.records = new Map(); this.trace = [];
    this.context = vm.createContext({ TRACE: this.trace, fixtureProvider: providers.vue, console });
  }
  record(id) {
    if (Object.hasOwn(this.providers, id)) return { id, namespace: this.providers[id], importers: [], linked: true, done: true };
    if (this.records.has(id)) return this.records.get(id);
    assert.ok(this.files.has(id), `Unknown fixture module: ${id}`);
    const record = { id, namespace: Object.create(null), importers: [], deps: [], linked: false, done: false };
    this.records.set(id, record);
    let registration;
    this.context.System = { register: (dependencies, declare) => {
      assert.equal(registration, undefined, 'Multiple System.register definitions');
      registration = { dependencies, declare };
    } };
    vm.runInContext(read(id, 'utf8'), this.context, { filename: id, timeout: 1000 });
    assert.ok(registration, `No System.register: ${id}`);
    const publish = (name, value) => {
      if (typeof name === 'object') { for (const [key, item] of Object.entries(name)) publish(key, item); return name; }
      if (!Object.hasOwn(record.namespace, name) || !Object.is(record.namespace[name], value)) {
        record.namespace[name] = value;
        for (const setter of record.importers) setter(record.namespace);
      }
      return value;
    };
    const declaration = registration.declare(publish, {
      id, meta: { url: pathToFileURL(id).href },
      import: specifier => this.load(this.resolve(specifier, id)),
    });
    const setters = declaration.setters ?? [];
    assert.equal(setters.length, registration.dependencies.length);
    record.execute = declaration.execute;
    record.dependencyNames = registration.dependencies;
    record.setters = setters;
    return record;
  }
  resolve(specifier, from) {
    if (Object.hasOwn(this.providers, specifier)) return specifier;
    return exactImportPolicy(specifier, from, this.files, Object.keys(this.providers)).id;
  }
  link(record) {
    if (record.linked) return;
    record.linked = true;
    record.deps = record.dependencyNames.map((specifier, index) => {
      const dep = this.record(this.resolve(specifier, record.id));
      const setter = record.setters[index];
      if (!dep.done) dep.importers.push(setter);
      setter(dep.namespace);
      if (!dep.done) this.link(dep);
      return dep;
    });
  }
  async evaluate(record) {
    if (record.done || record.executing) return record.namespace;
    record.executing = true;
    for (const dep of record.deps) await this.evaluate(dep);
    await record.execute();
    record.done = true; record.executing = false;
    return record.namespace;
  }
  async load(id) {
    const record = this.record(id);
    if (record.done) return record.namespace;
    this.link(record); return this.evaluate(record);
  }
}
export function selectInputs(previous, plan) {
  const byFile = new Map(previous.manifests.map(row => [row.file, { ...row, root: row.root ?? dirname(row.file) }]));
  const selected = new Set(), pending = [];
  const toolNames = ['rollup', '@rollup/plugin-node-resolve', '@rollup/plugin-commonjs', '@rollup/plugin-json',
    '@babel/core', '@vue/babel-plugin-jsx', 'sass', 'rollup-plugin-scss'];
  for (const name of toolNames) pending.push(byFile.get(plan.tools.find(row => row.name === name).manifestPath));
  for (const name of ['source-map-js', '@babel/runtime', '@rollup/rollup-linux-arm64-gnu'])
    pending.push(previous.manifests.find(row => row.name === name));
  while (pending.length) {
    const current = pending.pop(); assert.ok(current, 'Required previously sealed package missing');
    if (selected.has(current.root)) continue;
    assert.equal(boundedHash(current.file).sha256, current.sha256);
    selected.add(current.root);
    const metadata = json(current.file), require = createRequire(current.file);
    for (const [name, range] of Object.entries(metadata.dependencies ?? {})) {
      let target;
      try { target = require.resolve(`${name}/package.json`); }
      catch {
        const entry = require.resolve(name === '@babel/compat-data' ? `${name}/plugins` : name);
        let path = dirname(entry);
        for (let depth = 0; depth < 10; depth += 1, path = dirname(path))
          if (byFile.has(join(path, 'package.json'))) { target = join(path, 'package.json'); break; }
      }
      const resolved = target && byFile.get(fs.realpathSync(target));
      assert.ok(resolved, `Dependency outside previous sealed package inputs: ${name}@${range}`);
      pending.push(resolved);
    }
  }
  const files = previous.files.filter(row => [...selected].some(root => inside(root, row.file)));
  assert.ok(files.length < BUDGET.selectedFiles);
  assert.ok(files.reduce((sum, row) => sum + row.bytes, 0) < BUDGET.selectedBytes);
  for (const row of files) assert.equal(boundedHash(row.file).sha256, row.sha256);
  return { files, packages: [...byFile.values()].filter(row => selected.has(row.root)) };
}
export function prepare(output) {
  assert.equal(dirname(output), fs.realpathSync(join(workspace, '.artifacts')));
  assert.match(basename(output), /^l02-linker-parity-[a-z0-9-]+$/); assert.equal(fs.existsSync(output), false);
  mkdir(output);
  try {
    for (const [path, sha] of Object.entries(FROZEN)) assert.equal(boundedHash(join(workspace, path)).sha256, sha);
    const r11Path = join(workspace, '.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json');
    assert.equal(boundedHash(r11Path).sha256, 'b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc');
    const previousPath = join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json');
    assert.equal(boundedHash(previousPath).sha256, '0eaabb72b211e5c77f794f7635df2211c56b4efefa8a5520e4cc80e9b2e25bb1');
    const plan = json(r11Path), previous = json(previousPath), selected = selectInputs(previous, plan);
    for (const row of [previous.node, previous.guard, previous.esbuild])
      assert.equal(boundedHash(row.file, 256 * 1024 ** 2).sha256, row.sha256);
    const sourcePaths = plan.source.inputs.filter(row => row.path.startsWith('packages/theme/') ||
      row.path === 'components/ibiz-next-vue3/src/control/search-bar/filter-tree/filter-tree.scss');
    const originals = exportPinnedSources({ source: { inputs: sourcePaths } }, join(workspace, 'ibiz-app-hub'), join(output, 'original'));
    for (const path of ['empty', 'tmp', 'jobs', 'cases']) mkdir(join(output, path));
    const authored = [];
    for (const item of fixtures()) {
      const root = join(output, 'cases', item.name, 'source'); mkdir(root);
      for (const [path, body] of Object.entries(item.files)) {
        const target = join(root, path); assert.ok(inside(root, target));
        mkdir(dirname(target)); fs.writeFileSync(target, body, { flag: 'wx', mode: 0o600 });
        authored.push(boundedHash(target));
      }
      if (item.styles && item.needsRealStyle !== false) {
        const original = originals.find(row => row.file.endsWith('filter-tree.scss'));
        fs.copyFileSync(original.file, join(root, 'real-filter.scss'), fs.constants.COPYFILE_EXCL);
        authored.push(boundedHash(join(root, 'real-filter.scss')));
      }
      if (item.dependency) {
        mkdir(join(root, 'node_modules/@babel'));
        fs.symlinkSync(selected.packages.find(row => row.name === item.dependency).root,
          join(root, 'node_modules', item.dependency));
      }
    }
    assert.ok(authored.length < BUDGET.fixtureFiles);
    assert.ok(authored.reduce((sum, row) => sum + row.bytes, 0) < BUDGET.sourceBytes);
    const id = randomUUID().replaceAll('-', '');
    const manifest = { output, sourceSha256: digest(read(file)), selected, authored, originals,
      sourceCommit: plan.sourceCommit, external: plan.externalPolicy.values,
      node: previous.node, guard: previous.guard, esbuild: previous.esbuild,
      tools: previous.toolEntries, sourceMapPackage: selected.packages.find(row => row.name === 'source-map-js'),
      theme: join(output, 'original/packages/theme/style/global.scss'), fixtures: fixtures().map(({ files, ...item }) => item),
      compileUnit: `aibiz-l02-parity-${id}.service`, controllerUnit: `aibiz-l02-parity-controller-${id}.service`,
      launcherImage: image(), namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name =>
        [name, fs.readlinkSync(`/proc/self/ns/${name}`)])), budget: BUDGET };
    fs.writeFileSync(join(output, 'executor.private.mjs'), read(file), { flag: 'wx', mode: 0o400 });
    write(join(output, 'inputs.private.json'), manifest);
    assert.ok(image().hwmKiB < 192 * 1024, 'Preparation memory bound');
    return manifest;
  } catch (error) {
    write(join(output, 'preparation-failure.private.json'), { message: error.message, stack: error.stack }); throw error;
  }
}
function manifestFor(output) {
  const manifest = json(join(output, 'inputs.private.json'));
  assert.equal(manifest.output, output);
  assert.equal(boundedHash(join(output, 'executor.private.mjs')).sha256, manifest.sourceSha256);
  return manifest;
}
function guardReads(manifest, used) {
  const pins = new Map([...manifest.selected.files, manifest.node, manifest.guard, manifest.esbuild,
    { ...boundedHash(supportFile), sha256: FROZEN[Object.keys(FROZEN)[0]] }].map(row => [row.file, row]));
  const checked = new Set();
  const inspect = path => {
    if (path instanceof URL) path = fileURLToPath(path);
    if (typeof path !== 'string' || path.startsWith('/proc/') || path.startsWith('/sys/')) return;
    if (!fs.existsSync(path) || !fs.statSync(path).isFile()) return;
    const real = fs.realpathSync(path);
    if (inside(manifest.output, real)) return;
    assert.ok(pins.has(real), `UNSEALED_INPUT: ${real}`);
    if (!checked.has(real)) {
      assert.equal(boundedHash(real, 256 * 1024 ** 2).sha256, pins.get(real).sha256, `DRIFTING_INPUT: ${real}`);
      used.set(real, pins.get(real)); checked.add(real);
    }
  };
  fs.readFileSync = (path, ...args) => { inspect(path); return read(path, ...args); };
  for (const extension of ['.js', '.json', '.node']) {
    const original = Module._extensions[extension];
    Module._extensions[extension] = (module, path) => { inspect(path); return original(module, path); };
  }
  const denied = () => { throw new Error('UNEXPECTED_TOOL_WORKER_OR_SPAWN'); };
  for (const key of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[key] = denied;
  createRequire(import.meta.url)('node:worker_threads').Worker = class { constructor() { denied(); } };
  syncBuiltinESMExports();
}
function tool(manifest, name) {
  const entry = manifest.tools.find(row => row.name === name).entry;
  return createRequire(entry)(entry);
}
function isolated(manifest) {
  return validateSandbox(read('/proc/self/status', 'utf8'), read('/proc/self/mountinfo', 'utf8'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    { output: manifest.output, outerNamespaces: manifest.namespaces }, read('/proc/net/route', 'utf8'),
    read('/proc/net/dev', 'utf8').trim().split('\n').slice(2).map(row => row.trim().split(':')[0]));
}
async function childJob(output, spec, label) {
  const manifest = manifestFor(output), job = join(output, 'jobs', `${label}.json`);
  write(job, spec);
  const result = await runObserved(manifest.node.file, ['--max-old-space-size=128', join(output, 'executor.private.mjs'),
    '--job', job, '--output', output], { output, label, timeoutMs: 20000 });
  assert.equal(result.code, 0, `CHILD_TRANSFORM_FAILED: ${label}`);
  assert.equal(result.signal, null); assert.equal(result.timedOut, false);
  const receipt = json(spec.receipt); assert.equal(receipt.ok, true);
  return receipt;
}
async function jobMain(output, path) {
  const manifest = manifestFor(output); isolated(manifest);
  const used = new Map(); guardReads(manifest, used);
  assert.ok(inside(join(output, 'jobs'), path));
  const job = json(path);
  let result;
  try {
    if (job.kind === 'babel') {
      const babel = tool(manifest, '@babel/core'), plugin = tool(manifest, '@vue/babel-plugin-jsx');
      const compiled = babel.transformSync(read(job.input, 'utf8'), { filename: job.filename, configFile: false,
        babelrc: false, sourceMaps: true, inputSourceMap: json(job.input + '.map'),
        plugins: [[plugin.default ?? plugin, { isCustomElement: tag => tag.startsWith('ion-') }]] });
      fs.writeFileSync(job.destination, compiled.code, { flag: 'wx', mode: 0o600 });
      write(job.destination + '.map', compiled.map);
      result = { code: boundedHash(job.destination), map: boundedHash(job.destination + '.map') };
    } else {
      assert.equal(job.kind, 'sass');
      const sass = tool(manifest, 'sass');
      const rendered = sass.renderSync({ ...job.options, outFile: 'index.css', sourceMap: true });
      fs.writeFileSync(job.destination, rendered.css, { flag: 'wx', mode: 0o600 });
      fs.writeFileSync(job.destination + '.map', rendered.map, { flag: 'wx', mode: 0o600 });
      result = { includedFiles: rendered.stats.includedFiles.map(path => boundedHash(path)),
        css: boundedHash(job.destination), map: boundedHash(job.destination + '.map') };
    }
    result.ok = true;
  } catch (error) { result = { ok: false, failure: { message: error.message, stack: error.stack } }; process.exitCode = 1; }
  const current = image(); assert.ok(current.hwmKiB < BUDGET.childKiB);
  write(job.receipt, { ...result, image: current, usedInputs: [...used.values()] });
}
export function normalizeMap(map, codeFile) {
  return { ...map, sourceRoot: '', sources: map.sources.map(source => {
    assert.ok(!/^[a-z]+:/.test(source) || source.startsWith('file:'), 'Unexpected map URL');
    return source.startsWith('file:') ? fileURLToPath(source) : resolve(dirname(codeFile), map.sourceRoot ?? '', source);
  }) };
}
async function transformFixture(output, item) {
  const manifest = manifestFor(output), root = join(output, 'cases', item.name, 'source');
  const cache = new Map(), directory = join(output, 'cases', item.name, 'cache'); mkdir(directory);
  const queue = [root];
  while (queue.length) for (const entry of fs.readdirSync(queue.pop(), { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) { queue.push(path); continue; }
    if (!/\.tsx?$/.test(path)) continue;
    const key = digest(Buffer.from(path)), compiled = join(directory, key + '.js');
    const label = item.name + '-' + key.slice(0, 10);
    const run = await runObserved(manifest.esbuild.file, [path, '--loader:.ts=ts', '--loader:.tsx=tsx',
      '--jsx=preserve', '--target=es2020,edge79,firefox67,chrome64,safari12', '--format=esm',
      '--sourcemap=external', `--outfile=${compiled}`], { output, label: label + '-esbuild',
      timeoutMs: 10000, env: { PATH: '/usr/bin:/bin', GOMAXPROCS: '2' } });
    assert.equal(run.code, 0); assert.equal(run.signal, null);
    let code = compiled;
    if (path.endsWith('.tsx')) {
      code = compiled + '.jsx.js';
      await childJob(output, { kind: 'babel', input: compiled, filename: path, destination: code,
        receipt: join(directory, key + '.babel.json') }, label + '-babel');
    }
    const mapping = normalizeMap(json(code + '.map'), code);
    cache.set(path, { code: read(code, 'utf8'), map: mapping, sha256: digest(read(code)), original: boundedHash(path) });
  }
  return cache;
}
export function traceStyleTransforms(plugin, trace) {
  const transform = plugin.transform;
  assert.equal(typeof transform, 'function');
  return { ...plugin, async transform(code, id) {
    if (!/\.(?:scss|sass|css)$/.test(id)) return transform.call(this, code, id);
    const event = { sequence: trace.length, id, inputSha256: digest(Buffer.from(code)), event: 'arrival' };
    trace.push(event);
    try {
      const result = await transform.call(this, code, id);
      trace.push({ sequence: trace.length, id, event: 'completion', arrivalSequence: event.sequence,
        resultKind: typeof result, outputSha256: typeof result === 'string' ? digest(Buffer.from(result)) : null });
      return result;
    } catch (error) {
      trace.push({ sequence: trace.length, id, event: 'failure', message: error.message });
      throw error;
    }
  } };
}
export async function staticStyleSourceOrder(babel, entry, readModule, resolveReference) {
  const seen = new Set(), roots = [], edges = [];
  async function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(seen.size <= BUDGET.fixtureFiles, 'Style source graph file bound');
    if (/\.(?:scss|sass|css)$/.test(file)) { roots.push(file); return; }
    assert.ok(/\.[cm]?[jt]sx?$/.test(file), `Unsupported style graph module: ${file}`);
    const body = await readModule(file);
    assert.ok(typeof body === 'string' && Buffer.byteLength(body) <= BUDGET.sourceBytes, 'Style source module byte bound');
    const ast = babel.parseSync(body, { filename: file, configFile: false,
      babelrc: false, sourceType: 'module' });
    babel.traverse(ast, { CallExpression(path) {
      assert.ok(path.node.callee.type !== 'Import', 'STYLE_ORDER_DYNAMIC_REFERENCE_UNSUPPORTED');
      assert.ok(!(path.node.callee.type === 'Identifier' && path.node.callee.name === 'require' &&
        !path.scope.getBinding('require')), 'STYLE_ORDER_REQUIRE_REFERENCE_UNSUPPORTED');
    } });
    for (const node of ast.program.body) {
      if (!['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) ||
          !node.source || node.importKind === 'type' || node.exportKind === 'type') continue;
      const resolved = await resolveReference(node.source.value, file);
      assert.ok(edges.length < BUDGET.fixtureFiles * 4, 'Style source graph edge bound');
      if (resolved?.external === true) {
        edges.push({ from: file, specifier: node.source.value, target: resolved.id, external: true, sequence: edges.length });
        continue;
      }
      const target = typeof resolved === 'string' ? resolved : resolved?.id;
      assert.ok(typeof target === 'string', `Style graph reference unresolved: ${node.source.value}`);
      edges.push({ from: file, specifier: node.source.value, target, sequence: edges.length });
      await visit(target);
    }
  }
  await visit(entry);
  return { rule: 'STATIC_ESM_SOURCE_ORDER_DEPTH_FIRST_STYLE_ROOTS_ONLY',
    roots, edges, nestedScssOrder: 'DEFER_TO_PINNED_SASS_DIRECTIVES', usedToOverrideLegacyBaseline: false };
}
export function orderedStyleCollector(plugin, manifest, trace) {
  const inputs = new Map(), expected = new Map(manifest.roots.map(row => [row.file, row.sha256]));
  assert.equal(expected.size, manifest.roots.length, 'Duplicate ordered style root');
  return { ...plugin, async transform(code, id) {
    if (!/\.(?:scss|sass|css)$/.test(id)) return null;
    assert.ok(expected.has(id), `UNDECLARED_STYLE_ROOT: ${id}`);
    assert.equal(digest(Buffer.from(code)), expected.get(id), 'Style root bytes differ');
    assert.ok(!inputs.has(id), `DUPLICATE_STYLE_ROOT: ${id}`);
    inputs.set(id, code);
    trace.push({ event: 'collected-arrival', id, sequence: trace.length });
    return '';
  }, async generateBundle(options, bundle) {
    assert.equal(inputs.size, expected.size, 'Missing ordered style root');
    for (const root of manifest.roots) {
      assert.ok(inputs.has(root.file), `MISSING_STYLE_ROOT: ${root.file}`);
      trace.push({ event: 'deterministic-emission', id: root.file, sequence: trace.length });
      const value = await plugin.transform.call(this, inputs.get(root.file), root.file);
      assert.equal(value, '', 'Unexpected pinned SCSS extraction contract');
    }
    return plugin.generateBundle.call(this, options, bundle);
  } };
}
export function pinnedNodeResolver(manifest) {
  const loaded = tool(manifest, '@rollup/plugin-node-resolve');
  const resolver = loaded.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS });
  const warnings = [], decisions = [];
  const context = {
    meta: { rollupVersion: '4.44.1' },
    warn(warning) { warnings.push(warning); },
    async resolve(id, importer, options) {
      // Re-enter the real hook exactly where it offers a resolved file to other plugins.
      // This oracle has no other plugins; it does not compile or emit a replacement module.
      return resolver.resolveId.handler.call(context, id, importer, options);
    },
  };
  resolver.buildStart.call(context, { preserveSymlinks: false });
  return { warnings, decisions, async resolve(source, importer) {
    if (manifest.external.includes(source)) return { id: source, external: true };
    const value = await resolver.resolveId.handler.call(context, source, importer, { custom: {} });
    assert.ok(value && typeof value === 'object' && !value.external && typeof value.id === 'string',
      `STYLE_SOURCE_RESOLUTION_FAILED: ${source}`);
    const id = fs.realpathSync(value.id);
    decisions.push({ source, importer, id, moduleSideEffects: value.moduleSideEffects });
    return { ...value, id };
  }, close() { resolver.generateBundle.call(context); } };
}
async function styleManifest(output, item, cache) {
  const manifest = manifestFor(output), root = join(output, 'cases', item.name, 'source');
  const oracle = pinnedNodeResolver(manifest);
  try {
    const contract = await staticStyleSourceOrder(tool(manifest, '@babel/core'),
      join(root, item.entry ?? 'entry.ts'), id => cache.get(id)?.code ?? read(id, 'utf8'),
      (source, importer) => oracle.resolve(source, importer));
    const roots = contract.roots.map(path => boundedHash(path));
    const result = { ...contract, roots, resolver: { browser: false, extensions: RESOLVE_EXTENSIONS,
      conditions: ['default', 'module', 'import'], contextScope: 'NODE_RESOLVE_REAL_HOOK_ONLY_NO_OTHER_PLUGIN_OVERRIDE' },
    decisions: oracle.decisions, warnings: oracle.warnings,
    policy: 'PROBE_ONLY_INTENTIONAL_SOURCE_ORDER_CONFIGURATION_NOT_LEGACY_ARRIVAL_EQUIVALENCE' };
    write(join(output, 'cases', item.name, 'static-style-manifest.private.json'), result);
    return result;
  } finally { oracle.close(); }
}
function stylePlugin(output, item, route, receipts, trace, orderedManifest) {
  const manifest = manifestFor(output), plugin = tool(manifest, 'rollup-plugin-scss');
  const adapter = { renderSync(options) {
    const key = `${item.name}-${route}-sass`, destination = join(output, 'jobs', key + '.css');
    const spec = { kind: 'sass', options: { data: options.data, includePaths: options.includePaths,
      outputStyle: options.outputStyle }, destination, receipt: join(output, 'jobs', key + '.receipt.json') };
    const job = join(output, 'jobs', key + '.json'); write(job, spec);
    const fd = open(join(output, key + '.private.log'), 'wx', 0o600);
    let result;
    try {
      result = spawnSync(manifest.node.file, ['--max-old-space-size=128', join(output, 'executor.private.mjs'),
        '--job', job, '--output', output], { stdio: ['ignore', fd, fd], timeout: 20000 });
    } finally { fs.closeSync(fd); }
    assert.equal(result.status, 0, `SASS_FAILED: ${route}`);
    const receipt = json(spec.receipt); assert.equal(receipt.ok, true); receipts.push(receipt);
    return { css: read(destination), map: read(destination + '.map') };
  } };
  const actual = (plugin.default ?? plugin)({ sass: adapter, prefix: `@import "${manifest.theme}";`,
    fileName: 'index.css', sourceMap: true, outputStyle: 'compressed', failOnError: true });
  return orderedManifest ? orderedStyleCollector(actual, orderedManifest, trace) : traceStyleTransforms(actual, trace);
}
function inventoryOutput(root) {
  const files = [], queue = [root];
  while (queue.length) for (const entry of fs.readdirSync(queue.pop(), { withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    assert.equal(entry.isSymbolicLink(), false);
    if (entry.isDirectory()) queue.push(path);
    else files.push({ path: relative(root, path), ...boundedHash(path, BUDGET.outputBytes) });
  }
  assert.ok(files.length <= 100); assert.ok(files.reduce((sum, row) => sum + row.bytes, 0) <= BUDGET.outputBytes);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
async function baseline(output, item, cache, orderedManifest = null) {
  const manifest = manifestFor(output), rollup = tool(manifest, 'rollup'), resolver = tool(manifest, '@rollup/plugin-node-resolve');
  const common = tool(manifest, '@rollup/plugin-commonjs'), jp = tool(manifest, '@rollup/plugin-json');
  const route = orderedManifest ? orderedManifest.routeName ?? 'deterministic-reference' : 'baseline';
  const root = join(output, 'cases', item.name, 'source'), destination = join(output, 'cases', item.name, route);
  mkdir(destination);
  const result = { route, resolutions: [], warnings: [], styles: [], styleHookOrder: [] };
  if (orderedManifest) result.styleManifest = orderedManifest;
  const bundle = await rollup.rollup({
    input: join(root, item.entry ?? 'entry.ts'), external: id => manifest.external.includes(id), maxParallelFileOps: 1,
    preserveEntrySignatures: 'strict',
    plugins: [{ name: 'fixture-resolution-audit', async resolveId(source, importer, options) {
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      result.resolutions.push({ source, importer, resolved }); return resolved;
    }, load(id) { return cache.get(id) ?? null; } }, (jp.default ?? jp)(),
    resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }), (common.default ?? common)(),
    ...(item.styles ? [stylePlugin(output, item, route, result.styles, result.styleHookOrder, orderedManifest)] : [])],
    onwarn(warning) { result.warnings.push({ code: warning.code, message: warning.message });
      if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message); },
  });
  try {
    const generated = await bundle.write({ format: 'system', dir: destination, entryFileNames: 'index.system.js',
      chunkFileNames: '[name]-[hash].system.js', sourcemap: true });
    result.chunks = generated.output.filter(row => row.type === 'chunk').map(row => ({
      file: join(destination, row.fileName), imports: row.imports, dynamicImports: row.dynamicImports,
      exports: row.exports, isEntry: row.isEntry,
    }));
    result.outputs = inventoryOutput(destination); result.directory = destination;
    if (item.styles && !orderedManifest) {
      result.styleSourceOrderProposal = await staticStyleSourceOrder(tool(manifest, '@babel/core'),
        join(root, item.entry ?? 'entry.ts'), id => cache.get(id)?.code ?? read(id, 'utf8'),
        (source, from) => {
          const matches = [...new Set(result.resolutions.filter(row => row.source === source &&
            row.importer === from && row.resolved && !row.resolved.external).map(row => row.resolved.id))];
          assert.equal(matches.length, 1, `Ambiguous source style edge: ${source}`); return matches[0];
        });
    }
    return result;
  } finally { await bundle.close(); }
}
async function alternative(output, item, cache, orderedManifest = null) {
  const manifest = manifestFor(output), root = join(output, 'cases', item.name, 'source');
  const mirror = join(output, 'cases', item.name, 'materialized'), esm = join(output, 'cases', item.name, 'esm');
  const converted = join(output, 'cases', item.name, 'alternative'); mkdir(mirror); mkdir(esm); mkdir(converted);
  fs.cpSync(root, mirror, { recursive: true, dereference: false, errorOnExist: true, force: false });
  const ids = providerIds(manifest.external), babel = tool(manifest, '@babel/core');
  const result = { route: 'native-esm-system', styles: [], warnings: [], conversions: [], adapters: [], styleHookOrder: [] };
  let cjsBridge;
  if (item.cjsBridge) {
    cjsBridge = await buildOwnedCjsBridge(manifest, root, join(mirror, '__owned_cjs_bridge__'));
    result.cjsBridge = { ...cjsBridge, redirects: [...cjsBridge.redirects] };
  }
  const directories = [root];
  while (directories.length) for (const entry of fs.readdirSync(directories.pop(), { withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) { directories.push(path); continue; }
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    const value = cache.get(path);
    const body = value?.code ?? read(path, 'utf8'), destination = join(mirror, relative(root, path));
    const transformed = adaptProviderSpecifiers(babel, body, path, ids, value?.map, cjsBridge
      ? { files: cjsBridge.redirects, materializedFilename: destination } : null);
    const mapping = materializationMap(normalizeMap(transformed.map, path), destination);
    fs.writeFileSync(destination, transformed.code +
      '\n//# sourceMappingURL=data:application/json;base64,' + Buffer.from(JSON.stringify(mapping)).toString('base64') + '\n');
    result.adapters.push({ original: boundedHash(path), materialized: boundedHash(destination),
      events: transformed.events, mapSha256: digest(Buffer.from(JSON.stringify(mapping))) });
  }
  if (cjsBridge) {
    for (const chunk of cjsBridge.chunks) {
      const map = normalizeMap(json(chunk.file + '.map'), chunk.file);
      const transformed = adaptProviderSpecifiers(babel, read(chunk.file, 'utf8'), chunk.file, ids, map);
      const mapping = materializationMap(normalizeMap(transformed.map, chunk.file), chunk.file);
      fs.writeFileSync(chunk.file, transformed.code + '\n//# sourceMappingURL=data:application/json;base64,' +
        Buffer.from(JSON.stringify(mapping)).toString('base64') + '\n');
      result.adapters.push({ bridgeInput: chunk, materialized: boundedHash(chunk.file),
        events: transformed.events, mapSha256: digest(Buffer.from(JSON.stringify(mapping))) });
    }
  }
  if (item.styles) {
    assert.ok(orderedManifest, 'Static style manifest required for deterministic alternative');
    const plugin = stylePlugin(output, item, 'alternative', result.styles, result.styleHookOrder);
    for (const input of orderedManifest.roots) {
      const path = input.file, transformed = await plugin.transform.call({}, read(path, 'utf8'), path);
      assert.equal(transformed, '', 'Unexpected SCSS extractor contract');
      writeDerivativeStyle(mirror, join(mirror, relative(root, path)), transformed, path);
    }
    await plugin.generateBundle.call({ emitFile(asset) {
      fs.writeFileSync(join(converted, asset.fileName), asset.source, { flag: 'wx', mode: 0o600 });
    } }, {});
    result.styleExtraction = 'ACTUAL_PINNED_SCSS_TRANSFORM_AND_CSS_EMISSION_BEFORE_NATIVE_LINK';
    result.styleManifest = orderedManifest;
  }
  const metafile = join(esm, 'metafile.json');
  const args = [join(mirror, item.entry ?? 'entry.ts'), '--bundle', '--format=esm', '--splitting',
    '--platform=neutral', '--main-fields=module,main', '--conditions=module',
    '--resolve-extensions=.cjs,.mjs,.js,.ts,.tsx', '--loader:.ts=js', '--loader:.tsx=js', '--loader:.scss=js',
    '--target=es2020,edge79,firefox67,chrome64,safari12', '--charset=utf8', '--sourcemap=external',
    `--outdir=${esm}`, '--entry-names=index', '--chunk-names=chunks/[name]-[hash]', `--metafile=${metafile}`,
    ...[...ids.reverse.keys()].map(id => `--external:${id}`)];
  result.nativeCommand = [manifest.esbuild.file, ...args];
  const run = await runObserved(manifest.esbuild.file, args, { output, label: item.name + '-native-link',
    timeoutMs: 10000, env: { PATH: '/usr/bin:/bin', GOMAXPROCS: '2' } });
  result.nativeProcess = run;
  assert.equal(run.code, 0, `NATIVE_LINK_FAILED: ${item.name}`); assert.equal(run.signal, null);
  result.metafile = json(metafile);
  result.nativeInputPins = [];
  for (const input of Object.keys(result.metafile.inputs)) {
    const path = isAbsolute(input) ? input : resolve(output, input);
    if (cjsBridge) assert.ok(!path.endsWith('.cjs'), `UNREDIRECTED_NATIVE_CJS_INPUT: ${path}`);
    if (!inside(output, path)) {
      const pin = manifest.selected.files.find(row => row.file === fs.realpathSync(path));
      assert.ok(pin, `UNSEALED_NATIVE_INPUT: ${path}`);
      assert.equal(boundedHash(path).sha256, pin.sha256); result.nativeInputPins.push(pin);
    }
  }
  const chunks = inventoryOutput(esm).filter(row => row.path.endsWith('.js'));
  const nativeFiles = ownedOutputSet(esm, chunks.map(row => row.file));
  const convertedPath = path => join(converted, relative(esm, path).replace(/\.js$/, '.system.js'));
  const rollup = tool(manifest, 'rollup');
  result.chunks = [];
  write(join(output, 'cases', item.name, 'alternative-native.private.json'),
    { ...result, nativeOutputs: inventoryOutput(esm) });
  for (const chunk of chunks) {
    const destination = convertedPath(chunk.file); mkdir(dirname(destination));
    const edges = [];
    const bundle = await rollup.rollup({
      input: chunk.file, preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
      external(id, importer) {
        if (!importer) return false;
        const originalProvider = ids.reverse.get(id);
        if (originalProvider) { edges.push({ source: id, kind: 'provider', id: originalProvider }); return true; }
        const edge = exactImportPolicy(id, importer, nativeFiles, []); edges.push({ source: id, ...edge });
        return true;
      },
      plugins: [{ name: 'native-esm-source-map-input', load(id) {
        if (id === chunk.file) return { code: read(id, 'utf8'), map: normalizeMap(json(id + '.map'), id) };
        return null;
      } }],
      onwarn(warning) { result.warnings.push({ code: warning.code, message: warning.message }); },
    });
    try {
      const generated = await bundle.write({ format: 'system', file: destination, sourcemap: true,
        paths(id) {
          if (ids.reverse.has(id)) return ids.reverse.get(id);
          const target = exactImportPolicy(id, chunk.file, nativeFiles, []).id;
          let local = relative(dirname(destination), convertedPath(target)).split(sep).join('/');
          if (!local.startsWith('.')) local = './' + local; return local;
        } });
      const code = generated.output.find(row => row.type === 'chunk');
      if (item.cjsBridge) assert.ok(!code.code.includes(PROVIDER_PREFIX), 'PRIVATE_PROVIDER_ID_REMAINS_IN_FINAL_CODE');
      result.chunks.push({ file: destination, imports: code.imports, dynamicImports: code.dynamicImports,
        exports: code.exports, isEntry: relative(esm, chunk.file) === 'index.js' });
      result.conversions.push({ input: chunk, output: boundedHash(destination), edges });
    } finally { await bundle.close(); }
  }
  result.nativeOutputs = inventoryOutput(esm); result.outputs = inventoryOutput(converted); result.directory = converted;
  return result;
}
function markerPosition(manifest, route, item) {
  if (!item.marker) return null;
  const require = createRequire(join(manifest.sourceMapPackage.root, 'package.json'));
  const { SourceMapConsumer } = require(manifest.sourceMapPackage.root);
  const entry = route.chunks.find(row => row.isEntry), code = read(entry.file, 'utf8');
  const offset = code.indexOf(item.marker.token); assert.ok(offset >= 0, 'Source-map marker missing');
  const prefix = code.slice(0, offset), lines = prefix.split('\n');
  const map = json(entry.file + '.map'), consumer = new SourceMapConsumer(map);
  const origin = consumer.originalPositionFor({ line: lines.length, column: lines.at(-1).length });
  const content = origin.source ? consumer.sourceContentFor(origin.source, true) : null;
  return { origin, ...canonicalMapOrigin(origin, content,
    join(manifest.output, 'cases', item.name, 'source', item.marker.source), item.marker.line, entry.file),
    originalContentsContainMarker: content?.includes(item.marker.token) ?? false,
    map: boundedHash(entry.file + '.map') };
}
export function canonicalMapOrigin(origin, contents, expectedFile, expectedLine, generatedFile) {
  const actual = !origin.source ? null : origin.source.startsWith('file:')
    ? fileURLToPath(origin.source) : resolve(dirname(generatedFile), origin.source);
  const expected = fs.realpathSync(expectedFile), expectedSha256 = boundedHash(expected).sha256;
  const contentsSha256 = typeof contents === 'string' ? digest(Buffer.from(contents)) : null;
  return { canonicalOrigin: actual, expectedOrigin: expected,
    originalSourceMatches: actual === expected, originalLineMatches: origin.line === expectedLine,
    originalContentsHashMatches: contentsSha256 === expectedSha256, expectedContentsSha256: expectedSha256, contentsSha256 };
}
async function executeRoute(manifest, route, item) {
  const files = ownedOutputSet(route.directory, route.chunks.map(row => row.file));
  for (const chunk of route.chunks) for (const dependency of [...chunk.imports, ...chunk.dynamicImports])
    exactImportPolicy(dependency, chunk.file, files, manifest.external);
  const provider = { createVNode: (tag, props) => ({ tag, props }), resolveComponent: tag => `resolved:${tag}`,
    h: (tag, props) => ({ tag, props }), fixtureToken: 'provider-identity' };
  if (item.providerShape === 'namespace-only') provider.fixtureToken = 'explicit-named-only';
  if (item.providerShape === 'distinct-default') {
    provider.fixtureToken = 'explicit-named-token';
    provider.default = { fixtureToken: 'explicit-distinct-default-token' };
  }
  if (item.providerShape === 'declared-interop') {
    provider.fixtureToken = 'explicit-interop-named-token';
    provider.__esModule = true;
    provider.default = { fixtureToken: 'explicit-cjs-exports-token', __esModule: true };
  }
  const providerContract = { declaredShape: item.providerShape ?? 'ORIGINAL_NAMED_NAMESPACE_WITHOUT_DEFAULT',
    hasOwnDefault: Object.hasOwn(provider, 'default'), namedToken: provider.fixtureToken,
    defaultToken: provider.default?.fixtureToken ?? null, defaultIsNamespace: provider.default === provider,
    namespaceEsModule: provider.__esModule === true, defaultEsModule: provider.default?.__esModule === true };
  const loader = new FixtureSystemLoader(files, { vue: provider });
  const entry = route.chunks.find(row => row.isEntry);
  assert.ok(entry, 'Missing linked entry');
  try {
    const namespace = await loader.load(entry.file);
    assert.equal(typeof namespace.run, 'function');
    const outcome = JSON.parse(JSON.stringify(await namespace.run()));
    return { exports: Object.keys(namespace).sort(), outcome, trace: [...loader.trace], providerContract,
      marker: markerPosition(manifest, route, item), chunks: files.size,
      imports: route.chunks.map(row => ({ file: row.file, imports: row.imports, dynamicImports: row.dynamicImports })) };
  } catch (error) { error.fixtureProviderContract = providerContract; throw error; }
}
export function compareRoutes(left, right) {
  const differences = [];
  for (const key of ['exports', 'outcome', 'trace']) {
    if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) differences.push({ field: key, baseline: left[key], alternative: right[key] });
  }
  for (const [name, route] of [['baseline', left], ['alternative', right]])
    if (route.marker && !(route.marker.originalSourceMatches && route.marker.originalLineMatches &&
        route.marker.originalContentsHashMatches)) differences.push({ field: `${name}-map-origin`, value: route.marker });
  return differences;
}
async function batch(output) {
  const manifest = manifestFor(output), isolation = isolated(manifest), used = new Map();
  write(join(output, 'ready.private.json'), { isolation, image: image() });
  const until = Date.now() + 8000;
  while (!fs.existsSync(join(output, 'gate.private.json'))) { assert.ok(Date.now() < until); await sleep(20); }
  assert.equal(json(join(output, 'gate.private.json')).max, BUDGET.compile);
  guardReads(manifest, used);
  const report = { status: 'FAILED', startedAt: new Date().toISOString(), isolation, cases: [],
    changedLinkerAccepted: false, browserAcceptance: false, fullCandidateExecuted: false };
  try {
    for (const item of manifest.fixtures) {
      checkpoint(output, item.name);
      const row = { name: item.name, status: 'FAILED', routes: {} };
      const cache = await transformFixture(output, item);
      const orderedManifest = item.styles ? await styleManifest(output, item, cache) : null;
      const operations = [['baseline', () => baseline(output, item, cache)],
        ['alternative', () => alternative(output, item, cache, orderedManifest)]];
      if (orderedManifest) operations.push(['deterministic-reference', () => baseline(output, item, cache, orderedManifest)]);
      if (item.compareReversedStyle && orderedManifest) {
        const reversed = { ...orderedManifest, roots: [...orderedManifest.roots].reverse(),
          controlOnly: 'REVERSED_STYLE_ROOT_ORDER_CONFLICT_CONTROL' };
        operations.push(['reversed-reference', () => baseline(output, item, cache,
          { ...reversed, routeName: 'reversed-reference' })]);
      }
      for (const [name, operation] of operations) {
        let built;
        try {
          built = await operation();
          row.routes[name] = { build: built, execution: await executeRoute(manifest, built, item) };
        } catch (error) {
          if (/UNSEALED|DRIFTING|WORKER|BOUND|CHILD_TRANSFORM_FAILED|SASS_FAILED/.test(error.message)) throw error;
          const partial = join(output, 'cases', item.name, 'alternative-native.private.json');
          row.routes[name] = { failure: { message: error.message, stack: error.stack,
            fixtureProviderContract: error.fixtureProviderContract ?? null },
            ...(built ? { build: built } : {}),
            ...(name === 'alternative' && fs.existsSync(partial) ? { nativePartialReceipt: boundedHash(partial) } : {}) };
        }
      }
      if (item.expect === 'adapter-collision') {
        row.status = row.routes.baseline.execution &&
          row.routes.alternative.failure?.message.includes('PROVIDER_SENTINEL_COLLISION')
          ? 'EXPECTED_ADAPTER_REFUSAL' : 'MISMATCH';
      } else if (item.expect === 'unresolved-provider') {
        const nativeLog = join(output, item.name + '-native-link.private.log');
        row.status = row.routes.baseline.failure?.message.includes('fixture-unlisted-provider-that-is-absent') &&
          row.routes.alternative.failure && fs.existsSync(nativeLog) &&
          read(nativeLog, 'utf8').includes('fixture-unlisted-provider-that-is-absent')
          ? 'EXPECTED_UNRESOLVED_REFUSAL' : 'MISMATCH';
      } else if (row.routes.baseline.execution && row.routes.alternative.execution) {
        row.differences = compareRoutes(row.routes.baseline.execution, row.routes.alternative.execution);
        if (item.multipleChunks) {
          if (row.routes.baseline.execution.chunks < 3 || row.routes.alternative.execution.chunks < 3)
            row.differences.push({ field: 'literal-dynamic-real-chunks', requiredMinimum: 3 });
        }
        if (item.styles) {
          const left = row.routes.baseline.build.outputs.find(input => input.path === 'index.css');
          const right = row.routes.alternative.build.outputs.find(input => input.path === 'index.css');
          if (!left || !right || left.sha256 !== right.sha256) row.differences.push({ field: 'css-bytes', baseline: left, alternative: right });
          const reference = row.routes['deterministic-reference'];
          if (reference?.execution) {
            const css = reference.build.outputs.find(input => input.path === 'index.css');
            row.deterministicComparison = { differences: compareRoutes(reference.execution, row.routes.alternative.execution),
              exactCssBytes: !!css && !!right && css.sha256 === right.sha256,
              referenceCss: css, alternativeCss: right,
              legacyArrivalCompatibilityAccepted: false,
              configuration: 'INTENTIONAL_PRIVATE_SOURCE_ORDER' };
            if (!row.deterministicComparison.exactCssBytes) row.deterministicComparison.differences.push({ field: 'css-bytes' });
            if (item.compareReversedStyle) {
              const reversed = row.routes['reversed-reference'];
              const reversedCss = reversed?.build?.outputs.find(input => input.path === 'index.css');
              row.deterministicComparison.reversedControl = {
                failure: reversed?.failure ?? null, reversedCss,
                differentCssBytes: !!css && !!reversedCss && css.sha256 !== reversedCss.sha256,
                expectedAuthoredCascade: { scope: 'Fixture normal author declarations; media condition matches; no other CSS',
                  sourceOrderColor: 'blue', reversedOrderColor: 'red',
                  browserComputedStyleExecuted: false },
              };
            }
          } else row.deterministicComparison = { failure: reference?.failure, exactCssBytes: false };
          row.legacyArrivalOrderCompatible = row.differences.every(row => row.field !== 'css-bytes');
        }
        row.status = row.differences.length ? 'MISMATCH' : 'MATCH';
        if (item.styles && (!row.deterministicComparison?.exactCssBytes ||
            row.deterministicComparison.differences?.length ||
            (item.compareReversedStyle && !row.deterministicComparison.reversedControl?.differentCssBytes)))
          row.status = 'DETERMINISTIC_REFERENCE_FAILURE';
      } else row.status = 'ROUTE_FAILURE';
      report.cases.push(row);
      write(join(output, `${item.name}-result.private.json`), row);
    }
    report.matches = report.cases.filter(row => row.status === 'MATCH').length;
    report.expectedRefusals = report.cases.filter(row => row.status.startsWith('EXPECTED_')).length;
    report.status = report.matches + report.expectedRefusals === report.cases.length
      ? 'TINY_FIXTURES_MATCH_NOT_ADOPTED' : 'MEASURED_PARITY_BLOCKERS';
  } catch (error) { report.failure = { message: error.message, stack: error.stack }; }
  report.usedInputs = [...used.values()]; report.image = image();
  assert.ok(report.image.hwmKiB < BUDGET.mainKiB);
  report.finishedAt = new Date().toISOString();
  write(join(output, 'batch-result.private.json'), report);
  if (report.status !== 'TINY_FIXTURES_MATCH_NOT_ADOPTED') process.exitCode = 1;
}
function sys(args, accepted = [0]) {
  const result = spawnSync('/usr/bin/systemctl', ['--user', ...args], { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
  if (result.error) throw result.error;
  assert.ok(accepted.includes(result.status), result.stderr);
  return result.stdout;
}
function state(unit) {
  const text = sys(['show', unit, '--property=MainPID', '--property=ControlGroup', '--property=ActiveState',
    '--property=LoadState', '--property=MemoryMax', '--property=MemorySwapMax'], [0, 1]);
  return Object.fromEntries(text.trim().split('\n').map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
}
function group(path) {
  const number = key => Number(read(join(path, key), 'utf8').trim());
  return { max: number('memory.max'), swap: number('memory.swap.max'), peak: number('memory.peak'),
    events: read(join(path, 'memory.events'), 'utf8'), pids: read(join(path, 'cgroup.procs'), 'utf8').trim().split('\n').filter(Boolean).map(Number) };
}
export function sandboxArgs(output, manifest) {
  return ['--unshare-all', '--die-with-parent', '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/', '/',
    '--bind', output, output, '--ro-bind', join(output, 'empty'), '/run', '--ro-bind', join(output, 'empty'), '/tmp',
    '--proc', '/proc', '--dev', '/dev', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
    '--setenv', 'NODE_ENV', 'production', '--setenv', 'GOMAXPROCS', '2', '--setenv', 'UV_THREADPOOL_SIZE', '2',
    '--setenv', 'TMPDIR', join(output, 'tmp'), '--chdir', output, '--', manifest.guard.file, manifest.node.file,
    '--max-old-space-size=256', join(output, 'executor.private.mjs'), '--inner', output];
}
async function control(output) {
  const manifest = manifestFor(output), ownPath = join('/sys/fs/cgroup', read('/proc/self/cgroup', 'utf8').trim().split('::')[1]);
  assert.equal(group(ownPath).max, BUDGET.controller); assert.equal(group(ownPath).swap, 0);
  const args = ['--user', `--unit=${manifest.compileUnit}`, '--wait', '--pipe',
    `--property=MemoryMax=${BUDGET.compile}`, '--property=MemorySwapMax=0', '--property=TasksMax=96',
    '--property=LimitCORE=0', '--property=KillMode=control-group', '--property=TimeoutStopSec=5',
    '--property=RuntimeMaxSec=150', '--property=NoNewPrivileges=yes', '/usr/bin/bwrap', ...sandboxArgs(output, manifest)];
  const report = { startedAt: new Date().toISOString(), command: ['/usr/bin/systemd-run', ...args], images: {},
    samples: 0, status: 'FAILED', cleanup: {} };
  let path, timer, deadline, failure, execution, rootPid, closed = false;
  const stop = () => { spawnSync('/usr/bin/systemctl', ['--user', 'kill', '--kill-whom=all', '--signal=SIGKILL', manifest.compileUnit],
    { timeout: 5000, stdio: 'ignore' }); };
  const sample = () => {
    try {
      const own = image(), launcher = image(manifest.launcherImage.pid);
      assert.ok(own.hwmKiB <= 160 * 1024); assert.equal(launcher.exe, '/usr/bin/systemd-run');
      assert.equal(launcher.startTicks, manifest.launcherImage.startTicks); assert.ok(launcher.hwmKiB <= 32 * 1024);
      const observed = observeCompileCgroup(path, group, () => state(manifest.compileUnit));
      if (observed.removedAfterExit) { report.exitRace = observed.unitState; return; }
      const g = observed.snapshot; assert.equal(g.max, BUDGET.compile); assert.equal(g.swap, 0);
      let aggregate = own.rssKiB + launcher.rssKiB, children = 0;
      for (const pid of g.pids) {
        let current;
        try { current = image(pid); } catch (error) { if (['ENOENT', 'ESRCH'].includes(error.code)) continue; throw error; }
        if (!rootPid && current.exe === manifest.node.file && current.cmdline.includes('--inner')) rootPid = pid;
        const child = current.exe === manifest.esbuild.file || current.cmdline.includes('--job');
        if (child) children += 1;
        const cap = pid === rootPid ? BUDGET.mainKiB : child ? BUDGET.childKiB : 512 * 1024;
        assert.ok(current.hwmKiB <= cap && current.rssKiB <= cap, 'PROCESS_MEMORY_BOUND');
        aggregate += current.rssKiB;
        const key = `${pid}:${current.startTicks}:${current.exe}`, old = report.images[key];
        report.images[key] = { ...current, hwmKiB: Math.max(current.hwmKiB, old?.hwmKiB ?? 0) };
      }
      assert.ok(children <= 1, 'CONCURRENT_CHILD_BOUND'); assert.ok(aggregate <= BUDGET.aggregate / 1024);
      report.samples += 1; report.cgroup = g; report.aggregateKiB = Math.max(report.aggregateKiB ?? 0, aggregate);
      if (report.samples % 10 === 0) fs.appendFileSync(join(output, 'memory.private.jsonl'),
        JSON.stringify({ at: Date.now(), group: g, own, aggregate }) + '\n', { mode: 0o600 });
    } catch (error) { failure ??= error; stop(); }
  };
  try {
    execution = runObserved('/usr/bin/systemd-run', args, { output, label: 'compile-unit', timeoutMs: 160000 })
      .then(result => { closed = true; return result; }, error => { closed = true; throw error; });
    deadline = setTimeout(() => { failure ??= new Error('BATCH_DEADLINE_BOUND'); stop(); }, BUDGET.batchMs);
    const readyUntil = Date.now() + 8000;
    let s;
    while (Date.now() < readyUntil) {
      s = state(manifest.compileUnit);
      if (s.ControlGroup && Number(s.MainPID) > 0) break;
      assert.ok(!closed, 'Compile setup exited'); await sleep(20);
    }
    assert.ok(s.ControlGroup);
    path = join('/sys/fs/cgroup', s.ControlGroup);
    assert.equal(group(path).max, BUDGET.compile); assert.equal(group(path).swap, 0);
    timer = setInterval(sample, 20); sample();
    while (!fs.existsSync(join(output, 'ready.private.json'))) {
      assert.ok(Date.now() < readyUntil && !closed && !failure, 'Sandbox setup failed'); await sleep(20);
    }
    if (!rootPid) sample(); assert.ok(rootPid, 'Main identity not observed');
    write(join(output, 'gate.private.json'), { max: BUDGET.compile, swap: 0 });
    report.execution = await execution;
    if (failure) throw failure;
    report.status = fs.existsSync(join(output, 'batch-result.private.json')) ? json(join(output, 'batch-result.private.json')).status : 'NATIVE_FAILURE_WITHOUT_BATCH_RECEIPT';
  } catch (error) {
    failure ??= error; report.failure = { message: error.message, stack: error.stack }; stop();
    if (execution) try { report.execution = await execution; } catch (error) { report.launchError = error.message; }
  } finally {
    clearInterval(timer); clearTimeout(deadline);
    try {
      const s = state(manifest.compileUnit);
      if (Number(s.MainPID) !== 0 || !['inactive', 'failed'].includes(s.ActiveState)) sys(['stop', manifest.compileUnit]);
      assert.equal(Number(state(manifest.compileUnit).MainPID), 0);
      if (path && fs.existsSync(path)) assert.equal(group(path).pids.length, 0);
      for (const current of Object.values(report.images)) {
        try { assert.notEqual(image(current.pid).startTicks, current.startTicks); }
        catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
      }
      if (state(manifest.compileUnit).LoadState !== 'not-found') sys(['reset-failed', manifest.compileUnit], [0, 1]);
      assert.equal(state(manifest.compileUnit).ControlGroup, '');
      assert.ok(!path || !fs.existsSync(path));
      report.cleanup = { processesExited: true, cgroupAbsent: true, unitUnloaded: true, waiterClosed: report.execution?.closeObserved === true };
    } catch (error) { report.cleanupFailure = error.message; failure ??= error; }
    report.controllerImage = image(); report.controllerCgroup = group(ownPath);
    report.finishedAt = new Date().toISOString(); write(join(output, 'controller-result.private.json'), report);
  }
  if (failure || report.status !== 'TINY_FIXTURES_MATCH_NOT_ADOPTED') process.exitCode = 1;
}
export function finalize(output) {
  const manifest = manifestFor(output), controller = json(join(output, 'controller-result.private.json'));
  const result = { status: controller.status, cleanup: {}, stable: false };
  assert.equal(controller.cleanup.processesExited, true); assert.equal(controller.cleanup.cgroupAbsent, true);
  assert.equal(controller.cleanup.unitUnloaded, true); assert.equal(controller.cleanup.waiterClosed, true);
  for (const unit of [manifest.compileUnit, manifest.controllerUnit]) {
    const s = state(unit); assert.equal(Number(s.MainPID), 0); assert.ok(['inactive', 'failed'].includes(s.ActiveState));
    if (s.ControlGroup) { const path = join('/sys/fs/cgroup', s.ControlGroup); if (fs.existsSync(path)) assert.equal(group(path).pids.length, 0); }
    if (s.LoadState !== 'not-found') { sys(['stop', unit]); sys(['reset-failed', unit], [0, 1]); }
    assert.equal(state(unit).ControlGroup, '');
  }
  for (const current of Object.values(controller.images)) {
    try { assert.notEqual(image(current.pid).startTicks, current.startTicks); }
    catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
  }
  for (const row of [...manifest.selected.files, ...manifest.authored, ...manifest.originals, manifest.node, manifest.guard, manifest.esbuild])
    assert.equal(boundedHash(row.file, 256 * 1024 ** 2).sha256, row.sha256, 'Final input drift');
  for (const [path, sha] of Object.entries(FROZEN)) assert.equal(boundedHash(join(workspace, path)).sha256, sha);
  result.cleanup = { allOwnedProcessesExited: true, unitsUnloaded: true, cgroupsAbsent: true };
  result.stable = true; result.finishedAt = new Date().toISOString(); write(join(output, 'final.private.json'), result);
  return result;
}
if (process.argv[1] && resolve(process.argv[1]) === file) {
  try {
    const { values } = parseArgs({ strict: true, options: { output: { type: 'string' }, execute: { type: 'boolean' },
      inner: { type: 'string' }, controller: { type: 'string' }, job: { type: 'string' }, finalize: { type: 'string' } } });
    if (values.inner) await batch(resolve(values.inner));
    else if (values.controller) await control(resolve(values.controller));
    else if (values.job) await jobMain(resolve(values.output), resolve(values.job));
    else if (values.finalize) console.log(JSON.stringify(finalize(resolve(values.finalize))));
    else {
      const output = resolve(values.output), manifest = prepare(output);
      if (!values.execute) console.log(JSON.stringify({ prepared: true, output }));
      else {
        const args = ['--user', `--unit=${manifest.controllerUnit}`, '--wait', '--pipe', '--collect',
          `--property=MemoryMax=${BUDGET.controller}`, '--property=MemorySwapMax=0', '--property=TasksMax=48',
          '--property=LimitCORE=0', '--property=RuntimeMaxSec=170', '--property=KillMode=control-group',
          manifest.node.file, '--max-old-space-size=96', join(output, 'executor.private.mjs'), '--controller', output];
        write(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
        process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
          PATH: process.env.PATH, XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
          DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
        });
      }
    }
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
