import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { preflightOwnedScopedAdminHttp } from '../rehearse-owned-scoped-admin-http.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const artifacts = path.join(root, '.artifacts');

test('owned HTTP rehearsal migrates a private clone and stops at native bootstrap login', () => {
  const output = path.join(artifacts, `scoped-admin-http-owned-${randomUUID()}`);
  try {
    const report = preflightOwnedScopedAdminHttp({ output });
    assert.equal(report.status, 'uaa-startup-or-health-failed');
    assert.equal(report.httpExecuted, true);
    assert.equal(report.startupAttempted, true);
    assert.equal(report.sharedWrites, false);
    assert.equal(report.dockerLifecycle, false);
    assert.equal(report.schema.migrationRequired, true);
    assert.equal(report.schema.authoritativeModel.hasEnabled, true);
    assert.equal(report.schema.retainedPhysicalSnapshot.hasEnabled, false);
    assert.equal(report.migration.status, 'PASS-PRIVATE-SCHEMA-MIGRATION');
    assert.equal(report.candidateJava.status, 'candidate-java-runtime-passed');
    assert.equal(report.http.status, 'uaa-startup-or-health-failed');
    assert.ok(['000', '401'].includes(report.http.result.healthStatus));
    assert.ok(['000', '400'].includes(report.http.result.loginStatus));
    assert.equal(report.blocker.code, 'UAA_HEALTH_OR_STARTUP_FAILED');
    assert.equal(report.privateCandidateCleaned, true);
    assert.equal(report.privateMigrationCleaned, true);
    assert.ok(report.nextExecutionPlan.length >= 6);
    assert.equal(fs.existsSync(path.join(output, 'report.private.json')), true);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

test('owned HTTP run binds retained UAA, MySQL and Redis bytes without exposing credentials', () => {
  const output = path.join(artifacts, `scoped-admin-http-owned-${randomUUID()}`);
  try {
    const report = preflightOwnedScopedAdminHttp({ output });
    assert.match(report.binaries.uaaJar.sha256, /^[a-f0-9]{64}$/);
    assert.equal(report.binaries.mysql.receiptMatches, true);
    assert.equal(report.binaries.redis.receiptMatches, true);
    assert.equal(report.binaries.uaaConfig.secretsPrinted, false);
    assert.equal(report.isolation.bwrap.status, 0);
    assert.equal(report.isolation.systemdRun.status, 0);
    assert.equal(report.privateCandidateCleaned, true);
    assert.equal(report.privateMigrationCleaned, true);
    for (const command of report.commands) {
      assert.doesNotMatch(command.args.join(' '), /password|secret|token|credential/i);
    }
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
