#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import { sourceTree } from './run-owned-frontend-source-closeout.mjs';
import { apiDocumentationRuntimeWitness } from './prepare-existing-api-documentation-release.mjs';
import { captionHtmlEntries } from './prepare-plm-caption-entry.mjs';
import { resolveGuardResource, staticModuleReferences } from './prepare-plm-guard-overlay.mjs';
import { lifecycleSystemContract } from './prepare-plm-control-lifecycle-runtime.mjs';
import { parseRuntimeAssetMetadata, runtimeContainerId } from './deploy-existing-plm-vue3-util-runtime.mjs';
import { staticSystemExports, verifyCompiledNullBinding } from './prepare-plm-vue3-util-strict-null.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const host = path.join(workspace, 'plm-web/dist');
const entry = 'http://127.0.0.1:30250/ibizplm-plmweb/';
const require = createRequire(path.join(workspace, 'plm-web/package.json'));
const ts = require('typescript');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const modelPath = 'static/js/model/entities/idea-legacy.js';
const vue3Path = 'extras/js/@ibiz-template/vue3-util/index.system.min.js';
const runtimePath = 'extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js';
export const ideaRuntimeAssetPaths = Object.freeze([modelPath, vue3Path, runtimePath]);
const sourcePaths = [
  'plm/model/PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json',
  'plm-web/src/publish/model/entities/idea.ts',
  'plm-web/tools/sync-idea-create-logic.mjs',
  'scripts/prepare-plm-idea-create-runtime-release.mjs',
];
const strictProducer = path.join(artifacts, 'plm-vue3-util-strict-null-20261129-r4');
const strictPlanSha256 = '06f89cd6ad8010a4a0f5307c504d75efd003493225b1a0ee0d323672bf42ad43';
const strictReportSha256 = '88452085ec37b936c7a79274ac2977407988723b4b5577e7dfc689d904003d4b';

function safe(relative) {
  assert.ok(typeof relative === 'string' && relative && !path.isAbsolute(relative) && !/[\0\\\r\n]/.test(relative));
  assert.ok(relative.split('/').every(part => part && !['.', '..'].includes(part)));
}

function read(filename, privateFile = false) {
  assert.equal(fs.realpathSync(filename), filename);
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd);
    assert.ok(before.isFile());
    if (privateFile) assert.ok(before.uid === process.geteuid() && (before.mode & 0o077) === 0);
    const bytes = fs.readFileSync(fd);
    const after = fs.lstatSync(filename);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    return bytes;
  } finally { fs.closeSync(fd); }
}

function write(output, relative, bytes) {
  safe(relative);
  const filename = path.join(output, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: bytes.length, sha256: digest(bytes) };
}

export function evaluateIdeaSystemModule(text) {
  let registration;
  const sandbox = { System: { register(dependencies, factory) {
    assert.equal(registration, undefined);
    assert.deepEqual(Array.from(dependencies), [], 'The idea model cannot introduce executable dependencies');
    registration = factory;
  } } };
  vm.runInNewContext(text, sandbox, { timeout: 1000 });
  assert.equal(typeof registration, 'function');
  const exported = {};
  const module = registration((name, value) => {
    assert.equal(name, 'default');
    assert.equal(Object.hasOwn(exported, name), false);
    exported[name] = value;
  }, {});
  assert.ok(!module.setters || module.setters.length === 0);
  module.execute();
  assert.equal(typeof exported.default, 'object');
  return JSON.parse(JSON.stringify(exported.default));
}

export function compileIdeaModule(source) {
  const ast = ts.createSourceFile('idea.ts', source, ts.ScriptTarget.Latest, true);
  assert.equal(ast.parseDiagnostics.length, 0);
  assert.equal(ast.statements.length, 1);
  const exported = ast.statements[0];
  assert.ok(ts.isExportAssignment(exported) && !exported.isExportEquals);
  const literal = node => {
    if (ts.isObjectLiteralExpression(node)) {
      for (const property of node.properties) {
        assert.ok(ts.isPropertyAssignment(property), 'The model must remain a data-only object');
        assert.ok(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) || ts.isNumericLiteral(property.name));
        literal(property.initializer);
      }
    } else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(literal);
    else if (ts.isPrefixUnaryExpression(node)) {
      assert.ok([ts.SyntaxKind.MinusToken, ts.SyntaxKind.PlusToken].includes(node.operator));
      assert.ok(ts.isNumericLiteral(node.operand));
    } else assert.ok(ts.isStringLiteral(node) || ts.isNumericLiteral(node) ||
      [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind),
    'Executable expressions cannot enter a model-only release');
  };
  literal(exported.expression);
  const options = { module: ts.ModuleKind.System, target: ts.ScriptTarget.ES2020,
    sourceMap: false, removeComments: true };
  const generated = ts.transpileModule(source, { compilerOptions: options, reportDiagnostics: true });
  assert.equal(generated.diagnostics?.length ?? 0, 0);
  const bytes = Buffer.from(generated.outputText);
  assert.deepEqual(staticSystemExports(bytes.toString()), ['default']);
  return { bytes, model: evaluateIdeaSystemModule(bytes.toString()), options };
}

export function assertOnlyUnusedFormRemoved(previous, candidate) {
  const expected = structuredClone(previous);
  const logics = expected.appDEUILogics.filter(row => row.codeName === 'create_and_relation_customer');
  assert.equal(logics.length, 1);
  const logic = logics[0];
  assert.deepEqual(logic.deuilogicParams.map(row => row.codeName), ['idea', 'view', 'dto', 'form', 'Default']);
  const form = logic.deuilogicParams.find(row => row.codeName === 'form');
  assert.deepEqual(form, { codeName: 'form', ctrlParam: true, name: '表单对象', id: 'form' });
  assert.ok(!JSON.stringify(logic.deuilogicNodes).includes('uiLogic.form'));
  logic.deuilogicParams = logic.deuilogicParams.filter(row => row.codeName !== 'form');
  assert.deepEqual(candidate, expected, 'The entire served model may change only by removing the unused form parameter');
  return { status: 'PASS-ENTIRE-MODEL-ONLY-UNUSED-FORM-REMOVED', changedLogic: logic.codeName,
    oldParameters: 5, newParameters: 4, otherModelContentUnchanged: true };
}

export function strictRuntimeOriginal(original, current) {
  const strict = 'a.view.getController(i.codeName.toLowerCase());n?e.params[t]=n:ibiz.log.error(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",{codeName:i.codeName}))';
  const suppressed = 'null==a.view?void 0:a.view.getController(i.codeName.toLowerCase());n?e.params[t]=n:ibiz.log.debug(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",{codeName:i.codeName}))';
  const text = original.toString('utf8');
  assert.equal(text.split(strict).length, 2, 'The historical strict fragment must occur exactly once');
  assert.deepEqual(Buffer.from(text.replace(strict, suppressed)), current,
    'Runtime restoration cannot replace unrelated code or a different served version');
  assert.deepEqual(lifecycleSystemContract(original.toString()), lifecycleSystemContract(current.toString()));
  return { status: 'PASS-EXACT-HISTORICAL-STRICT-ERROR-RESTORATION',
    originalSha256: digest(original), currentSha256: digest(current), changedBytes: current.length - original.length };
}

function docker(args) {
  assert.ok(args[0] === 'inspect' || (args[0] === 'exec' && args[1] === runtimeContainerId));
  return Buffer.from(execFileSync('docker', args, { timeout: 120000, maxBuffer: 64 * 1024 * 1024 }));
}

function runtime() {
  return apiDocumentationRuntimeWitness(JSON.parse(docker(['inspect', runtimeContainerId]))[0]);
}

function containerInventory() {
  const raw = docker(['exec', runtimeContainerId, 'sh', '-c',
    'set -efu; test -z "$(find /dist ! -type f ! -type d -print -quit)"; find /dist -type f -exec sha256sum {} +']);
  const rows = raw.toString().trimEnd().split('\n').map(line => {
    const match = line.match(/^([a-f0-9]{64})  \/dist\/(.+)$/);
    assert.ok(match, 'Only unambiguous regular static files may enter the release baseline');
    safe(match[2]);
    return { path: match[2], sha256: match[1] };
  }).sort((a, b) => a.path.localeCompare(b.path));
  assert.equal(new Set(rows.map(row => row.path)).size, rows.length);
  return { files: rows.length, fingerprint: digest(json(rows)), entries: rows };
}

function hostFile(relative) {
  safe(relative);
  const filename = path.join(host, relative);
  if (!fs.existsSync(filename)) {
    try { fs.lstatSync(filename); assert.fail('A missing host target cannot be a symlink'); }
    catch (error) { assert.equal(error.code, 'ENOENT'); }
    return { exists: false };
  }
  const bytes = read(filename), stat = fs.lstatSync(filename);
  return { exists: true, bytes, uid: String(stat.uid), gid: String(stat.gid),
    mode: (stat.mode & 0o7777).toString(8), dev: String(stat.dev), ino: String(stat.ino) };
}

function containerFile(relative) {
  safe(relative);
  const target = `/dist/${relative}`;
  const metadata = docker(['exec', runtimeContainerId, 'stat', '-c', '%d:%i:%u:%g:%a:%s', target]);
  const bytes = docker(['exec', runtimeContainerId, 'cat', target]);
  assert.deepEqual(docker(['exec', runtimeContainerId, 'stat', '-c', '%d:%i:%u:%g:%a:%s', target]), metadata);
  const row = parseRuntimeAssetMetadata(metadata, bytes);
  return { exists: true, bytes, uid: row.uid, gid: row.gid, mode: row.mode, dev: row.device, ino: row.inode };
}

function compact(row) {
  return row.exists ? { ...row, bytes: row.bytes.length, sha256: digest(row.bytes) } : { exists: false };
}

async function served(relative) {
  safe(relative);
  const response = await fetch(new URL(relative, entry), { redirect: 'error', signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, `Static GET failed: ${relative}`);
  return Buffer.from(await response.arrayBuffer());
}

export function loadIdeaCreateRuntimeCandidate(directory, expectedSha256) {
  directory = fs.realpathSync(directory);
  assert.equal(path.dirname(directory), artifacts);
  assert.match(expectedSha256, /^[a-f0-9]{64}$/);
  const bytes = read(path.join(directory, 'candidate.private.json'), true);
  assert.equal(digest(bytes), expectedSha256);
  const manifest = JSON.parse(bytes);
  assert.equal(manifest.contract, 'plm-idea-create-root-fix-three-asset-v1');
  assert.equal(manifest.status, 'PREPARED-NOT-PUBLISHED');
  assert.deepEqual(manifest.files.map(row => row.path), ideaRuntimeAssetPaths);
  const payload = new Map();
  for (const row of manifest.files) {
    const bytes = read(path.join(directory, 'payload', row.path), true);
    assert.equal(bytes.length, row.bytes); assert.equal(digest(bytes), row.sha256);
    payload.set(row.path, bytes);
    for (const scope of ['host', 'container']) {
      const before = manifest.targets[scope][row.path];
      if (before.exists) {
        const original = read(path.join(directory, 'rollback', scope, row.path), true);
        assert.equal(digest(original), before.sha256); assert.equal(original.length, before.bytes);
      }
    }
  }
  return { directory, manifest, payload, verifySources() {
    for (const source of manifest.sources) assert.equal(digest(read(path.join(workspace, source.path))), source.sha256);
  }, original(scope, relative) {
    assert.ok(ideaRuntimeAssetPaths.includes(relative));
    assert.equal(manifest.targets[scope][relative].exists, true);
    return read(path.join(directory, 'rollback', scope, relative), true);
  } };
}

export async function prepareIdeaCreateRuntimeRelease(output) {
  output = path.resolve(workspace, output);
  assert.equal(path.dirname(output), artifacts);
  assert.match(path.basename(output), /^plm-idea-create-runtime-[a-z0-9-]+$/);
  assert.equal(fs.realpathSync(artifacts), artifacts);
  fs.mkdirSync(output, { mode: 0o700 });
  let sequence = 0;
  const journal = stage => {
    write(output, `event-${String(++sequence).padStart(4, '0')}-${stage}.private.json`,
      json({ stage, at: new Date().toISOString() }));
    console.log(JSON.stringify({ stage }));
  };
  const sources = sourcePaths.map(relative => ({ path: relative, ...write(output, `sources/${relative}`, read(path.join(workspace, relative))) }))
    .map(row => ({ ...row, path: row.path.slice('sources/'.length) }));
  const beforeRuntime = runtime(), hostBefore = sourceTree(host, { ignore: new Set() });
  journal('container-inventory-start');
  const containerBefore = containerInventory();
  journal('container-inventory-finished');
  const originalIndex = await served('index.html'), activeEntries = captionHtmlEntries(originalIndex.toString());
  const mapBytes = await served(activeEntries.importMap), map = JSON.parse(mapBytes);
  assert.equal(resolveGuardResource('@ibiz-template/runtime', activeEntries.appEntry, map, activeEntries.importMap), runtimePath);
  assert.equal(resolveGuardResource('@ibiz-template/vue3-util', activeEntries.appEntry, map, activeEntries.importMap), vue3Path);
  const targets = { host: {}, container: {} }, preservedEntries = {};
  for (const scope of ['host', 'container']) {
    const file = scope === 'host' ? hostFile : containerFile;
    const index = file('index.html');
    assert.equal(index.exists, true);
    const entries = captionHtmlEntries(index.bytes.toString());
    const importMap = file(entries.importMap);
    assert.equal(importMap.exists, true);
    preservedEntries[scope] = { entries, index: compact(index), importMap: compact(importMap) };
    write(output, `rollback/${scope}/index.html`, index.bytes);
    write(output, `rollback/${scope}/${entries.importMap}`, importMap.bytes);
    for (const relative of ideaRuntimeAssetPaths) {
      const previous = file(relative);
      targets[scope][relative] = compact(previous);
      if (previous.exists) write(output, `rollback/${scope}/${relative}`, previous.bytes);
    }
  }
  const authority = JSON.parse(read(path.join(workspace, sourcePaths[0])));
  const source = read(path.join(workspace, sourcePaths[1])).toString();
  const sync = await import(pathToFileURL(path.join(workspace, sourcePaths[2])));
  assert.equal(sync.syncIdeaCreateLogic(authority, source), source);
  const first = compileIdeaModule(source), second = compileIdeaModule(source);
  assert.deepEqual(first.bytes, second.bytes);
  const oldModelBytes = await served(modelPath);
  assert.equal(digest(oldModelBytes), targets.container[modelPath].sha256);
  const modelProof = assertOnlyUnusedFormRemoved(evaluateIdeaSystemModule(oldModelBytes.toString()), first.model);
  write(output, 'generated/first-idea.system.js', first.bytes);
  write(output, 'generated/second-idea.system.js', second.bytes);
  const strictPlan = read(path.join(strictProducer, 'plan.private.json'), true);
  const strictReport = read(path.join(strictProducer, 'report.private.json'), true);
  assert.equal(digest(strictPlan), strictPlanSha256);
  assert.equal(digest(strictReport), strictReportSha256);
  const producer = JSON.parse(strictReport);
  assert.equal(producer.status, 'PREPARED-DOUBLE-BUILD-STRICT-NULL-NOT-PUBLISHED');
  assert.equal(producer.comparison.bytewise, true);
  const vue3 = read(path.join(strictProducer, producer.candidate.path), true);
  assert.equal(digest(vue3), producer.candidate.sha256);
  const compiledBinding = await verifyCompiledNullBinding(vue3.toString());
  const historical = path.join(artifacts, 'runtime-lifecycle-ctrlparam-hotfix-20261129-r1');
  const historicalPlan = read(path.join(historical, 'plan.private.json'), true);
  const runtimeOriginal = read(path.join(historical, 'original.index.system.min.js'), true);
  assert.equal(digest(runtimeOriginal), JSON.parse(historicalPlan).originalSha256);
  const currentRuntime = await served(runtimePath);
  assert.equal(digest(currentRuntime), targets.container[runtimePath].sha256);
  const restoration = strictRuntimeOriginal(runtimeOriginal, currentRuntime);
  const files = [
    write(output, `payload/${modelPath}`, first.bytes),
    write(output, `payload/${vue3Path}`, vue3),
    write(output, `payload/${runtimePath}`, runtimeOriginal),
  ].map(row => ({ ...row, path: row.path.slice('payload/'.length) }));
  assert.deepEqual(staticModuleReferences(first.bytes.toString()).references, []);
  assert.deepEqual(staticModuleReferences(oldModelBytes.toString()).references, []);
  assert.deepEqual(runtime(), beforeRuntime);
  assert.deepEqual(sourceTree(host, { ignore: new Set() }), hostBefore, 'Host distribution changed during preparation');
  journal('container-inventory-final-start');
  assert.deepEqual(containerInventory(), containerBefore, 'Existing static container tree changed during preparation');
  journal('container-inventory-final-finished');
  for (const scope of ['host', 'container']) for (const relative of ideaRuntimeAssetPaths) {
    assert.deepEqual(compact((scope === 'host' ? hostFile : containerFile)(relative)), targets[scope][relative]);
  }
  for (const source of sources) assert.equal(digest(read(path.join(workspace, source.path))), source.sha256);
  const manifest = { contract: 'plm-idea-create-root-fix-three-asset-v1', status: 'PREPARED-NOT-PUBLISHED',
    runtime: beforeRuntime, sources, files, targets, preservedEntries,
    preserved: { host: hostBefore, container: containerBefore },
    modelProof, compiledBinding, restoration,
    generation: { compiler: require.resolve('typescript'), version: ts.version, options: first.options,
      compilerSha256: digest(read(fs.realpathSync(require.resolve('typescript')))), repeatEmissionBytewise: true,
      fullApplicationBuildExecuted: false, modelAuthority: sourcePaths[0], sourceGenerator: sourcePaths[2] },
    strictNullProducer: { directory: strictProducer, planSha256: strictPlanSha256, reportSha256: strictReportSha256,
      candidateSha256: producer.candidate.sha256 },
    historicalRuntime: { planSha256: digest(historicalPlan), originalSha256: digest(runtimeOriginal),
      historicalReceiptRewritten: false },
    releaseOrder: [modelPath, vue3Path, runtimePath],
    rollbackPolicy: 'Bind each applied inode/hash/uid/gid/mode; restore only that exact applied asset to its own scope backup or verified absence. Preserve both indexes/import maps and every non-target byte.',
    missingHostFiles: ideaRuntimeAssetPaths.filter(relative => !targets.host[relative].exists),
    sharedOutputChanged: false, functionalAcceptance: false, rootIndexChanged: false, importMapChanged: false,
    dockerLifecycleOperations: false, preparedAt: new Date().toISOString() };
  const bytes = json(manifest);
  write(output, 'candidate.private.json', bytes);
  const sealed = loadIdeaCreateRuntimeCandidate(output, digest(bytes));
  sealed.verifySources();
  return { status: manifest.status, output, candidateSha256: digest(bytes), files,
    missingHostFiles: manifest.missingHostFiles, sharedOutputChanged: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
  prepareIdeaCreateRuntimeRelease(values.output)
    .then(report => console.log(JSON.stringify(report)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
