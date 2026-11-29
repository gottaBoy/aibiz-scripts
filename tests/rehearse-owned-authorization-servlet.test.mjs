import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  servletIsolationCommand, servletLimits, servletSources,
} from '../rehearse-owned-authorization-servlet.mjs';

test('Servlet rehearsal uses an owned namespace and bounded resources', () => {
  const directory = path.join(process.cwd(), '.artifacts/authorization-servlet-test');
  const command = servletIsolationCommand({
    directory, unit: `aibiz-authorization-servlet-${'a'.repeat(32)}`,
  });
  assert.equal(command.executable, '/usr/bin/systemd-run');
  assert.ok(command.args.includes('--unshare-net'));
  assert.ok(command.args.includes('--unshare-pid'));
  assert.ok(command.args.includes('--unshare-ipc'));
  assert.ok(command.args.includes(`--property=MemoryMax=${servletLimits.memoryBytes}`));
  assert.ok(command.args.includes('--property=MemorySwapMax=0'));
  assert.ok(command.args.includes('--property=TasksMax=128'));
  assert.equal(servletLimits.cpuQuota, '200%');
  assert.equal(servletLimits.seconds, 90);
});

test('Servlet rehearsal source closure includes production filter and runtime state owners', () => {
  assert.deepEqual(servletSources.slice(0, 4), [
    'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
    'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
    'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/filter/AuthorizationFilter.java',
    'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServletAppConfig.java',
  ]);
  assert.ok(servletSources.at(-1).endsWith('OwnedAuthorizationServletProbe.java'));
});
