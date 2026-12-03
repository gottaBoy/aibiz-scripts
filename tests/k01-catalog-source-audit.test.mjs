import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { auditCheckout, auditInstalledSourceSnapshot, auditK01CatalogSources, auditResourceReceipts, auditRetainedRecovery, deriveClosureGates,
  inspectDeclarations, validateCatalog } from '../k01-catalog-source-audit.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const inventory = JSON.parse(fs.readFileSync(join(workspace,
  'scripts/docs/MARKETPLACE-SOURCE-INVENTORY-20261103.json')));
const batches = value => [{ status: 200, total: 23, items: value.entries.map(row => ({
  pscoreprdfuncid: row.catalogId, httpurltorepo: row.repository, funcstate: row.catalogState,
})) }];
const fixture = t => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-k01-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
};
const runGit = (root, args) => execFileSync('git', ['-C', root, ...args],
  { encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !key.startsWith('GIT_'))) }).trim();

test('all 23 identities and each historical response must agree without unknown-source promotion', () => {
  assert.equal(validateCatalog(inventory, batches(inventory)).length, 23);
  const forged = structuredClone(inventory);
  forged.entries[1] = forged.entries[0];
  assert.throws(() => validateCatalog(forged, batches(forged)), /Duplicate/);
  const mismatch = batches(inventory);
  mismatch.push(structuredClone(mismatch[0]));
  mismatch[1].items[0].httpurltorepo += '/other';
  assert.throws(() => validateCatalog(inventory, mismatch));
  assert.throws(() => validateCatalog(inventory, []), /receipt/);
  const unknown = inventory.entries.at(-1);
  const gates = deriveClosureGates(unknown, { status: 'blocked-input', accepted: true,
    authenticityVerified: true, installedRevision: 'a'.repeat(40) }, { accepted: true });
  assert.equal(gates.accepted, false);
  assert.equal(gates.installedRevision, false);
  assert.equal(gates.sourceAuthenticity, false);
  assert.equal(gates.hostFrontend, false);
});

test('structured Maven parsing preserves parent, exclusions, profiles and all app variants without resolving a graph', () => {
  const result = inspectDeclarations([
    { path: 'pom.xml', data: Buffer.from(`<project xmlns="http://maven.apache.org/POM/4.0.0">
      <parent><groupId>host</groupId><artifactId>parent</artifactId><version>2</version></parent>
      <properties><ibiz.cloud.version>8.1</ibiz.cloud.version></properties>
      <profiles><profile><id>special</id><activation><property><name>fixture</name></property></activation>
      <dependencies><dependency><groupId>lib</groupId><artifactId>dep</artifactId>
      <version>\${dep.version}</version><exclusions><exclusion><groupId>lib</groupId>
      <artifactId>excluded</artifactId></exclusion></exclusions></dependency></dependencies></profile></profiles>
      <build><plugins><plugin><artifactId>generator</artifactId></plugin></plugins></build></project>`) },
    { path: 'PSSYSAPP.json', data: Buffer.from('{"rtobjectrepo":"fixture@1.2.3"}') },
    { path: 'PSSYSAPP.simple.json', data: Buffer.from('{"rtobjectrepo":"second@2.3.4"}') },
    { path: 'package.json', data: Buffer.from('{"scripts":{"build":"touch forbidden"},"dependencies":{"x":"1"}}') },
  ]);
  assert.equal(result.poms[0].parent[0].artifactId, 'parent');
  assert.equal(result.poms[0].dependencies[0].version, '${dep.version}');
  assert.equal(result.poms[0].dependencies[0].exclusions[0].artifactId, 'excluded');
  assert.equal(result.poms[0].profiles[0].id, 'special');
  assert.equal(result.poms[0].plugins[0].artifactId, 'generator');
  assert.equal(result.poms[0].platformVersion, '8.1');
  assert.deepEqual(result.directPfPackages, ['fixture@1.2.3', 'second@2.3.4']);
  assert.equal(result.transitiveLicenseClosure, false);
  assert.equal(result.repositoryScriptsExecuted, false);
  assert.throws(() => inspectDeclarations([{ path: 'pom.xml',
    data: Buffer.from('<!DOCTYPE project [<!ENTITY x "value">]><project/>') }]), /DOCTYPE/);
});

test('real Git audit isolates inherited overrides and keeps object-only sources and installed revisions open', t => {
  const root = fixture(t), entry = structuredClone(inventory.entries[0]);
  const source = join(root, entry.localPath);
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(join(source, 'LICENSE'), 'MIT License\n');
  fs.writeFileSync(join(source, 'PSSYSAPP.json'), '{"rtobjectrepo":"fixture@1.2.3"}\n');
  fs.writeFileSync(join(source, 'unicode.json'), JSON.stringify({ value: '中文😀e\u0301"\\\n' }));
  runGit(source, ['init', '-q']);
  runGit(source, ['add', '.']);
  runGit(source, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--no-gpg-sign', '-qm', 'fixture']);
  entry.gitCommit = runGit(source, ['rev-parse', 'HEAD']);
  const before = fs.readFileSync(join(source, '.git/index'));
  const old = process.env.GIT_DIR;
  process.env.GIT_DIR = join(root, 'forbidden');
  let result;
  try { result = auditCheckout({ workspace: root, entry }); }
  finally {
    if (old === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = old;
  }
  assert.equal(result.recordedRevisionMatches, true);
  assert.equal(result.selectedCurrentFilesMatched, 2);
  assert.equal(result.fullCurrentSourceBytesRevalidated, true);
  assert.equal(result.matchedTrackedFiles, 3);
  assert.match(result.trackedSourceFingerprint, /^[a-f0-9]{64}$/);
  assert.deepEqual(fs.readFileSync(join(source, '.git/index')), before);
  assert.equal(fs.existsSync(join(root, 'forbidden')), false);
  fs.writeFileSync(join(source, 'unicode.json'), '{"unselected":"tampered"}');
  result = auditCheckout({ workspace: root, entry });
  assert.equal(result.fullCurrentSourceBytesRevalidated, false);
  assert.equal(result.selectedCurrentFilesMatched, 2);
  assert.equal(result.trackedSourceFingerprint, null);
  fs.writeFileSync(join(source, 'unicode.json'), JSON.stringify({ value: '中文😀e\u0301"\\\n' }));
  fs.chmodSync(join(source, 'unicode.json'), 0o755);
  assert.equal(auditCheckout({ workspace: root, entry }).fullCurrentSourceBytesRevalidated, false);
  fs.chmodSync(join(source, 'unicode.json'), 0o644);
  assert.equal(auditCheckout({ workspace: root, entry }).fullCurrentSourceBytesRevalidated, true);
  fs.writeFileSync(join(source, 'LICENSE'), 'different\n');
  assert.equal(auditCheckout({ workspace: root, entry }).selectedCurrentFilesMatched, 1);
  fs.unlinkSync(join(source, 'LICENSE'));
  fs.symlinkSync('PSSYSAPP.json', join(source, 'LICENSE'));
  assert.equal(auditCheckout({ workspace: root, entry }).selectedCurrentFilesMatched, 1);
  fs.unlinkSync(join(source, 'LICENSE'));
  fs.unlinkSync(join(source, 'PSSYSAPP.json'));
  fs.unlinkSync(join(source, 'unicode.json'));
  fs.unlinkSync(join(source, '.git/index'));
  result = auditCheckout({ workspace: root, entry });
  assert.equal(result.status, 'git-objects-only');
  assert.equal(result.selectedCurrentFilesMatched, 0);
  assert.equal(result.licenses[0].observedFirstLine, 'MIT License');
  assert.equal(deriveClosureGates(entry, result).accepted, false);
  assert.equal(fs.existsSync(join(source, '.git/index')), false);
});

test('installed source snapshot binds identity, exact revision/tree and all current bytes without native promotion', t => {
  const root = fixture(t), entry = structuredClone(inventory.entries[0]);
  const source = join(root, entry.localPath), installed = join(root, 'owned-installed-source');
  fs.mkdirSync(source, { recursive: true });
  const manifest = { name: 'fixture', version: '1.0.0', dependencies: { leaf: '1.0.0' } };
  fs.writeFileSync(join(source, 'package.json'), JSON.stringify(manifest));
  fs.writeFileSync(join(source, 'package-lock.json'), JSON.stringify({
    name: manifest.name, version: manifest.version, lockfileVersion: 3, packages: {
      '': manifest, 'node_modules/leaf': { version: '1.0.0', license: 'MIT' },
    },
  }));
  fs.writeFileSync(join(source, 'LICENSE'), 'MIT License\n');
  fs.writeFileSync(join(source, 'source.js'), 'export const value = "中文😀";\n');
  runGit(source, ['init', '-q']);
  runGit(source, ['add', '.']);
  runGit(source, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--no-gpg-sign', '-qm', 'fixture']);
  entry.gitCommit = runGit(source, ['rev-parse', 'HEAD']);
  fs.mkdirSync(installed);
  for (const name of ['LICENSE', 'source.js', 'package.json', 'package-lock.json']) {
    fs.copyFileSync(join(source, name), join(installed, name));
  }
  const checkout = auditCheckout({ workspace: root, entry });
  assert.equal(checkout.recursiveClosure.graphResolved, true);
  assert.equal(checkout.recursiveClosure.visitedPackages, 2);
  assert.equal(checkout.recursiveClosure.recursiveSourceAndLicenseClosure, false);
  const value = { contract: 'k01-installed-source-snapshot-v1', catalogId: entry.catalogId,
    repository: entry.repository, revision: checkout.revision, tree: checkout.tree,
    installedSourcePath: 'owned-installed-source' };
  const check = (snapshot = value, extra = {}) => {
    const data = Buffer.from(JSON.stringify(snapshot));
    fs.writeFileSync(join(root, 'snapshot.json'), data);
    return auditInstalledSourceSnapshot({ workspace: root, entry, checkout,
      manifestPath: 'snapshot.json', manifestSha256: createHash('sha256').update(data).digest('hex'), ...extra });
  };
  const result = check();
  assert.equal(result.suppliedSourceSnapshotBound, true);
  assert.equal(result.installedSourceFiles, 4);
  assert.equal(result.nativeInstallationObserved, false);
  assert.equal(result.acceptance, false);
  assert.equal(deriveClosureGates(entry, checkout).installedRevision, false);
  assert.throws(() => check(value, { manifestSha256: 'a'.repeat(64) }), /digest differs/);
  for (const update of [{ revision: 'a'.repeat(40) }, { tree: 'a'.repeat(40) },
    { catalogId: inventory.entries[1].catalogId }, { repository: `${entry.repository}/forged` },
    { installedSourcePath: entry.localPath }, { installedSourcePath: `${entry.localPath}/child` },
    { installedSourcePath: '../escape' }, { acceptance: true }]) {
    assert.throws(() => check({ ...value, ...update }));
  }
  fs.writeFileSync(join(installed, 'source.js'), 'tampered');
  assert.throws(() => check(), /differs from exact tree/);
  fs.copyFileSync(join(source, 'source.js'), join(installed, 'source.js'));
  fs.chmodSync(join(installed, 'source.js'), 0o755);
  assert.throws(() => check(), /differs from exact tree/);
  fs.chmodSync(join(installed, 'source.js'), 0o644);
  fs.writeFileSync(join(installed, 'extra'), 'unexpected source');
  assert.throws(() => check(), /differs from exact tree/);
  fs.unlinkSync(join(installed, 'extra'));
  fs.unlinkSync(join(installed, 'source.js'));
  fs.symlinkSync(join(source, 'source.js'), join(installed, 'source.js'));
  assert.throws(() => check(), /symlink/);
  fs.unlinkSync(join(installed, 'source.js'));
  fs.copyFileSync(join(source, 'source.js'), join(installed, 'source.js'));
  fs.symlinkSync(installed, join(root, 'linked-installed'));
  assert.throws(() => check({ ...value, installedSourcePath: 'linked-installed' }), /Symlink directory/);
  assert.throws(() => check(value, { checkout: { ...checkout, clean: false } }), /evidence differs/);
  assert.throws(() => check(value,
    { checkout: { ...checkout, fullCurrentSourceBytesRevalidated: false } }), /evidence differs/);
  let directory = installed;
  for (let depth = 0; depth < 129; depth += 1) {
    directory = join(directory, 'nested');
    fs.mkdirSync(directory);
  }
  assert.throws(() => check(), /directory budget/);
  fs.rmSync(join(installed, 'nested'), { recursive: true });
  fs.writeFileSync(join(source, 'untracked.js'), 'unexpected current source');
  assert.throws(() => check(value, { checkout: undefined }), /Clean source/);
  fs.unlinkSync(join(source, 'untracked.js'));
  fs.writeFileSync(join(source, 'source.js'), 'tampered current source');
  assert.throws(() => check(value, { checkout: undefined }), /Complete current/);
});

test('committed symlinks and submodules cannot count as complete source bytes', t => {
  const root = fixture(t), entry = structuredClone(inventory.entries[0]);
  const source = join(root, entry.localPath);
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(join(source, 'LICENSE'), 'MIT License\n');
  fs.symlinkSync('/outside/not-read', join(source, 'escape'));
  runGit(source, ['init', '-q']);
  runGit(source, ['add', '.']);
  runGit(source, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--no-gpg-sign', '-qm', 'fixture']);
  entry.gitCommit = runGit(source, ['rev-parse', 'HEAD']);
  const result = auditCheckout({ workspace: root, entry });
  assert.equal(result.fullCurrentSourceBytesRevalidated, false);
  assert.equal(result.matchedTrackedFiles, 1);
  assert.equal(result.unsupportedOrMismatchedTrackedFiles, 1);
  runGit(source, ['update-index', '--add', '--cacheinfo', '160000', entry.gitCommit, 'submodule']);
  runGit(source, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--no-gpg-sign', '-qm', 'gitlink']);
  assert.equal(auditCheckout({ workspace: root, entry }).unsupportedOrMismatchedTrackedFiles, 2);
});

test('resource receipt bytes must match their pinned digest before any claimed closure is considered', t => {
  const root = fixture(t), path = join(root, 'scripts/records');
  fs.mkdirSync(path, { recursive: true });
  fs.mkdirSync(join(root, '.artifacts'));
  fs.writeFileSync(join(root, '.artifacts/receipt.json'),
    JSON.stringify({ sourceClosureAccepted: true, nativeInstallationExecuted: true }));
  fs.writeFileSync(join(path, 'aibiz-real-marketplace-package-20261122.json'), JSON.stringify({
    officialCatalog: {}, localDeliveries: [{ receipt: {
      path: '.artifacts/receipt.json', sha256: 'a'.repeat(64),
    } }],
  }));
  assert.throws(() => auditResourceReceipts({ workspace: root }), /strictly equal/);
});

test('retained recovery requires the exact reviewed receipt and never trusts replaced acceptance booleans', t => {
  const root = fixture(t), path = join(root, '.artifacts/k01-marketplace-source-20261126-r2');
  fs.mkdirSync(path, { recursive: true });
  fs.writeFileSync(join(path, 'report.private.json'), JSON.stringify({ fullK01Acceptance: true }));
  assert.throws(() => auditRetainedRecovery({ workspace: root, inventory }), /receipt hash differs/);
});

test('missing checkouts, host and private receipts produce an explicit 23-row blocked audit', t => {
  const root = fixture(t);
  fs.mkdirSync(join(root, 'scripts/docs'), { recursive: true });
  fs.mkdirSync(join(root, '.artifacts'));
  const declared = structuredClone(inventory);
  declared.catalogEvidence = '.artifacts/catalog.json';
  fs.writeFileSync(join(root, 'scripts/docs/MARKETPLACE-SOURCE-INVENTORY-20261103.json'),
    JSON.stringify(declared));
  fs.writeFileSync(join(root, declared.catalogEvidence), JSON.stringify(batches(declared)));
  const result = auditK01CatalogSources({ workspace: root });
  assert.equal(result.summary.catalogs, 23);
  assert.equal(result.summary.blockedExpectedCheckouts, 23);
  assert.equal(result.summary.acceptedCatalogs, 0);
  assert.equal(result.resourceReceipts.status, 'blocked-input');
  assert.equal(result.hostFrontend.status, 'blocked-input');
  assert.equal(result.fullK01Acceptance, false);
  assert.ok(result.catalogs.every(row => row.nativeInstalledRevision === null));
  const output = JSON.stringify(result);
  assert.ok(!output.includes('rawError'));
  assert.equal(createHash('sha256').update(output).digest('hex').length, 64);
});
