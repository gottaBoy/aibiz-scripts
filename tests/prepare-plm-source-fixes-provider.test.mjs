import assert from 'node:assert/strict';
import test from 'node:test';
import {
  orderProviderDependencies, validateSourceFixArchive,
} from '../prepare-plm-source-fixes-provider.mjs';

const replacements = [
  { entry: 'owned/Return.class', beforeSha256: '1'.repeat(64), afterSha256: '2'.repeat(64) },
  { entry: 'owned/Scope.class', beforeSha256: '3'.repeat(64), afterSha256: '4'.repeat(64) },
];
const audit = {
  entries: [
    ...replacements.map(row => ({ ...row, changed: true, added: false })),
    { entry: 'application-auto.yml', beforeSha256: '5'.repeat(64),
      afterSha256: '5'.repeat(64), changed: false, added: false },
    { entry: 'owned/Other.class', beforeSha256: '6'.repeat(64),
      afterSha256: '6'.repeat(64), changed: false, added: false },
  ],
};

test('archive validation requires every exact source replacement and unchanged other payloads', () => {
  validateSourceFixArchive(audit, replacements);
  for (const mutate of [
    rows => { rows[0].afterSha256 = 'a'.repeat(64); },
    rows => { rows[0].beforeSha256 = 'b'.repeat(64); },
    rows => { rows[0].changed = false; },
    rows => { rows[0].added = true; },
    rows => { rows[0].removed = true; },
    rows => rows.splice(0, 1),
    rows => rows.push({ ...rows[0] }),
    rows => { rows[2].afterSha256 = '7'.repeat(64); rows[2].changed = true; },
    rows => { rows[3].afterSha256 = '8'.repeat(64); },
    rows => { rows[0].afterSha256 = 'not-a-hash'; },
  ]) {
    const next = structuredClone(audit);
    mutate(next.entries);
    assert.throws(() => validateSourceFixArchive(next, replacements));
  }
  assert.throws(() => validateSourceFixArchive(audit, [...replacements, replacements[0]]));
});

test('native classpath follows the index and rejects missing, repeated or ambiguous dependencies', () => {
  const dependencies = [
    { entry: 'BOOT-INF/lib/native.jar', file: '/owned/native.jar' },
    { entry: 'BOOT-INF/lib/first.jar', file: '/owned/first.jar' },
  ];
  assert.deepEqual(orderProviderDependencies('- "first.jar"\n- "BOOT-INF/lib/native.jar"\n', dependencies),
    [dependencies[1], dependencies[0]]);
  for (const index of [
    '- "first.jar"\n',
    '- "first.jar"\n- "first.jar"\n',
    '- "first.jar"\n- "unknown.jar"\n',
    '"first.jar"\n- "native.jar"\n',
    '- "first.jar"\n- invalid\n',
  ]) assert.throws(() => orderProviderDependencies(index, dependencies));
  assert.throws(() => orderProviderDependencies('- "native.jar"\n- "first.jar"\n', [
    ...dependencies, { entry: 'BOOT-INF/other/native.jar', file: '/owned/ambiguous.jar' },
  ]));
});
