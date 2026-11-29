#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(scriptDir, '..');

const bindingSpecs = [
  {
    id: 'cloud-extension-client',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/cloudutil/client/ICloudExtensionClient.java',
    line: 76,
    signature: 'V2System getSystem(@PathVariable("key") String key);',
    role: 'Feign/native contract for system, source, version, merge and deploy registration.',
  },
  {
    id: 'v2-system-model',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2System.java',
    line: 11,
    signature: 'public class V2System extends EntityBase',
    role: 'System registration data model, including market_url, product_id, repository and branch.',
  },
  {
    id: 'v2-system-source-model',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemSource.java',
    line: 11,
    signature: 'public class V2SystemSource extends EntityBase',
    role: 'Source model with oss_file, digest, version and system_id.',
  },
  {
    id: 'v2-system-merge-model',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemMerge.java',
    line: 11,
    signature: 'public class V2SystemMerge extends EntityBase',
    role: 'Merge registration model with valid_flag, ordering, source selection, settings and dependencies.',
  },
  {
    id: 'v2-system-version-model',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemVersion.java',
    line: 12,
    signature: 'public class V2SystemVersion extends EntityBase',
    role: 'Version model with state, oss_file, digest, sources, default flag and system source.',
  },
  {
    id: 'v2-deploy-system-model',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2DeploySystem.java',
    line: 12,
    signature: 'public class V2DeploySystem extends EntityBase',
    role: 'Deployment pointer model with system_version_id, OSS file and reload-related settings.',
  },
  {
    id: 'merge-status-enum',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemMergeStatus.java',
    line: 3,
    signature: 'public enum V2SystemMergeStatus',
    role: 'Native status machine: NOTINSTALLED=0, INSTALLED=1, INSTALLEDNEEDRELOAD=2, DISABLEDNEEDRELOAD=3.',
  },
  {
    id: 'cloud-extension-runtime-contract',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/sysutil/ISysCloudExtensionUtilRuntime.java',
    line: 109,
    signature: 'boolean publishDeploySystemVer(String id);',
    role: 'Runtime publication and apply/build entry points used by marketplace services.',
  },
  {
    id: 'market-function-service',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdFuncRTService.java',
    line: 620,
    signature: 'protected Object doInstall(PSCorePrdFunc m) throws Exception',
    role: 'Native install/uninstall/reload status transitions and system-merge registration.',
  },
  {
    id: 'market-version-service',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdVerRTService.java',
    line: 350,
    signature: 'public Object createMergeVersion(PSCorePrdVer m) throws Exception',
    role: 'Native merge-version creation, Git source acquisition, model merge, OSS upload and apply/update/remove.',
  },
  {
    id: 'hub-runtime-apply',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/HubSysExtensionUtilRuntimeBase.java',
    line: 1280,
    signature: 'public V2DeploySystem applySystemVersion(String deploySystemId, String versionId, boolean publishVer)',
    role: 'Downloads a version OSS file, unpacks it, updates deploy-system state and publishes the version signal.',
  },
  {
    id: 'runtime-reload',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/SysExtensionUtilRuntimeBase.java',
    line: 2063,
    signature: 'public void reloadExtension(String strExtensionId)',
    role: 'Reloads extension configuration and system merges into live runtime references.',
  },
  {
    id: 'reload-config-gate',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java',
    line: 372,
    signature: 'if (this.getServiceHubSetting().isEnableReloadSystem() && !this.isEnableDebug())',
    role: 'Runtime reload listener requires service-hub and per-deploy-system reload settings.',
  },
  {
    id: 'reload-config-source',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/NacosServiceHubSettingBase.java',
    line: 305,
    signature: 'value = config.get("enablereloadsystem");',
    role: 'Nacos setting that controls enableReloadSystem.',
  },
  {
    id: 'devops-dynamodel-route',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-devops-core/src/main/java/net/ibizsys/central/cloud/devops/core/spring/controller/DevOpsRestController.java',
    line: 259,
    signature: 'public ResponseEntity<Object> invokeDynaModelAPIGetMethod',
    role: 'Native /devops/dynamodelapi route; invokeDynaModelAPI enforces platform-superuser access.',
  },
  {
    id: 'devops-dynamodel-dispatch',
    repo: 'ibiz-service-hub',
    path: 'libs/ibiz-cloud-devops-dynamodelapi/src/main/java/net/ibizsys/central/cloud/devops/dynamodelapi/addin/DefaultDevOpsDynaModelAPI.java',
    line: 14,
    signature: 'public class DefaultDevOpsDynaModelAPI extends DevOpsDynaModelAPIBase',
    role: 'Dispatches route method names to PSModelRTService.invoke.',
  },
  {
    id: 'extension-gateway-route',
    repo: 'modelingservice',
    path: 'src/ibiz-cloud-core/net/ibizsys/central/cloud/core/spring/controller/ExtensionGatewayRestController.java',
    line: 117,
    signature: 'public ResponseEntity<Object> invokeDynaModelAPIGetMethod',
    role: 'Service-runtime gateway route /{id}/extension/dynamodelapi/...; route presence is conditional on extensiongateway.',
  },
  {
    id: 'modelingservice-market-mirror',
    repo: 'modelingservice',
    path: 'src/ibiz-plugin-extension/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdFuncRTService.java',
    line: 540,
    signature: 'protected Object doInstall(PSCorePrdFunc m) throws Exception',
    role: 'Older/decompiled mirror used for comparison; lacks the current source doReload implementation.',
  },
  {
    id: 'modelingservice-version-mirror',
    repo: 'modelingservice',
    path: 'src/ibiz-plugin-extension/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdVerRTService.java',
    line: 325,
    signature: 'public Object createMergeVersion(PSCorePrdVer m) throws Exception',
    role: 'Older/decompiled mirror of merge/build/apply/version operations.',
  },
  {
    id: 'plm-service-api-model',
    repo: 'plm',
    path: 'model/PSSYSSERVICEAPIS/ServiceAPI.json',
    line: 82341,
    signature: '"uniqueTag" : "PSCOREPRDFUNC__DEACTION__INSTALL"',
    role: 'Published PSCorePrdFunc install/reload/uninstall request contracts and UPDATE access labels.',
  },
  {
    id: 'plm-web-market-actions',
    repo: 'plm-web',
    path: 'src/publish/model/entities/ps-core-prd-func.ts',
    line: 817,
    signature: "codeName: 'install'",
    role: 'Published frontend action metadata: POST /install, /reload and /uninstall with resource keys.',
  },
  {
    id: 'modelingweb-market-config',
    repo: 'modelingweb',
    path: 'app/public/environments/environment.js',
    line: 15,
    signature: 'marketAddress:',
    role: 'Only marketplace-related modelingweb setting; current value is empty and no native market action is defined here.',
  },
];

const receiptPaths = [
  'scripts/records/aibiz-real-marketplace-package-20261122.json',
  'scripts/records/aibiz-offline-implementation-20261122.json',
  'scripts/records/aibiz-personal-config-registration-20261122.json',
  'scripts/docs/K02-K03-O01-CLOSEOUT-PLAN-20261127.md',
];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fileHash(path) {
  return sha256(readFileSync(path));
}

function gitValue(repoPath, args) {
  try {
    return execFileSync('git', ['-C', repoPath, ...args], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function binding(spec) {
  const absolutePath = resolve(workspaceRoot, spec.repo, spec.path);
  if (!existsSync(absolutePath)) {
    throw new Error(`Missing audit binding: ${relative(workspaceRoot, absolutePath)}`);
  }
  const text = readFileSync(absolutePath, 'utf8');
  const lines = text.split(/\r?\n/);
  const lower = Math.max(0, spec.line - 1 - 8);
  const upper = Math.min(lines.length, spec.line - 1 + 9);
  const foundIndex = lines.slice(lower, upper).findIndex((line) => line.includes(spec.signature));
  if (foundIndex === -1) {
    throw new Error(`Signature not found at ${spec.repo}/${spec.path}:${spec.line}: ${spec.signature}`);
  }
  const actualLine = lower + foundIndex + 1;
  const repoPath = resolve(workspaceRoot, spec.repo);
  return {
    id: spec.id,
    repo: spec.repo,
    path: spec.path,
    line: actualLine,
    signature: spec.signature,
    role: spec.role,
    sha256: fileHash(absolutePath),
    gitHead: gitValue(repoPath, ['rev-parse', 'HEAD']),
    gitStatusForPath: gitValue(repoPath, ['status', '--short', '--', spec.path]) ?? '',
  };
}

function readReceipt(path) {
  const absolutePath = resolve(workspaceRoot, path);
  if (!existsSync(absolutePath)) {
    throw new Error(`Missing receipt binding: ${path}`);
  }
  const bytes = readFileSync(absolutePath);
  const text = bytes.toString('utf8');
  const parsed = extname(path).toLowerCase() === '.json' ? JSON.parse(text) : null;
  return {
    path,
    sha256: sha256(bytes),
    status: parsed?.status ?? null,
    nativeMarketplaceAcceptance: parsed?.boundaries?.nativeMarketplaceAcceptance ?? null,
    nativeOSSUploadExecuted: parsed?.boundaries?.nativeOSSUploadExecuted ?? null,
    nativeSystemSourceMergeOrReloadExecuted: parsed?.boundaries?.nativeSystemSourceMergeOrReloadExecuted ?? null,
    registrationExecuted: parsed?.registrationExecuted ?? null,
    fullAcceptance: parsed?.fullAcceptance ?? null,
    excerpt: parsed
      ? {
          checkpointDate: parsed.checkpointDate ?? parsed.date ?? null,
          topLevelItemsClosed: parsed.topLevelItemsClosed ?? null,
          nativeAcceptance: parsed.nativeMarketplaceAcceptance ?? parsed.fullAcceptance ?? null,
        }
      : {
          requiredLabels: [
            'BLOCKED-NATIVE-MARKET-UNEXECUTED',
            'BLOCKED-NATIVE-UPDATE-ROLLBACK-UNEXECUTED',
          ],
        },
  };
}

function buildReport() {
  const bindings = bindingSpecs.map(binding);
  const receipts = receiptPaths.map(readReceipt);
  return {
    schemaVersion: 1,
    snapshotDate: '2026-11-29',
    contract: 'k02-k03-native-marketplace-audit-v1',
    scope: [
      'read-only source and receipt audit',
      'no Docker create/recreate/pull/start/restart',
      'no shared database/cache/config writes',
      'no native marketplace registration/install/update/rollback calls',
    ],
    repositories: ['ibiz-service-hub', 'modelingservice', 'modelingweb', 'plm', 'plm-web'],
    findings: {
      K02: {
        classification: 'PARTIAL-NATIVE-ENTRY-REUSED-BUT-UNACCEPTED',
        nativeContracts: [
          'GET /extension/core/systems/{key} -> ICloudExtensionClient.getSystem(String key)',
          'POST /extension/core/systems -> ICloudExtensionClient.createSystem(V2System)',
          'PUT /extension/core/systems/{key} -> ICloudExtensionClient.updateSystem(String key, V2System)',
          'POST /extension/core/systems/fetch_default -> ICloudExtensionClient.fetchSystems(ISearchContext)',
          'GET /extension/core/systems/{pkey}/system_sources/{key} -> getSystemSource(String pkey, String key)',
          'POST /extension/core/systems/{pkey}/system_sources -> createSystemSource(String pkey, V2SystemSource)',
          'PUT /extension/core/systems/{pkey}/system_sources/{key} -> updateSystemSource(String pkey, String key, V2SystemSource)',
          'POST /extension/core/systems/{pkey}/system_sources/fetch_default -> fetchSystemSources(String pkey, ISearchContext)',
          'GET /extension/core/systems/{pkey}/system_versions/{key} -> getSystemVersion(String pkey, String key)',
          'DELETE /extension/core/systems/{pkey}/system_versions/{key} -> removeSystemVersion(String pkey, String key)',
          'POST /extension/core/systems/{pkey}/system_versions -> createSystemVersion(String pkey, V2SystemVersion)',
          'PUT /extension/core/systems/{pkey}/system_versions/{key} -> updateSystemVersion(String pkey, String key, V2SystemVersion)',
          'POST /extension/core/systems/{pkey}/system_versions/fetch_default -> fetchSystemVersions(String pkey, ISearchContext)',
          'POST /extension/core/systems/{pkey}/system_merges -> createSystemMerge(String pkey, V2SystemMerge)',
          'PUT /extension/core/systems/{pkey}/system_merges/{key} -> updateSystemMerge(String pkey, String key, V2SystemMerge)',
          'GET /extension/core/systems/{pkey}/system_merges/{key} -> getSystemMerge(String pkey, String key)',
          'DELETE /extension/core/systems/{pkey}/system_merges/{key} -> removeSystemMerge(String pkey, String key)',
          'POST /extension/core/systems/{pkey}/system_merges/fetch_default -> fetchSystemMerges(String pkey, ISearchContext)',
          'GET /extension/core/deploy_systems/{key} -> getDeploySystem(String key)',
          'POST /extension/core/deploy_systems -> createDeploySystem(V2DeploySystem)',
          'PUT /extension/core/deploy_systems/{key} -> updateDeploySystem(String key, V2DeploySystem)',
        ],
        dataModels: [
          'V2System: market_url, product_id, type, http_url_to_repo, default_branch, product_group_id.',
          'V2SystemSource: system_id, name, oss_file, digest, version.',
          'V2SystemMerge: system_id, merge_system_id, merge_system_source_id, valid_flag, order_value, settings, dependencies.',
          'V2SystemVersion: system_id, system_source_id, type, state, oss_file, digest, version, sources, default_flag.',
          'V2DeploySystem: system_id, system_version_id, oss_file, oss_file_digest, data_sources, settings.',
        ],
        reusablePath: [
          'PSCorePrdFuncRTService.doInstall(PSCorePrdFunc) creates or updates V2SystemMerge records.',
          'PSCorePrdFuncRTService.doReload(PSCorePrdFunc, V2System) commits NEEDRELOAD statuses and publishes deploy-system version.',
          'PSCorePrdVerRTService.build(PSCorePrdVer) creates OSS model files and updates V2SystemSource/V2SystemVersion.',
          'ICloudExtensionClient exposes the native system/source/version/merge/deploy REST mappings.',
        ],
        routeOptions: [
          'POST /devops/dynamodelapi/{id}/{model}/{key}/{method} (platform-superuser gate in DevOpsRestController).',
          'POST /{id}/extension/dynamodelapi/{model}/{key}/{method} (ExtensionGatewayRestController, extensiongateway=true).',
          'PLM entity actions POST /install, POST /reload, POST /uninstall carry UPDATE access and a resource key.',
        ],
        unexecuted: [
          'No native system/source/merge registration was executed in this audit.',
          'No OSS upload, package install, runtime reload, role matrix, or fresh-session readback was executed.',
        ],
      },
      K03: {
        classification: 'OPEN-NATIVE-UPDATE-ROLLBACK-ENTRY-PARTIAL',
        reusablePath: [
          'PSCorePrdVerRTService.doUpdate(PSCorePrdVer) changes version name/default flag.',
          'PSCorePrdVerRTService.doRemove(PSCorePrdVer) deletes merge versions; it is not an explicit transactional rollback.',
          'ISysCloudExtensionUtilRuntime.applySystemVersion and HubSysExtensionUtilRuntimeBase.onApplySystemVersion can point a deploy system at a prior built version.',
          'Version publication uses deploysystem-{id}-ver and Nacos listener reloads only when reload gates are enabled.',
        ],
        missingOrUnsafeForClosure: [
          'There is no method named rollback in the native marketplace/version service.',
          'There is no read-only API here that proves previous runtime/data/permission snapshots are restored.',
          'The local file-store rollback receipts are independent of V2System/V2SystemSource/V2SystemMerge/V2DeploySystem state.',
        ],
        unexecuted: [
          'No previous->next native update was run.',
          'No fault-injected native update recovery was run.',
          'No next->previous native rollback or runtime/data/permission readback was run.',
        ],
      },
    },
    missingOrBlockingEvidence: [
      {
        area: 'runtime reload gates',
        evidence: [
          'ServiceHubBase requires ServiceHubSetting.enableReloadSystem and DeploySystem.enableReload=true, and ignores reload while debug or before installation.',
          'NacosServiceHubSettingBase reads enablereloadsystem; no current live value was read by this audit.',
        ],
      },
      {
        area: 'permissions',
        evidence: [
          'DevOpsRestController.invokeDynaModelAPI rejects callers unless AuthenticationUser.superuser == 1.',
          'PLM install/reload/uninstall service metadata declares UPDATE and needResourceKey=true.',
          'The audit did not call either route and did not infer permission from hidden frontend buttons.',
        ],
      },
      {
        area: 'frontend/native market gap',
        evidence: [
          'modelingweb environment.js has marketAddress: "" and no native marketplace action contract.',
          'The PLM frontend has PSCorePrdFunc action metadata, but static metadata is not runtime acceptance.',
        ],
      },
      {
        area: 'source/runtime byte alignment',
        evidence: [
          'The current ibiz-service-hub source and older modelingservice mirror are both bound with independent hashes.',
          'No build, served-JAR hash, container replacement, or reload was performed in this audit.',
        ],
      },
    ],
    bindings,
    receipts,
    executionBoundary: {
      dockerCreateOrRecreate: false,
      imagePull: false,
      serviceStartOrRestart: false,
      sharedDatabaseOrCacheWrite: false,
      nativeMarketplaceRegistration: false,
      nativeOSSUpload: false,
      nativeInstall: false,
      nativeUpdate: false,
      nativeRollback: false,
      nativeRuntimeReload: false,
      realMarketplaceAcceptance: false,
    },
  };
}

function markdown(report) {
  const lines = [
    '# K02/K03 Native Marketplace Audit',
    '',
    `Snapshot date: ${report.snapshotDate}. Contract: \`${report.contract}\`.`,
    '',
    'This report is read-only. It records reusable native source paths and byte hashes; it does not claim that any native marketplace action was executed.',
    '',
    '## Findings',
    '',
    `- K02: **${report.findings.K02.classification}**.`,
    `- K03: **${report.findings.K03.classification}**.`,
    '',
    'K02 reusable path:',
    '',
    ...report.findings.K02.reusablePath.map((item) => `- ${item}`),
    '',
    'Native system/source/version/merge/deploy endpoints:',
    '',
    ...report.findings.K02.nativeContracts.map((item) => `- \`${item}\``),
    '',
    'Native data models:',
    '',
    ...report.findings.K02.dataModels.map((item) => `- ${item}`),
    '',
    'K02 route options:',
    '',
    ...report.findings.K02.routeOptions.map((item) => `- \`${item}\``),
    '',
    'K03 reusable path:',
    '',
    ...report.findings.K03.reusablePath.map((item) => `- ${item}`),
    '',
    'K03 missing or unsafe for closure:',
    '',
    ...report.findings.K03.missingOrUnsafeForClosure.map((item) => `- ${item}`),
    '',
    '## Blocking Evidence',
    '',
    ...report.missingOrBlockingEvidence.flatMap((item) => [
      `### ${item.area}`,
      '',
      ...item.evidence.map((evidence) => `- ${evidence}`),
      '',
    ]),
    '## Source Bindings',
    '',
    '| ID | Path and line | Method/signature | SHA-256 |',
    '| --- | --- | --- | --- |',
    ...report.bindings.map((item) => `| ${item.id} | \`${item.repo}/${item.path}:${item.line}\` | \`${item.signature}\` | \`${item.sha256}\` |`),
    '',
    'The `gitHead` and `gitStatusForPath` fields in the JSON report preserve the current repository revision and dirty-path observation without staging or modifying any repository.',
    '',
    '## Existing Receipt Bindings',
    '',
    '| Receipt | SHA-256 | Status/boundary observation |',
    '| --- | --- | --- |',
    ...report.receipts.map((item) => `| \`${item.path}\` | \`${item.sha256}\` | ${item.status ?? item.excerpt.requiredLabels?.join(', ') ?? 'read-only binding'} |`),
    '',
    'The existing package and offline receipts explicitly keep native marketplace acceptance false. Their local file-store install/update/rollback evidence is not treated as native registration or native runtime rollback.',
    '',
    '## Unexecuted Boundary',
    '',
    ...Object.entries(report.executionBoundary).map(([key, value]) => `- \`${key}\`: \`${value}\``),
    '',
    'Re-run the audit without side effects:',
    '',
    '```sh',
    'node scripts/k02-k03-native-marketplace-audit.mjs --format=json --output /tmp/k02-k03-native-marketplace-audit.json',
    'node scripts/k02-k03-native-marketplace-audit.mjs --format=markdown --output /tmp/k02-k03-native-marketplace-audit.md',
    '```',
    '',
  ];
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = { format: 'json', output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--format' || value.startsWith('--format=')) {
      args.format = value.startsWith('--format=') ? value.slice('--format='.length) : argv[++index];
    } else if (value === '--output' || value.startsWith('--output=')) {
      args.output = value.startsWith('--output=') ? value.slice('--output='.length) : argv[++index];
    } else if (value === '--help') {
      console.log('Usage: node scripts/k02-k03-native-marketplace-audit.mjs [--format=json|markdown] [--output PATH]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }
  if (!['json', 'markdown'].includes(args.format)) {
    throw new Error(`Unsupported format: ${args.format}`);
  }
  if (args.output && !args.output.startsWith('/')) {
    args.output = resolve(workspaceRoot, args.output);
  }
  return args;
}

export { buildReport, markdown, workspaceRoot };

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = parseArgs(process.argv.slice(2));
  const report = buildReport();
  const output = args.format === 'markdown' ? markdown(report) : `${JSON.stringify(report, null, 2)}\n`;
  if (args.output) {
    mkdirSync(dirname(args.output), { recursive: true });
    writeFileSync(args.output, output, 'utf8');
  } else {
    process.stdout.write(output);
  }
}
