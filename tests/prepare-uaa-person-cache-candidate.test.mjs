import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ARCHIVE_HELPER_SHA256,
  CANDIDATE_PERSON_SOURCE_SHA256,
  ORIGINAL_PERSON_SOURCE_SHA256,
  R4_REPORT,
  archiveAudit,
  compareRebuiltAndShippedMethods,
  replaceClasspathModule,
} from '../prepare-uaa-person-cache-candidate.mjs';

test('source and r4 bindings are pinned before candidate preparation', () => {
  assert.equal(R4_REPORT.sha256,
    'caf6d7e2dec5dd0e1e94b3e425d204c75a537f34e1aaf2f6f57bd34b089a8a3b');
  assert.equal(ORIGINAL_PERSON_SOURCE_SHA256,
    'adbbac30ebf8ed7b41a3f6adaf8a872b0709ca1c2222d4e20b25b5d204680c2a');
  assert.equal(CANDIDATE_PERSON_SOURCE_SHA256,
    '4305994dc80d73866e96145906379c5bd1b66d738eb57f2539277dbbc2e21bba');
  assert.equal(ARCHIVE_HELPER_SHA256,
    'dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4');
});

test('method comparison reports non-target rebuilt/shipped differences explicitly', () => {
  const shipped = { create: { sha256: 'a' }, update: { sha256: 'b' }, remove: { sha256: 'c' } };
  const rebuilt = { create: { sha256: 'x' }, update: { sha256: 'y' }, remove: { sha256: 'c' } };
  const result = compareRebuiltAndShippedMethods(shipped, rebuilt);
  assert.deepEqual(result.differences, ['create', 'update']);
  assert.deepEqual(result.nonTargetDifferences, ['update']);
});

test('archive audit rejects unrelated payload changes and accepts the exact target', () => {
  const rows = [
    { entry: 'cn/target.class', beforeSha256: 'a', afterSha256: 'b', changed: true, added: false },
    { entry: 'META-INF/MANIFEST.MF', beforeSha256: 'c', afterSha256: 'c', changed: false, added: false },
  ];
  assert.deepEqual(archiveAudit({ entries: rows }, ['cn/target.class']),
    { entries: 2, changed: ['cn/target.class'] });
  assert.throws(() => archiveAudit({
    entries: [{ entry: 'other.class', beforeSha256: 'a', afterSha256: 'b',
      changed: true, added: false }],
  }, ['cn/target.class']), /Unexpected archive payload change/);
});

test('classpath replacement preserves dependency order and rejects missing or duplicate target modules', () => {
  const jars = [
    { path: 'third-party/a.jar' },
    { path: 'starters/b.jar' },
    { path: 'packages/uaa-core-reconstructed.jar' },
    { path: 'packages/uaa-user-reconstructed.jar' },
  ];
  const replacement = replaceClasspathModule(jars, 'packages/uaa-user-reconstructed.jar',
    '/private/candidate.jar');
  assert.equal(replacement.targetIndex, 3);
  assert.deepEqual(replacement.ordered.map(row => row.selectedPath), [
    'third-party/a.jar', 'starters/b.jar', 'packages/uaa-core-reconstructed.jar',
    '/private/candidate.jar',
  ]);
  assert.equal(replacement.ordered.filter(row => row.replaced).length, 1);
  assert.throws(() => replaceClasspathModule(jars.slice(0, 3),
    'packages/uaa-user-reconstructed.jar', '/private/candidate.jar'),
  /Expected exactly one classpath module/);
  assert.throws(() => replaceClasspathModule([
    ...jars, { path: 'other/uaa-user-reconstructed.jar' },
  ], '/uaa-user-reconstructed.jar', '/private/candidate.jar'),
  /Expected exactly one classpath module/);
});

test('candidate preparation is private, source-bound, and does not add lifecycle operations', () => {
  const source = fs.readFileSync(new URL('../prepare-uaa-person-cache-candidate.mjs', import.meta.url), 'utf8');
  assert.match(source, /current-operator-source-20261129-r4\/report\.private\.json/);
  assert.match(source, /PrepareRuntimeArchiveOverlay/);
  assert.match(source, /--release', '8'/);
  assert.match(source, /replaceClasspathModule/);
  assert.match(source, /orderedClasspath/);
  assert.match(source, /assert\.equal\(digest\(packagedClass\), expectedClass/);
  assert.match(source, /targetIndex/);
  assert.match(source, /docker', \['inspect', 'ibizlab-uaa-api'\]/);
  assert.match(source, /databaseWrites: 0/);
  assert.match(source, /dockerLifecycleRequests: 0/);
  assert.match(source, /sharedCacheOperations: 0/);
  assert.equal(/docker', \['(?:create|recreate|restart|start|stop|rm|pull)/.test(source), false);
});
