#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import { sourceTree, compareFrontendOutputs } from './run-owned-frontend-source-closeout.mjs';
import { lifecycleSystemContract } from './prepare-plm-control-lifecycle-runtime.mjs';
import { captionHtmlEntries } from './prepare-plm-caption-entry.mjs';
import { resolveGuardResource, staticModuleReferences } from './prepare-plm-guard-overlay.mjs';
import {
  inspectExistingRuntimeAsset, runtimeAssetPaths, runtimeContainerId,
} from './deploy-existing-plm-vue3-util-runtime.mjs';
import { patchScssCollectionOrder } from './fixtures/frontend-scss-order-patch.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const packageRoot = path.join(workspace, 'ibiz-app-hub/packages/vue3-util');
const hostDist = path.join(workspace, 'plm-web/dist');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const entry = 'http://127.0.0.1:30250/ibizplm-plmweb/';
const outputNames = ['dist', 'es', 'lib'];

export function strictNullOutput(value) {
  assert.equal(typeof value, 'string');
  const output = path.resolve(workspace, value);
  assert.equal(path.dirname(output), artifacts);
  assert.match(path.basename(output), /^plm-vue3-util-strict-null-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false);
  for (let parent = artifacts; ; parent = path.dirname(parent)) {
    const stat = fs.lstatSync(parent);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink());
    if (parent === path.dirname(parent)) break;
  }
  return output;
}

export function assertStrictNullContract(source) {
  assert.equal(source.includes('ensureActiveViewData'), false, 'Missing view state must not be invented');
  assert.ok(source.includes("Object.prototype.hasOwnProperty.call(view.state, dataName)"));
  assert.ok(source.includes("dataName === 'srfactiveviewdata' && originData === null"));
  assert.ok(source.includes("ibiz.i18n.t('vue3Util.panelComponent.sessionView'"));
  assert.ok(source.includes("ibiz.i18n.t('vue3Util.panelComponent.viewStateAttribute'"));
}

function write(output, relative, bytes) {
  assert.ok(relative && !path.isAbsolute(relative) && relative.split('/').every(part => part && !['.', '..'].includes(part)));
  const filename = path.join(output, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: bytes.length, sha256: digest(bytes) };
}

function outputs(root) {
  const entries = [];
  for (const name of outputNames) {
    if (!fs.existsSync(path.join(root, name))) continue;
    for (const row of sourceTree(path.join(root, name), { ignore: new Set() }).entries) {
      entries.push({ ...row, path: `${name}/${row.path}` });
    }
  }
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return { files: entries.length, bytes: entries.reduce((sum, row) => sum + row.bytes, 0),
    fingerprint: digest(json(entries)), entries };
}

function privateBuildToolchain(output) {
  const resolver = createRequire(path.join(packageRoot, 'package.json'));
  const cli = path.dirname(resolver.resolve('@ibiz-template/cli/package.json'));
  const core = path.dirname(createRequire(path.join(cli, 'package.json')).resolve('@ibiz-template/cli-core/package.json'));
  const scss = path.dirname(createRequire(path.join(core, 'package.json')).resolve('rollup-plugin-scss/package.json'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(scss, 'package.json'))).version, '4.0.1');
  const root = path.join(output, 'toolchain');
  fs.mkdirSync(root, { mode: 0o700 });
  fs.symlinkSync(path.join(workspace, 'ibiz-app-hub/node_modules/.pnpm/node_modules'),
    path.join(root, 'node_modules'));
  const overrides = new Map([
    ['@ibiz-template/cli-core', path.join(root, 'cli-core')],
    ['rollup-plugin-scss', path.join(root, 'scss')],
  ]);
  const copies = [];
  for (const [name, original] of [['cli', cli], ['cli-core', core], ['scss', scss]]) {
    const target = path.join(root, name), inventory = sourceTree(original, { ignore: new Set(['node_modules']) });
    for (const row of inventory.entries) write(output, `toolchain/${name}/${row.path}`,
      fs.readFileSync(path.join(original, row.path)));
    const localRequire = createRequire(path.join(original, 'package.json'));
    const manifest = JSON.parse(fs.readFileSync(path.join(original, 'package.json')));
    for (const dependency of Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })) {
      const actual = localRequire.resolve.paths(dependency)?.map(directory => path.join(directory, dependency))
        .find(directory => fs.existsSync(path.join(directory, 'package.json')));
      if (!actual) continue;
      const link = path.join(target, 'node_modules', dependency);
      fs.mkdirSync(path.dirname(link), { recursive: true, mode: 0o700 });
      fs.symlinkSync(overrides.get(dependency) ?? fs.realpathSync(actual), link);
    }
    copies.push({ name, original, target, before: inventory });
  }
  const plugin = path.join(root, 'scss/index.cjs.js');
  const original = fs.readFileSync(plugin, 'utf8');
  fs.writeFileSync(plugin, patchScssCollectionOrder(original), { mode: 0o600 });
  for (const item of copies) item.after = sourceTree(item.target, { ignore: new Set(['node_modules']) });
  return { cli: path.join(root, 'cli/dist/bin.js'), copies,
    cssOrderingRepair: { contract: 'source-static-import-order-scss-collector-v1',
      beforeSha256: digest(original), afterSha256: digest(fs.readFileSync(plugin)),
      source: 'scripts/fixtures/frontend-scss-order-patch.mjs', sharedToolCacheModified: false } };
}

async function get(relative) {
  assert.ok(relative && !/^(?:https?:|\/)/.test(relative) && !relative.split('/').includes('..'));
  const response = await fetch(new URL(relative, entry), { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  assert.equal(response.status, 200, `Static input failed: ${relative}`);
  return Buffer.from(await response.arrayBuffer());
}

export function compareSystemSurfaces(candidate, baseline) {
  const next = lifecycleSystemContract(candidate.toString('utf8'));
  const prior = lifecycleSystemContract(baseline.toString('utf8'));
  assert.deepEqual(next, prior, 'The strict-null fix must preserve imports, exports and setter properties');
  return next;
}

export function staticSystemExports(text) {
  const ts = createRequire(path.join(packageRoot, 'package.json'))('typescript');
  const filename = '/strict-null-system.js';
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(source.parseDiagnostics.length, 0);
  const checker = ts.createProgram([filename], { allowJs: true, noLib: true, noResolve: true }, {
    getSourceFile: name => name === filename ? source : undefined,
    getDefaultLibFileName: () => '', writeFile() {}, getCurrentDirectory: () => '/',
    getDirectories: () => [], fileExists: name => name === filename,
    readFile: name => name === filename ? text : undefined,
    getCanonicalFileName: name => name, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n',
  }).getTypeChecker();
  const registrations = [];
  const walk = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'System' &&
        node.expression.name.text === 'register') registrations.push(node);
    ts.forEachChild(node, walk);
  };
  walk(source);
  assert.equal(registrations.length, 1);
  const unwrap = node => ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;
  const factory = registrations[0].arguments.map(unwrap).find(node =>
    ts.isFunctionExpression(node) || ts.isArrowFunction(node));
  assert.ok(factory && ts.isIdentifier(factory.parameters[0]?.name));
  const exporter = checker.getSymbolAtLocation(factory.parameters[0].name);
  assert.ok(exporter);
  const exports = new Set();
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        checker.getSymbolAtLocation(node.expression) === exporter) {
      const first = node.arguments[0];
      if (ts.isStringLiteral(first)) exports.add(first.text);
      else {
        assert.ok(ts.isObjectLiteralExpression(first), 'Computed exports require a separate review');
        for (const property of first.properties) {
          assert.ok(ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property));
          assert.ok(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name));
          exports.add(property.name.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(factory.body);
  return [...exports].sort();
}

export async function verifyCompiledNullBinding(text) {
  const ts = createRequire(path.join(packageRoot, 'package.json'))('typescript');
  const source = ts.createSourceFile('/compiled-binding.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(source.parseDiagnostics.length, 0);
  const candidates = [];
  const walk = node => {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      const binding = node.members.find(member => member.name?.getText(source) === 'bindViewData');
      if (binding) {
        let activeRecord = false;
        const visit = child => {
          if (ts.isStringLiteral(child) && child.text === 'srfactiveviewdata') activeRecord = true;
          ts.forEachChild(child, visit);
        };
        visit(binding);
        if (activeRecord) candidates.push({ binding,
          initialize: node.members.find(member => member.name?.getText(source) === 'initContainerData') });
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
  assert.equal(candidates.length, 1, 'The compiled single-data binding must be unambiguous');
  const { binding, initialize } = candidates[0];
  assert.ok(initialize);
  const setup = state => {
    const errors = [], values = [], listeners = [];
    const Binding = vm.runInNewContext(`class Binding {
      ${binding.getText(source)}
      ${initialize.getText(source)}
    }; Binding`, { ibiz: {
      log: { error: (...args) => errors.push(args) },
      i18n: { t: key => key },
    } }, { timeout: 1000 });
    const controller = new Binding();
    controller.setData = value => values.push(value);
    const view = { state, evt: { on: (_event, callback) => listeners.push(callback) } };
    return { controller, view, errors, values, listeners };
  };
  const clear = setup({ srfactiveviewdata: null });
  clear.controller.bindViewData(clear.view, 'srfactiveviewdata');
  assert.equal(clear.errors.length, 0);
  assert.equal(Object.keys(clear.values[0]).length, 0);
  const record = { id: 'owned-test', title: '中文🙂' };
  clear.view.state.srfactiveviewdata = record;
  clear.listeners[0]();
  assert.equal(clear.values.at(-1), record);
  clear.view.state.srfactiveviewdata = null;
  clear.listeners[0]();
  assert.equal(Object.keys(clear.values.at(-1)).length, 0);
  assert.equal(clear.errors.length, 0);
  for (const state of [{}, Object.create({ srfactiveviewdata: null })]) {
    const missing = setup(state);
    missing.controller.bindViewData(missing.view, 'srfactiveviewdata');
    assert.equal(missing.errors.length, 1);
    assert.equal(missing.values.length, 0);
    assert.equal(missing.listeners.length, 0);
    assert.equal(Object.hasOwn(state, 'srfactiveviewdata'), false);
  }
  for (const value of [undefined, false, 0, '']) {
    const invalid = setup({ srfactiveviewdata: value });
    invalid.controller.bindViewData(invalid.view, 'srfactiveviewdata');
    assert.equal(invalid.errors.length, 1);
    assert.equal(invalid.values.length, 0);
  }
  for (const dataSourceType of ['VIEWSESSIONPARAM', 'TOPVIEWSESSIONPARAM']) {
    const missing = setup({});
    missing.controller.model = { dataName: 'srfactiveviewdata', dataSourceType };
    missing.controller.panel = { view: missing.view, getTopView: () => missing.view };
    await missing.controller.initContainerData();
    assert.equal(missing.errors.length, 1);
    assert.equal(missing.values.length, 0);
    assert.equal(missing.listeners.length, 0);
    assert.equal(Object.hasOwn(missing.view.state, 'srfactiveviewdata'), false);
  }
  return { status: 'PASS-COMPILED-STRICT-NULL-BINDING',
    nullRecordLifecycle: true, missingAndInheritedRejected: true, invalidValuesRejected: true,
    initializerDoesNotInventMissingState: true, nativeUiAcceptance: false };
}

async function buildPass(output, pass, source, guard, tools, journal) {
  const root = path.join(output, pass);
  const snapshot = path.join(root, 'workspace/packages/vue3-util');
  fs.mkdirSync(snapshot, { recursive: true, mode: 0o700 });
  for (const row of source.entries) {
    const bytes = fs.readFileSync(path.join(packageRoot, row.path));
    assert.equal(digest(bytes), row.sha256);
    write(output, `${pass}/workspace/packages/vue3-util/${row.path}`, bytes);
  }
  for (const name of ['tsconfig.json', 'package.json', 'pnpm-workspace.yaml']) {
    write(output, `${pass}/workspace/${name}`, fs.readFileSync(path.join(workspace, 'ibiz-app-hub', name)));
  }
  fs.symlinkSync(path.join(packageRoot, 'node_modules'), path.join(snapshot, 'node_modules'));
  fs.symlinkSync(path.join(workspace, 'ibiz-app-hub/node_modules'), path.join(root, 'workspace/node_modules'));
  for (const name of ['home', 'tmp', 'cache']) fs.mkdirSync(path.join(root, name), { mode: 0o700 });
  const runner = Buffer.from([
    "import fs from 'node:fs'; import {spawnSync} from 'node:child_process';",
    "const state=fs.readFileSync('/proc/self/status','utf8');",
    "if(!/^NoNewPrivs:\\s+1$/m.test(state)||!/^Seccomp:\\s+2$/m.test(state))throw Error('offline guard absent');",
    "fs.writeFileSync(process.argv[2],JSON.stringify({pid:process.pid,noNewPrivs:true,seccompMode2:true}),{flag:'wx',mode:384});",
    "for(const [program,args] of [[process.argv[3],['build','-c']],[process.argv[4],['--declaration','--emitDeclarationOnly']]]){",
    "const child=spawnSync(process.execPath,[program,...args],{cwd:process.cwd(),env:process.env,stdio:'inherit',timeout:120000});",
    "if(child.status!==0||child.signal)throw Error('Private package command failed: '+JSON.stringify({program,args,status:child.status,signal:child.signal}));}",
  ].join('\n'));
  write(output, `${pass}/build-entry.private.mjs`, runner);
  const log = fs.openSync(path.join(root, 'build.private.log'), 'wx', 0o600);
  const env = { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8', NODE_ENV: 'production', HOME: path.join(root, 'home'),
    TMPDIR: path.join(root, 'tmp'), XDG_CACHE_HOME: path.join(root, 'cache'), npm_config_offline: 'true' };
  let child, timer, progress, result;
  try {
    result = await new Promise((resolve, reject) => {
      child = spawn(guard.path, [process.execPath, path.join(root, 'build-entry.private.mjs'),
        path.join(root, 'isolation.private.json'), tools.cli.path, tools.types.path],
      { cwd: snapshot, env, stdio: ['ignore', log, log], detached: true });
      journal('build-started', { pass, pid: child.pid });
      progress = setInterval(() => journal('build-running', { pass, pid: child.pid }), 25000);
      timer = setTimeout(() => {
        try { process.kill(-child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') reject(error); }
      }, 180000);
      child.once('error', reject);
      child.once('close', (status, signal) => resolve({ status, signal }));
    });
  } finally {
    clearInterval(progress); clearTimeout(timer); fs.closeSync(log);
  }
  journal('build-finished', { pass, pid: child.pid, ...result });
  assert.equal(result.status, 0, `Private ${pass} build failed; its log is retained`);
  assert.equal(result.signal, null);
  assert.deepEqual(sourceTree(snapshot), source, 'The private build changed declared inputs');
  const generated = outputs(snapshot);
  assert.ok(generated.entries.some(row => row.path === 'dist/index.system.min.js'));
  assert.ok(generated.entries.some(row => row.path === 'dist/index.min.css'));
  assert.ok(generated.entries.some(row => row.path === 'es/index.d.ts'));
  return { pass, pid: child.pid, ...result, snapshot, generated,
    logSha256: digest(fs.readFileSync(path.join(root, 'build.private.log'))),
    isolation: JSON.parse(fs.readFileSync(path.join(root, 'isolation.private.json'))) };
}

export async function prepareStrictNullCandidate({ output }) {
  output = strictNullOutput(output);
  fs.mkdirSync(output, { mode: 0o700 });
  let sequence = 0;
  const journal = (stage, details = {}) => {
    write(output, `event-${String(++sequence).padStart(4, '0')}-${stage}.private.json`,
      json({ stage, ...details, at: new Date().toISOString() }));
    console.log(JSON.stringify({ stage, ...details }));
  };
  const report = { contract: 'plm-vue3-util-strict-null-candidate-v1', status: 'PREPARING',
    sharedOutputChanged: false, functionalAcceptance: false, mutationExecutorProvided: false,
    startedAt: new Date().toISOString() };
  try {
    const source = sourceTree(packageRoot);
    assertStrictNullContract(fs.readFileSync(path.join(packageRoot,
      'src/panel-component/single-data-container/single-data-container.controller.ts'), 'utf8'));
    const distributions = outputs(packageRoot);
    journal('live-host-inventory-start');
    const host = sourceTree(hostDist, { ignore: new Set() });
    journal('live-host-inventory-finished', { files: host.files, bytes: host.bytes });
    const before = await inspectExistingRuntimeAsset(runtimeAssetPaths.vue3Util);
    const original = await get(runtimeAssetPaths.vue3Util);
    assert.equal(digest(original), before.target.current.sha256);
    write(output, 'rollback/container-index.system.min.js', original);
    const hostOriginal = fs.readFileSync(path.join(hostDist, runtimeAssetPaths.vue3Util));
    write(output, 'rollback/host-index.system.min.js', hostOriginal);
    const hostMetadata = fs.lstatSync(path.join(hostDist, runtimeAssetPaths.vue3Util));
    const tool = filename => ({ path: fs.realpathSync(filename), sha256: digest(fs.readFileSync(filename)) });
    const privateToolchain = privateBuildToolchain(output);
    const tools = {
      node: tool(process.execPath),
      cli: tool(privateToolchain.cli),
      types: tool(path.join(packageRoot, 'node_modules/vue-tsc/bin/vue-tsc.js')),
      preparer: tool(fileURLToPath(import.meta.url)),
      cssPatch: tool(path.join(workspace, 'scripts/fixtures/frontend-scss-order-patch.mjs')),
    };
    const offline = JSON.parse(fs.readFileSync(path.join(workspace, 'scripts/records/aibiz-offline-implementation-20261122.json')));
    const guard = { ...offline.networkIsolation.wrapperBinary,
      path: path.join(workspace, offline.networkIsolation.wrapperBinary.path) };
    assert.equal(tool(guard.path).sha256, guard.sha256);
    const plan = { source, distributions, host, before, tools, guard, privateToolchain,
      dependencyMode: 'existing local package/cache links, no installation; recursive source/toolchain closure unclaimed',
      rollback: {
        host: { path: 'rollback/host-index.system.min.js', sha256: digest(hostOriginal), bytes: hostOriginal.length,
          uid: String(hostMetadata.uid), gid: String(hostMetadata.gid), mode: (hostMetadata.mode & 0o7777).toString(8),
          dev: String(hostMetadata.dev), ino: String(hostMetadata.ino) },
        container: { path: 'rollback/container-index.system.min.js', ...before.target.current },
      } };
    write(output, 'plan.private.json', json(plan));
    write(output, 'executed-preparer.private.mjs', fs.readFileSync(fileURLToPath(import.meta.url)));
    report.first = await buildPass(output, 'first', source, guard, tools, journal);
    report.second = await buildPass(output, 'second', source, guard, tools, journal);
    report.comparison = compareFrontendOutputs(report.first.generated, report.second.generated);
    assert.equal(report.comparison.bytewise, true, 'The complete private package builds must be identical');
    const candidate = fs.readFileSync(path.join(report.first.snapshot, 'dist/index.system.min.js'));
    report.compiledBinding = await verifyCompiledNullBinding(candidate.toString('utf8'));
    report.system = compareSystemSurfaces(candidate, original);
    const index = await get('index.html');
    const entries = captionHtmlEntries(index.toString('utf8'));
    const mapBytes = await get(entries.importMap), map = JSON.parse(mapBytes);
    const active = resolveGuardResource('@ibiz-template/vue3-util', entries.appEntry, map, entries.importMap);
    assert.equal(active, runtimeAssetPaths.vue3Util, 'The current actual import map must target the inspected asset');
    write(output, 'runtime-inputs/index.html', index);
    write(output, 'runtime-inputs/import-map.private.json', mapBytes);
    report.dependencies = [];
    for (const dependency of report.system.dependencies) {
      const relative = resolveGuardResource(dependency, active, map, entries.importMap);
      const bytes = await get(relative);
      const actualExports = staticSystemExports(bytes.toString('utf8'));
      const imported = report.system.imports.find(row => row.dependency === dependency).properties;
      for (const property of imported) assert.ok(actualExports.includes(property),
        `The served ${dependency} module is missing ${property}`);
      const row = { dependency, relative, bytes: bytes.length, sha256: digest(bytes), imports: imported };
      report.dependencies.push(row);
      write(output, `runtime-inputs/dependencies/${report.dependencies.length}.private.js`, bytes);
    }
    assert.deepEqual(staticModuleReferences(candidate.toString('utf8')).references,
      staticModuleReferences(original.toString('utf8')).references, 'Literal dynamic imports must be unchanged');
    write(output, 'payload/index.system.min.js', candidate);
    assert.deepEqual(sourceTree(packageRoot), source);
    assert.deepEqual(outputs(packageRoot), distributions, 'Live AppHub generated files changed');
    assert.deepEqual(sourceTree(hostDist, { ignore: new Set() }), host, 'Live PLM dist changed');
    report.after = await inspectExistingRuntimeAsset(runtimeAssetPaths.vue3Util);
    assert.deepEqual(report.after, before, 'The existing served asset changed during preparation');
    for (const value of Object.values(tools)) assert.equal(tool(value.path).sha256, value.sha256);
    for (const item of privateToolchain.copies) {
      assert.deepEqual(sourceTree(item.original, { ignore: new Set(['node_modules']) }), item.before);
      assert.deepEqual(sourceTree(item.target, { ignore: new Set(['node_modules']) }), item.after);
    }
    assert.equal(tool(guard.path).sha256, guard.sha256);
    report.candidate = { path: 'payload/index.system.min.js', bytes: candidate.length, sha256: digest(candidate) };
    report.status = 'PREPARED-DOUBLE-BUILD-STRICT-NULL-NOT-PUBLISHED';
    report.liveDistributionsUnchanged = true;
    report.hostDistUnchanged = true;
    report.existingRuntimeUnchanged = true;
  } catch (error) {
    report.status = 'FAILED-NOT-PUBLISHED';
    report.error = error.message;
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    write(output, 'report.private.json', json(report));
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
  prepareStrictNullCandidate({ output: values.output })
    .then(report => console.log(JSON.stringify({ status: report.status, candidate: report.candidate })))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
