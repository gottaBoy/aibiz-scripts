import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  CURRENT_OPERATOR_EVIDENCE,
  CANDIDATE_PERSON_SOURCE_SHA256,
  EMPLOYEE_CACHE_PATTERN,
  ORIGINAL_PERSON_SOURCE_SHA256,
  OPERATOR_SOURCE_PATHS,
  applyEmployeeInvalidationCorrection,
  inspectCurrentOperatorSource,
} from '../inspect-current-operator-source.mjs';

const source = inspectCurrentOperatorSource();

test('source bindings trace SysOperator through native Employee and preserve the current failed evidence', () => {
  assert.equal(source.contract, 'current-native-operator-source-correction-v1');
  assert.equal(source.status, 'SOURCE_CANDIDATE_REQUIRED');
  assert.equal(source.correction.originalSha256, ORIGINAL_PERSON_SOURCE_SHA256);
  assert.equal(source.correction.candidateSha256, CANDIDATE_PERSON_SOURCE_SHA256);
  assert.deepEqual(source.facts.person.create, {
    line: source.facts.person.create.line,
    successInvalidation: false,
    failureReturnPreserved: true,
  });
  assert.deepEqual(source.facts.person.remove, {
    line: source.facts.person.remove.line,
    successInvalidation: false,
    directRoleCleanupPreserved: true,
    returnPreserved: true,
  });
  assert.equal(source.facts.person.update.invalidatesEmployeeCache, true);
  assert.equal(source.facts.servedPath.codeList.usesCurrentOrganization, true);
  assert.equal(source.facts.servedPath.employeeCache.tenantScopedCategory, true);
  assert.equal(source.facts.servedPath.employeeCache.organizationTag, true);
  assert.equal(source.facts.servedPath.employeeQuery.organizationPredicate, true);
  assert.equal(source.facts.servedPath.model.derivesOrgIdFrom, 'sys_person.ORGANIZATION_ID');
  assert.equal(source.facts.servedPath.model.derivesEnabledFrom, 'sys_person.ENABLED');
  assert.deepEqual(source.evidenceBinding, CURRENT_OPERATOR_EVIDENCE);
  assert.equal(source.deployment.productionSourceChanged, false);
  assert.equal(source.deployment.notificationAcceptance, false);
  assert.ok(source.sourceBindings.every(binding => /^[a-f0-9]{64}$/.test(binding.sha256)));
  assert.deepEqual(source.sourceBindings.map(binding => binding.path), [...OPERATOR_SOURCE_PATHS]);
});

test('the candidate adds only successful create/remove Employee invalidation and is deterministic', () => {
  const personPath = OPERATOR_SOURCE_PATHS[0];
  const person = fs.readFileSync(new URL(`../../${personPath}`, import.meta.url), 'utf8');
  const candidate = applyEmployeeInvalidationCorrection(person);
  assert.equal(candidate, applyEmployeeInvalidationCorrection(person));
  assert.equal(source.correction.candidateSha256, CANDIDATE_PERSON_SOURCE_SHA256);
  assert.equal(candidate.split(EMPLOYEE_CACHE_PATTERN).length - 1, 3,
    'existing update invalidation plus create/remove candidates');
  assert.match(candidate, /if \(!super\.create\(et\)\) \{\s*return false;/);
  assert.match(candidate, new RegExp(
    `this\\.init\\(et\\);\\n\\s*CacheStore\\.getInstance\\(\\)\\.clearL2ByPattern\\("${EMPLOYEE_CACHE_PATTERN.replaceAll('*', '\\*')}"\\);\\n\\s*return true;`,
  ));
  assert.match(candidate, new RegExp(
    `boolean removed = super\\.remove\\(et\\);\\n\\s*if \\(removed\\) \\{\\n\\s*CacheStore\\.getInstance\\(\\)\\.clearL2ByPattern\\("${EMPLOYEE_CACHE_PATTERN.replaceAll('*', '\\*')}"\\);\\n\\s*\\}\\n\\s*return removed;`,
  ));
  assert.equal(candidate.includes('catch (Exception'), true,
    'the existing update error behavior remains in the candidate');
  assert.equal(candidate.includes('notification'), false,
    'the source correction does not mask notification output');
});

test('failed persistence keeps return semantics and no error/fallback path is added', () => {
  const personPath = OPERATOR_SOURCE_PATHS[0];
  const person = fs.readFileSync(new URL(`../../${personPath}`, import.meta.url), 'utf8');
  const candidate = applyEmployeeInvalidationCorrection(person);
  assert.match(candidate, /if \(!super\.create\(et\)\) \{\s*return false;/);
  assert.match(candidate, /boolean removed = super\.remove\(et\);[\s\S]*return removed;/);
  assert.equal(candidate.includes('return true; //'), false);
  assert.equal(candidate.includes('try {'), true,
    'only the pre-existing update try block remains; correction adds no catch or suppression');
});

test('the transformer fails closed for unknown source bytes and cannot patch methods outside the reviewed boundary', () => {
  const personPath = OPERATOR_SOURCE_PATHS[0];
  const person = fs.readFileSync(new URL(`../../${personPath}`, import.meta.url), 'utf8');
  assert.throws(() => applyEmployeeInvalidationCorrection(`${person}\n`),
    /reviewed original SysPersonServiceImpl source/);
  assert.throws(() => applyEmployeeInvalidationCorrection(
    person.replace('public boolean update(SysPerson et)', 'public boolean update(SysPerson changed)'),
  ), /reviewed original SysPersonServiceImpl source/);
});

test('native verification is bound to javac and actual SysPersonServiceImpl origins', () => {
  const tool = fs.readFileSync(new URL('../inspect-current-operator-source.mjs', import.meta.url), 'utf8');
  assert.match(tool, /native-sysperson-create-update-remove-old-new-v1/);
  assert.match(tool, /groovy\.ui\.GroovyMain/);
  assert.match(tool, /--release', '17'/);
  assert.match(tool, /SysPersonServiceImpl\.protectionDomain\.codeSource/);
  assert.match(tool, /actualNativeClassInvoked: true/);
  assert.equal(tool.includes('class EmployeeBoundary'), false);
});
