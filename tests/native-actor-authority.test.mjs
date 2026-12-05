import assert from 'node:assert/strict';
import test from 'node:test';
import { assertNativeOrdinaryActor } from '../native-actor-authority.mjs';

const actor = () => ({
  id: 'expected-person', super_user: 0, api_user: 0,
  roles: [{ roles: [{ authority: 'ROLE_USERS' }] }],
});

test('current native ordinary authority is identity-bound and does not establish resource grants', () => {
  const result = assertNativeOrdinaryActor({
    ...actor(), password: 'private-password', email: 'private-contact',
  }, 'expected-person');
  assert.deepEqual(result, {
    personId: 'expected-person', authorities: ['ROLE_USERS'],
    nativeSuperUser: false, nativeApiUser: false,
    resourcePermissionProven: false, organizationAdministratorProven: false,
  });
  assert.doesNotMatch(JSON.stringify(result), /private|password|email/);
  for (const flag of [undefined, null, false, 0]) {
    assert.doesNotThrow(() => assertNativeOrdinaryActor({
      ...actor(), super_user: flag, api_user: flag,
    }, 'expected-person'));
  }
});

test('superuser and API flags refuse even when the visible role remains ROLE_USERS', () => {
  for (const field of ['super_user', 'api_user']) {
    for (const flag of [1, true, '1', 'true', '0', '', {}, []]) {
      assert.throws(() => assertNativeOrdinaryActor({ ...actor(), [field]: flag }, 'expected-person'));
    }
  }
});

test('missing, foreign, expanded or malformed authority cannot be used as an ordinary fixture', () => {
  for (const value of [null, [], {}, { ...actor(), id: 'another-person' },
    { ...actor(), roles: undefined }, { ...actor(), roles: [] },
    { ...actor(), roles: [{ roles: [] }] },
    { ...actor(), roles: [{ roles: [{ authority: 'ROLE_SUPERADMIN' }] }] },
    { ...actor(), roles: [{ roles: [{ authority: 'ROLE_USERS' }, { authority: 'ROLE_ADMIN' }] }] },
    { ...actor(), roles: [{ roles: [{ authority: 'ROLE_USERS' }, { authority: 'ROLE_USERS' }] }] },
    { ...actor(), roles: [{ roles: [{ role_id: 'ROLE_USERS' }] }] },
    { ...actor(), roles: [{ roles: 'ROLE_USERS' }] },
    { ...actor(), roles: [null] }, { ...actor(), roles: Array(101).fill({ roles: [] }) }]) {
    assert.throws(() => assertNativeOrdinaryActor(value, 'expected-person'));
  }
  for (const id of [undefined, '', 1, 'x'.repeat(129)]) {
    assert.throws(() => assertNativeOrdinaryActor(actor(), id));
  }
});
