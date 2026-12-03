import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { auditMavenSourceClosure, parseMavenPom, summarizeMavenSourceClosure } from '../k01-maven-source-closure.mjs';

const xml = body => `<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>${body}</project>`;
const identity = (artifact, version = '1.0.0', group = 'fixture') =>
  `<groupId>${group}</groupId><artifactId>${artifact}</artifactId><version>${version}</version>`;
const dep = (artifact, version = '1.0.0', extra = '', group = 'fixture') =>
  `<dependency><groupId>${group}</groupId><artifactId>${artifact}</artifactId>${version === null ? '' : `<version>${version}</version>`}${extra}</dependency>`;
const deps = value => `<dependencies>${value}</dependencies>`;
const license = '<licenses><license><name>Fixture License</name><url>https://example.invalid/license</url></license></licenses>';
const codes = report => report.blockers.map(row => row.code);
function fixture(t) {
  const workspace = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-k01-maven-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const write = (path, data) => {
    fs.mkdirSync(dirname(join(workspace, path)), { recursive: true });
    fs.writeFileSync(join(workspace, path), data);
    return path;
  };
  const artifact = (name, version = '1.0.0', body = '', root = 'repo', group = 'fixture') => {
    const path = `${root}/${group.replaceAll('.', '/')}/${name}/${version}/${name}-${version}.pom`;
    write(path, xml(`${identity(name, version, group)}${license}${body}`));
    return path;
  };
  const audit = extra => auditMavenSourceClosure({ workspace, entryPom: 'source/pom.xml',
    sourceRoots: ['source'], repositoryRoots: ['repo'], ...extra });
  fs.mkdirSync(join(workspace, 'source'));
  fs.mkdirSync(join(workspace, 'repo'));
  return { workspace, write, artifact, audit };
}

test('structured parser rejects entities, namespace tricks, duplicate semantics and unstructured scalars', () => {
  const parse = value => parseMavenPom(Buffer.from(value));
  assert.throws(() => parse('<!DOCTYPE project [<!ENTITY secret SYSTEM "file:///private">]><project/>'));
  assert.throws(() => parse(xml(`${identity('root')}<properties><v>1</v><v>2</v></properties>`)));
  assert.throws(() => parse(xml(`${identity('root')}<version>2</version>`)));
  assert.throws(() => parse(xml(`${identity('root')}<dependencies/><dependencies/>`)));
  assert.throws(() => parse(xml(`${identity('root')}<dependencies xmlns="https://forged.invalid"/>`)));
  assert.throws(() => parse(xml(`${identity('root')}<dependencies><unknown/></dependencies>`)));
  assert.throws(() => parse(xml(`${identity('root')}<properties><v><nested/></v></properties>`)));
  assert.throws(() => parse(xml(`${identity('root')}<build><plugins combine.self="override"/></build>`)));
  assert.throws(() => parse(xml(`${identity('root')}<dependencies hidden="true"/>`)));
  assert.throws(() => parseMavenPom(Buffer.from([0xff])));
  assert.throws(() => parseMavenPom(Buffer.alloc(512 * 1024 + 1, 0x20)), /pom-byte-budget/);
  assert.throws(() => parse(xml(`${identity('root')}<properties><project.groupId>forged</project.groupId></properties>`)));
  assert.throws(() => parse(xml(`${identity('root')}<properties><v>${'<v>'.repeat(65)}x${'</v>'.repeat(65)}</v></properties>`)), /xml-structure-budget/);
  const parsed = parse(xml(`${identity('root')}<profiles/>${deps(dep('leaf', '${v}'))}`));
  assert.equal(parsed.dependencies[0].version, '${v}');
  assert.equal(parsed.profiles.length, 0);
});

test('local parent inheritance expands child properties, project aliases and managed versions exactly', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('parent', '1.0.0.0')}<packaging>pom</packaging>
    <properties><dep.version>1.0.0</dep.version><unused>literal</unused></properties>
    <dependencyManagement>${deps(dep('leaf', '${dep.version}'))}</dependencyManagement>
    ${deps(dep('leaf', null))}`));
  f.write('source/core/pom.xml', xml(`<parent>${identity('parent', '1.0.0.0')}</parent>
    <artifactId>core</artifactId><properties><dep.version>2.0.0</dep.version></properties>
    ${deps(dep('other', '${project.version}'))}<profiles/>`));
  f.artifact('leaf', '2.0.0');
  f.artifact('other', '1.0.0.0');
  const report = f.audit({ entryPom: 'source/core/pom.xml' });
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  const core = report.effectiveModels.find(row => row.coordinate === 'fixture:core:1.0.0.0');
  assert.equal(core.dependencies.find(row => row.artifactId === 'leaf').version, '2.0.0');
  assert.equal(core.dependencies.find(row => row.artifactId === 'other').version, '1.0.0.0');
  assert.ok(report.relations.some(row => row.kind === 'relative-parent'));
  assert.equal(report.inputs.length, 4);
  assert.ok(report.inputs.every(row => /^[a-f0-9]{64}$/.test(row.sha256) && row.bytes > 0));
  assert.equal(report.sourceAndLicenseClosure, false);
  assert.ok(codes(report).includes('missing-exact-source-revision-and-tree'));
});

test('exact local BOM imports resolve management and local direct declarations override the import', t => {
  const f = fixture(t);
  f.artifact('bom', '1.0.0', `<packaging>pom</packaging><properties><managed>2.0.0</managed></properties>
    <dependencyManagement>${deps(dep('leaf', '${managed}') + dep('second', '1.0.0'))}</dependencyManagement>`);
  f.artifact('leaf', '3.0.0');
  f.artifact('second');
  f.write('source/pom.xml', xml(`${identity('root')}<properties><bom.version>1.0.0</bom.version></properties>
    <dependencyManagement>${deps(dep('bom', '${bom.version}', '<type>pom</type><scope>import</scope>')
      + dep('leaf', '3.0.0'))}</dependencyManagement>${deps(dep('leaf', null) + dep('second', null))}`));
  const report = f.audit();
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  assert.ok(report.relations.some(row => row.kind === 'bom' && row.coordinate === 'fixture:bom:1.0.0'));
  assert.equal(report.effectiveModels.find(row => row.coordinate === 'fixture:root:1.0.0')
    .dependencies.find(row => row.artifactId === 'leaf').version, '3.0.0');
  assert.ok(report.nodes.some(row => row.coordinate === 'fixture:bom:1.0.0'));
});

test('runtime/provided/test propagation, optional edges and path exclusions are explicit and do not over-prune diamonds', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('root')}${deps(
    dep('a', '1.0.0', '<exclusions><exclusion><groupId>fixture</groupId><artifactId>leaf</artifactId></exclusion></exclusions>')
    + dep('b', '1.0.0', '<scope>runtime</scope>') + dep('direct-optional', '1.0.0', '<optional>true</optional>')
    + dep('provided', '1.0.0', '<scope>provided</scope>') + dep('test', '1.0.0', '<scope>test</scope>'))}`));
  f.artifact('a', '1.0.0', deps(dep('leaf') + dep('optional-missing', '1.0.0', '<optional>true</optional>')
    + dep('test-missing', '1.0.0', '<scope>test</scope>') + dep('provided-missing', '1.0.0', '<scope>provided</scope>')));
  f.artifact('b', '1.0.0', deps(dep('leaf')));
  f.artifact('provided', '1.0.0', deps(dep('leaf')));
  f.artifact('test', '1.0.0', deps(dep('leaf', '1.0.0', '<scope>runtime</scope>')));
  f.artifact('direct-optional');
  f.artifact('leaf');
  const report = f.audit();
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  const leafEdges = report.edges.filter(row => row.to === 'fixture:leaf:1.0.0');
  assert.ok(leafEdges.some(row => row.omitted === 'excluded-on-this-path'));
  assert.deepEqual(leafEdges.filter(row => !row.omitted).map(row => row.effectiveScope).sort(),
    ['provided', 'runtime', 'test']);
  assert.ok(report.edges.some(row => row.omitted === 'optional-transitive'));
  assert.ok(report.edges.some(row => row.omitted === 'nontransitive-scope'));
  assert.ok(report.nodes.some(row => row.coordinate === 'fixture:direct-optional:1.0.0'));
  assert.equal(report.nodes.filter(row => row.coordinate === 'fixture:leaf:1.0.0').length, 1);
});

test('root dependencyManagement controls transitive versions without silently mediating conflicting versions', t => {
  const f = fixture(t);
  f.artifact('a', '1.0.0', deps(dep('leaf')));
  f.artifact('b', '1.0.0', deps(dep('leaf', '2.0.0')));
  f.artifact('leaf');
  f.artifact('leaf', '2.0.0');
  f.artifact('leaf', '3.0.0');
  const body = `${identity('root')}${deps(dep('a') + dep('b'))}`;
  f.write('source/pom.xml', xml(body));
  assert.ok(codes(f.audit()).includes('ambiguous-version-mediation'));
  f.write('source/pom.xml', xml(`${body}<dependencyManagement>${deps(dep('leaf', '3.0.0'))}</dependencyManagement>`));
  const report = f.audit();
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  assert.ok(report.edges.filter(row => row.to.startsWith('fixture:leaf:')).every(row => row.to.endsWith(':3.0.0')));
});

test('declared build plugins use pluginManagement and a separate dependency realm, never project management or execution', t => {
  const f = fixture(t);
  f.artifact('leaf');
  f.artifact('leaf', '2.0.0');
  f.artifact('plugin', '1.0.0', `<packaging>maven-plugin</packaging>${deps(dep('leaf'))}`);
  f.artifact('extra');
  f.write('source/pom.xml', xml(`${identity('root')}
    <dependencyManagement>${deps(dep('leaf', '2.0.0'))}</dependencyManagement>${deps(dep('leaf', null))}
    <build><pluginManagement><plugins><plugin>${identity('plugin')}</plugin></plugins></pluginManagement>
    <plugins><plugin><groupId>fixture</groupId><artifactId>plugin</artifactId>
    ${deps(dep('extra'))}<configuration><command>touch forbidden</command></configuration>
    <executions><execution><goals><goal>forbidden</goal></goals></execution></executions>
    </plugin></plugins></build>`));
  const report = f.audit();
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  assert.ok(codes(report).includes('plugin-configuration-or-execution-unproven'));
  assert.ok(report.edges.some(row => row.realm === 'project' && row.to === 'fixture:leaf:2.0.0'));
  assert.ok(report.edges.some(row => row.realm === 'build' && row.to === 'fixture:leaf:1.0.0'));
  assert.ok(report.edges.some(row => row.realm === 'build' && row.to === 'fixture:extra:1.0.0'));
  assert.equal(fs.existsSync(join(f.workspace, 'forbidden')), false);
  assert.equal(report.boundaries.mavenOrPluginsExecuted, false);
  assert.equal(report.effectiveMavenBuildAccepted, false);
});

test('explicit repository parent and plugin dependency overrides consume exact local input pins', t => {
  const f = fixture(t);
  const parent = f.artifact('parent', '1.0.0', `<packaging>pom</packaging>
    <properties><leaf.version>2.0.0</leaf.version></properties>
    <dependencyManagement>${deps(dep('leaf', '${leaf.version}'))}</dependencyManagement>`);
  f.artifact('plugin', '1.0.0', '<packaging>maven-plugin</packaging>');
  f.artifact('leaf', '2.0.0');
  f.write('source/pom.xml', xml(`<parent>${identity('parent')}<relativePath/></parent><artifactId>root</artifactId>
    ${deps(dep('leaf', null))}<build><pluginManagement><plugins><plugin>${identity('plugin')}
    ${deps(dep('leaf'))}</plugin></plugins></pluginManagement><plugins><plugin>
    <groupId>fixture</groupId><artifactId>plugin</artifactId>${deps(dep('leaf', '2.0.0'))}
    </plugin></plugins></build>`));
  const digest = createHash('sha256').update(fs.readFileSync(join(f.workspace, parent))).digest('hex');
  const report = f.audit({ artifactInputs: [{ groupId: 'fixture', artifactId: 'parent',
    version: '1.0.0', pomPath: parent, sha256: digest }] });
  assert.equal(report.declaredGraphResolved, true, JSON.stringify(codes(report)));
  assert.ok(report.relations.some(row => row.kind === 'parent' && row.to === parent));
  assert.ok(report.edges.some(row => row.realm === 'build' && row.to === 'fixture:leaf:2.0.0'));
  assert.ok(!report.edges.some(row => row.realm === 'build' && row.to === 'fixture:leaf:1.0.0'));
  assert.ok(report.nodes.find(row => row.coordinate === 'fixture:root:1.0.0').licenseDeclarationInherited);
});

test('missing parents/BOMs, duplicate management/dependencies, relocation and build extensions stay explicit', t => {
  const f = fixture(t);
  const variants = [
    [`<parent>${identity('absent')}<relativePath/></parent>`, 'missing-parent-pom'],
    [`<dependencyManagement>${deps(dep('absent', '1.0.0', '<type>pom</type><scope>import</scope>'))}</dependencyManagement>`, 'missing-bom-pom'],
    [deps(dep('leaf') + dep('leaf')), 'ambiguous-duplicate-dependency'],
    [`<dependencyManagement>${deps(dep('leaf') + dep('leaf'))}</dependencyManagement>`, 'ambiguous-management-declaration'],
    ['<distributionManagement><relocation><artifactId>elsewhere</artifactId></relocation></distributionManagement>', 'unsupported-artifact-relocation'],
  ];
  for (const [extra, code] of variants) {
    f.write('source/pom.xml', xml(`${identity('root')}${extra}`));
    const report = f.audit();
    assert.ok(codes(report).includes(code), code);
    assert.equal(report.declaredGraphResolved, false);
  }
  f.write('source/pom.xml', xml(`${identity('root')}<build><extensions>
    <extension>${identity('not-executed')}</extension></extensions></build>
    <reporting><plugins><plugin>${identity('not-executed')}</plugin></plugins></reporting>`));
  const report = f.audit();
  assert.ok(codes(report).includes('unsupported-build-extensions'));
  assert.ok(codes(report).includes('unsupported-reporting-plugins'));
  assert.equal(report.effectiveMavenBuildAccepted, false);
});

test('partial child overrides of inherited dependencies and plugins are rejected rather than dropped', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('parent')}<packaging>pom</packaging>
    ${deps(dep('leaf', '1.0.0', '<scope>runtime</scope>'))}<build><plugins><plugin>
    ${identity('plugin')}${deps(dep('build-leaf'))}</plugin></plugins></build>`));
  f.write('source/core/pom.xml', xml(`<parent>${identity('parent')}</parent><artifactId>core</artifactId>
    ${deps(dep('leaf', '2.0.0'))}<build><plugins><plugin>${identity('plugin', '2.0.0')}</plugin></plugins></build>`));
  const report = f.audit({ entryPom: 'source/core/pom.xml' });
  assert.ok(codes(report).includes('unsupported-inherited-dependency-merge'));
  assert.ok(codes(report).includes('unsupported-inherited-plugin-merge'));
  assert.equal(report.declaredGraphResolved, false);
});

test('unresolved and cyclic properties, profiles, ranges, snapshots, classifiers and system paths block', t => {
  const f = fixture(t);
  const invalid = [
    `<properties><a>\${b}</a><b>\${a}</b></properties>${deps(dep('leaf', '${a}'))}`,
    deps(dep('leaf', '${env.PRIVATE_TOKEN}')),
    deps(dep('leaf', null)),
    ...['[1,2)', 'LATEST', 'RELEASE', '1.0-SNAPSHOT', '1.0-20261202.010101-1', '1.+', '${undefined}']
      .map(version => deps(dep('leaf', version))),
    deps(dep('leaf', '1.0.0', '<classifier>sources</classifier>')),
    deps(dep('leaf', '1.0.0', '<scope>system</scope><systemPath>/private/file.jar</systemPath>')),
    deps(dep('leaf', '1.0.0', '<optional>maybe</optional>')),
    deps(dep('leaf', '1.0.0', '<exclusions><exclusion><groupId>*</groupId><artifactId>*</artifactId></exclusion></exclusions>')),
    '<profiles><profile><id>inactive-too</id><activation><activeByDefault>false</activeByDefault></activation></profile></profiles>',
  ];
  for (const extra of invalid) {
    f.write('source/pom.xml', xml(`${identity('root')}${extra}`));
    const report = f.audit();
    assert.equal(report.declaredGraphResolved, false, extra);
    assert.ok(report.blockers.some(row => row.category === 'model'));
  }
});

test('parent, BOM and dependency cycles and conflicting imports fail closed', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('root')}<parent>${identity('parent')}<relativePath>parent.xml</relativePath></parent>`));
  f.write('source/parent.xml', xml(`${identity('parent')}<parent>${identity('root')}<relativePath>pom.xml</relativePath></parent>`));
  assert.ok(codes(f.audit()).includes('parent-or-bom-cycle'));
  f.artifact('bom-a', '1.0.0', `<packaging>pom</packaging><dependencyManagement>${deps(dep('bom-b', '1.0.0', '<type>pom</type><scope>import</scope>'))}</dependencyManagement>`);
  f.artifact('bom-b', '1.0.0', `<packaging>pom</packaging><dependencyManagement>${deps(dep('bom-a', '1.0.0', '<type>pom</type><scope>import</scope>'))}</dependencyManagement>`);
  f.write('source/pom.xml', xml(`${identity('root')}<dependencyManagement>${deps(dep('bom-a', '1.0.0', '<type>pom</type><scope>import</scope>'))}</dependencyManagement>`));
  assert.ok(codes(f.audit()).includes('parent-or-bom-cycle'));
  f.artifact('a', '1.0.0', deps(dep('b')));
  f.artifact('b', '1.0.0', deps(dep('a')));
  f.write('source/pom.xml', xml(`${identity('root')}${deps(dep('a'))}`));
  assert.ok(codes(f.audit()).includes('dependency-cycle'));
  f.artifact('bom-a', '1.0.0', `<packaging>pom</packaging><dependencyManagement>${deps(dep('leaf'))}</dependencyManagement>`);
  f.artifact('bom-b', '1.0.0', `<packaging>pom</packaging><dependencyManagement>${deps(dep('leaf', '2.0.0'))}</dependencyManagement>`);
  f.write('source/pom.xml', xml(`${identity('root')}<dependencyManagement>${deps(
    dep('bom-a', '1.0.0', '<type>pom</type><scope>import</scope>')
    + dep('bom-b', '1.0.0', '<type>pom</type><scope>import</scope>'))}</dependencyManagement>`));
  assert.ok(codes(f.audit()).includes('ambiguous-imported-management'));
});

test('missing, mismatched, ambiguous or digest-replaced local POMs cannot resolve a coordinate', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('root')}${deps(dep('leaf'))}`));
  assert.ok(codes(f.audit()).includes('missing-dependency-pom'));
  const path = f.artifact('leaf');
  f.write(path, xml(identity('forged')));
  assert.ok(codes(f.audit()).includes('coordinate-input-mismatch'));
  f.artifact('leaf');
  f.artifact('leaf', '1.0.0', '', 'second-repo');
  assert.ok(codes(f.audit({ repositoryRoots: ['repo', 'second-repo'] })).includes('ambiguous-local-coordinate-input'));
  const report = f.audit({ artifactInputs: [{ groupId: 'fixture', artifactId: 'leaf',
    version: '1.0.0', pomPath: path, sha256: 'a'.repeat(64) }] });
  assert.ok(codes(report).includes('artifact-input-digest-mismatch'));
  f.write('source/pom.xml', xml(`${identity('root')}<build><plugins><plugin>
    <artifactId>compiler</artifactId></plugin></plugins></build>`));
  assert.ok(codes(f.audit()).includes('missing-or-unsupported-exact-version'));
});

test('explicit parent escapes, source symlinks and repository symlink ancestors never read external inputs', t => {
  const f = fixture(t);
  f.write('outside.xml', xml(identity('outside')));
  for (const relativePath of ['../outside.xml', '/outside.xml', 'C:\\private\\pom.xml']) {
    f.write('source/pom.xml', xml(`${identity('root')}<parent>${identity('outside')}<relativePath>${relativePath}</relativePath></parent>`));
    const report = f.audit();
    assert.ok(codes(report).includes('parent-relative-path-escape'));
    assert.ok(!report.inputs.some(row => row.path === 'outside.xml'));
  }
  f.write('source/pom.xml', xml(`${identity('root')}${deps(dep('leaf'))}`));
  fs.symlinkSync('../outside.xml', join(f.workspace, 'source', 'linked.xml'));
  assert.equal(f.audit({ entryPom: 'source/linked.xml' }).declaredGraphResolved, false);
  f.write('outside-repo/fixture/leaf/1.0.0/leaf-1.0.0.pom', xml(identity('leaf')));
  fs.symlinkSync('../outside-repo/fixture', join(f.workspace, 'repo', 'fixture'));
  const report = f.audit();
  assert.equal(report.declaredGraphResolved, false);
  assert.ok(!report.inputs.some(row => row.path.includes('outside-repo')));
  assert.throws(() => f.audit({ sourceRoots: ['../outside'] }));
});

test('license bytes and declared metadata are independent; cache presence and injected booleans never prove source/legal closure', t => {
  const f = fixture(t);
  f.write('source/pom.xml', xml(`${identity('root')}${deps(dep('leaf'))}<repositories>
    <repository><id>private</id><url>https://secret:password@example.invalid/path?token=private</url></repository>
    </repositories>`));
  const path = f.artifact('leaf');
  f.write('source/LICENSE', 'Fixture license bytes: 中文😀e\u0301"\\\n');
  const report = f.audit({ licenseInputs: [{ pomPath: 'source/pom.xml', paths: ['source/LICENSE'] }] });
  assert.equal(report.declaredGraphResolved, true);
  assert.ok(report.inputs.some(row => row.path === 'source/LICENSE'));
  assert.ok(report.nodes.find(row => row.pomPath === path).licenses.length > 0);
  assert.equal(report.nodes.find(row => row.pomPath === path).licenseFiles.length, 0);
  assert.ok(report.nodes.every(row => !row.sourceRevisionBound && !row.authenticityAccepted
    && !row.licenseLegalReviewAccepted));
  const summary = summarizeMavenSourceClosure(report), output = JSON.stringify(summary);
  assert.ok(!output.includes('password') && !output.includes('source/LICENSE') && !output.includes('Fixture License'));
  assert.ok(!summary.sourceAndLicenseClosure && !summary.fullK01Acceptance && !summary.fullD01Acceptance);
  assert.deepEqual(summary.topLevelItemsClosed, []);
  const bytes = fs.readFileSync(join(f.workspace, 'source/LICENSE'));
  assert.ok(summary.nodes.some(row => row.licenseInputSha256s.includes(createHash('sha256').update(bytes).digest('hex'))));
});
