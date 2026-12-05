import assert from 'node:assert/strict';

export function assertNativeOrdinaryActor(value, personId) {
  assert.ok(typeof personId === 'string' && personId.length > 0 && personId.length <= 128,
    'An expected native person identity is required');
  assert.ok(value && typeof value === 'object' && !Array.isArray(value),
    'Native self must return one actor');
  assert.equal(value.id, personId, 'Native self differs from the expected person');
  for (const field of ['super_user', 'api_user']) {
    assert.ok([undefined, null, false, 0].includes(value[field]),
      'An ordinary role fixture must not have privileged or unknown native flags');
  }
  assert.ok(Array.isArray(value.roles) && value.roles.length <= 100,
    'Native self must expose a bounded role collection');
  const authorities = [];
  for (const group of value.roles) {
    assert.ok(group && typeof group === 'object' && !Array.isArray(group)
      && Array.isArray(group.roles) && group.roles.length <= 100,
    'Native role groups must expose their authority collection');
    for (const role of group.roles) {
      assert.ok(role && typeof role === 'object' && !Array.isArray(role)
        && typeof role.authority === 'string',
      'Native roles must expose their authority');
      authorities.push(role.authority);
    }
  }
  assert.deepEqual(authorities.sort(), ['ROLE_USERS'],
    'A resource role fixture must retain only ordinary native authority');
  return {
    personId, authorities: ['ROLE_USERS'],
    nativeSuperUser: false, nativeApiUser: false,
    resourcePermissionProven: false, organizationAdministratorProven: false,
  };
}
