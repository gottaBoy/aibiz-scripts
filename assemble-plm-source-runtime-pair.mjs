#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inventory } from './build-owned-plm-committed-source.mjs';
import { sourceTree } from './run-owned-frontend-source-closeout.mjs';
import { verifyOwnedFrontendSourceCloseout } from './verify-owned-frontend-source-closeout.mjs';

const workspace = path.resolve(import.meta.dirname, '..');
const artifacts = path.join(workspace, '.artifacts');
const appRoot = path.join(artifacts, 'plm-committed-source-20261129-r2');
const runtimeRoot = path.join(artifacts, 'd01-frontend-source-20261126-r10');
const appReceiptSha256 = '2630441ec3ee850f592583c354897216f5e90d08f75f3826a69ce4b5275b21a2';
const runtimeReceiptSha256 = '313220e5677b7f0e4406614841a9d461cdd616bfd89663e60dd139e4a7265d13';
const runtimePlanSha256 = 'e961a0db39b032ca4f2b1a8bb90f9cceed4809e7f0b8395dfdbf252b41f96675';
const selected = ['core', 'vue3-components'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export function assertRuntimePairDelta(before, after, replacements) {
  const prefixes = selected.map(name => `extras/js/@ibiz-template/${name}/`);
  const unrelated = rows => rows.filter(row => !prefixes.some(prefix => row.path.startsWith(prefix)));
  assert.deepEqual(unrelated(after), unrelated(before), 'An unrelated application/runtime payload changed');
  for (const [index, name] of selected.entries()) {
    const actual = after.filter(row => row.path.startsWith(prefixes[index]))
      .map(row => ({ ...row, path: row.path.slice(prefixes[index].length) }));
    assert.deepEqual(actual, replacements[name], `The complete ${name} output differs from its source build`);
  }
}

export async function assemblePlmRuntimePair({ output, candidate, appSha256 }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^plm-committed-runtime-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  const candidateRoot = candidate ? path.resolve(candidate) : appRoot;
  assert.equal(path.dirname(candidateRoot), fs.realpathSync(artifacts));
  assert.match(path.basename(candidateRoot), /^plm-committed-source-[a-z0-9-]+$/);
  const expectedAppSha = appSha256 ?? appReceiptSha256;
  assert.match(expectedAppSha, /^[a-f0-9]{64}$/);
  const previousUmask = process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'plm-source-built-core-components-pair-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), deployed: false, businessAcceptance: false,
    frameworkRebuiltDuringThisRun: false, currentSourceBindingsVerified: false };
  const write = (name, value) => fs.writeFileSync(path.join(directory, name), encode(value),
    { mode: 0o600, flag: 'wx' });
  try {
    const appBytes = fs.readFileSync(path.join(candidateRoot, 'source-build.json'));
    assert.equal(sha(appBytes), expectedAppSha);
    const app = JSON.parse(appBytes);
    assert.equal(app.freshApplicationBuild, true);
    assert.equal(app.sharedDistUnchanged, true);
    assert.deepEqual(inventory(path.join(candidateRoot, 'dist')), app.outputFiles);
    report.applicationInput = { path: candidateRoot, sourceBuildSha256: expectedAppSha };
    const assemblerBytes = fs.readFileSync(fileURLToPath(import.meta.url));
    report.assemblerSha256 = sha(assemblerBytes);
    fs.writeFileSync(path.join(directory, 'executed-assembler.private.mjs'), assemblerBytes,
      { mode: 0o600, flag: 'wx' });
    const runtimeBytes = fs.readFileSync(path.join(runtimeRoot, 'report.private.json'));
    assert.equal(sha(runtimeBytes), runtimeReceiptSha256);
    const runtime = JSON.parse(runtimeBytes);
    const planBytes = fs.readFileSync(path.join(runtimeRoot, 'plan.private.json'));
    assert.equal(sha(planBytes), runtimePlanSha256);
    const plan = JSON.parse(planBytes);
    const verificationOutput = path.join(runtimeRoot, `${path.basename(directory)}-verification.private.json`);
    const verification = await verifyOwnedFrontendSourceCloseout({
      directory: runtimeRoot, reportSha256: runtimeReceiptSha256, planSha256: runtimePlanSha256,
      output: verificationOutput,
    });
    assert.equal(verification.outputsMatchProducerReceipt, true);
    report.reverifiedRuntime = { path: verificationOutput,
      sha256: sha(fs.readFileSync(verificationOutput)) };
    const originals = new Map();
    const replacements = {};
    const overrides = [];
    fs.cpSync(path.join(candidateRoot, 'dist'), path.join(directory, 'dist'),
      { recursive: true, errorOnExist: true, force: false });
    for (const name of selected) {
      const source = plan.sources.find(row => row.name === name);
      const produced = runtime.first.packages.find(row => row.name === name);
      assert.ok(source && produced);
      assert.deepEqual(sourceTree(source.source), source.inventory,
        `Current ${name} source drifted from the independently source-built artifact`);
      originals.set(name, source);
      const builtRoot = path.join(runtimeRoot, 'first/packages', name);
      const files = inventory(builtRoot);
      const expected = produced.outputs.entries.map(row => ({ path: row.path, bytes: row.bytes, sha256: row.sha256 }))
        .sort((a, b) => a.path.localeCompare(b.path, 'en'));
      assert.deepEqual(files, expected);
      const target = path.join(directory, 'dist/extras/js/@ibiz-template', name);
      assert.equal(fs.realpathSync(target), target);
      fs.rmSync(target, { recursive: true });
      fs.cpSync(builtRoot, target, { recursive: true, errorOnExist: true, force: false });
      replacements[name] = files;
      overrides.push({ package: `@ibiz-template/${name}`, sourceRoot: source.source,
        sourceFiles: source.inventory.entries, outputFiles: files,
        sourceBuildReceiptSha256: runtimeReceiptSha256, sourceBuildOnly: true,
        currentSourceMatchesBuild: true });
    }
    const files = inventory(path.join(directory, 'dist'));
    assertRuntimePairDelta(app.outputFiles, files, replacements);
    for (const source of originals.values()) assert.deepEqual(sourceTree(source.source), source.inventory);
    assert.deepEqual(inventory(path.join(candidateRoot, 'dist')), app.outputFiles);
    report.currentSourceBindingsVerified = true;
    report.status = 'ASSEMBLED-SOURCE-RUNTIME-PAIR-NOT-DEPLOYED';
    report.runtimeOverrides = overrides;
    report.outputFiles = files;
    write('source-build.json', { ...app, outputFiles: files, runtimeOverrides: overrides,
      inheritedApplicationReceiptSha256: expectedAppSha,
      frameworkPackagesFreshlyBuilt: false, frameworkSourceBuiltArtifactsReused: true,
      matchingCoreAndComponents: true, deployed: false, nativeAcceptance: false });
    return report;
  } catch (error) {
    report.failure = { message: error.message, stack: error.stack };
    throw Object.assign(error, { privateReport: path.join(directory, 'report.private.json') });
  } finally {
    report.finishedAt = new Date().toISOString();
    write('report.private.json', report);
    process.umask(previousUmask);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' },
      candidate: { type: 'string' }, 'app-sha256': { type: 'string' } }, strict: true });
    const report = await assemblePlmRuntimePair({
      output: values.output, candidate: values.candidate, appSha256: values['app-sha256'],
    });
    console.log(JSON.stringify({ status: report.status,
      packages: report.runtimeOverrides.map(row => row.package), files: report.outputFiles.length, deployed: false }));
  } catch {
    console.error('Runtime-pair assembly failed; inspect the new private report.');
    process.exitCode = 1;
  }
}
