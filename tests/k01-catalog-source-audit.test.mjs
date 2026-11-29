import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { auditCheckout, auditK01CatalogSources, auditResourceReceipts, auditRetainedRecovery, deriveClosureGates,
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
  assert.equal(result.fullCurrentSourceBytesRevalidated, false);
  assert.deepEqual(fs.readFileSync(join(source, '.git/index')), before);
  assert.equal(fs.existsSync(join(root, 'forbidden')), false);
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
