#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const inputs = Object.freeze({
  archive: 'runtime-jars/ibizlab-uaa-api.jar',
  dependencies: 'runtime-analysis/extracted/ibizlab-uaa-api',
  source: 'standalone-uaa/source',
  provenance: 'standalone-uaa/provenance.json',
  java: '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk/bin/java',
  javaManifest: '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk-manifest.private.json',
  schema: '.artifacts/native-nonadmin-fixtures/6189aef47735/00-schema-only.sql',
  config: '.artifacts/native-nonadmin-fixtures/6189aef47735/uaa-runtime-converge-uaa-20261122-r1/config/application.properties',
  mysqlBinary: '.artifacts/a01-host-followup-20261125-r1/mysql/bin/mysqld',
  redisBinary: '.artifacts/a01-host-followup-20261125-r1/redis-server',
  binaryReceipt: '.artifacts/a01-host-followup-20261125-r1/report-r4.private.json',
});
const digestPattern = /^[a-f0-9]{64}$/;
const graphChecks = Object.freeze([
  'organizationDepartment', 'groupOrganization', 'groupDepartment', 'personOrganization',
  'memberPerson', 'memberGroup', 'roleSystem', 'bindingRole', 'bindingPerson',
  'bindingOrganization', 'bindingPersonType', 'enabledPerson', 'enabledRole',
]);
const planFacts = Object.freeze({
  datasource: 'the injected primary DataSource and every dynamic master must resolve only to the owned schema',
  credentials: 'read in memory from the hash-bound native initial SYS_PERSON insert; never substitute a hash preimage',
  preconditions: 'evaluate every native precondition in the clone; MARK_RAN is not proof of inserted rows',
});

// The probe loads native parsers/encoders, never a Spring context or JDBC connection.
const probeSource = String.raw`
import java.nio.file.*
import java.security.MessageDigest
import java.util.zip.ZipFile
import javax.xml.parsers.DocumentBuilderFactory
import javax.xml.XMLConstants
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import liquibase.changelog.ChangeLogParameters
import liquibase.parser.ChangeLogParserFactory
import liquibase.resource.ClassLoaderResourceAccessor
import liquibase.change.core.InsertDataChange
import liquibase.change.core.CreateTableChange
import liquibase.change.core.AddForeignKeyConstraintChange
import liquibase.database.core.MySQLDatabase
import liquibase.database.OfflineConnection
import liquibase.sqlgenerator.SqlGeneratorFactory
import cn.ibizlab.util.security.SM3PasswordEncoder
import org.springframework.security.crypto.password.NoOpPasswordEncoder
import com.alibaba.druid.sql.SQLUtils
import com.alibaba.druid.DbType
import com.alibaba.druid.sql.ast.statement.SQLCreateTableStatement
import com.alibaba.druid.sql.ast.statement.SQLCreateViewStatement
import com.alibaba.druid.sql.ast.statement.SQLCreateDatabaseStatement
import com.alibaba.druid.sql.ast.statement.SQLUseStatement
import groovy.json.JsonOutput
import groovy.json.JsonSlurper

def root = Paths.get(args[0])
def out = Paths.get(args[1])
def digest = { byte[] bytes ->
    MessageDigest.getInstance('SHA-256').digest(bytes).encodeHex().toString()
}
def requireFact = { boolean condition, String code ->
    if (!condition) throw new IllegalStateException(code)
}
def archive = new ZipFile(root.resolve('runtime-jars/ibizlab-uaa-api.jar').toFile())
def jarBytes = { String name ->
    def entry = archive.getEntry('BOOT-INF/lib/' + name)
    requireFact(entry != null, 'NESTED_DEPENDENCY_MISSING')
    archive.getInputStream(entry).withCloseable { it.bytes }
}
def indexBytes = archive.getInputStream(archive.getEntry('BOOT-INF/classpath.idx')).withCloseable { it.bytes }
def names = new Yaml(new SafeConstructor()).load(new String(indexBytes, 'UTF-8')).collect {
    requireFact(it instanceof String && it ==~ /BOOT-INF\/lib\/[A-Za-z0-9_.-]+\.jar/, 'INVALID_CLASSPATH_ENTRY')
    it.substring('BOOT-INF/lib/'.length())
}
def bindings = names.collect { name ->
    def original = jarBytes(name)
    def file = root.resolve('runtime-analysis/extracted/ibizlab-uaa-api/' + name)
    def extracted = Files.readAllBytes(file)
    [name: name, sha256: digest(original), bytes: original.length, matches: digest(original) == digest(extracted)]
}
requireFact(bindings.every { it.matches }, 'EXTRACTED_UAA_DEPENDENCY_MISMATCH')
def corePath = root.resolve('runtime-analysis/extracted/ibizlab-uaa-api/uaa-core-2.0.0-SNAPSHOT.jar')
def core = new ZipFile(corePath.toFile())
def readCore = { String name ->
    def entry = core.getEntry(name)
    requireFact(entry != null, 'NATIVE_RESOURCE_MISSING')
    core.getInputStream(entry).withCloseable { it.bytes }
}
def xmlNames = core.entries().findAll {
    !it.directory && (it.name.startsWith('liquibase/changelog/') ||
        it.name in ['liquibase/master.xml', 'liquibase/master_table.xml', 'liquibase/empty.xml', 'liquibase/view.xml'])
}.collect { it.name }.sort()
def resources = xmlNames.collect { name ->
    def bytes = readCore(name)
    def source = root.resolve('standalone-uaa/source/uaa-core/src/main/resources/' + name)
    [name: name, sha256: digest(bytes), matches: Files.exists(source) && digest(Files.readAllBytes(source)) == digest(bytes)]
}
def mapperName = 'mapper/authorization/SysRoleMember/SysRoleMemberMapper.xml'
def mapperBytes = readCore(mapperName)
resources.add([name: mapperName, sha256: digest(mapperBytes),
    matches: digest(Files.readAllBytes(root.resolve('standalone-uaa/source/uaa-core/src/main/resources/' + mapperName))) == digest(mapperBytes)])
requireFact(resources.every { it.matches }, 'MAINTAINED_RESOURCE_DIFFERS_FROM_CURRENT_ARCHIVE')
def factory = DocumentBuilderFactory.newInstance()
factory.setNamespaceAware(true)
factory.setFeature('http://apache.org/xml/features/disallow-doctype-decl', true)
factory.setFeature('http://xml.org/sax/features/external-general-entities', false)
factory.setFeature('http://xml.org/sax/features/external-parameter-entities', false)
factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, '')
factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, '')
def parseXml = { String name ->
    factory.newDocumentBuilder().parse(new ByteArrayInputStream(readCore(name)))
}
def master = parseXml('liquibase/master.xml')
def includes = master.getElementsByTagNameNS('*', 'includeAll')
requireFact(includes.length == 1 && includes.item(0).getAttribute('path') == 'liquibase/changelog/', 'MASTER_INCLUDE_CONTRACT_CHANGED')
def parsed = ChangeLogParserFactory.instance.getParser('liquibase/master.xml',
    new ClassLoaderResourceAccessor()).parse('liquibase/master.xml',
    new ChangeLogParameters(), new ClassLoaderResourceAccessor())
def changesets = parsed.changeSets
def inserts = changesets.collectMany { cs ->
    cs.changes.findAll { it instanceof InsertDataChange }.collect { change ->
        def columns = change.columns.collectEntries { [(it.name.toUpperCase(Locale.ROOT)): it.valueObject?.toString()] }
        [file: cs.filePath, changeSet: cs.id, table: change.tableName.toUpperCase(Locale.ROOT),
            columns: columns, guarded: cs.preconditions != null,
            onFail: cs.preconditions?.onFail?.toString()]
    }
}
def initialFile = 'liquibase/changelog/20231201040231_changelog.xml'
def initial = inserts.findAll { it.file == initialFile }
def one = { String table ->
    def rows = initial.findAll { it.table == table }
    requireFact(rows.size() == 1, 'INITIAL_BOOTSTRAP_GRAPH_AMBIGUOUS')
    rows[0].columns
}
def organization = one('SYS_ORGANIZATION')
def department = one('SYS_DEPARTMENT')
def group = one('SYS_ORGANIZATIONAL_ROLE')
def person = one('SYS_PERSON')
def member = one('SYS_MEMBER')
def system = one('SYS_DEPLOY_SYSTEM')
def superRoles = initial.findAll { it.table == 'SYS_ROLE' && it.columns.AUTHORITY == 'ROLE_SUPERADMIN' }
requireFact(superRoles.size() == 1, 'NATIVE_SUPER_ROLE_SEED_AMBIGUOUS')
def superRole = superRoles[0].columns
def binding = one('SYS_ROLE_MEMBER')
def graph = [
    organizationDepartment: department.ORGANIZATION_ID == organization.ID,
    groupOrganization: group.ORGANIZATION_ID == organization.ID,
    groupDepartment: group.DEPARTMENT_ID == department.ID,
    personOrganization: person.ORGANIZATION_ID == organization.ID,
    memberPerson: member.PERSON_ID == person.ID,
    memberGroup: member.ORGANIZATIONAL_ROLE_ID == group.ID,
    roleSystem: superRole.DEPLOY_SYSTEM_ID == system.ID,
    bindingRole: binding.ROLE_ID == superRole.ID,
    bindingPerson: binding.MEMBER_UID == person.ID,
    bindingOrganization: binding.ORGANIZATION_ID == organization.ID,
    bindingPersonType: binding.MEMBER_TYPE == 'inetOrgPerson',
    enabledPerson: person.ENABLED == '1' && person.STATUS != '0',
    enabledRole: superRole.ENABLED == '1',
]
requireFact(graph.values().every { it }, 'NATIVE_BOOTSTRAP_ASSOCIATION_GAP')
requireFact(initial.every { it.guarded && it.onFail == 'MARK_RAN' }, 'UNGUARDED_INITIAL_BOOTSTRAP')
def rawPassword = person.USER_PASSWORD
requireFact(rawPassword != null && !rawPassword.empty && rawPassword.length() < 64, 'NO_DECLARED_LITERAL_BOOTSTRAP_PASSWORD')
def encoder = new SM3PasswordEncoder()
def encoded = encoder.encode(rawPassword)
def wrong = UUID.randomUUID().toString()
def passwordChecks = [
    noOpMatchesDeclaredLiteral: NoOpPasswordEncoder.instance.matches(rawPassword, rawPassword),
    sm3MatchesEncodedLiteral: encoder.matches(rawPassword, encoded),
    wrongPasswordDenied: !encoder.matches(wrong, encoded),
    noHashPreimageInvented: true,
    loginOrDaoExecuted: false,
]
requireFact(passwordChecks.noOpMatchesDeclaredLiteral && passwordChecks.sm3MatchesEncodedLiteral &&
    passwordChecks.wrongPasswordDenied, 'NATIVE_PASSWORD_COMPATIBILITY_FAILED')

// Parse the schema snapshot as MySQL DDL without executing it.
def schemaFile = root.resolve(args[2])
def statements = SQLUtils.parseStatements(new String(Files.readAllBytes(schemaFile), 'UTF-8'), DbType.mysql)
requireFact(statements.every { it instanceof SQLCreateTableStatement || it instanceof SQLCreateDatabaseStatement ||
    it instanceof SQLUseStatement || it instanceof SQLCreateViewStatement }, 'SNAPSHOT_CONTAINS_NON_SCHEMA_STATEMENT')
def cleanName = { value -> value.toString().replace('\u0060', '').toUpperCase(Locale.ROOT) }
def personTables = statements.findAll {
    it instanceof SQLCreateTableStatement && cleanName(it.name.simpleName) == 'SYS_PERSON'
}
requireFact(personTables.size() == 1, 'UAA_SCHEMA_NOT_UNAMBIGUOUS')
def schemaName = personTables[0].name.owner
requireFact(schemaName != null, 'UAA_SNAPSHOT_TABLE_NOT_QUALIFIED')
def uaaTables = statements.findAll {
    it instanceof SQLCreateTableStatement && it.name.hasProperty('owner') &&
        it.name.owner?.toString() == schemaName.toString()
}
def tableColumns = uaaTables.collectEntries { table ->
    [(cleanName(table.name.simpleName)): table.columnDefinitions.collect { cleanName(it.name) }]
}
def seedColumns = inserts.findAll { it.file == initialFile }.collect { row ->
    [table: row.table, missing: row.columns.keySet().findAll { !(it in (tableColumns[row.table] ?: [])) }]
}
def required = initial.collect { it.table }.unique().sort()
def nativePrimaryKeys = changesets.collectMany { cs ->
    cs.changes.findAll { it instanceof CreateTableChange }.collectMany { change ->
        change.columns.findAll { it.constraints?.primaryKey == true }.collect {
            [table: change.tableName.toUpperCase(Locale.ROOT), column: it.name.toUpperCase(Locale.ROOT)]
        }
    }
}
def constraintChecks = nativePrimaryKeys.findAll { it.table in required }.collect { key ->
    def table = uaaTables.find { cleanName(it.name.simpleName) == key.table }
    def column = table?.columnDefinitions?.find { cleanName(it.name) == key.column }
    def columnPrimary = column?.constraints?.any { it.class.simpleName == 'SQLColumnPrimaryKey' } ?: false
    def tablePrimary = table?.tableElementList?.any { element ->
        element.class.simpleName in ['SQLPrimaryKeyImpl', 'MySqlPrimaryKey'] &&
            element.columns.collect { cleanName(it.expr) } == [key.column]
    } ?: false
    [table: key.table, column: key.column, nativePrimaryKey: true,
        retainedPrimaryKey: columnPrimary || tablePrimary]
}
def foreignKeys = changesets.collectMany { cs ->
    cs.changes.findAll { it instanceof AddForeignKeyConstraintChange }.collect {
        [file: cs.filePath, changeSet: cs.id, name: it.constraintName,
            baseTable: it.baseTableName, baseColumns: it.baseColumnNames,
            referencedTable: it.referencedTableName, referencedColumns: it.referencedColumnNames]
    }
}
def roleKey = constraintChecks.find { it.table == 'SYS_ROLE' && it.column == 'ID' }
requireFact(roleKey != null, 'NATIVE_ROLE_PRIMARY_KEY_CONTRACT_MISSING')
def roleForeignKey = foreignKeys.find {
    it.baseTable == 'SYS_ROLE_MEMBER' && it.referencedTable == 'SYS_ROLE' && it.referencedColumns == 'ID'
}
requireFact(roleForeignKey != null, 'NATIVE_ROLE_FOREIGN_KEY_CONTRACT_MISSING')
def roleCreatePosition = changesets.findIndexOf { cs ->
    cs.changes.any { it instanceof CreateTableChange && it.tableName == 'SYS_ROLE' }
}
def roleForeignKeyPosition = changesets.findIndexOf { cs ->
    cs.changes.any { it instanceof AddForeignKeyConstraintChange && it.constraintName == roleForeignKey.name }
}
def firstSeedPosition = changesets.findIndexOf { it.filePath == initialFile }
def nativeTableNames = changesets.collectMany { cs ->
    cs.changes.findAll { it instanceof CreateTableChange }.collect { it.tableName.toUpperCase(Locale.ROOT) }
}
def nativeEmptySchema = [
    requiredTablesDeclared: required.every { it in nativeTableNames },
    rolePrimaryKeyDeclared: nativePrimaryKeys.any { it.table == 'SYS_ROLE' && it.column == 'ID' },
    roleForeignKeyOrderedBeforeSeed: roleCreatePosition >= 0 &&
        roleForeignKeyPosition > roleCreatePosition && firstSeedPosition > roleForeignKeyPosition,
    databaseExecuted: false,
]
requireFact(nativeEmptySchema.requiredTablesDeclared && nativeEmptySchema.rolePrimaryKeyDeclared &&
    nativeEmptySchema.roleForeignKeyOrderedBeforeSeed, 'NATIVE_EMPTY_SCHEMA_ORDER_GAP')
def mysql = new MySQLDatabase()
mysql.setConnection(new OfflineConnection('offline:mysql?version=5.7.41', new ClassLoaderResourceAccessor()))
int generatedCount = 0
def generationFailures = []
changesets.each { cs ->
    cs.changes.each { change ->
        try {
            change.generateStatements(mysql).each { statement ->
                SqlGeneratorFactory.instance.generateSql(statement, mysql).each { sql ->
                    SQLUtils.parseStatements(sql.toSql(), DbType.mysql)
                    generatedCount++
                }
            }
        } catch (Exception error) {
            generationFailures.add([file: cs.filePath, changeSet: cs.id,
                change: change.class.name, errorClass: error.class.name])
        }
    }
}
nativeEmptySchema.offlineMysql = [
    version: '5.7.41', statementsParsed: generatedCount, failures: generationFailures,
    syntaxOnly: true, preconditionsEvaluated: false, databaseExecuted: false,
]
def schema = [
    parser: 'current-UAA-druid-MySQL-AST',
    sourceSha256: digest(Files.readAllBytes(schemaFile)),
    schemaOnly: true,
    uaaTableCount: uaaTables.size(),
    requiredTables: required,
    missingTables: required.findAll { !tableColumns.containsKey(it) },
    seedColumnChecks: seedColumns,
    roleIsTable: tableColumns.containsKey('SYS_ROLE'),
    roleIsView: statements.any { it instanceof SQLCreateViewStatement && cleanName(it.name.simpleName) == 'SYS_ROLE' },
    hasLegacyIbzRole: tableColumns.containsKey('IBZROLE'),
    roleMemberEnabledInSnapshot: 'ENABLED' in (tableColumns.SYS_ROLE_MEMBER ?: []),
    nativePrimaryKeyChecks: constraintChecks,
    nativeForeignKeys: foreignKeys,
    roleReferenceKeyPresent: roleKey.retainedPrimaryKey,
    directMasterReplayReady: constraintChecks.every { it.retainedPrimaryKey },
    directReplayBlockers: constraintChecks.findAll { !it.retainedPrimaryKey }.collect {
        [code: 'NATIVE_PRIMARY_KEY_ABSENT_FROM_RETAINED_DDL', table: it.table, column: it.column]
    },
    nativeEmptySchema: nativeEmptySchema,
    liveMetadataRead: false,
]
def seedSummaries = xmlNames.findAll { it.startsWith('liquibase/changelog/') }.collect { name ->
    def document = parseXml(name)
    def nodes = document.getElementsByTagNameNS('*', 'changeSet')
    [file: name, changeSets: nodes.length,
        inserts: inserts.count { it.file == name },
        tablePreconditions: document.getElementsByTagNameNS('*', 'tableExists').collect { it.getAttribute('tableName') }.unique().sort(),
        viewPreconditions: document.getElementsByTagNameNS('*', 'viewExists').collect { it.getAttribute('viewName') }.unique().sort(),
        sqlChecks: document.getElementsByTagNameNS('*', 'sqlCheck').length,
        preconditionsEvaluated: false]
}
def allPersons = inserts.findAll { it.table == 'SYS_PERSON' }
def sourceFiles = [
    'uaa-core/src/main/java/cn/ibizlab/util/config/LiquibaseConfiguration.java',
    'uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java',
    'uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthLoginServiceImpl.java',
    'uaa-user/src/main/java/cn/ibizlab/util/security/SM3PasswordEncoder.java',
    'uaa-user/src/main/java/cn/ibizlab/api/rest/AuthResourceImpl.java',
    'uaa-core/src/main/java/cn/ibizlab/api/dto/AuthLoginRequestDTO.java',
    'uaa-api/src/main/java/cn/ibizlab/config/BootSecurityConfig.java',
]
def sourceBindings = sourceFiles.collect { name ->
    [path: 'standalone-uaa/source/' + name,
        sha256: digest(Files.readAllBytes(root.resolve('standalone-uaa/source/' + name)))]
}
def nativeClasses = [
    'cn/ibizlab/util/config/LiquibaseConfiguration.class',
    'cn/ibizlab/util/security/SM3PasswordEncoder.class',
    'cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.class',
    'cn/ibizlab/core/authentication/service/impl/AuthLoginServiceImpl.class',
    'cn/ibizlab/api/rest/AuthResourceImpl.class',
    'cn/ibizlab/api/dto/AuthLoginRequestDTO.class',
]
def classBindings = nativeClasses.collect { name ->
    def urls = this.class.classLoader.getResources(name).toList()
    requireFact(urls.size() == 1, 'NATIVE_CLASS_SHADOW_OR_MISSING')
    [resource: name, sha256: digest(urls[0].openStream().withCloseable { it.bytes }),
        source: urls[0].toString()]
}
def properties = new Properties()
Files.newInputStream(root.resolve(args[3])).withCloseable { properties.load(it) }
def priorConfig = [
    sha256: digest(Files.readAllBytes(root.resolve(args[3]))),
    liquibaseEnabled: properties.getProperty('spring.liquibase.enabled'),
    syncSchema: properties.getProperty('spring.datasource.isSyncDBSchema'),
    defaultSchemaExplicit: properties.containsKey('spring.datasource.defaultSchema'),
    secretValuesReported: false,
]
def report = [
    nativeParser: [className: parsed.class.name, changeSets: changesets.size(),
        files: changesets.collect { it.filePath }.unique().sort(), databaseExecuted: false],
    dependencies: bindings,
    classpathIndexSha256: digest(indexBytes),
    resources: resources,
    sources: sourceBindings,
    nativeClasses: classBindings,
    graph: graph,
    initialSeed: [file: initialFile, changeSets: initial.collect { it.changeSet }.unique().size(),
        guardedMarkRan: true, credentialSource: 'literal-in-sealed-native-changeset',
        personDcOmitted: !person.containsKey('DC'), personStatusOmitted: !person.containsKey('STATUS'),
        bindingDcOmitted: !binding.containsKey('DC'), bindingEnabledOmitted: !binding.containsKey('ENABLED'),
        authority: superRole.AUTHORITY, ownerOrScopedAdmin: false],
    allNativePersonSeeds: [count: allPersons.size(),
        literalPasswordCount: allPersons.count { it.columns.USER_PASSWORD?.length() < 64 },
        opaquePasswordCount: allPersons.count { it.columns.USER_PASSWORD?.length() >= 64 }],
    passwordChecks: passwordChecks,
    schema: schema,
    changelogs: seedSummaries,
    priorConfig: priorConfig,
]
Files.write(out.resolve('native-evidence.private.json'), JsonOutput.prettyPrint(JsonOutput.toJson(report)).getBytes('UTF-8'),
    StandardOpenOption.CREATE_NEW)
core.close()
archive.close()
println('BOOTSTRAP_PROBE_COMPLETE')
`;

function privateWrite(directory, name, value) {
  const bytes = typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(path.join(directory, name), bytes, { mode: 0o600, flag: 'wx' });
}

function runPrivate(directory, label, command, args) {
  const result = spawnSync(command, args, {
    cwd: directory,
    encoding: 'utf8',
    timeout: 90_000,
    maxBuffer: 4 * 1024 ** 2,
    env: {
      PATH: '/usr/bin:/bin',
      LANG: 'C.UTF-8',
      HOME: directory,
    },
  });
  privateWrite(directory, `${label}.private.json`, {
    status: result.status, signal: result.signal,
    error: result.error?.message ?? null,
    stdout: result.stdout, stderr: result.stderr,
  });
  assert.equal(result.status, 0, `${label} failed; inspect its private receipt`);
  return result;
}

function exactKeys(value, keys, message) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), message);
  assert.deepEqual(Object.keys(value).sort(), [...keys].sort(), message);
}

function retainedCloneInventory() {
  const directories = fs.readdirSync(artifacts)
    .filter(name => /^scoped-admin-(http-owned|schema-owned)-/.test(name));
  const runningOwnedProcesses = [];
  const prefix = path.join(artifacts, 'scoped-admin-');
  for (const name of fs.readdirSync('/proc').filter(item => /^[0-9]+$/.test(item))) {
    try {
      const arguments_ = fs.readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0');
      if (arguments_.some(argument => {
        const offset = argument.indexOf(prefix);
        return offset >= 0 && /^scoped-admin-(http-owned|schema-owned)-/
          .test(argument.slice(offset + artifacts.length + 1).split('/')[0]);
      })) {
        runningOwnedProcesses.push({ pid: Number(name), executable: path.basename(arguments_[0]) });
      }
    } catch {
      // A process can exit or be inaccessible between listing and reading.
    }
  }
  return { directories, runningOwnedProcesses, inspectedRunningDatabase: false };
}

export function validateBootstrapEvidence(evidence) {
  assert.ok(evidence && typeof evidence === 'object', 'bootstrap evidence is required');
  assert.ok(evidence.dependencies?.length > 0
    && evidence.dependencies.every(item => item.matches === true && digestPattern.test(item.sha256)),
  'exact current archive dependencies are required');
  assert.ok(evidence.resources?.length > 0
    && evidence.resources.every(item => item.matches === true && digestPattern.test(item.sha256)),
  'sealed and maintained XML must match');
  assert.equal(evidence.nativeParser?.databaseExecuted, false, 'inspection must not execute a database');
  assert.ok(evidence.nativeParser?.changeSets > 0, 'native Liquibase parsing must pass');
  assert.deepEqual(Object.keys(evidence.graph ?? {}).sort(), [...graphChecks].sort(),
    'native seed graph keys are incomplete');
  assert.ok(graphChecks.every(key => evidence.graph[key] === true), 'native seed graph is incomplete');
  assert.ok(digestPattern.test(evidence.classpathIndexSha256), 'classpath order must be bound');
  assert.equal(evidence.initialSeed?.guardedMarkRan, true);
  assert.equal(evidence.initialSeed?.credentialSource, 'literal-in-sealed-native-changeset');
  assert.equal(evidence.initialSeed?.authority, 'ROLE_SUPERADMIN');
  assert.equal(evidence.initialSeed?.ownerOrScopedAdmin, false, 'bootstrap must not be relabeled as scoped/owner');
  assert.equal(evidence.passwordChecks?.noOpMatchesDeclaredLiteral, true);
  assert.equal(evidence.passwordChecks?.sm3MatchesEncodedLiteral, true);
  assert.equal(evidence.passwordChecks?.wrongPasswordDenied, true);
  assert.equal(evidence.passwordChecks?.noHashPreimageInvented, true);
  assert.equal(evidence.passwordChecks?.loginOrDaoExecuted, false);
  assert.equal(evidence.schema?.schemaOnly, true);
  assert.equal(evidence.schema?.roleIsTable, true, 'standalone SYS_ROLE table is required');
  assert.equal(evidence.schema?.roleIsView, false, 'view/IBZROLE lane is unsupported by this plan');
  assert.equal(evidence.schema?.hasLegacyIbzRole, false, 'mixed schema lane must be reviewed');
  assert.deepEqual(evidence.schema?.missingTables, []);
  assert.ok(evidence.schema?.seedColumnChecks?.length > 0
    && evidence.schema.seedColumnChecks.every(item => item.missing.length === 0),
  'native seed columns must exist in the retained snapshot');
  assert.ok(evidence.schema?.nativePrimaryKeyChecks?.length > 0,
    'native/retained primary key comparison is required');
  assert.ok(evidence.schema?.nativeForeignKeys?.some(item =>
    item.baseTable === 'SYS_ROLE_MEMBER' && item.referencedTable === 'SYS_ROLE'
    && item.referencedColumns === 'ID'), 'native foreign key boundary must be identified');
  const missingKeys = evidence.schema.nativePrimaryKeyChecks.filter(item => item.retainedPrimaryKey !== true);
  assert.equal(evidence.schema.directMasterReplayReady, missingKeys.length === 0);
  assert.equal(evidence.schema.directReplayBlockers?.length, missingKeys.length);
  assert.equal(evidence.schema.nativeEmptySchema?.requiredTablesDeclared, true);
  assert.equal(evidence.schema.nativeEmptySchema?.rolePrimaryKeyDeclared, true);
  assert.equal(evidence.schema.nativeEmptySchema?.roleForeignKeyOrderedBeforeSeed, true);
  assert.equal(evidence.schema.nativeEmptySchema?.databaseExecuted, false);
  assert.equal(evidence.schema.nativeEmptySchema?.offlineMysql?.databaseExecuted, false);
  assert.equal(evidence.schema.nativeEmptySchema?.offlineMysql?.preconditionsEvaluated, false);
  assert.ok(evidence.schema.nativeEmptySchema?.offlineMysql?.statementsParsed > 0);
  assert.deepEqual(evidence.schema.nativeEmptySchema?.offlineMysql?.failures, [],
    'native MySQL SQL generation or syntax inspection failed');
  assert.ok(Number.isSafeInteger(evidence.allNativePersonSeeds?.count) && evidence.allNativePersonSeeds.count > 0);
  return true;
}

export function createBootstrapPlan(evidence) {
  validateBootstrapEvidence(evidence);
  return {
    contract: 'owned-scoped-admin-native-bootstrap-plan-v1',
    mode: 'plan-only',
    execute: false,
    bootstrapAuthority: 'native-global-bootstrap-only',
    restrictedAdministrationAccepted: false,
    source: {
      classpathIndexSha256: evidence.classpathIndexSha256,
      entrypoint: 'cn.ibizlab.util.config.LiquibaseConfiguration.masterliquibase',
      changelog: 'classpath:liquibase/master.xml',
      includeAllUnmodified: true,
      expectedChangeSets: evidence.nativeParser.changeSets,
    },
    schemaGate: {
      directMasterReplayReady: evidence.schema.directMasterReplayReady,
      blockers: structuredClone(evidence.schema.directReplayBlockers),
      action: 'stop before native master replay when retained constraints differ',
      selectedStrategy: 'native-master-on-empty-owned-schema',
      nativeEmptySchemaDeclarationPassed: true,
      restoreRetainedDdl: false,
      constraintRepairExecuted: false,
    },
    scope: {
      target: 'fresh-owned-standalone-mysql-clone',
      database: 'mysql',
      includeUnrelatedSchemas: false,
      sharedWrites: false,
      outboundNetwork: false,
      docker: false,
      http: false,
      accountsCreated: false,
      rolesCreated: false,
      processesStarted: false,
      maxMemoryBytes: 2 * 1024 ** 3,
      maxCpuPercent: 200,
      maxDiskBytes: 2 * 1024 ** 3,
    },
    nativeInitialization: {
      properties: {
        'spring.liquibase.enabled': 'true',
        'spring.datasource.isSyncDBSchema': 'true',
        'spring.datasource.defaultSchema': '<exact fresh owned UAA schema>',
        'ibiz.auth.passwordStorageMode': 'sm3',
        'ibiz.auth.passwordEncryptMode': 'none',
      },
      datasource: planFacts.datasource,
      credentials: planFacts.credentials,
      login: { method: 'POST', route: '/v7/login', fields: ['loginname', 'password'], omitDcForRootSeed: true },
      allNativePersonSeeds: evidence.allNativePersonSeeds.count,
      preconditions: planFacts.preconditions,
    },
    stages: [
      'verify exact archive, dependency order, source/resource hashes and fresh clone ownership',
      'create one fresh empty owned UAA schema; keep the retained DDL only as a drift reference because it omits native primary keys',
      'verify the owned schema has no application tables or identity rows, and enable the exact native schema/default-schema properties',
      'run the complete unmodified native master through its native Liquibase configuration to create keys, schema and declared seed accounts',
      'apply the reviewed ENABLED clone migration, compare physical schema with native declarations, and verify logical backup/restore',
      'read back every native seed association and the Liquibase execution ledger without logging credentials',
      'seal a rollback snapshot and stop before starting the full HTTP acceptance workflow',
    ],
    executionGates: [
      'fresh clone metadata and row-state preconditions have not been executed in this inspection',
      'direct replay on the retained DDL is blocked by missing native primary keys; the plan selects a fresh native-initialized schema and requires metadata comparison',
      'native master includes all declared seed accounts and changesets; no selective seed SQL is authorized by this plan',
      'prove aggregate disk quota, cgroup memory/CPU limits, socket/mount isolation and cleanup before starting processes',
      'native root DC omission and nullable ENABLED legacy binding must survive candidate role loading without weakening scoped binding checks',
      'fix the reviewed request-body, association, list-scope and all-authority bypass defects before scoped HTTP acceptance',
      'owner model, actual Spring method security, normal HTTP login and downstream PLM acceptance remain open',
    ],
    rollback: {
      sharedRollbackNeeded: false,
      action: 'stop only proven owned processes and remove only the exact new clone datadir after sealing private receipts',
      preservePriorReceipts: true,
      liquibaseRollbackAssumed: false,
    },
  };
}

export function validateBootstrapPlan(plan) {
  exactKeys(plan, ['contract', 'mode', 'execute', 'bootstrapAuthority',
    'restrictedAdministrationAccepted', 'source', 'schemaGate', 'scope',
    'nativeInitialization', 'stages', 'executionGates', 'rollback'], 'unknown plan fields are forbidden');
  assert.equal(plan?.contract, 'owned-scoped-admin-native-bootstrap-plan-v1');
  assert.equal(plan.mode, 'plan-only');
  assert.equal(plan.execute, false, 'this task does not execute native bootstrap');
  assert.equal(plan.bootstrapAuthority, 'native-global-bootstrap-only');
  assert.equal(plan.restrictedAdministrationAccepted, false);
  exactKeys(plan.source, ['classpathIndexSha256', 'entrypoint', 'changelog',
    'includeAllUnmodified', 'expectedChangeSets'], 'unknown source overrides are forbidden');
  assert.equal(plan.source?.entrypoint, 'cn.ibizlab.util.config.LiquibaseConfiguration.masterliquibase');
  assert.equal(plan.source?.changelog, 'classpath:liquibase/master.xml');
  assert.equal(plan.source?.includeAllUnmodified, true);
  assert.ok(Number.isSafeInteger(plan.source.expectedChangeSets) && plan.source.expectedChangeSets > 0);
  assert.ok(digestPattern.test(plan.source?.classpathIndexSha256));
  exactKeys(plan.schemaGate, ['directMasterReplayReady', 'blockers', 'action',
    'selectedStrategy', 'nativeEmptySchemaDeclarationPassed', 'restoreRetainedDdl',
    'constraintRepairExecuted'], 'unknown schema operations are forbidden');
  assert.equal(plan.schemaGate?.action, 'stop before native master replay when retained constraints differ');
  assert.equal(plan.schemaGate?.constraintRepairExecuted, false);
  assert.ok(Array.isArray(plan.schemaGate?.blockers));
  assert.equal(plan.schemaGate.directMasterReplayReady, plan.schemaGate.blockers.length === 0);
  assert.equal(plan.schemaGate.selectedStrategy, 'native-master-on-empty-owned-schema');
  assert.equal(plan.schemaGate.nativeEmptySchemaDeclarationPassed, true);
  assert.equal(plan.schemaGate.restoreRetainedDdl, false);
  exactKeys(plan.scope, ['target', 'database', 'includeUnrelatedSchemas', 'sharedWrites',
    'outboundNetwork', 'docker', 'http', 'accountsCreated', 'rolesCreated', 'processesStarted',
    'maxMemoryBytes', 'maxCpuPercent', 'maxDiskBytes'], 'unknown resource targets are forbidden');
  assert.equal(plan.scope?.target, 'fresh-owned-standalone-mysql-clone');
  assert.equal(plan.scope?.database, 'mysql', 'other DB branches remain unsupported');
  assert.equal(plan.scope?.includeUnrelatedSchemas, false);
  for (const field of ['sharedWrites', 'outboundNetwork', 'docker', 'http',
    'accountsCreated', 'rolesCreated', 'processesStarted']) {
    assert.equal(plan.scope[field], false, `forbidden scope: ${field}`);
  }
  assert.ok(plan.scope.maxMemoryBytes > 0 && plan.scope.maxMemoryBytes <= 2 * 1024 ** 3);
  assert.ok(plan.scope.maxCpuPercent > 0 && plan.scope.maxCpuPercent <= 200);
  assert.ok(plan.scope.maxDiskBytes > 0 && plan.scope.maxDiskBytes <= 2 * 1024 ** 3);
  for (const limit of ['maxMemoryBytes', 'maxCpuPercent', 'maxDiskBytes']) {
    assert.ok(Number.isSafeInteger(plan.scope[limit]), 'resource limits must be integers');
  }
  exactKeys(plan.nativeInitialization, ['properties', 'datasource', 'credentials',
    'login', 'allNativePersonSeeds', 'preconditions'], 'manual seed SQL or extra startup commands are forbidden');
  exactKeys(plan.nativeInitialization.properties, ['spring.liquibase.enabled',
    'spring.datasource.isSyncDBSchema', 'spring.datasource.defaultSchema',
    'ibiz.auth.passwordStorageMode', 'ibiz.auth.passwordEncryptMode'],
  'unreviewed connection/configuration overrides are forbidden');
  assert.equal(plan.nativeInitialization?.properties?.['spring.liquibase.enabled'], 'true');
  assert.equal(plan.nativeInitialization?.properties?.['spring.datasource.isSyncDBSchema'], 'true');
  assert.equal(plan.nativeInitialization?.properties?.['spring.datasource.defaultSchema'], '<exact fresh owned UAA schema>');
  assert.equal(plan.nativeInitialization?.properties?.['ibiz.auth.passwordStorageMode'], 'sm3');
  assert.equal(plan.nativeInitialization?.properties?.['ibiz.auth.passwordEncryptMode'], 'none');
  assert.equal(plan.nativeInitialization.datasource, planFacts.datasource);
  assert.equal(plan.nativeInitialization.credentials, planFacts.credentials);
  assert.equal(plan.nativeInitialization.preconditions, planFacts.preconditions);
  assert.deepEqual(plan.nativeInitialization?.login,
    { method: 'POST', route: '/v7/login', fields: ['loginname', 'password'], omitDcForRootSeed: true });
  assert.ok(Number.isSafeInteger(plan.nativeInitialization.allNativePersonSeeds)
    && plan.nativeInitialization.allNativePersonSeeds > 0);
  assert.ok(Array.isArray(plan.stages) && plan.stages.length >= 6);
  assert.ok(plan.executionGates?.length >= 6);
  exactKeys(plan.rollback, ['sharedRollbackNeeded', 'action', 'preservePriorReceipts',
    'liquibaseRollbackAssumed'], 'unknown rollback operations are forbidden');
  assert.equal(plan.rollback?.sharedRollbackNeeded, false);
  assert.equal(plan.rollback?.preservePriorReceipts, true);
  assert.equal(plan.rollback?.liquibaseRollbackAssumed, false);
  return true;
}

export function inspectOwnedScopedAdminBootstrap({ output } = {}) {
  assert.ok(output, 'a fresh private output directory is required');
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^scoped-admin-bootstrap-plan-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'existing receipts must be preserved');
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = {
    contract: 'owned-scoped-admin-bootstrap-inspection-v1',
    status: 'FAILED-READONLY-PROBE',
    startedAt: new Date().toISOString(),
    sharedWrites: false,
    databaseExecuted: false,
    httpExecuted: false,
    accountsCreated: false,
    rolesCreated: false,
    jvmProbeAttempts: 0,
    servicesStarted: false,
    priorReceiptsModified: false,
    inspector: {
      path: path.relative(workspace, filename),
      sha256: sha256(fs.readFileSync(filename)),
      nativeProbeSourceSha256: sha256(probeSource),
    },
  };
  try {
    for (const [name, relative] of Object.entries(inputs)) {
      assert.ok(fs.existsSync(path.join(workspace, relative)), `retained ${name} input is missing`);
    }
    const javaManifest = JSON.parse(fs.readFileSync(path.join(workspace, inputs.javaManifest)));
    assert.ok(Array.isArray(javaManifest), 'retained JDK manifest format changed');
    const javaRoot = path.dirname(path.dirname(path.join(workspace, inputs.java)));
    assert.ok(javaManifest.some(item => item.path === 'bin/java'),
      'retained JDK manifest lacks the Java entry');
    for (const item of javaManifest) {
      assert.ok(!path.isAbsolute(item.path) && !item.path.split('/').includes('..'));
      assert.ok(digestPattern.test(item.sha256));
      assert.equal(sha256(fs.readFileSync(path.join(javaRoot, item.path))), item.sha256,
        'retained JDK manifest input differs');
    }
    report.jdkManifest = { entries: javaManifest.length, allMatched: true };
    const provenance = JSON.parse(fs.readFileSync(path.join(workspace, inputs.provenance)));
    report.provenance = {
      classification: provenance.classification,
      sourceAuthenticityVerified: provenance.sourceAuthenticityVerified,
      nativeAcceptance: provenance.nativeAcceptance,
      sha256: sha256(fs.readFileSync(path.join(workspace, inputs.provenance))),
    };
    report.retainedClone = retainedCloneInventory();
    report.inputs = Object.fromEntries(Object.entries(inputs)
      .filter(([, relative]) => fs.statSync(path.join(workspace, relative)).isFile())
      .map(([name, relative]) => [name, {
        path: relative, sha256: sha256(fs.readFileSync(path.join(workspace, relative))),
      }]));
    const binaryReceipt = JSON.parse(fs.readFileSync(path.join(workspace, inputs.binaryReceipt)));
    const mysqlEntry = binaryReceipt.mysql.inputs.find(item => item.path.endsWith('/mysql/bin/mysqld'));
    const redisEntry = binaryReceipt.redis.inputs.find(item => item.path.endsWith('/redis-server'));
    assert.equal(report.inputs.mysqlBinary.sha256, mysqlEntry?.sha256,
      'retained MySQL binary differs from its existing owned-stack receipt');
    assert.equal(report.inputs.redisBinary.sha256, redisEntry?.sha256,
      'retained Redis binary differs from its existing owned-stack receipt');
    report.retainedBinaries = { mysqlReceiptMatches: true, redisReceiptMatches: true, servicesStarted: false };
    const index = runPrivate(directory, 'read-classpath', '/usr/bin/unzip',
      ['-p', path.join(workspace, inputs.archive), 'BOOT-INF/classpath.idx']).stdout;
    const lines = index.trim().split('\n');
    const names = lines.map(line => {
      const match = line.match(/^- "BOOT-INF\/lib\/([A-Za-z0-9_.-]+\.jar)"$/);
      assert.ok(match, 'invalid native classpath index line');
      return match[1];
    });
    assert.equal(new Set(names).size, names.length, 'duplicate native dependency entry');
    const classpath = names.map(name => path.join(workspace, inputs.dependencies, name)).join(':');
    privateWrite(directory, 'InspectNativeBootstrap.groovy', probeSource);
    const namespaceArgs = [
      '--unshare-all', '--die-with-parent', '--new-session',
      '--ro-bind', '/', '/', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
      '--bind', directory, directory, '--chdir', directory,
    ];
    const javaArgs = [
      '-Xmx512m', `-Duser.home=${directory}`, '-Djava.io.tmpdir=/tmp',
      '-Dcom.sun.xml.bind.v2.bytecode.ClassTailor.noOptimize=true',
      '-cp', classpath, 'groovy.ui.GroovyMain', path.join(directory, 'InspectNativeBootstrap.groovy'),
      workspace, directory, inputs.schema, inputs.config,
    ];
    report.jvmProbeAttempts += 1;
    runPrivate(directory, 'native-probe', '/usr/bin/bwrap',
      [...namespaceArgs, path.join(workspace, inputs.java), ...javaArgs]);
    const evidencePath = path.join(directory, 'native-evidence.private.json');
    fs.chmodSync(evidencePath, 0o600);
    const evidence = JSON.parse(fs.readFileSync(evidencePath));
    validateBootstrapEvidence(evidence);
    const plan = createBootstrapPlan(evidence);
    validateBootstrapPlan(plan);
    privateWrite(directory, 'bootstrap-plan.private.json', plan);
    const nativeClasses = ['cn.ibizlab.util.config.LiquibaseConfiguration',
      'cn.ibizlab.core.authentication.service.impl.AuthUserServiceImpl'];
    runPrivate(directory, 'native-bytecode', '/usr/bin/bwrap', [...namespaceArgs,
      path.join(path.dirname(path.join(workspace, inputs.java)), 'javap'),
      '-c', '-p', '-v', '-classpath', classpath, ...nativeClasses]);
    report.evidence = {
      changeSets: evidence.nativeParser.changeSets,
      dependencies: evidence.dependencies.length,
      resources: evidence.resources.length,
      nativeSeedGraphPassed: true,
      nativePasswordEncoderPassed: true,
      schemaDdlCompatibleWithInitialSeed: true,
      sqlPreconditionsEvaluated: false,
      roleMemberEnabledInSnapshot: evidence.schema.roleMemberEnabledInSnapshot,
      directMasterReplayReady: evidence.schema.directMasterReplayReady,
      retainedConstraintGaps: evidence.schema.directReplayBlockers.length,
      nativeMysqlStatementsParsed: evidence.schema.nativeEmptySchema.offlineMysql.statementsParsed,
      credentialValuesReported: false,
      nativeBootstrapExists: true,
      bootstrapExecuted: false,
      nativeLoginAccepted: false,
      restrictedAdministrationAccepted: false,
    };
    report.plan = { file: 'bootstrap-plan.private.json', executionGates: plan.executionGates };
    report.status = 'PASS-READONLY-NATIVE-BOOTSTRAP-PLAN';
  } catch (error) {
    report.failure = error.message;
  } finally {
    report.finishedAt = new Date().toISOString();
    privateWrite(directory, 'report.private.json', report);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } } });
    const report = inspectOwnedScopedAdminBootstrap({ output: values.output });
    console.log(JSON.stringify({
      status: report.status,
      nativeBootstrapExists: report.evidence?.nativeBootstrapExists ?? null,
      bootstrapExecuted: false,
      httpExecuted: false,
      report: path.join(path.resolve(values.output), 'report.private.json'),
    }, null, 2));
    if (report.status !== 'PASS-READONLY-NATIVE-BOOTSTRAP-PLAN') process.exitCode = 1;
  } catch {
    console.error('Bootstrap plan inspection failed before private receipt creation.');
    process.exitCode = 1;
  }
}
