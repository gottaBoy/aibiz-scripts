#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');

export const EMPLOYEE_CACHE_PATTERN = 'ibiz-cloud-clouddata-*--Employee';
export const ORIGINAL_PERSON_SOURCE_SHA256 =
  'adbbac30ebf8ed7b41a3f6adaf8a872b0709ca1c2222d4e20b25b5d204680c2a';
export const CANDIDATE_PERSON_SOURCE_SHA256 =
  '4305994dc80d73866e96145906379c5bd1b66d738eb57f2539277dbbc2e21bba';
export const CURRENT_UAA_IMAGE_SHA256 =
  'sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c';
export const CURRENT_ALLINONE_IMAGE_SHA256 =
  'sha256:0823e8b5dd2b48f900253ccfc27dbafb4d4ca1b9217881249b58b07c3f203a90';
export const NATIVE_UAA_DEPENDENCY_ROOT =
  '.artifacts/standalone-uaa-source-runtime/runtime-Cj0kPo/image-application';
export const NATIVE_JAVA_ROOT =
  '.artifacts/local-java-toolchain-20261122-r1/openjdk';
export const CURRENT_OPERATOR_EVIDENCE = Object.freeze({
  path: '.artifacts/current-operator-directory-20261129-r3/report.private.json',
  sha256: '61ede4cd40394420a42eb462244ba5095fad14b2417b5ab4e8c90129f1756343',
  observedResponses: 4,
  observedCounts: [9, 9, 1, 9],
  status: 'FAILED-CURRENT-DIRECTORY-CONTENT',
});

export const OPERATOR_SOURCE_PATHS = Object.freeze([
  'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/ad/service/impl/SysPersonServiceImpl.java',
  'ibiz-service-hub/libs/ibiz-cloud-conf-core/src/main/java/net/ibizsys/central/cloud/conf/core/cloudutil/CloudConfUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-saas-core/src/main/java/net/ibizsys/central/cloud/saas/core/cloudutil/CloudSaaSUtilRuntimeBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-saas-ebsx/src/main/java/net/ibizsys/central/cloud/saas/ebsx/cloudutil/EBSXCloudSaaSUtilRuntime.java',
  'ibiz-service-hub/ibiz-ebsx-runtime/src/main/resources/sysmodel/saas-ebsx/PSMODULES/ou/PSDATAENTITIES/Employee/PSDEDATAQUERIES/Default/PSDEDQCODES/MYSQL5.json',
]);

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;

function readSource(root, sourcePath) {
  const filename = path.join(root, sourcePath);
  const bytes = fs.readFileSync(filename);
  return { path: sourcePath, bytes, text: bytes.toString('utf8'), sha256: sha256(bytes) };
}

function methodBlock(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `Missing reviewed method: ${signature}`);
  const open = source.indexOf('{', start);
  assert.ok(open >= 0, `Missing method body: ${signature}`);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = open; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === '\'') {
      quote = character;
      continue;
    }
    if (character === '{') depth += 1;
    if (character === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail(`Unclosed method body: ${signature}`);
}

function count(text, fragment) {
  return text.split(fragment).length - 1;
}

function lineOf(source, fragment) {
  const index = source.indexOf(fragment);
  return index < 0 ? null : source.slice(0, index).split('\n').length;
}

function cacheClearStatement(indent = '            ') {
  return `${indent}CacheStore.getInstance().clearL2ByPattern("${EMPLOYEE_CACHE_PATTERN}");`;
}

const nativeLifecycleProbe = String.raw`
import groovy.json.JsonOutput
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Method
import java.lang.reflect.Proxy
import cn.ibizlab.core.ad.domain.SysOrganizationalRole
import cn.ibizlab.core.ad.domain.SysPerson
import cn.ibizlab.core.ad.mapper.SysPersonMapper
import cn.ibizlab.core.ad.service.SysMemberService
import cn.ibizlab.core.ad.service.SysOrganizationalRoleService
import cn.ibizlab.core.authorization.domain.SysRole
import cn.ibizlab.core.authorization.service.SysRoleMemberService
import cn.ibizlab.core.authorization.service.SysRoleService
import cn.ibizlab.core.ad.service.impl.SysPersonServiceImpl
import cn.ibizlab.util.common.CacheStore
import cn.ibizlab.util.security.SpringContextHolder
import org.springframework.context.ApplicationContext

class RecordingCacheStore extends CacheStore {
  List<String> calls = []
  List<String> eventTrace = []
  boolean fail = false
  @Override
  void clearL2ByPattern(String pattern) {
    calls << pattern
    eventTrace << 'cache.clear'
    if (fail) throw new IllegalStateException('cache-failure')
  }
}

def primitiveDefault = { Class type ->
  if (!type.isPrimitive()) return null
  if (type == boolean.class) return false
  if (type == byte.class) return (byte) 0
  if (type == short.class) return (short) 0
  if (type == int.class) return 0
  if (type == long.class) return 0L
  if (type == float.class) return 0.0f
  if (type == double.class) return 0.0d
  if (type == char.class) return (char) 0
  return null
}

def proxy = { Class type, Closure body ->
  Proxy.newProxyInstance(type.classLoader, [type] as Class[],
    ({ Object owner, Method method, Object[] args ->
      def result = body.call(method, args ?: [])
      result == null && method.returnType.isPrimitive()
        ? primitiveDefault(method.returnType) : result
    } as InvocationHandler))
}

def field = { Object target, String name, Object value ->
  Class current = target.class
  while (current != null) {
    try {
      def declared = current.getDeclaredField(name)
      declared.accessible = true
      declared.set(target, value)
      return
    } catch (NoSuchFieldException ignored) {
      current = current.superclass
    }
  }
  throw new NoSuchFieldException(name)
}

def runScenario = { String scenario ->
  def events = []
  def cache = new RecordingCacheStore()
  cache.eventTrace = events
  cache.init()
  def state = [
    insert: 1, update: 1, delete: 1,
    insertFailure: false, updateFailure: false, deleteFailure: false,
  ]
  def mapper = proxy(SysPersonMapper) { Method method, Object[] args ->
    def name = method.name
    if (['insert', 'update', 'delete', 'deleteBySQL', 'selectEntity'].contains(name)) {
      events << ("dao." + name)
    }
    if (name == 'insert') {
      if (state.insertFailure) throw new IllegalStateException('dao-failure')
      return state.insert
    }
    if (name == 'update') {
      if (state.updateFailure) throw new IllegalStateException('dao-failure')
      return state.update
    }
    if (name == 'delete') {
      if (state.deleteFailure) throw new IllegalStateException('dao-failure')
      return state.delete
    }
    if (name == 'deleteBySQL') return true
    if (name == 'selectEntity') return args[0]
    return null
  }
  def role = new SysOrganizationalRole()
    .setId('native-role').setName('Native role')
    .setOrganizationId('native-org').setDc('native-tenant')
  def orgRole = proxy(SysOrganizationalRoleService) { Method method, Object[] args ->
    if (method.name == 'getById') {
      events << 'role.getById'
      return role
    }
    return null
  }
  def roles = proxy(SysRoleService) { Method method, Object[] args ->
    if (method.name == 'all') {
      events << 'role.all'
      return [new SysRole().setAuthority('ROLE_USERS')]
    }
    return null
  }
  def roleMembers = proxy(SysRoleMemberService) { Method method, Object[] args ->
    if (method.name == 'count') {
      events << 'roleMember.count'
      return 0L
    }
    if (method.name == 'create') {
      events << 'roleMember.create'
      return true
    }
    if (method.name == 'remove') {
      events << 'roleMember.remove'
      return true
    }
    return null
  }
  def members = proxy(SysMemberService) { Method method, Object[] args ->
    if (method.name == 'saveByPerson') {
      events << 'member.saveByPerson'
      return true
    }
    if (method.name == 'removeByPersonId') {
      events << 'member.removeByPersonId'
      return true
    }
    if (method.name == 'findByPersonId') {
      events << 'member.findByPersonId'
      return []
    }
    return null
  }
  def service = new SysPersonServiceImpl()
  field(service, 'baseMapper', mapper)
  field(service, 'sysOrganizationalRoleService', orgRole)
  field(service, 'sysRoleService', roles)
  field(service, 'roleMemberService', roleMembers)
  field(service, 'sysRoleMemberService', roleMembers)
  field(service, 'sysMemberService', members)
  field(service, 'passwordStorageMode', 'none')
  field(service, 'defaultPassword', 'unused')
  def context = proxy(ApplicationContext) { Method method, Object[] args ->
    if (method.name == 'getBean' && args?.length == 1 && args[0] instanceof Class) return service
    return null
  }
  new SpringContextHolder().setApplicationContext(context)
  def person = {
    new SysPerson().setId('native-person').setUid('native-login')
      .setDisplayName('Native person').setUserPassword('native-password')
      .setOrganizationalRoleId('native-role').setEnabled(1).setStatus('1')
  }
  def invoke = { String operation, Closure action ->
    try {
      def value = action.call()
      return [operation: operation, outcome: 'return', value: value]
    } catch (Throwable error) {
      return [operation: operation, outcome: 'throw',
        exception: error.class.name, message: error.message]
    }
  }
  def result
  switch (scenario) {
    case 'create-success':
      result = invoke('create') { service.create(person()) }
      break
    case 'create-false':
      state.insert = 0
      result = invoke('create') { service.create(person()) }
      break
    case 'create-exception':
      state.insertFailure = true
      result = invoke('create') { service.create(person()) }
      break
    case 'create-cache-exception':
      cache.fail = true
      result = invoke('create') { service.create(person()) }
      break
    case 'update-success':
      result = invoke('update') { service.update(person()) }
      break
    case 'disable-update':
      result = invoke('freeze') { service.freeze(person()) }
      break
    case 'remove-success':
      result = invoke('remove') { service.remove(person()) }
      break
    case 'remove-false':
      state.delete = 0
      result = invoke('remove') { service.remove(person()) }
      break
    case 'remove-exception':
      state.deleteFailure = true
      result = invoke('remove') { service.remove(person()) }
      break
    case 'remove-cache-exception':
      cache.fail = true
      result = invoke('remove') { service.remove(person()) }
      break
    default:
      throw new IllegalArgumentException("unknown-scenario:\${scenario}")
  }
  [
    scenario: scenario, result: result, events: events, cacheCalls: cache.calls,
    cachePattern: '${EMPLOYEE_CACHE_PATTERN}',
    classOrigin: SysPersonServiceImpl.protectionDomain.codeSource.location.toString(),
    declaredMethods: ['create', 'update', 'remove'].collectEntries { name ->
      [name, SysPersonServiceImpl.declaredMethods.findAll { it.name == name }
        .collect { it.toGenericString() }]
    },
    nativeClass: SysPersonServiceImpl.name,
  ]
}

def scenarios = args.toList()
def rows = scenarios.collect { runScenario(it) }
println JsonOutput.toJson([
  contract: 'native-sysperson-create-update-remove-old-new-v1',
  nativeClass: SysPersonServiceImpl.name,
  scenarios: rows,
  noDatabase: true,
  noHttp: true,
  sharedRuntimeModified: false,
])
`;

/**
 * Produce the narrow maintained-source candidate without touching the source
 * checkout. The caller owns the candidate output and can review its hash.
 */
export function applyEmployeeInvalidationCorrection(source) {
  assert.equal(typeof source, 'string');
  assert.equal(sha256(Buffer.from(source)), ORIGINAL_PERSON_SOURCE_SHA256,
    'Only the reviewed original SysPersonServiceImpl source may be transformed');
  const create = methodBlock(source, 'public boolean create(SysPerson et)');
  const remove = methodBlock(source, 'public boolean remove(SysPerson et)');
  assert.equal(count(create, EMPLOYEE_CACHE_PATTERN), 0,
    'Create source already contains the correction');
  assert.equal(count(remove, EMPLOYEE_CACHE_PATTERN), 0,
    'Remove source already contains the correction');
  assert.equal(count(create, '            this.init(et);\n            return true;'), 1,
    'Create success branch changed; refuse an ambiguous patch');
  assert.equal(count(remove, '        return super.remove(et);'), 1,
    'Remove success branch changed; refuse an ambiguous patch');

  let corrected = source.replace(
    '            this.init(et);\n            return true;',
    `            this.init(et);\n${cacheClearStatement()}\n            return true;`,
  );
  corrected = corrected.replace(
    '        return super.remove(et);',
    `        boolean removed = super.remove(et);\n        if (removed) {\n${cacheClearStatement('            ')}\n        }\n        return removed;`,
  );
  assert.equal(count(corrected, EMPLOYEE_CACHE_PATTERN),
    count(source, EMPLOYEE_CACHE_PATTERN) + 2);
  assert.equal(sha256(Buffer.from(corrected)), CANDIDATE_PERSON_SOURCE_SHA256,
    'Correction changed outside the reviewed create/remove replacements');
  assert.equal(methodBlock(corrected, 'public boolean update(SysPerson et)'),
    methodBlock(source, 'public boolean update(SysPerson et)'),
    'Correction changed the existing update method');
  return corrected;
}

function sourceFacts(files) {
  const byPath = new Map(files.map(file => [file.path, file.text]));
  const person = byPath.get(OPERATOR_SOURCE_PATHS[0]);
  const conf = byPath.get(OPERATOR_SOURCE_PATHS[1]);
  const saas = byPath.get(OPERATOR_SOURCE_PATHS[2]);
  const ebsx = byPath.get(OPERATOR_SOURCE_PATHS[3]);
  const model = JSON.parse(byPath.get(OPERATOR_SOURCE_PATHS[4]));
  const create = methodBlock(person, 'public boolean create(SysPerson et)');
  const update = methodBlock(person, 'public boolean update(SysPerson et)');
  const remove = methodBlock(person, 'public boolean remove(SysPerson et)');

  assert.match(person, /import cn\.ibizlab\.util\.common\.CacheStore;/);
  assert.match(create, /if \(!super\.create\(et\)\) \{\s*return false;/);
  assert.match(create, /this\.init\(et\);\s*return true;/);
  assert.match(update, new RegExp(`CacheStore\\.getInstance\\(\\)\\.clearL2ByPattern\\("${EMPLOYEE_CACHE_PATTERN.replaceAll('*', '\\*')}"\\)`));
  assert.match(remove, /this\.sysRoleMemberService\.remove\(/);
  assert.match(remove, /return super\.remove\(et\);/);
  assert.match(conf, /getEmployeesByOrg\(EmployeeContext\.getCurrentMust\(\)\.getOrgid\(\)\)/);
  assert.match(conf, /codeItem\.setValue\(employee\.getUserId\(\)\)/);
  assert.match(conf, /codeItem\.setText\(employee\.getPersonName\(\)\)/);
  assert.match(saas, /CloudCacheTagUtils\.getCloudDataCat\(iEmployeeContext\.getTenant\(\), Employee\.class\.getSimpleName\(\)\)/);
  assert.match(saas, /\.tags\("org", strOrgId\)/);
  assert.match(ebsx, /\.eq\(IEmployeeService\.FIELD_ORGID, strOrgId\)/);
  assert.match(ebsx, /employeeService\.selectDefault\(searchContextDTO\)/);
  assert.equal(model.getPSDEDataQueryCodeConds?.[0]?.customCond, 't1.ENABLE = 1');
  assert.match(model.queryCode, /t1\.ORGANIZATION_ID as ORGID/);
  assert.match(model.queryCode, /t1\.ENABLED as ENABLE/);
  assert.match(model.queryCode, /FROM sys_person t1/);

  return {
    person: {
      create: {
        line: lineOf(person, 'public boolean create(SysPerson et)'),
        successInvalidation: create.includes(EMPLOYEE_CACHE_PATTERN),
        failureReturnPreserved: create.includes('return false;'),
      },
      update: {
        line: lineOf(person, 'public boolean update(SysPerson et)'),
        invalidationPattern: EMPLOYEE_CACHE_PATTERN,
        invalidatesEmployeeCache: update.includes(EMPLOYEE_CACHE_PATTERN),
      },
      remove: {
        line: lineOf(person, 'public boolean remove(SysPerson et)'),
        successInvalidation: remove.includes(EMPLOYEE_CACHE_PATTERN),
        directRoleCleanupPreserved: remove.includes('sysRoleMemberService.remove('),
        returnPreserved: remove.includes('return super.remove(et);'),
      },
    },
    servedPath: {
      codeList: {
        source: OPERATOR_SOURCE_PATHS[1],
        usesCurrentOrganization: true,
        mapsValueToUserId: true,
        mapsTextToPersonName: true,
      },
      employeeCache: {
        source: OPERATOR_SOURCE_PATHS[2],
        tenantScopedCategory: true,
        organizationTag: true,
      },
      employeeQuery: {
        source: OPERATOR_SOURCE_PATHS[3],
        selectsDefaultEmployeeQuery: true,
        organizationPredicate: true,
      },
      model: {
        source: OPERATOR_SOURCE_PATHS[4],
        enabledPredicate: model.getPSDEDataQueryCodeConds[0].customCond,
        derivesOrgIdFrom: 'sys_person.ORGANIZATION_ID',
        derivesEnabledFrom: 'sys_person.ENABLED',
      },
    },
  };
}

export function inspectCurrentOperatorSource(root = workspace) {
  const files = OPERATOR_SOURCE_PATHS.map(sourcePath => readSource(root, sourcePath));
  assert.equal(files[0].sha256, ORIGINAL_PERSON_SOURCE_SHA256,
    'Reviewed SysPersonServiceImpl source hash changed');
  const facts = sourceFacts(files);
  const person = files[0].text;
  const candidate = applyEmployeeInvalidationCorrection(person);
  assert.equal(sha256(Buffer.from(candidate)), sha256(Buffer.from(
    applyEmployeeInvalidationCorrection(person),
  )), 'Correction must be deterministic');
  return {
    contract: 'current-native-operator-source-correction-v1',
    status: facts.person.create.successInvalidation || facts.person.remove.successInvalidation
      ? 'SOURCE_ALREADY_CONTAINS_CORRECTION'
      : 'SOURCE_CANDIDATE_REQUIRED',
    sourceProvenance: 'standalone-uaa/source is maintained/reconstructed source; runtime deployment hash remains separate',
    sourceBindings: files.map(file => ({
      path: file.path, bytes: file.bytes.length, sha256: file.sha256,
    })),
    facts,
    correction: {
      target: OPERATOR_SOURCE_PATHS[0],
      originalSha256: ORIGINAL_PERSON_SOURCE_SHA256,
      candidateSha256: CANDIDATE_PERSON_SOURCE_SHA256,
      changedMethods: ['create', 'remove'],
      employeeCachePattern: EMPLOYEE_CACHE_PATTERN,
      candidateBytes: Buffer.byteLength(candidate),
      candidateSha256: sha256(Buffer.from(candidate)),
      createPlacement: 'after this.init(et) and only after super.create(et) succeeds',
      removePlacement: 'after super.remove(et) reports true',
      failedCreateReturnPreserved: true,
      failedRemoveReturnPreserved: true,
      notificationOutputUntouched: true,
    },
    evidenceBinding: CURRENT_OPERATOR_EVIDENCE,
    deployment: {
      candidateWritten: false,
      productionSourceChanged: false,
      sharedRuntimeModified: false,
      deployed: false,
      notificationAcceptance: false,
    },
  };
}

function regularFiles(directory) {
  const result = [];
  const visit = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const filename = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Symlink dependency refused: ${filename}`);
      if (entry.isDirectory()) visit(filename);
      else if (entry.isFile()) result.push(filename);
      else throw new Error(`Non-regular dependency refused: ${filename}`);
    }
  };
  visit(directory);
  return result.sort();
}

function nativeDependencyInputs(root) {
  const dependencyRoot = path.join(root, NATIVE_UAA_DEPENDENCY_ROOT);
  const javaRoot = path.join(root, NATIVE_JAVA_ROOT);
  assert.equal(fs.realpathSync(dependencyRoot), dependencyRoot);
  assert.equal(fs.realpathSync(javaRoot), javaRoot);
  const roots = ['third-party', 'starters', 'packages'].map(name => path.join(dependencyRoot, name));
  const jars = roots.flatMap(regularFiles).filter(filename => filename.endsWith('.jar'));
  assert.equal(jars.length, 267, 'The reviewed UAA dependency set changed');
  const java = path.join(javaRoot, 'bin/java');
  const javac = path.join(javaRoot, 'bin/javac');
  assert.equal(fs.realpathSync(java), java);
  assert.equal(fs.realpathSync(javac), javac);
  return {
    dependencyRoot: path.relative(root, dependencyRoot),
    dependencyRootSha256: sha256(Buffer.from(jars.map(filename =>
      `${path.relative(root, filename)}\t${sha256(fs.readFileSync(filename))}\n`).join(''))),
    jars: jars.map(filename => ({
      path: path.relative(root, filename),
      sha256: sha256(fs.readFileSync(filename)),
      bytes: fs.statSync(filename).size,
    })),
    java: { path: path.relative(root, java), sha256: sha256(fs.readFileSync(java)) },
    javac: { path: path.relative(root, javac), sha256: sha256(fs.readFileSync(javac)) },
    classpath: jars.map(filename => path.resolve(filename)).join(path.delimiter),
  };
}

function nativeCommand({ executable, args, phase, cwd, output, write }) {
  const result = spawnSync(executable, args, {
    cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = write(`${phase}.stdout.private.log`, Buffer.from(result.stdout ?? ''));
  const stderr = write(`${phase}.stderr.private.log`, Buffer.from(result.stderr ?? ''));
  assert.equal(result.error, undefined, `${phase} failed to spawn`);
  assert.equal(result.signal, null, `${phase} terminated by signal`);
  assert.equal(result.status, 0, `${phase} returned ${result.status}`);
  return {
    phase, executable: path.relative(cwd, executable), args, status: result.status,
    stdout, stderr,
  };
}

function verifyNativeVariant(report, variant, expectedClassOrigin) {
  assert.equal(variant.nativeClass, 'cn.ibizlab.core.ad.service.impl.SysPersonServiceImpl');
  const origin = variant.scenarios[0].classOrigin;
  const classOrigin = origin.startsWith('file:')
    ? fileURLToPath(origin) : origin;
  assert.equal(path.resolve(classOrigin), path.resolve(expectedClassOrigin));
  const rows = Object.fromEntries(variant.scenarios.map(row => [row.scenario, row]));
  for (const name of ['create-success', 'update-success', 'disable-update', 'remove-success']) {
    assert.equal(rows[name].result.outcome, 'return', `${variant.name}:${name} must return`);
    const expected = ['update-success', 'disable-update'].includes(name)
      || (variant.name === 'candidate' && ['create-success', 'remove-success'].includes(name))
      ? [EMPLOYEE_CACHE_PATTERN] : [];
    assert.deepEqual(rows[name].cacheCalls, expected,
      `${variant.name}:${name} cache invalidation`);
  }
  for (const name of ['create-false', 'remove-false']) {
    assert.equal(rows[name].result.outcome, 'return', `${variant.name}:${name} must return false`);
    assert.equal(rows[name].result.value, false);
    assert.deepEqual(rows[name].cacheCalls, []);
  }
  for (const name of ['create-exception', 'remove-exception']) {
    assert.equal(rows[name].result.outcome, 'throw');
    assert.equal(rows[name].result.exception, 'java.lang.IllegalStateException');
    assert.equal(rows[name].result.message, 'dao-failure');
    assert.deepEqual(rows[name].cacheCalls, []);
  }
  for (const name of ['create-cache-exception', 'remove-cache-exception']) {
    if (variant.name === 'candidate') {
      assert.equal(rows[name].result.outcome, 'throw');
      assert.equal(rows[name].result.exception, 'java.lang.IllegalStateException');
      assert.equal(rows[name].result.message, 'cache-failure');
      assert.deepEqual(rows[name].cacheCalls, [EMPLOYEE_CACHE_PATTERN]);
    } else {
      assert.equal(rows[name].result.outcome, 'return');
      assert.equal(rows[name].result.value, true);
      assert.deepEqual(rows[name].cacheCalls, []);
    }
  }
  const removeEvents = rows['remove-success'].events;
  assert.ok(removeEvents.indexOf('roleMember.remove') >= 0);
  assert.ok(removeEvents.indexOf('member.removeByPersonId') > removeEvents.indexOf('roleMember.remove'));
  assert.ok(removeEvents.indexOf('dao.delete') > removeEvents.indexOf('member.removeByPersonId'));
  if (variant.name === 'candidate') {
    assert.equal(removeEvents.at(-1), 'cache.clear');
  } else {
    assert.notEqual(removeEvents.at(-1), 'cache.clear');
  }
}

export function executeNativeSourceComparison({ root = workspace, output, candidatePath }) {
  const directory = path.resolve(output);
  const write = (relative, bytes) => writePrivate(directory, relative, bytes);
  const inputs = nativeDependencyInputs(root);
  const emptySourcepath = path.join(directory, 'native/empty-sourcepath');
  const oldClasses = path.join(directory, 'native/old-classes');
  const candidateClasses = path.join(directory, 'native/candidate-classes');
  fs.mkdirSync(emptySourcepath, { recursive: true, mode: 0o700 });
  fs.mkdirSync(oldClasses, { recursive: true, mode: 0o700 });
  fs.mkdirSync(candidateClasses, { recursive: true, mode: 0o700 });
  const javac = path.join(root, inputs.javac.path);
  const oldSource = path.join(root, OPERATOR_SOURCE_PATHS[0]);
  const candidate = path.resolve(candidatePath);
  assert.equal(fs.realpathSync(candidate), candidate);
  assert.equal(sha256(fs.readFileSync(candidate)), CANDIDATE_PERSON_SOURCE_SHA256);
  const commands = [];
  const compile = (name, source, classes) => {
    commands.push(nativeCommand({
      executable: javac,
      cwd: root,
      phase: `${name}-compile`,
      output: directory,
      write,
      args: ['--release', '17', '-encoding', 'UTF-8', '-proc:none', '-implicit:none',
        '-sourcepath', emptySourcepath, '-cp', inputs.classpath, '-d', classes, source],
    }));
  };
  compile('original', oldSource, oldClasses);
  compile('candidate', candidate, candidateClasses);
  const probe = write('native/native-lifecycle-probe.groovy', Buffer.from(nativeLifecycleProbe));
  const run = (name, classes) => {
    const classpath = [classes, inputs.classpath].join(path.delimiter);
    const scenarios = [
      'create-success', 'create-false', 'create-exception', 'create-cache-exception',
      'update-success', 'disable-update', 'remove-success', 'remove-false',
      'remove-exception', 'remove-cache-exception',
    ];
    const command = nativeCommand({
      executable: path.join(root, inputs.java.path),
      cwd: root,
      phase: `${name}-native-execute`,
      output: directory,
      write,
      args: ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false',
        '-cp', classpath, 'groovy.ui.GroovyMain', probe.path, ...scenarios],
    });
    const outputText = fs.readFileSync(command.stdout.path, 'utf8').trim();
    const parsed = JSON.parse(outputText.split('\n').at(-1));
    parsed.name = name;
    parsed.classDirectory = classes;
    return parsed;
  };
  const old = run('original', oldClasses);
  const candidateResult = run('candidate', candidateClasses);
  verifyNativeVariant({ ...old, name: 'original' }, old, oldClasses);
  verifyNativeVariant({ ...candidateResult, name: 'candidate' }, candidateResult, candidateClasses);
  return {
    contract: 'native-sysperson-create-update-remove-old-new-controlled-boundary-v1',
    status: 'PASS-NATIVE-COMPILE-AND-CONTROLLED-INVOCATION',
    dependency: {
      ...inputs,
      currentUaaImageSha256: CURRENT_UAA_IMAGE_SHA256,
      currentAllInOneImageSha256: CURRENT_ALLINONE_IMAGE_SHA256,
      classpathOrder: ['third-party', 'starters', 'packages'],
    },
    commands,
    probe: { path: probe, sha256: probe.sha256, bytes: probe.bytes },
    sourceOrigins: {
      original: { source: OPERATOR_SOURCE_PATHS[0], sha256: ORIGINAL_PERSON_SOURCE_SHA256 },
      candidate: { path: path.relative(root, candidate), sha256: CANDIDATE_PERSON_SOURCE_SHA256 },
    },
    original: old,
    candidate: candidateResult,
    boundary: {
      databaseWrites: false,
      httpRequests: false,
      sharedCacheOperations: false,
      daoIdentityRoleCacheDoublesOnly: true,
      actualNativeClassInvoked: true,
      javascriptLifecycleModelUsed: false,
      disablePhysicalEnabledMappingVerified: false,
      physicalDatabaseStateVerified: false,
    },
  };
}

function safeOutput(output) {
  const directory = path.isAbsolute(output) ? path.resolve(output) : path.resolve(workspace, output);
  assert.equal(path.dirname(directory), artifacts, 'Output must be a direct child of .artifacts');
  assert.match(path.basename(directory), /^current-operator-source-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Retain prior source candidates');
  fs.mkdirSync(directory, { mode: 0o700 });
  return directory;
}

function writePrivate(directory, relative, bytes) {
  const filename = path.join(directory, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
  return { path: filename, sha256: sha256(bytes), bytes: bytes.length };
}

export function writeCurrentOperatorSourceCandidate({
  root = workspace, output, executeNative = false,
}) {
  const directory = safeOutput(output);
  const report = inspectCurrentOperatorSource(root);
  const source = fs.readFileSync(path.join(root, OPERATOR_SOURCE_PATHS[0]));
  const candidate = applyEmployeeInvalidationCorrection(source.toString('utf8'));
  const candidateBinding = writePrivate(directory,
    'candidate/standalone-uaa/SysPersonServiceImpl.java', Buffer.from(candidate));
  report.correction.candidate = candidateBinding;
  report.sourceBindings = report.sourceBindings.map(binding => ({
    ...binding,
    snapshot: writePrivate(directory, `source/${binding.path}`, fs.readFileSync(
      path.join(root, binding.path),
    )),
  }));
  if (executeNative) {
    report.nativeComparison = executeNativeSourceComparison({
      root, output: directory, candidatePath: candidateBinding.path,
    });
    report.status = 'PASS-SOURCE-CANDIDATE-AND-NATIVE-CONTROLLED-BOUNDARY';
  } else {
    report.status = 'PASS-SOURCE-CORRECTION-CANDIDATE';
  }
  report.finishedAt = new Date().toISOString();
  const reportBinding = writePrivate(directory, 'report.private.json', Buffer.from(json(report)));
  return { ...report, output: directory, report: reportBinding };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.ok(process.argv.length === 3 || process.argv.length === 4,
    'Usage: node inspect-current-operator-source.mjs <output> [--native]');
  assert.ok(process.argv.length === 3 || process.argv[3] === '--native');
  const report = writeCurrentOperatorSourceCandidate({
    output: process.argv[2], executeNative: process.argv[3] === '--native',
  });
  console.log(JSON.stringify({
    status: report.status,
    sourceCount: report.sourceBindings.length,
    changedMethods: report.correction.changedMethods,
    candidateSha256: report.correction.candidateSha256,
    deployed: report.deployment.deployed,
    notificationAcceptance: report.deployment.notificationAcceptance,
  }));
}
