import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync(
  new URL('../../ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/controller/GatewayRestController.java', import.meta.url),
  'utf8',
);

test('DevOps gateway preserves existing SystemGatewayException error codes', () => {
  const method = source.slice(source.indexOf('executeDevOpsAction('));
  const catchBlock = method.match(/catch\s*\(Throwable e\)\s*\{[\s\S]*?\n\t\}/)?.[0] ?? '';
  assert.match(catchBlock, /if\s*\(e instanceof SystemGatewayException\)/);
  assert.match(catchBlock, /throw\s+\(SystemGatewayException\)e/);
  assert.match(catchBlock, /new SystemGatewayException\(this\.systemGateway/);
  assert.ok(catchBlock.indexOf('throw (SystemGatewayException)e') <
    catchBlock.indexOf('new SystemGatewayException'),
  'existing gateway errors must be rethrown before generic wrapping');
});
