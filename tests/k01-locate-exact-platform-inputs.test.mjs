import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { EXACT_PLATFORM_TARGETS, inspectExactInputArchive, inspectPomIdentity,
  locateExactPlatformInputs, parseMavenProperties, summarizeExactPlatformInputs } from '../k01-locate-exact-platform-inputs.mjs';
import { auditMavenSourceClosure } from '../k01-maven-source-closure.mjs';

const target = EXACT_PLATFORM_TARGETS[0], sha = value => createHash('sha256').update(value).digest('hex');
const pom = (coordinate = target, extra = '') => Buffer.from(`<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion><groupId>${coordinate.groupId}</groupId>
  <artifactId>${coordinate.artifactId}</artifactId><version>${coordinate.version}</version>${extra}</project>`);
const properties = (coordinate = target) => Buffer.from(`#fixture\nversion=${coordinate.version}\ngroupId=${coordinate.groupId}\nartifactId=${coordinate.artifactId}\n`);
const zipWriter = String.raw`
import base64, io, json, stat, sys, warnings, zipfile
warnings.filterwarnings("ignore", category=UserWarning)
output = io.BytesIO()
with zipfile.ZipFile(output, "w") as archive:
    for row in json.load(sys.stdin):
        info = zipfile.ZipInfo(row["name"])
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777 if row.get("symlink") else stat.S_IFREG | 0o644) << 16
        info.compress_type = row.get("method", zipfile.ZIP_DEFLATED)
        archive.writestr(info, base64.b64decode(row["base64"]))
sys.stdout.buffer.write(output.getvalue())
`;
function zip(entries) {
  const result = spawnSync('/usr/bin/python3', ['-I', '-c', zipWriter], {
    input: JSON.stringify(entries.map(row => ({ ...row, base64: Buffer.from(row.data ?? '').toString('base64') }))),
    maxBuffer: 8 * 1024 ** 2,
  });
  assert.equal(result.status, 0, result.stderr.toString());
  return result.stdout;
}
const metadata = (coordinate = target, extra = []) => [
  { name: 'META-INF/MANIFEST.MF', data: 'Manifest-Version: 1.0\r\n\r\n' },
  { name: `META-INF/maven/${coordinate.groupId}/${coordinate.artifactId}/pom.xml`, data: pom(coordinate) },
  { name: `META-INF/maven/${coordinate.groupId}/${coordinate.artifactId}/pom.properties`, data: properties(coordinate) },
  ...extra,
];
function fixture(t) {
  const workspace = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-k01-exact-input-'));
  fs.mkdirSync(join(workspace, '.artifacts'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const write = (path, bytes) => {
    fs.mkdirSync(dirname(join(workspace, path)), { recursive: true });
    fs.writeFileSync(join(workspace, path), bytes);
    return join(workspace, path);
  };
  const path = (coordinate = target, root = '.artifacts/repo') =>
    `${root}/${coordinate.groupId.replaceAll('.', '/')}/${coordinate.artifactId}/${coordinate.version}`;
  const audit = extra => locateExactPlatformInputs({ workspace, repositoryRoots: ['.artifacts/repo'],
    includeUserMavenCache: false, runtimeArchives: [], ...extra });
  return { workspace, write, path, audit };
}

test('properties and XML identity reject ambiguous inputs and require actual inherited parent bytes', () => {
  assert.deepEqual(parseMavenProperties(properties()), target);
  for (const data of [
    'groupId=a\ngroupId=b\nartifactId=x\nversion=1',
    'groupId=a\nartifactId=x\nversion=1\\\nmore',
    'groupId=a\nartifactId=x\nversion=1\nsecret=private',
    'groupId=a\nartifactId=x\nversion=${env.VALUE}',
  ]) assert.throws(() => parseMavenProperties(Buffer.from(data)));
  assert.throws(() => parseMavenProperties(Buffer.alloc(65537, 0x20)), /properties-byte-budget/);
  const parentCoordinate = { groupId: target.groupId, artifactId: 'parent', version: target.version };
  const child = Buffer.from(`<project><modelVersion>4.0.0</modelVersion><parent>
    <groupId>${parentCoordinate.groupId}</groupId><artifactId>parent</artifactId>
    <version>${target.version}</version></parent><artifactId>${target.artifactId}</artifactId></project>`);
  assert.throws(() => inspectPomIdentity(child), /unresolved/);
  assert.deepEqual(inspectPomIdentity(child, { parentData: pom(parentCoordinate) }).coordinate, target);
  assert.throws(() => inspectPomIdentity(child, { parentData: pom({ ...parentCoordinate, version: '9' }) }), /mismatch/);
  const expanded = pom({ ...target, version: '${platform.version}' },
    `<properties><platform.version>${target.version}</platform.version></properties>`);
  assert.deepEqual(inspectPomIdentity(expanded).coordinate, target);
  assert.throws(() => inspectPomIdentity(pom({ ...target, version: '${env.PRIVATE}' })), /property/);
  assert.throws(() => inspectPomIdentity(pom({ ...target, version: '8.1-SNAPSHOT' })), /coordinate/);
  assert.throws(() => inspectPomIdentity(Buffer.from('<!DOCTYPE project><project/>')));
});

test('bounded probes record absence and never search nearby versions, other groups or other projects', t => {
  const f = fixture(t);
  f.write(`${f.path({ ...target, version: '8.1.0.584.1' })}/ignored.pom`, 'not even valid XML');
  f.write('.artifacts/repo/cn/ibizlab/plugin/ibiz-plugin-cloud/8.1.0.336/ignored.pom', 'not read');
  const report = f.audit(), summary = summarizeExactPlatformInputs(report);
  assert.equal(report.probes.length, 6);
  assert.ok(report.probes.every(row => row.status === 'missing'));
  assert.equal(report.inputs.length, 0);
  assert.equal(report.uniqueExactGavs, 0);
  assert.equal(report.blockers.filter(row => row.code === 'missing-or-unproven-exact-original-pom-input').length, 6);
  assert.ok(report.targets.every(row => row.status === 'no-exact-original-proven'));
  assert.ok(!JSON.stringify(summary).includes(f.workspace));
  assert.throws(() => f.audit({ repositoryRoots: ['../other-project'] }), /explicit-aibiz/);
  assert.throws(() => f.audit({ repositoryRoots: ['source-cache'] }), /explicit-aibiz/);
  assert.equal(fs.existsSync(join(f.workspace, '.artifacts/k01-exact-platform-inputs-unrequested')), false);
});

test('unique exact original POM bytes get a pinned private input map, with no source/license promotion', t => {
  const f = fixture(t), data = pom();
  f.write(`${f.path()}/${target.artifactId}-${target.version}.pom`, data);
  const report = f.audit({ outputPath: '.artifacts/k01-exact-platform-inputs-fixture' });
  assert.equal(report.uniqueExactGavs, 1);
  const mapPath = join(f.workspace, report.output.inputMapPath), mapBytes = fs.readFileSync(mapPath);
  assert.equal(sha(mapBytes), report.output.inputMapSha256);
  const map = JSON.parse(mapBytes);
  assert.equal(map.artifactInputs.length, 1);
  assert.deepEqual(fs.readFileSync(join(f.workspace, map.artifactInputs[0].pomPath)), data);
  assert.equal(map.artifactInputs[0].sha256, sha(data));
  assert.equal(fs.statSync(mapPath).mode & 0o777, 0o600);
  assert.equal(fs.statSync(dirname(mapPath)).mode & 0o777, 0o700);
  assert.equal(report.targets[0].sourceRevisionBound, false);
  assert.equal(report.targets[0].licenseCompletenessAccepted, false);
  assert.equal(report.sourceAndLicenseClosure, false);
  assert.deepEqual(report.topLevelItemsClosed, []);
  assert.throws(() => f.audit({ outputPath: '.artifacts/k01-exact-platform-inputs-fixture' }));
  assert.throws(() => f.audit({ outputPath: '.artifacts/shared-cache' }), /private-output/);
});

test('distinct originals conflict; byte-identical duplicate observations deduplicate; wrong coordinates stay unproven', t => {
  const f = fixture(t);
  f.write(`${f.path()}/${target.artifactId}-${target.version}.pom`, pom());
  f.write(`${f.path(target, '.artifacts/second')}/${target.artifactId}-${target.version}.pom`, pom());
  let report = f.audit({ repositoryRoots: ['.artifacts/repo', '.artifacts/second'] });
  assert.equal(report.uniqueExactGavs, 1);
  f.write(`${f.path(target, '.artifacts/second')}/${target.artifactId}-${target.version}.pom`,
    pom(target, '<description>different original</description>'));
  report = f.audit({ repositoryRoots: ['.artifacts/repo', '.artifacts/second'] });
  assert.equal(report.uniqueExactGavs, 0);
  assert.equal(report.targets[0].status, 'ambiguous-conflicting-original-poms');
  f.write(`${f.path()}/${target.artifactId}-${target.version}.pom`, pom({ ...target, groupId: 'cn.ibizlab.plugin' }));
  report = f.audit();
  assert.equal(report.uniqueExactGavs, 0);
  assert.ok(report.blockers.some(row => row.code === 'original-coordinate-does-not-match-target'));
});

test('all six exact fixture originals feed a separately executed frozen resolver through digest-pinned map entries', t => {
  const f = fixture(t);
  for (const coordinate of EXACT_PLATFORM_TARGETS) {
    f.write(`${f.path(coordinate)}/${coordinate.artifactId}-${coordinate.version}.pom`, pom(coordinate));
  }
  const report = f.audit({ outputPath: '.artifacts/k01-exact-platform-inputs-six-fixture' });
  assert.equal(report.uniqueExactGavs, 6);
  f.write('source/pom.xml', pom({ groupId: 'fixture', artifactId: 'catalog', version: '1.0.0' },
    `<dependencies>${EXACT_PLATFORM_TARGETS.map(coordinate => `<dependency>
    <groupId>${coordinate.groupId}</groupId><artifactId>${coordinate.artifactId}</artifactId>
    <version>${coordinate.version}</version></dependency>`).join('')}</dependencies>`));
  const result = auditMavenSourceClosure({ workspace: f.workspace, entryPom: 'source/pom.xml',
    sourceRoots: ['source'], repositoryRoots: [report.output.path],
    artifactInputs: report.output.artifactInputs });
  assert.equal(result.declaredGraphResolved, true, JSON.stringify(result.blockers));
  assert.equal(result.edges.length, 6);
  assert.ok(!result.blockers.some(row => row.code === 'missing-dependency-pom'));
  assert.equal(result.sourceAndLicenseClosure, false);
  const mapped = report.output.artifactInputs[0];
  fs.writeFileSync(join(f.workspace, mapped.pomPath), pom(target, '<description>tampered</description>'));
  const changed = auditMavenSourceClosure({ workspace: f.workspace, entryPom: 'source/pom.xml',
    sourceRoots: ['source'], repositoryRoots: [report.output.path],
    artifactInputs: report.output.artifactInputs });
  assert.ok(changed.blockers.some(row => row.code === 'artifact-input-digest-mismatch'));
});

test('exact embedded POM/properties pair binds archive/entry hashes; source/license/revision clues stay unaccepted', t => {
  const f = fixture(t), source = 'package fixture; // 中文😀\n';
  const jar = zip(metadata(target, [
    { name: 'META-INF/LICENSE', data: 'Fixture license' },
    { name: 'META-INF/NOTICE', data: 'Fixture notice' },
    { name: 'src/Fixture.java', data: source },
    { name: 'git.properties', data: `git.commit.id=${'a'.repeat(40)}\n` },
  ]));
  const path = f.write(`${f.path()}/${target.artifactId}-${target.version}-sources.jar`, jar);
  const observed = inspectExactInputArchive(path, { expectedSha256: sha(jar), nested: true });
  assert.equal(observed.sha256, sha(jar));
  assert.ok(observed.selected.some(row => row.scope === 'source-file' && row.sha256 === sha(source)));
  assert.ok(observed.selected.some(row => row.scope === 'declared-revision-metadata' && row.declaredCommit === 'a'.repeat(40)));
  const report = f.audit(), summary = summarizeExactPlatformInputs(report);
  assert.equal(report.uniqueExactGavs, 1);
  assert.equal(report.candidates[0].pomSha256, sha(pom()));
  assert.equal(summary.archives[0].metadata[0].target, true);
  assert.ok(!summary.archives[0].authenticityAccepted && !summary.archives[0].licenseCompletenessAccepted);
  const serialized = JSON.stringify(summary);
  assert.ok(!serialized.includes('Fixture license') && !serialized.includes('package fixture') && !serialized.includes('base64'));
  assert.throws(() => inspectExactInputArchive(path, { expectedSha256: 'b'.repeat(64) }), /digest/);
});

test('embedded path/properties/POM disagreement and missing inherited parents cannot satisfy a target', t => {
  const f = fixture(t), base = `META-INF/maven/${target.groupId}/${target.artifactId}`;
  for (const replacement of [
    { name: `${base}/pom.properties`, data: properties({ ...target, version: '9' }) },
    { name: `${base}/pom.xml`, data: pom({ ...target, version: '9' }) },
    { name: `${base}/pom.xml`, data: Buffer.from(`<project><modelVersion>4.0.0</modelVersion>
      <parent><groupId>${target.groupId}</groupId><artifactId>missing-parent</artifactId><version>${target.version}</version></parent>
      <artifactId>${target.artifactId}</artifactId></project>`) },
  ]) {
    const entries = metadata().map(row => row.name === replacement.name ? replacement : row);
    f.write(`${f.path()}/${target.artifactId}-${target.version}.jar`, zip(entries));
    assert.equal(f.audit().uniqueExactGavs, 0);
  }
});

test('owned runtime archives require digest-pinned aibiz receipt/context and never substitute modern metadata', t => {
  const f = fixture(t), modern = { ...target, groupId: 'cn.ibizlab.plugin', version: '8.1.0.584.1' };
  const inner = zip(metadata(modern)), outer = zip([
    { name: 'META-INF/MANIFEST.MF', data: 'Manifest-Version: 1.0\r\n\r\n' },
    { name: `BOOT-INF/lib/${modern.artifactId}-${modern.version}.jar`, data: inner },
  ]);
  const path = '.artifacts/owned-runtime/context/provider.jar', receiptPath = '.artifacts/owned-runtime/report.json';
  f.write(path, outer);
  const archive = { path, receiptPath, component: 'provider', bytes: outer.length, sha256: sha(outer) };
  const receipt = { contract: 'isolated-backend-source-images-v1', workspace: f.workspace, components: [{
    name: 'provider', context: join(f.workspace, dirname(path)),
    inventory: { entries: [{ path: 'provider.jar', bytes: outer.length, sha256: sha(outer) }] },
  }] };
  f.write(receiptPath, JSON.stringify(receipt));
  let report = f.audit({ runtimeArchives: [archive] });
  assert.equal(report.uniqueExactGavs, 0);
  assert.equal(report.archives.length, 1);
  assert.equal(report.archives[0].nested.length, 1);
  assert.equal(report.archives[0].nested[0].metadata[0].target, false);
  assert.equal(report.archives[0].nested[0].metadata[0].verdict, 'different-coordinate-never-substituted');
  assert.equal(f.audit({ runtimeArchives: [archive] }).searchedInputsFingerprint, report.searchedInputsFingerprint);
  receipt.components[0].inventory.entries[0].sha256 = '0'.repeat(64);
  f.write(receiptPath, JSON.stringify(receipt));
  report = f.audit({ runtimeArchives: [archive] });
  assert.equal(report.archives.length, 0);
  assert.ok(report.blockers.some(row => row.code === 'runtime-receipt-input-mismatch'));
});

test('ZIP traversal, duplicate entries, symlinks, encryption/compression and CRC corruption fail closed', t => {
  const f = fixture(t);
  for (const entries of [
    [{ name: '../escape', data: 'x' }], [{ name: '/absolute', data: 'x' }],
    [{ name: 'a\\b', data: 'x' }], [{ name: 'a/./b', data: 'x' }],
    [{ name: 'same', data: 'a' }, { name: 'same', data: 'b' }],
    [{ name: 'link', data: '/private', symlink: true }],
    [{ name: 'compressed', data: 'unsupported', method: 12 }],
  ]) {
    const path = f.write('.artifacts/unsafe.jar', zip(entries));
    assert.throws(() => inspectExactInputArchive(path), /invalid-or-unsupported/);
  }
  const bytes = zip([{ name: 'META-INF/MANIFEST.MF', data: 'Manifest-Version: 1.0\r\n\r\n', method: 0 }]);
  const corrupted = Buffer.from(bytes), offset = corrupted.indexOf(Buffer.from('Manifest-Version'));
  corrupted[offset] ^= 1;
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/crc.jar', corrupted)), /invalid-or-unsupported/);
  const encrypted = Buffer.from(bytes);
  encrypted.writeUInt16LE(encrypted.readUInt16LE(6) | 1, 6);
  const central = encrypted.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  encrypted.writeUInt16LE(encrypted.readUInt16LE(central + 8) | 1, central + 8);
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/encrypted.jar', encrypted)), /invalid-or-unsupported/);
  const oversized = Buffer.from(bytes);
  oversized.writeUInt32LE(513 * 1024 ** 2, central + 24);
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/oversized.jar', oversized)), /invalid-or-unsupported/);
  const nul = Buffer.from(bytes), name = Buffer.from('META-INF/MANIFEST.MF');
  const first = nul.indexOf(name), second = nul.indexOf(name, first + name.length);
  nul[first + name.length - 1] = nul[second + name.length - 1] = 0;
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/nul-name.jar', nul)), /invalid-or-unsupported/);
});

test('filesystem symlink roots and nonregular coordinate inputs block rather than follow escapes', t => {
  const f = fixture(t);
  f.write('.artifacts/outside/secret.pom', pom());
  fs.symlinkSync('../outside', join(f.workspace, '.artifacts/repo'));
  let report = f.audit();
  assert.equal(report.uniqueExactGavs, 0);
  assert.ok(report.blockers.some(row => row.code === 'symlink-input-component'));
  assert.equal(report.inputs.length, 0);
  fs.unlinkSync(join(f.workspace, '.artifacts/repo'));
  fs.mkdirSync(join(f.workspace, f.path()), { recursive: true });
  fs.symlinkSync(join(f.workspace, '.artifacts/outside/secret.pom'),
    join(f.workspace, f.path(), `${target.artifactId}-${target.version}.pom`));
  report = f.audit();
  assert.equal(report.uniqueExactGavs, 0);
  assert.ok(report.blockers.some(row => row.code === 'nonregular-coordinate-entry'));
});

test('archive entry count and selected metadata byte budgets reject excessive declared inputs', t => {
  const f = fixture(t);
  const metadataTooLarge = zip([{ name: 'META-INF/maven/fixture/leaf/pom.xml',
    data: Buffer.alloc(512 * 1024 + 1, 0x20) }]);
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/large-pom.jar', metadataTooLarge)),
    /invalid-or-unsupported/);
  const entries = Array.from({ length: 50001 }, (_, index) => ({ name: `entry${index}`, data: '' }));
  assert.throws(() => inspectExactInputArchive(f.write('.artifacts/too-many.jar', zip(entries))),
    /invalid-or-unsupported/);
});
