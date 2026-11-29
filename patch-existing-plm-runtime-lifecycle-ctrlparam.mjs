#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  inspectExistingRuntimeAsset, refuseRuntimeMutation, runtimeAssetPaths,
} from './deploy-existing-plm-vue3-util-runtime.mjs';

export async function main(argv = process.argv.slice(2), dependencies) {
  if (argv.length !== 1 || argv[0] !== 'inspect') return refuseRuntimeMutation(argv[0]);
  const observation = await inspectExistingRuntimeAsset(runtimeAssetPaths.lifecycle, dependencies);
  return { ...observation, contract: 'aibiz-retired-runtime-lifecycle-ctrlparam-inspector-v2',
    historicalReceipt: '.artifacts/runtime-lifecycle-ctrlparam-hotfix-20261129-r1/report.private.json',
    historicalReceiptRewritten: false, errorDemotionIsNotAProductionFix: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(report => console.log(JSON.stringify(report)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
