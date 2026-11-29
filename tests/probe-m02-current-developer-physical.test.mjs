import assert from 'node:assert/strict';
import test from 'node:test';
import { exactM02DeveloperCountsSQL, classifyM02DeveloperCounts } from '../probe-m02-current-developer-physical.mjs';

test('exact developer prerequisite query cannot interpolate identities as SQL', () => {
  const scope = { schema: 'ibizapi', userTable: 't_srfpsdevuser', centerTable: 't_srfpsdevcenter',
    objectTable: 't_srfpsdevuserobj', centerId: "org'\\\n", login: "a');DELETE FROM other;--" };
  const statement = exactM02DeveloperCountsSQL(scope);
  assert.ok(statement.startsWith('START TRANSACTION READ ONLY;'));
  assert.ok(statement.endsWith('COMMIT;\n'));
  assert.ok(!statement.includes(scope.centerId) && !statement.includes(scope.login));
  assert.ok(statement.includes(Buffer.from(scope.login).toString('hex')));
  assert.ok(statement.includes('t1.`PSDEVUSERID`=t11.`PSDEVUSEROBJID`'));
  assert.ok(statement.includes('WHERE t11.`PSDEVCENTERID`='));
  for (const patch of [{ schema: 'ibizapi`;DROP DATABASE x' }, { userTable: 'unrelated' },
    { centerTable: 't_srfpsdevcenter;DROP TABLE x' }, { login: '' }]) {
    assert.throws(() => exactM02DeveloperCountsSQL({ ...scope, ...patch }));
  }
});

test('physical counts distinguish absence, duplicate identities and missing admin without granting anything', () => {
  assert.equal(classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: 0, exactDeveloperAdminRows: 0 }),
    'BLOCKED_EXACT_CURRENT_DEVELOPER_PHYSICALLY_ABSENT');
  assert.equal(classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: 1, exactDeveloperAdminRows: 0 }),
    'BLOCKED_EXACT_CURRENT_DEVELOPER_NOT_ADMIN');
  assert.equal(classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: 1, exactDeveloperAdminRows: 1 }),
    'EXACT_CURRENT_DEVELOPER_ADMIN_ROW_PRESENT_NATIVE_RESOLUTION_UNPROVEN');
  assert.equal(classifyM02DeveloperCounts({ centerRows: 0, exactDeveloperRows: 1, exactDeveloperAdminRows: 1 }),
    'BLOCKED_CURRENT_CENTER_PHYSICALLY_ABSENT');
  assert.equal(classifyM02DeveloperCounts({ centerRows: 2, exactDeveloperRows: 1, exactDeveloperAdminRows: 1 }),
    'BLOCKED_CURRENT_CENTER_NOT_UNIQUE');
  assert.equal(classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: 2, exactDeveloperAdminRows: 1 }),
    'BLOCKED_CURRENT_DEVELOPER_NOT_UNIQUE');
  assert.throws(() => classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: 0, exactDeveloperAdminRows: 1 }));
  assert.throws(() => classifyM02DeveloperCounts({ centerRows: 1, exactDeveloperRows: -1, exactDeveloperAdminRows: 0 }));
});
