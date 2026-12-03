import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectPackageLockClosure, inspectRecursiveSourceClosure, parseUnambiguousJson,
  summarizeRecursiveSourceClosure } from '../k01-recursive-source-closure.mjs';

const bytes = value => Buffer.from(JSON.stringify(value));
const integrity = `sha512-${Buffer.alloc(64, 7).toString('base64')}`;
const packageRecord = (name, extra = {}) => ({ version: '1.0.0',
  resolved: `https://registry.example.invalid/${name}/-/${name}-1.0.0.tgz`,
  integrity, license: 'MIT', ...extra });
function fixture() {
  const manifest = { name: 'fixture', version: '1.0.0',
    dependencies: { direct: '1.0.0' }, devDependencies: { build: '1.0.0' } };
  const lock = { name: manifest.name, version: manifest.version, lockfileVersion: 3, packages: {
    '': structuredClone(manifest),
    'node_modules/direct': packageRecord('direct', {
      optionalDependencies: { optional: '1.0.0' }, peerDependencies: { peer: '1.0.0' },
    }),
    'node_modules/build': packageRecord('build'),
    'node_modules/optional': packageRecord('optional', { dependencies: { leaf: '1.0.0' } }),
    'node_modules/peer': packageRecord('peer', { license: 'Apache-2.0' }),
    'node_modules/leaf': packageRecord('leaf', { license: null }),
  } };
  return { manifest, lock };
}
const inspect = ({ manifest, lock }) => inspectPackageLockClosure(bytes(manifest), bytes(lock));

test('recursive lock graph retains every license/provenance verdict and every dependency scope', () => {
  const input = fixture(), graph = inspect(input);
  assert.equal(graph.graphResolved, true);
  assert.equal(graph.visitedPackages, 6);
  assert.equal(graph.edges.length, 5);
  assert.deepEqual([...new Set(graph.edges.flatMap(edge => edge.scopes))].sort(),
    ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']);
  const peer = graph.nodes.find(node => node.name === 'peer');
  assert.equal(peer.license.declared, 'Apache-2.0');
  assert.equal(peer.provenance.sha512IntegrityDeclared, true);
  assert.equal(peer.provenance.httpsLocatorObserved, true);
  assert.equal(peer.provenance.archiveBytesRevalidated, false);
  const leaf = graph.nodes.find(node => node.name === 'leaf');
  assert.equal(leaf.license.declared, null);
  assert.equal(leaf.license.verdict, 'missing-or-unsupported-license-declaration');
  assert.equal(graph.transitiveSourceAndLicenseClosure, false);
  assert.ok(graph.nodes.every(node => !node.license.legalReviewAccepted
    && !node.provenance.authenticityAccepted && !node.provenance.fullSourceTreeBound));
  assert.equal(graph.repositoryScriptsExecuted, false);
  input.manifest.scripts = { install: 'touch forbidden', build: 'curl forbidden' };
  input.lock.packages[''].scripts = input.manifest.scripts;
  assert.equal(inspect(input).graphResolved, true);
});

test('nearest nested package resolves exactly and a diamond shares one node', () => {
  const input = fixture();
  input.lock.packages['node_modules/direct'].dependencies = { leaf: '2.0.0' };
  input.lock.packages['node_modules/direct/node_modules/leaf'] = packageRecord('leaf', { version: '2.0.0' });
  input.lock.packages['node_modules/peer'].dependencies = { leaf: '1.0.0' };
  const graph = inspect(input);
  assert.equal(graph.graphResolved, true);
  assert.equal(graph.visitedPackages, 7);
  assert.equal(graph.edges.find(edge => edge.from === 'node_modules/direct'
    && edge.name === 'leaf').to, 'node_modules/direct/node_modules/leaf');
  assert.equal(graph.nodes.filter(node => node.path === 'node_modules/leaf').length, 1);
});

test('peer resolution requires a sibling/ancestor and conflicting dependency/peer targets stay ambiguous', () => {
  const input = fixture();
  delete input.lock.packages['node_modules/peer'];
  input.lock.packages['node_modules/direct/node_modules/peer'] = packageRecord('peer');
  let graph = inspect(input);
  assert.equal(graph.graphResolved, false);
  assert.ok(graph.blockers.some(row => row.code === 'unresolved-dependency' && row.name === 'peer'));
  input.lock.packages['node_modules/peer'] = packageRecord('peer');
  input.lock.packages['node_modules/direct'].dependencies = { peer: '1.0.0' };
  graph = inspect(input);
  assert.equal(graph.graphResolved, false);
  assert.ok(graph.blockers.some(row => row.code === 'ambiguous-dependency-resolution'));
  assert.equal(graph.nodes.filter(row => row.name === 'peer').length, 2);
});

test('cycles, unresolved optional/peer/build edges, orphan nodes and version conflicts fail closed', () => {
  for (const scope of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    const input = fixture();
    input.lock.packages['node_modules/leaf'][scope] = { absent: '1.0.0' };
    const graph = inspect(input);
    assert.equal(graph.graphResolved, false);
    assert.ok(graph.blockers.some(row => row.code === 'unresolved-dependency'));
  }
  const cycle = fixture();
  cycle.lock.packages['node_modules/leaf'].dependencies = { direct: '1.0.0' };
  assert.ok(inspect(cycle).blockers.some(row => row.code === 'dependency-cycle'));
  const orphan = fixture();
  orphan.lock.packages['node_modules/orphan'] = packageRecord('orphan');
  assert.ok(inspect(orphan).blockers.some(row => row.code === 'unreachable-lock-package'));
  const version = fixture();
  version.lock.packages['node_modules/direct'].version = '2.0.0';
  assert.ok(inspect(version).blockers.some(row => row.code === 'locked-version-mismatch'));
});

test('ambiguous scope references and unsupported aliases/ranges remain blockers while retaining transitive nodes', () => {
  for (const reference of ['^1.0.0', '*', 'npm:other@1.0.0', 'file:../elsewhere',
    'workspace:*', 'git+https://example.invalid/pkg.git#main', '${version}']) {
    const input = fixture();
    input.manifest.dependencies.direct = reference;
    input.lock.packages[''].dependencies.direct = reference;
    const graph = inspect(input);
    assert.equal(graph.visitedPackages, 6);
    assert.equal(graph.graphResolved, false);
    assert.ok(graph.blockers.some(row => row.code === 'unsupported-dependency-reference'));
  }
  const input = fixture();
  input.lock.packages['node_modules/direct'].dependencies = { leaf: '2.0.0' };
  input.lock.packages['node_modules/direct'].optionalDependencies.leaf = '1.0.0';
  assert.ok(inspect(input).blockers.some(row => row.code === 'ambiguous-dependency-reference'));
});

test('unsupported schemas, links, workspace semantics and manifest/lock drift are rejected', () => {
  const mutations = [
    input => { input.lock.lockfileVersion = 2; },
    input => { input.lock.dependencies = {}; },
    input => { input.lock.packages['node_modules/direct'].link = true; },
    input => { input.lock.packages['node_modules/direct'].inBundle = true; },
    input => { input.lock.packages['node_modules/direct'].name = 'forged'; },
    ...['latest', '1.0.0-01', '1.0.0-..', '1.0.0+..', '01.0.0'].map(version =>
      input => { input.lock.packages['node_modules/direct'].version = version; }),
    input => { input.lock.packages['../escape'] = packageRecord('escape'); },
    input => { input.lock.packages['node_modules/../escape'] = packageRecord('escape'); },
    input => { input.lock.packages['node_modules/a\\b'] = packageRecord('escape'); },
    input => { input.lock.packages['node_modules/direct'].dependencies = []; },
    input => { input.manifest.workspaces = []; },
    input => { input.manifest.overrides = {}; },
    input => { input.manifest.dependencies.direct = '2.0.0'; },
    input => { input.lock.name = 'forged'; },
    input => { delete input.lock.packages['']; },
  ];
  for (const mutate of mutations) {
    const input = fixture();
    mutate(input);
    assert.throws(() => inspect(input));
  }
});

test('JSON decoding rejects duplicate escaped keys, invalid UTF-8 and excessive nesting', () => {
  assert.throws(() => parseUnambiguousJson(Buffer.from('{"a":1,"\\u0061":2}')), /duplicate/);
  assert.throws(() => parseUnambiguousJson(Buffer.from('{"a":{"x":1,"x":2}}')), /duplicate/);
  assert.throws(() => parseUnambiguousJson(Buffer.from([0x22, 0xff, 0x22])));
  assert.throws(() => parseUnambiguousJson(Buffer.from(`${'['.repeat(130)}0${']'.repeat(130)}`)), /nesting/);
  const value = { unicode: '中文😀e\u0301"\\\n', nested: [{ text: 'colon:,{}[]' }] };
  assert.deepEqual(parseUnambiguousJson(bytes(value)), value);
});

test('missing licenses, insecure locators and declared integrity never become source or legal approval', () => {
  const input = fixture();
  const record = input.lock.packages['node_modules/peer'];
  record.resolved = 'https://secret:password@example.invalid/path?token=private';
  record.integrity = 'sha512-forged';
  record.license = { type: 'Invented License' };
  record.authenticityAccepted = record.legalReviewAccepted = record.fullSourceTreeBound = true;
  const node = inspect(input).nodes.find(row => row.name === 'peer');
  assert.deepEqual(node.license.declared, { type: 'Invented License' });
  assert.equal(node.license.legalReviewAccepted, false);
  assert.equal(node.provenance.httpsLocatorObserved, false);
  assert.equal(node.provenance.sha512IntegrityDeclared, false);
  assert.equal(node.provenance.fullSourceTreeBound, false);
  assert.ok(!JSON.stringify(node).includes('password'));
  record.integrity = { privateCredential: 'secret-token' };
  const closure = inspectRecursiveSourceClosure([
    { path: 'package.json', data: bytes(input.manifest) },
    { path: 'package-lock.json', data: bytes(input.lock) },
  ]);
  const summary = summarizeRecursiveSourceClosure(closure);
  assert.ok(!JSON.stringify(summary).includes('secret-token'));
  assert.ok(summary.packageVerdicts.every(row => !Object.hasOwn(row.provenance, 'integrity')));
});

test('recursive selection rejects missing, competing, orphan and unsupported lock inputs with sanitized summaries', () => {
  const input = fixture(), files = [
    { path: 'app/package.json', data: bytes(input.manifest) },
    { path: 'app/package-lock.json', data: bytes(input.lock) },
  ];
  const closure = inspectRecursiveSourceClosure(files);
  assert.equal(closure.graphResolved, true);
  const summary = summarizeRecursiveSourceClosure(closure);
  assert.equal(summary.visitedPackages, 6);
  assert.equal(summary.recursiveSourceAndLicenseClosure, false);
  assert.equal(summary.sourceRevisionsBound, 0);
  assert.equal(summary.packageVerdicts.length, 6);
  assert.ok(summary.packageVerdicts.every(row => !row.legalReviewAccepted
    && !row.provenance.fullSourceTreeBound && /^[a-f0-9]{64}$/.test(row.nodeSha256)));
  assert.ok(!JSON.stringify(summary).includes('registry.example.invalid'));
  assert.equal(inspectRecursiveSourceClosure(files.slice(0, 1)).blockers[0].code, 'missing-exact-lockfile');
  assert.equal(inspectRecursiveSourceClosure(files.slice(1)).blockers[0].code, 'orphan-lockfile');
  for (const path of ['app/pnpm-lock.yaml', 'app/yarn.lock', 'app/npm-shrinkwrap.json']) {
    const result = inspectRecursiveSourceClosure([...files, { path, data: Buffer.from('ignored') }]);
    assert.equal(result.graphResolved, false);
    assert.ok(result.blockers.some(row => row.code === 'ambiguous-lockfile-selection'));
  }
  assert.equal(inspectRecursiveSourceClosure([{ path: 'pom.xml', data: Buffer.from('<project/>') }])
    .blockers[0].code, 'unsupported-dependency-schema');
  const malformed = files.map(file => ({ ...file }));
  malformed[1].data = Buffer.from('{"lockfileVersion":3,"lockfileVersion":2}');
  assert.equal(inspectRecursiveSourceClosure(malformed).blockers[0].code, 'invalid-or-unsupported-lock-input');
  assert.throws(() => inspectRecursiveSourceClosure([...files, files[0]]), /Duplicate/);
});
