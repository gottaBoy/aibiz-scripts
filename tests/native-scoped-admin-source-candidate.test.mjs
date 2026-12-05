import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  allowedActions,
  baselineManifest,
  candidatePatches,
  compileAndExecuteCandidate,
  executeScopedAdminMatrix,
  forbiddenActions,
  prepareCandidate,
  applyTextPatches,
  javaHarnessSource,
  policySource,
  roleMemberQueries,
} from '../prepare-native-scoped-admin-source-candidate.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const privateOutput = () => resolve(root, '.artifacts',
  `scoped-admin-candidate-test-${randomUUID()}`);
const hash = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex');

test('candidate binds the existing native role-member organization column and reconstructed provenance', () => {
  const baseline = baselineManifest(root);
  assert.equal(baseline.provenance.classification,
    'independently-reconstructed-compatible-candidate-not-authenticated-original');
  assert.equal(baseline.provenance.selectedBuild.path.includes('.artifacts'), true);
  assert.ok(baseline.sourceHashes.roleMemberDomain.sha256.match(/^[a-f0-9]{64}$/));
  assert.ok(baseline.sourceHashes.roleMemberMapper.sha256.match(/^[a-f0-9]{64}$/));
  assert.ok(candidatePatches().some(patch => patch.path.endsWith('AuthPermissionEvaluator.java')));
  assert.ok(candidatePatches().some(patch => patch.path.endsWith('AuthUserServiceImpl.java')));
});

test('private candidate preparation applies deterministic native hook and guard patches', () => {
  const output = privateOutput();
  const before = {
    evaluator: hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java')),
    authUser: hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java')),
  };
  try {
    const receipt = prepareCandidate({ root, output });
    assert.equal(receipt.status, 'candidate-private-not-deployed');
    assert.equal(receipt.writes.productionSource, false);
    assert.equal(receipt.persistence.source, 'SYS_ROLE_MEMBER.ORGANIZATION_ID');
    assert.equal(receipt.persistence.newMigrationRequired, true);
    assert.equal(receipt.persistence.schemaEvidence.modelHasEnabled, true);
    assert.equal(receipt.persistence.schemaEvidence.physicalHasEnabled, false);
    assert.match(receipt.persistence.migrationPlan, /private cloned schema/);
    assert.equal(receipt.ownerTransfer.status, 'blocked');
    assert.equal(receipt.runtimeClassExecution.status, 'not-run');
    assert.ok(fs.existsSync(join(output, 'source', 'uaa-user/src/main/java/cn/ibizlab/util/security/ScopedOrganizationAdminPolicy.java')));
    const candidateEvaluator = join(output, 'source', 'uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java');
    const candidateText = fs.readFileSync(candidateEvaluator, 'utf8');
    assert.match(candidateText, /ScopedOrganizationAdminPolicy/);
    assert.match(candidateText, /scopedOrganizationAdminPolicy\.allows/);
    assert.equal(before.evaluator, hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java')));
    assert.equal(before.authUser, hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java')));
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

test('candidate matrix executes old and new native decisions across required controls', () => {
  const matrix = executeScopedAdminMatrix();
  assert.equal(matrix.status, 'candidate-matrix-passed');
  assert.equal(matrix.runtimeClassExecution, false);
  assert.equal(matrix.results.length, 13);
  for (const result of matrix.results) assert.equal(result.pass, true, result.name);
  const foreign = matrix.results.find(result => result.name === 'foreign-read');
  assert.equal(foreign.legacy, true);
  assert.equal(foreign.candidate, false);
  const owner = matrix.results.find(result => result.name === 'owner-transfer');
  assert.equal(owner.candidate, false);
  const revoked = matrix.results.find(result => result.name === 'same-token-revocation');
  assert.equal(revoked.candidate, false);
});

test('candidate permission vocabulary is explicit and excludes global authority bypasses', () => {
  assert.ok(allowedActions.includes('SysOrganization-Update'));
  assert.ok(allowedActions.includes('SysRoleMember-Create'));
  assert.ok(forbiddenActions.includes('SysRole-Create'));
  assert.ok(forbiddenActions.includes('SysPermission-Create'));
  assert.ok(!allowedActions.some(action => action.startsWith('SysRole-')));
  assert.ok(!allowedActions.some(action => action.startsWith('SysPermission-')));
});

test('native role-member DTO mapping round-trips the persisted enabled property', () => {
  const patch = candidatePatches().find(item =>
    item.path.endsWith('/apiSysRoleMemberDTOMapping.java'));
  assert.ok(patch, 'the existing mapper must be rebuilt with the candidate DTO/domain');
  const result = applyTextPatches(fs.readFileSync(join(root, 'standalone-uaa/source', patch.path), 'utf8'),
    patch.operations);
  assert.match(result, /sysRoleMember\.setEnabled\(arg0\.getEnabled\(\)\)/);
  assert.match(result, /sysRoleMemberDTO\.setEnabled\(arg0\.getEnabled\(\)\)/);
});

test('candidate output is deterministic and never writes source or runtime files', () => {
  const first = privateOutput();
  const second = privateOutput();
  try {
    const a = prepareCandidate({ root, output: first });
    const b = prepareCandidate({ root, output: second });
    assert.deepEqual(a.patchResults.map(item => [item.path, item.afterSha256]),
      b.patchResults.map(item => [item.path, item.afterSha256]));
    assert.deepEqual(a.sourceHashes, b.sourceHashes);
    assert.equal(a.writes.runtime, false);
    assert.equal(a.writes.database, false);
    assert.equal(a.writes.docker, false);
    assert.equal(a.writes.sharedConfig, false);
  } finally {
    fs.rmSync(first, { recursive: true, force: true });
    fs.rmSync(second, { recursive: true, force: true });
  }
});

test('output creation callback runs exactly once after exclusive creation before preparation', () => {
  const output = privateOutput();
  const defaultOutput = privateOutput();
  const calls = [];
  try {
    const baseline = prepareCandidate({ root, output: defaultOutput });
    const receipt = prepareCandidate({ root, output, onOutputCreated(created) {
      calls.push(created);
      assert.equal(created, output);
      assert.deepEqual(fs.readdirSync(created), []);
      assert.equal(fs.statSync(created).mode & 0o777, 0o700);
    } });
    assert.deepEqual(calls, [output]);
    assert.equal(receipt.status, 'candidate-private-not-deployed');
    assert.deepEqual(receipt.patchResults, baseline.patchResults);
    assert.deepEqual(receipt.sourceHashes, baseline.sourceHashes);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
    fs.rmSync(defaultOutput, { recursive: true, force: true });
  }
});

test('output creation callback proves ownership before a later deliberate preparation failure', () => {
  const base = privateOutput();
  fs.mkdirSync(base);
  fs.mkdirSync(join(base, '.artifacts'));
  const output = join(base, '.artifacts/partial');
  const calls = [];
  try {
    assert.throws(() => prepareCandidate({ root: base, output,
      onOutputCreated: created => { calls.push(created); } }), { code: 'ENOENT' });
    assert.deepEqual(calls, [output]);
    assert.deepEqual(fs.readdirSync(output), []);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('output creation callback does not adopt or alter preexisting output', () => {
  const output = privateOutput();
  fs.mkdirSync(output);
  fs.writeFileSync(join(output, 'preserved'), 'existing');
  let calls = 0;
  try {
    assert.throws(() => prepareCandidate({ root, output, onOutputCreated() { calls++; } }));
    assert.equal(calls, 0);
    assert.equal(fs.readFileSync(join(output, 'preserved'), 'utf8'), 'existing');
    assert.deepEqual(fs.readdirSync(output), ['preserved']);
  } finally { fs.rmSync(output, { recursive: true, force: true }); }
});

test('output creation callback rejects invalid callback or missing parent before creation', () => {
  for (const onOutputCreated of [null, true, {}, 'callback']) {
    const output = privateOutput();
    assert.throws(() => prepareCandidate({ root, output, onOutputCreated }), /synchronous function/);
    assert.equal(fs.existsSync(output), false);
  }
  const base = privateOutput(), output = join(base, '.artifacts/partial');
  let calls = 0;
  assert.throws(() => prepareCandidate({ root: base, output, onOutputCreated() { calls++; } }), { code: 'ENOENT' });
  assert.equal(calls, 0);
  assert.equal(fs.existsSync(base), false);
});

test('output creation callback failure propagates with owned partial output retained', () => {
  const output = privateOutput(), failure = new Error('controlled callback failure');
  try {
    assert.throws(() => prepareCandidate({ root, output, onOutputCreated() { throw failure; } }),
      value => value === failure);
    assert.deepEqual(fs.readdirSync(output), []);
  } finally { fs.rmSync(output, { recursive: true, force: true }); }
});

test('output creation callback refuses dangling output and a symlinked parent without adoption', () => {
  const base = privateOutput();
  fs.mkdirSync(base);
  const actual = join(base, 'actual');
  fs.mkdirSync(actual);
  fs.writeFileSync(join(actual, 'preserved'), 'unchanged');
  fs.symlinkSync(actual, join(base, '.artifacts'));
  let calls = 0;
  try {
    const output = join(base, '.artifacts/child');
    assert.throws(() => prepareCandidate({ root: base, output, onOutputCreated() { calls++; } }), /canonical/);
    assert.deepEqual(fs.readdirSync(actual), ['preserved']);
    const dangling = privateOutput();
    fs.symlinkSync(join(base, 'absent'), dangling);
    try {
      assert.throws(() => prepareCandidate({ root, output: dangling, onOutputCreated() { calls++; } }), { code: 'EEXIST' });
      assert(fs.lstatSync(dangling).isSymbolicLink());
    } finally { fs.unlinkSync(dangling); }
    assert.equal(calls, 0);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('output creation callback refuses asynchronous completion without preparing or removing output', () => {
  const output = privateOutput();
  try {
    assert.throws(() => prepareCandidate({ root, output, onOutputCreated: () => Promise.resolve() }),
      /complete synchronously/);
    assert.deepEqual(fs.readdirSync(output), []);
  } finally { fs.rmSync(output, { recursive: true, force: true }); }
});

function queryCandidate() {
  const patches = candidatePatches();
  const apply = suffix => {
    const patch = patches.find(row => row.path.endsWith(suffix));
    assert(patch, suffix);
    return applyTextPatches(fs.readFileSync(join(root, 'standalone-uaa/source', patch.path), 'utf8'), patch.operations);
  };
  return { resource: apply('/AbstractSysRoleMemberResource.java'), mapper: apply('/SysRoleMemberMapper.xml') };
}

test('query entries generated from actual resources admit every fetch before service invocation', () => {
  const { resource } = queryCandidate();
  assert.equal(roleMemberQueries.length, 6);
  for (const [route, action, method] of roleMemberQueries) {
    const at = resource.indexOf(`@PostMapping({"sys_role_members/${route}"})`);
    const start = resource.lastIndexOf('   @ApiOperation(', at);
    const end = resource.indexOf('\n   }', at);
    assert(at >= 0 && end > at);
    const block = resource.slice(start, end);
    assert(block.includes('@PreAuthorize("isAuthenticated()")'), route);
    const admission = block.indexOf(`prepareQuery(context, "SysRoleMember-${action}")`);
    const search = block.indexOf(`sysRoleMemberService.search${method}(context)`);
    assert(admission >= 0 && search > admission, route);
    assert(!block.includes("hasAnyAuthority('ROLE_SUPERADMIN'"), 'no annotation shortcut around current binding');
  }
});

test('query member entry generation preserves native role identifiers and scoped context through the existing service', () => {
  const { resource } = queryCandidate();
  for (const action of ['Member', 'ListByRoleIds']) {
    assert(resource.includes(`prepareMemberQuery(domain, "SysRoleMember-${action}")`));
  }
  assert.equal(resource.split('sysRoleMemberService.listUsersByRoleId(context)').length - 1, 2);
  assert(!resource.includes('sysRoleMemberService.member(domain)'));
  assert(!resource.includes('sysRoleMemberService.listByRoleIds(domain)'));
  assert(policySource.includes('ObjectUtils.isEmpty(input.getId()) ? input.getRoleId() : input.getId()'));
});

test('query policy source uses current native authentication persisted identity and direct enabled binding', () => {
  assert(policySource.includes('SecurityContextHolder'));
  assert(policySource.includes('!authentication.isAuthenticated()'));
  assert(policySource.includes('QUERY_ACTIONS.contains(action)'));
  assert(policySource.includes('sysPersonService.getById(user.getUserid())'));
  assert(policySource.includes('Integer.valueOf(1).equals(current.getEnabled())'));
  assert(policySource.includes('"0".equals(current.getStatus())'));
  assert(!policySource.includes('!"1".equals(current.getStatus())'));
  const nativeLogin = fs.readFileSync(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java'), 'utf8');
  assert(nativeLogin.includes('"0".equals(person.getStatus())'), 'native login status semantics must remain the source');
  assert(policySource.includes('if (!hasGrant(authentication, action) || !currentQueryBinding(user, action))'));
  for (const condition of ['"inetOrgPerson".equals(binding.getMemberType())',
    'user.getUserid().equals(binding.getMemberUid())', 'ROLE_AUTHORITY.equals(binding.getRoleAuthority())',
    'user.getOrganizationId().equals(binding.getOrganizationId())', 'Integer.valueOf(1).equals(binding.getEnabled())',
    'sameOptional(user.getDc(), binding.getDc())']) assert(policySource.includes(condition), condition);
  assert(policySource.includes('Integer.valueOf(1).equals(role.getEnabled())'));
  assert(policySource.includes('sysGrantedAuthorityService.findByRoleId(role.getId())'));
});

test('query policy source binds foreign associations and keeps cached scoped tokens out of ordinary self fallback', () => {
  for (const check of ['queryPerson(person, scope)', 'queryGroup(member, scope)',
    'sysDepartmentService.getById(context.getDepartmentIdEQ())',
    'sysRoleMemberService.getById(context.getIdEQ())', 'sysRoleService.getById(id)',
    '!sameOptional(scope.getDc(), persisted.getDc())']) assert(policySource.includes(check), check);
  assert(policySource.includes('boolean self = !global && !scoped && !explicitAll'));
  assert(policySource.includes('scope.getPersonId() != null && !scope.getPersonId().equals(id)'));
  assert(policySource.includes('if (scoped) {'));
  assert(policySource.indexOf('currentQueryBinding(user, action)') < policySource.indexOf('QueryScope scope ='));
});

test('query mapper source wraps all twelve native selects with mandatory inner scope and bound values', () => {
  const { mapper } = queryCandidate();
  for (const [, , method] of roleMemberQueries) {
    for (const prefix of ['search', 'list']) {
      const at = mapper.indexOf(`<select id="${prefix + method}"`);
      const block = mapper.slice(at, mapper.indexOf('</select>', at));
      assert(block.includes('SELECT scoped.* FROM ('), prefix + method);
      assert(block.includes('<include refid="scopedAdminQueryScope"/>'), prefix + method);
      assert(block.indexOf('scopedAdminQueryScope') < block.indexOf('${ew.sqlSegment}'), prefix + method);
    }
  }
  for (const property of ['organizationId', 'dc', 'personId', 'actorId', 'grant']) {
    assert(mapper.includes(`#{ctx.datacontext._scopedAdminQuery.${property}}`));
    assert(!mapper.includes('${ctx.datacontext._scopedAdminQuery.' + property + '}'));
  }
  assert(mapper.includes('#{scopedRoleId}'));
  assert(mapper.includes('scoped.MEMBER_TYPE = \'inetOrgPerson\''));
  assert(mapper.includes('scoped.MEMBER_UID = #{ctx.datacontext._scopedAdminQuery.personId}'));
  for (const table of ['SYS_ROLE scoped_role', 'SYS_PERSON scoped_person', 'SYS_ORGANIZATIONAL_ROLE scoped_group'])
    assert(mapper.includes(table), table);
  assert(mapper.includes('SYS_ROLE_MEMBER scoped_binding'));
  assert(mapper.includes('SYS_GRANTED_AUTHORITY scoped_grant'));
  assert(mapper.includes('scoped_binding.ENABLED = 1 AND scoped_admin_role.ENABLED = 1'));
});

test('query scope source is server created and removes caller scope objects and raw role SQL', () => {
  const { mapper } = queryCandidate();
  assert(policySource.includes('private QueryScope('));
  assert(policySource.includes('java.util.Collections.unmodifiableList'));
  assert(policySource.includes('data.remove(key)'));
  assert(policySource.includes('if (params != null) params.remove(key)'));
  assert(policySource.includes('data.put("_scopedAdminQuery", new QueryScope('));
  assert(policySource.includes('context.getCustomCond()'));
  assert(policySource.includes('context.getDataQueryList()'));
  assert(policySource.includes('requestedRoles instanceof java.util.Collection'));
  assert(mapper.includes('collection="ctx.datacontext._scopedAdminRoleIds"'));
});

test('query immutable role lists use OGNL collection properties without reflective method access', () => {
  const { mapper } = queryCandidate();
  for (const selector of ['_scopedAdminQuery.roleIds', '_scopedAdminRoleIds']) {
    assert(mapper.includes(`ctx.datacontext.${selector}.size > 0`));
    assert(!mapper.includes(`ctx.datacontext.${selector}.size()`));
  }
  assert(policySource.includes('java.util.Collections.unmodifiableList'));
});

test('query lifecycle materializes the native map before installing every trusted selector and scope', () => {
  const native = 'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/';
  const wrapper = fs.readFileSync(join(root, native, 'QueryWrapperContext.java'), 'utf8');
  const base = fs.readFileSync(join(root, native, 'SearchContextBase.java'), 'utf8');
  const mapping = fs.readFileSync(join(root, 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/mapping/apiSysRoleMemberFilterDTOMapping.java'), 'utf8');
  assert(wrapper.includes('private Map<String, Object> context = getParams();'));
  assert(wrapper.includes('if(selectCond == null)'));
  assert(wrapper.includes('context = ignoreUnknownField(JacksonUtils.toObj(this,LinkedHashMap.class));'));
  assert(base.includes('@JsonAnyGetter') && base.includes('return params;'));
  assert(mapping.includes('sysRoleMemberSearchContext.setParams(new HashMap<>(map));'));
  const at = policySource.indexOf('public SysRoleMemberSearchContext prepareQuery(');
  const block = policySource.slice(at, policySource.indexOf('private boolean currentQueryBinding', at));
  const materialize = block.indexOf('context.getSelectCond();');
  const reacquire = block.indexOf('data = context.getDatacontext();', materialize);
  const project = block.indexOf('data.putAll(selectors);', reacquire);
  const scope = block.indexOf('data.put("_scopedAdminQuery", new QueryScope(', project);
  assert(materialize >= 0 && reacquire > materialize && project > reacquire && scope > project,
    'the mapper must receive the post-materialization map, never the constructor alias');
  assert.equal(block.slice(0, materialize).match(/data\.put\(/g), null);
  for (const key of ['member_uid', 'user_id', 'role_id', '_scopedAdminRoleIds'])
    assert(block.includes(`selectors.put("${key}",`), key);
  // A dataflow witness of the proven native API contract, not Java/Jackson execution.
  for (const supplied of [{}, { user_id: 'owned-person', role_ids: ['owned-role'] }]) {
    const constructor = {}, params = { ...supplied };
    let data = constructor, select = null;
    const getSelectCond = () => { if (select === null) { data = { ...params }; select = {}; } return select; };
    const selectors = { user_id: 'owned-person', member_uid: 'owned-person',
      _scopedAdminRoleIds: Object.freeze(['owned-role', 'second-role']) };
    const trusted = Object.freeze({ organizationId: 'owned-org', personId: 'owned-person' });
    const wrapperValue = getSelectCond();
    Object.assign(data, selectors, { _scopedAdminQuery: trusted });
    const authoritative = data;
    assert.equal(getSelectCond(), wrapperValue);
    assert.equal(getSelectCond(), wrapperValue);
    assert.equal(data, authoritative);
    assert.equal(data._scopedAdminQuery, trusted);
    for (const [key, value] of Object.entries(selectors)) assert.equal(data[key], value);
  }
});

test('query lifecycle validates native raw SQL channels before materialization while retaining typed operators', () => {
  const start = policySource.indexOf('public SysRoleMemberSearchContext prepareQuery(');
  const end = policySource.indexOf('private static void validateQueryInput', start);
  const query = policySource.slice(start, end);
  assert(query.indexOf('validateQueryInput(context, data, params);') < query.indexOf('context.getSelectCond();'));
  const validators = policySource.slice(end, policySource.indexOf('private boolean currentQueryBinding', end));
  for (const nativeApi of ['context.getCustomCond()', 'context.getDataQueryList()', 'context.getSearchConditions()',
    'context.getFilter()', 'validateQueryParameters(data)', 'validateQueryParameters(params)',
    'condition.getCustomCond()', 'condition.getSearchConds()', 'filter.get$and()', 'filter.get$or()'])
    assert(validators.includes(nativeApi), nativeApi);
  const operatorBody = validators.slice(validators.indexOf('private static void validateQueryOperator'));
  for (const operator of ['$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$null', '$notNull',
    '$in', '$notIn', '$like', '$startsWith', '$endsWith']) assert(operatorBody.includes(`"${operator}"`));
  for (const raw of ['$custom', '$exists', '$notExists']) assert(!operatorBody.includes(`"${raw}"`));
  assert(operatorBody.includes('throw queryDenied()'));
  const native = 'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/';
  const filter = fs.readFileSync(join(root, native, 'QueryFilter.java'), 'utf8');
  const wrapper = fs.readFileSync(join(root, native, 'QueryWrapperContext.java'), 'utf8');
  for (const api of ['get$and()', 'get$or()', 'Map<String , SegmentCond> any()', 'Map<String , Object> any()'])
    assert(filter.includes(api), api);
  for (const raw of ['case "$exists":', 'case "$notExists":', 'case "$custom":'])
    assert(wrapper.includes(raw), raw);
});

test('query lifecycle native harness checks real materialization and normalized selectors at the service boundary', () => {
  const harness = javaHarnessSource();
  const start = harness.indexOf('if (method.getName().startsWith("search")');
  const end = harness.indexOf('searches.incrementAndGet();', start);
  const boundary = harness.slice(start, end);
  assert.equal(boundary.split('context.getSelectCond()').length - 1, 3);
  assert(boundary.indexOf('context.getSelectCond()') < boundary.indexOf('get("_scopedAdminQuery")'));
  for (const label of ['second real native materialization retains authoritative map identity',
    'repeated real native materialization retains scope and normalized selectors',
    'normalized native group selector', 'normalized native person selector',
    'normalized native user selector', 'normalized native role selectors',
    'all eight entries retain scope with normally mapped nonempty DTO parameters',
    'real DTO mapping replaces constructor params alias',
    'native internal role loading remains unscoped',
    'raw input refused before native select-condition materialization'])
    assert(harness.includes(label), label);
  for (const value of ['"member_uid", "own-group"', '"member_uid", USER', '"user_id", "owned-peer"',
    '"role_id", ROLE + ",second-role"', '"role_ids", Arrays.asList(ROLE, "second-role")'])
    assert(harness.includes(value), value);
  for (const parent of ['SYS_ROLE', 'SYS_COMMON_NAME', 'SYS_PERSON', 'SYS_ORGANIZATIONAL_ROLE',
    'SYS_ORGANIZATION', 'SYS_DEPARTMENT']) assert(harness.includes(`Entities.${parent}`), parent);
  assert(harness.includes('queryDto(Collections.singletonMap("user_id", USER))'));
  assert(harness.includes('context.selectCond == null'));
});

test('query lifecycle prepares real MyBatis BoundSql and parameter mapping checks without executing Java', () => {
  const harness = javaHarnessSource();
  for (const source of ['new org.apache.ibatis.session.Configuration()', 'queryMapper.setDatabaseId("mysql")',
    'new java.io.FileInputStream(args[0])', 'new org.apache.ibatis.builder.xml.XMLMapperBuilder',
    'mapped.getBoundSql(parameters)', 'first.getParameterMappings()', 'first.hasAdditionalParameter(property)',
    'queryMapper.newMetaObject(parameters).getValue(property)',
    'if (statement.startsWith("search")) queryBoundSql("list" + statement.substring(6)',
    'queryBoundSql("listRoleByPersonId", internal, false)', 'queryBoundSql("searchDefault", global, true)',
    'queryBoundSql("searchDefault", explicitAll, true)'])
    assert(harness.includes(source), source);
  for (const label of ['actual mapper scoped versus internal branch', 'actual bound live admission and organization',
    'actual bound tenant', 'actual bound self selector', 'actual bound normalized role selector',
    'repeat BoundSql parameter mappings', 'bound values never become SQL text',
    'native bootstrap global authority stays distinct', 'native explicit all keeps tenant scope without becoming owner'])
    assert(harness.includes(label), label);
});

test('query native parent policy retains the real String overload and every persisted association check', () => {
  const native = 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/util/enums/Entities.java';
  const entities = fs.readFileSync(join(root, native), 'utf8');
  const context = fs.readFileSync(join(root,
    'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/SearchContextBase.java'), 'utf8');
  assert(entities.includes('public enum Entities'));
  assert(entities.includes('public boolean equals(String codeName)'));
  assert(context.includes('public String contextParentEntity;'));
  assert(policySource.includes('String entity = context.getContextParentEntity();'),
    'the local static type must select the native String overload');
  assert(!policySource.includes('Object entity = context.getContextParentEntity();'));
  for (const name of ['SYS_ROLE', 'SYS_COMMON_NAME', 'SYS_PERSON', 'SYS_ORGANIZATIONAL_ROLE',
    'SYS_ORGANIZATION', 'SYS_DEPARTMENT']) assert(policySource.includes(`Entities.${name}.equals(entity)`), name);
  for (const check of ['queryMember(parent, null, scope)', 'queryPerson(parent, scope)', 'queryGroup(parent, scope)',
    'sysOrganizationService.getById(parent)', 'sysDepartmentService.getById(parent)',
    'inQueryScope(scope, organization.getId(), organization.getDc())',
    'inQueryScope(scope, department.getOrganizationId(), department.getDc())'])
    assert(policySource.includes(check), check);
});

test('query native parent harness uses canonical String names and own foreign unknown cases', () => {
  const harness = javaHarnessSource();
  const array = /for \(String parent : new String\[\] \{([\s\S]*?)\}\) \{/.exec(harness);
  assert(array);
  const elements = array[1].split(',').map(value => value.trim());
  assert.equal(elements.length, 6);
  assert(elements.every(value => /^cn\.ibizlab\.util\.enums\.Entities\.SYS_[A-Z_]+\.codeName$/.test(value)),
    'native String setters and arrays require canonical codeName Strings');
  assert(!/setContextParentEntity\(cn\.ibizlab\.util\.enums\.Entities\.SYS_[A-Z_]+\)/.test(harness));
  for (const label of ['all six canonical native parent names permitted', 'foreign native parent ',
    'unknown native parent']) assert(harness.includes(label), label);
});

test('query parameter-mode normalized selectors reach both native maps before caching and final scope afterward', () => {
  const at = policySource.indexOf('public SysRoleMemberSearchContext prepareQuery(');
  const block = policySource.slice(at, policySource.indexOf('private static void validateQueryInput', at));
  const materialize = block.indexOf('context.getSelectCond();');
  const firstProjection = block.indexOf('data.putAll(selectors);');
  const paramsProjection = block.indexOf('params.putAll(selectors);');
  const reacquire = block.indexOf('data = context.getDatacontext();', materialize);
  const finalProjection = block.indexOf('data.putAll(selectors);', reacquire);
  const scope = block.indexOf('data.put("_scopedAdminQuery", new QueryScope(', finalProjection);
  assert(firstProjection > block.indexOf('for (String id : roles)') && firstProjection < materialize,
    'only validated normalized selectors may enter the native materialization inputs');
  assert(paramsProjection > firstProjection && paramsProjection < materialize,
    'DTO-replaced params and original datacontext must both receive validated selectors');
  assert(reacquire > materialize && finalProjection > reacquire && scope > finalProjection);
  assert(block.indexOf('params.remove(key)') < firstProjection);
  assert(block.includes('selectors.put("role_ids", java.util.Collections.unmodifiableList('));
  assert(block.includes('selectors.put("role_id", String.join(",", new java.util.LinkedHashSet<>(requestedIds)))'));
  assert(block.indexOf('selectors.remove("role_ids");', reacquire) < finalProjection);
  assert(block.includes('if (roles.size() > 1) selectors.remove("role_id");'));
  const native = 'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/';
  const condition = fs.readFileSync(join(root, native, 'SearchCondition.java'), 'utf8');
  const wrapper = fs.readFileSync(join(root, native, 'QueryWrapperContext.java'), 'utf8');
  assert(condition.includes('if (field.paramMode && val instanceof String)') && condition.includes('val="$."+val;'));
  assert(wrapper.includes('context.getOrDefault(((String) val).substring(2),this.getParams().getOrDefault(((String) val).substring(2),null))'));
  // Native source dataflow witness only; no Java/Jackson/MyBatis execution.
  for (const name of ['role_id', 'user_id', 'member_uid']) {
    const original = {}, params = { [name]: 'validated-owned-value', _scopedAdminQuery: { global: true } };
    const selectors = { [name]: params[name] };
    delete params[name]; delete params._scopedAdminQuery;
    Object.assign(original, selectors); Object.assign(params, selectors);
    let data = { ...params };
    const cachedFilter = { value: data[name] ?? params[name] ?? null };
    const select = cachedFilter;
    Object.assign(data, selectors, { _scopedAdminQuery: Object.freeze({ organizationId: 'owned-org' }) });
    assert.equal(select.value, 'validated-owned-value');
    assert.equal(cachedFilter, select);
    assert.equal(data[name], select.value);
    assert(Object.isFrozen(data._scopedAdminQuery));
  }
  for (const supplied of ['role-a,role-b', Object.freeze(['role-a', 'role-b'])]) {
    const key = typeof supplied === 'string' ? 'role_id' : 'role_ids';
    const selectors = { [key]: supplied, _scopedAdminRoleIds: Object.freeze(['role-a', 'role-b']) };
    const params = { ...selectors }, data = { ...params };
    const cachedIn = Array.isArray(data[key]) ? [...data[key]] : data[key].split(',');
    delete selectors.role_ids; delete selectors.role_id;
    delete data.role_ids; delete data.role_id;
    Object.assign(data, selectors);
    assert.deepEqual(cachedIn, ['role-a', 'role-b']);
    assert.equal(data.role_ids, undefined);
    assert.equal(data.role_id, undefined);
    assert.deepEqual(data._scopedAdminRoleIds, cachedIn);
  }
});

test('query parameter-mode harness checks exact outer mappings and high-authority raw refusals before native execution', () => {
  const harness = javaHarnessSource();
  for (const source of ['.setCondType("DEFIELD").setFieldname(field).setCondOp("EQ").setParamMode(true).setValue(selector)',
    'parameterModeCheck(resource, lastQuery, "role_id", "role_id", ROLE, "searchUsersByRoleId")',
    'parameterModeCheck(resource, lastQuery, "user_id", "member_uid", "owned-peer", "searchRolesByUserId")',
    'parameterModeCheck(resource, lastQuery, "member_uid", "member_uid", USER, "searchRoleByPersonId")',
    'parameterModeCheck(resource, lastQuery, "member_uid", "member_uid", "own-group", "searchRoleByGroupId")',
    'parameterModeRolesCheck(resource, lastQuery, true)',
    'parameterModeRolesCheck(resource, lastQuery, false)',
    'rawQueryRefusals(policy, "SysRoleMember-FetchDefault", "bootstrap")',
    'rawQueryRefusals(policy, "SysRoleMember-FetchDefault", "explicit-all")'])
    assert(harness.includes(source), source);
  assert.equal(harness.split('parameterModeCheck(resource, lastQuery, "user_id", "member_uid", USER, "searchRolesByUserId")').length - 1, 2,
    'ordinary self and no-organization self both prepare real parameter-mode requests');
  const outer = harness.slice(harness.indexOf('private static void assertOuterParameter('),
    harness.indexOf('private static void queryBoundSql('));
  for (const source of ['parameter.getProperty().startsWith("ew.paramNameValuePairs.")', 'outer.size() == 1',
    'String property = outer.get(0).getProperty()', 'first.hasAdditionalParameter(property)',
    'queryMapper.newMetaObject(parameters).getValue(property)', 'expectedValue.equals(actual)',
    'repeatedOuter.equals(Collections.singletonList(property))', 'expectedValue.equals(again)',
    'authoritative.get("_scopedAdminQuery") == scope'])
    assert(outer.includes(source), source);
  assert(!outer.includes('values.contains('), 'inner scope parameters cannot satisfy an outer-value assertion');
  for (const label of ['outer equality field is bound to its exact wrapper ParameterMapping',
    'exact outer parameter-mode value; inner scope values cannot satisfy this',
    'repeat exact outer parameter-mode value and SQL', 'raw custom/dataquery/nested filter refusals',
    'multi-role filter aliases never enter legacy mapper SQL',
    'exact two outer role-list ParameterMappings', 'exact ordered outer CSV/list role values; inner scope cannot satisfy this',
    'repeat exact outer role-list mappings values SQL and Q1 scope'])
    assert(harness.includes(label), label);
  const raw = harness.slice(harness.indexOf('private static void rawQueryRefusals('),
    harness.indexOf('private static void denyQuery('));
  for (const source of ['custom.setCustomCond(', 'dataQuery.setDataQueryList(', 'QueryFilter.createQuery().custom(',
    'QueryFilter.createQuery().exist(', 'QueryFilter.createQuery().notExist(',
    'denyUnmaterializedQuery(policy, mapping.toDomain(input), action)'])
    assert(raw.includes(source), source);
});

test('query native complete parameter view uses the real Jackson serialization before scalar validation', () => {
  const api = join(root, 'standalone-uaa/starters');
  const jackson = fs.readFileSync(join(api,
    'ibizlab-boot-starter/src/main/java/cn/ibizlab/util/helper/JacksonUtils.java'), 'utf8');
  const wrapper = fs.readFileSync(join(api,
    'ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/QueryWrapperContext.java'), 'utf8');
  assert(jackson.includes('mapper.readValue(mapper.writeValueAsString(obj), clazz)'));
  assert(wrapper.includes('JacksonUtils.toObj(this,LinkedHashMap.class)'));
  const start = policySource.indexOf('public SysRoleMemberSearchContext prepareQuery(');
  const query = policySource.slice(start, policySource.indexOf('private static void validateQueryInput', start));
  const view = query.indexOf('cn.ibizlab.util.helper.JacksonUtils.toObj(context, java.util.LinkedHashMap.class)');
  assert(view > query.indexOf('params.putAll(selectors);'), 'serialize only after trusted selector projection');
  assert(view < query.indexOf('normalizeQueryFilterParameters('), 'typed bean values precede parameter validation');
  assert(query.indexOf('validateQueryInput(context, data, params);') < view);
  assert(policySource.includes('Object value = values.get(key);'), 'resolve the actual complete native value view');
  assert(!policySource.includes('instanceof java.util.Date'), 'native Jackson owns date conversion');
  assert(policySource.includes('raw instanceof Number && !Double.isFinite('),
    'native JSON conversion must not turn a forbidden nonfinite Number into an accepted String');
});

test('query native list provenance protects literal dollar prefixes and paired cached Boolean trees', () => {
  assert(policySource.includes('source.isParamMode() && source.getValue() instanceof String'));
  assert(policySource.includes('references.put(condition, "$." + source.getValue());'));
  assert(policySource.includes('String marker = references.get(condition);'));
  assert(!policySource.includes('((java.util.Collection<?>) value).stream().anyMatch('),
    'a collection prefix cannot establish parameter provenance');
  assert(policySource.includes('source.getFilter() == filter'));
  assert(policySource.includes('registerQueryConditionParameters(child, children.get(index++)'));
  // Source/dataflow witness only: provenance changes normalization, identical cached values do not.
  const materializeList = (value, parameterMode, key, values) => {
    if (!parameterMode) return value;
    assert(Object.hasOwn(values, key) && values[key] !== null);
    const input = values[key];
    const output = Array.isArray(input) ? [...input] : input.split(/[;,；，]/);
    assert(output.length && output.length <= 64);
    return Object.freeze(output);
  };
  const literal = ['$.literal', 'plain'];
  for (const values of [{}, { literal: 'rewritten' }]) {
    assert.equal(materializeList(literal, false, 'literal', values), literal);
    assert.deepEqual(literal, ['$.literal', 'plain']);
  }
  assert.deepEqual(materializeList(['$.role_ids'], true, 'role_ids', { role_ids: ['one', 'two'] }), ['one', 'two']);
  assert.throws(() => materializeList(['$.missing'], true, 'missing', {}));
});

test('query native compatibility harness requires actual DTO mapping Jackson types and exact repeated outer bindings', () => {
  const harness = javaHarnessSource();
  for (const source of ['nativeParameterCompatibilityChecks(resource, lastQuery);',
    'typed.setMemberNameEQ("literal-name")', '.setValue("n_member_name_eq")',
    'new java.util.Date(1700000000000L)', 'new java.sql.Date(1700000000000L)',
    'new java.sql.Timestamp(1700000000000L)', 'nativeParameterOracle(dto, "cutoff")',
    'for (String op : new String[] {"IN", "NOTIN"})',
    'for (boolean matchingKey : new boolean[] {false, true})',
    'Arrays.asList("$.literal", "plain")', 'actual.getClass().equals(expectedValue.getClass())',
    'exact compatibility outer mapping values and native serialized types',
    'repeat compatibility SQL mappings values types wrapper map and immutable scope',
    'nested provenance retains OR and literal IN', '.setCondType("ITEMS")',
    'nativeParameterCompatibilityRefusals(policy, nativeMapping);',
    'null unsupported nonfinite and oversized scalar parameters refused',
    'empty oversized null-item and nonfinite list parameters refused'])
    assert(harness.includes(source), source);
  const compatibility = harness.slice(harness.indexOf('private static void nativeParameterCompatibilityChecks('),
    harness.indexOf('private static cn.ibizlab.api.dto.SysRoleMemberFilterDTO cachedParameterListDto('));
  assert(!compatibility.includes('catch (AccessDeniedException'), 'valid inputs must reach the actual service and binding checks');
  assert(!compatibility.includes('values.contains('));
});

test('query cached collection parameters normalize the validated native filter before select condition caching', () => {
  const api = 'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/filter/';
  const nativeFilter = fs.readFileSync(join(root, api, 'QueryFilter.java'), 'utf8');
  const nativeCondition = fs.readFileSync(join(root, api, 'SearchCondition.java'), 'utf8');
  const nativeWrapper = fs.readFileSync(join(root, api, 'QueryWrapperContext.java'), 'utf8');
  const nativeContext = fs.readFileSync(join(root, api, 'SearchContextBase.java'), 'utf8');
  assert(nativeCondition.includes('val="$."+val;'));
  assert(nativeFilter.includes('Arrays.asList(value.split(";|,|；|，"))'));
  assert(nativeWrapper.includes('if (val instanceof String && ((String) val).startsWith("$.")'));
  assert(nativeContext.includes('if(filter == null)'));
  const start = policySource.indexOf('public SysRoleMemberSearchContext prepareQuery(');
  const end = policySource.indexOf('private static void validateQueryInput', start);
  const block = policySource.slice(start, end);
  const normalize = block.indexOf('normalizeQueryFilterParameters(context.getFilter(), values, params, references,');
  assert(normalize > block.indexOf('params.putAll(selectors);') && normalize < block.indexOf('context.getSelectCond();'),
    'the same cached native QueryFilter must receive validated list values before materialization');
  assert(block.indexOf('validateQueryInput(context, data, params);') < normalize);
  assert(block.indexOf('currentQueryBinding(user, action)') < normalize);
  assert(policySource.includes('condition.set(operator, java.util.Collections.unmodifiableList(bound));'));
  assert(policySource.includes('queryParameterValue(marker, values, params)'));
});

test('query cached collection source model expands CSV and typed markers without dropping order or missing values', () => {
  assert(policySource.includes('private static void normalizeQueryFilterParameters('));
  assert(policySource.includes('if (value == null) throw queryDenied();'));
  // Explicit source/dataflow witness of the native String-to-Collection conversion, not Java execution.
  const nativeIn = value => typeof value === 'string' ? value.split(/[;,；，]/) : value;
  const nativeWrapper = value => Array.isArray(value) ? [...value] : nativeIn(value);
  const normalize = (value, bindings, reference) => {
    if (reference === undefined) return value;
    const output = [];
    const bound = bindings[reference];
    assert(bound !== null && bound !== undefined, 'missing parameter must deny');
    assert(typeof bound === 'string' || Array.isArray(bound), 'unsupported value must deny');
    output.push(...nativeIn(bound));
    assert(output.length > 0 && output.length <= 64 && output.every(item => item !== null && item !== undefined));
    return Object.freeze(output);
  };
  const cachedMarker = nativeIn('$.role_id');
  assert.deepEqual(nativeWrapper(cachedMarker), ['$.role_id'], 'the retained native failure binds a literal marker');
  for (const [selector, supplied] of [['role_id', 'owned-role,second-role'], ['role_ids', ['owned-role', 'second-role']]]) {
    const filter = { value: nativeIn('$.' + selector) };
    filter.value = normalize(filter.value, { [selector]: supplied }, selector);
    const cached = nativeWrapper(filter.value);
    assert.deepEqual(cached, ['owned-role', 'second-role']);
    assert.deepEqual(nativeWrapper(filter.value), cached);
    assert(Object.isFrozen(filter.value));
  }
  const literal = ['literal-a,b', '$.role_ids'];
  assert.equal(normalize(literal, { role_ids: ['second-role', 'owned-role'] }), literal,
    'a literal Collection remains literal even when a marker-looking element has a matching key');
  for (const bindings of [{}, { role_ids: null }, { role_ids: {} }, { role_ids: [] }])
    assert.throws(() => normalize(['$.role_ids'], bindings, 'role_ids'));
});

test('query cached collection harness keeps exact positive mappings and adds missing raw and revoked denials', () => {
  const harness = javaHarnessSource();
  for (const label of ['exact two outer role-list ParameterMappings',
    'exact ordered outer CSV/list role values; inner scope cannot satisfy this',
    'repeat exact outer role-list mappings values SQL and Q1 scope',
    'missing cached role-list parameter', 'missing cached scalar parameter',
    'raw operator cannot be hidden in collection normalization',
    'disabled same-token cached list filter', 'revoked same-token cached list filter'])
    assert(harness.includes(label), label);
  assert(harness.includes('check(properties.size() == 2'));
  assert(harness.includes('parameterModeRolesCheck(resource, lastQuery, true)'));
  assert(harness.includes('parameterModeRolesCheck(resource, lastQuery, false)'));
});

test('query unexecuted native harness invokes actual policy and all entries for own foreign revocation and self cases', () => {
  const harness = javaHarnessSource();
  assert(harness.includes('queryChecks(policy, user, rows);'));
  assert(harness.includes('new cn.ibizlab.api.rest.AbstractSysRoleMemberResource() {}'));
  for (const [, , method] of roleMemberQueries) assert(harness.includes(`resource.fetch${method}(`), method);
  for (const label of ['all eight actual generated query entries permit owned requests', 'foreign organization query',
    'foreign person query', 'foreign group query', 'foreign department query', 'foreign tenant role query',
    'missing direct binding', 'disabled same-token binding', 'revoked same-token binding',
    'revoked operation grant with cached token', 'active ungranted role cannot borrow disabled role permission',
    'ordinary native self scope', 'ordinary user cannot administer',
    'ordinary self-read cannot select owned peer',
    'native disabled status', 'ordinary no-organization identity cannot administer',
    'ordinary self group filter requires native membership and scope',
    'cached scoped token cannot fall back to self-read']) assert(harness.includes(label), label);
  assert(harness.includes('check(searches.get() == before, label + " denied before query")'));
  assert(harness.includes('SecurityContextHolder.setContext(previous)'));
});

test('query declared HTTP scenarios retain meaningful self reads and same-token administrative denials without running them', () => {
  const source = fs.readFileSync(join(root, 'scripts/fixtures/OwnedScopedAdminNamespace.mjs'), 'utf8');
  for (const route of ['fetchnav', 'fetchrolesbyuserid', 'fetchusersbyroleid']) assert(source.includes(`route: '${route}'`));
  for (const label of ['query-ordinary-self', 'query-ordinary-foreign-person', 'query-ordinary-admin-nav',
    'query-foreign-organization', 'query-foreign-person', 'query-foreign-group', 'query-foreign-department',
    'query-owned-group-roles', 'query-member-by-role', 'query-list-by-role-ids',
    'query-cached-token-revoked-operation', 'query-other-operation-still-permitted',
    'query-fresh-disabled-self', 'query-fresh-revoked-self', 'query-cleanup-reader-role']) assert(source.includes(label), label);
  assert(source.includes("administrativeQueries('query-disabled-same-token'"));
  assert(source.includes("administrativeQueries('query-revoked-same-token'"));
  assert(source.includes('rows.some(row => row.role_id === role)'));
  assert(source.includes('rows.every(row => row.organization_id === organization)'));
});

test('query declared owned peer supplies an organization-unique native employee number', () => {
  const source = fs.readFileSync(join(root, 'scripts/fixtures/OwnedScopedAdminNamespace.mjs'), 'utf8');
  const declaration = source.match(/const peerPerson = await request\('query-create-owned-peer', 'POST', '\/sys_people', token,\s*(\{[\s\S]*?\})\);/);
  assert(declaration, 'owned peer must remain a normal native API creation');
  const schema = 'scoped_admin_012345abcdef', own = { id: 'owned-organization' };
  const payload = new Function('schema', 'own', 'randomBytes', `return (${declaration[1]});`)(
    schema, own, length => Buffer.alloc(length, 1));
  const model = JSON.parse(fs.readFileSync(join(root,
    'standalone-uaa/source/uaa-core/src/main/resources/static/model/cn/ibizlab/PSSYSDBSCHEMES/DEFAULT.json'), 'utf8'));
  const column = model.getAllPSSysDBTables.find(table => table.name === 'SYS_PERSON')
    .getAllPSSysDBColumns.find(field => field.name === 'EMPLOYEE_NUMBER');
  assert.equal(payload.organization_id, own.id);
  assert.equal(payload.uid, `peer-${schema}`);
  assert.equal(payload.employee_number, payload.uid);
  assert(payload.employee_number.length > 0 && payload.employee_number.length <= column.length);
  assert.equal(payload.status, '1');
});

test('sealed JDK compiles and executes the actual candidate evaluator, role loader, and guards', () => {
  const output = privateOutput();
  try {
    prepareCandidate({ root, output });
    const execution = compileAndExecuteCandidate({ root, output });
    assert.equal(execution.status, 'candidate-java-runtime-passed');
    assert.equal(execution.runtimeClassExecution, 'passed');
    assert.equal(execution.compile.status, 0);
    assert.equal(execution.harnessCompile.status, 0);
    assert.match(execution.execution.stdout, /evaluator=pass/);
    assert.match(execution.execution.stdout, /role-loader=pass/);
    assert.match(execution.execution.stdout, /guards=pass/);
    assert.match(execution.runtime.classpathIndexSha256, /^[a-f0-9]{64}$/);
    assert.ok(execution.runtime.entries.length > 200);
    assert.ok(execution.classpathOrder.some(path => path.endsWith('uaa-user-2.0.0-SNAPSHOT.jar')));
    assert.ok(execution.classpathOrder.some(path => path.endsWith('uaa-core-2.0.0-SNAPSHOT.jar')));
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
