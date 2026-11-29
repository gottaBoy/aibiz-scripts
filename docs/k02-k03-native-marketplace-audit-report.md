# K02/K03 Native Marketplace Audit

Snapshot date: 2026-11-29. Contract: `k02-k03-native-marketplace-audit-v1`.

This report is read-only. It records reusable native source paths and byte hashes; it does not claim that any native marketplace action was executed.

## Findings

- K02: **PARTIAL-NATIVE-ENTRY-REUSED-BUT-UNACCEPTED**.
- K03: **OPEN-NATIVE-UPDATE-ROLLBACK-ENTRY-PARTIAL**.

K02 reusable path:

- PSCorePrdFuncRTService.doInstall(PSCorePrdFunc) creates or updates V2SystemMerge records.
- PSCorePrdFuncRTService.doReload(PSCorePrdFunc, V2System) commits NEEDRELOAD statuses and publishes deploy-system version.
- PSCorePrdVerRTService.build(PSCorePrdVer) creates OSS model files and updates V2SystemSource/V2SystemVersion.
- ICloudExtensionClient exposes the native system/source/version/merge/deploy REST mappings.

Native system/source/version/merge/deploy endpoints:

- `GET /extension/core/systems/{key} -> ICloudExtensionClient.getSystem(String key)`
- `POST /extension/core/systems -> ICloudExtensionClient.createSystem(V2System)`
- `PUT /extension/core/systems/{key} -> ICloudExtensionClient.updateSystem(String key, V2System)`
- `POST /extension/core/systems/fetch_default -> ICloudExtensionClient.fetchSystems(ISearchContext)`
- `GET /extension/core/systems/{pkey}/system_sources/{key} -> getSystemSource(String pkey, String key)`
- `POST /extension/core/systems/{pkey}/system_sources -> createSystemSource(String pkey, V2SystemSource)`
- `PUT /extension/core/systems/{pkey}/system_sources/{key} -> updateSystemSource(String pkey, String key, V2SystemSource)`
- `POST /extension/core/systems/{pkey}/system_sources/fetch_default -> fetchSystemSources(String pkey, ISearchContext)`
- `GET /extension/core/systems/{pkey}/system_versions/{key} -> getSystemVersion(String pkey, String key)`
- `DELETE /extension/core/systems/{pkey}/system_versions/{key} -> removeSystemVersion(String pkey, String key)`
- `POST /extension/core/systems/{pkey}/system_versions -> createSystemVersion(String pkey, V2SystemVersion)`
- `PUT /extension/core/systems/{pkey}/system_versions/{key} -> updateSystemVersion(String pkey, String key, V2SystemVersion)`
- `POST /extension/core/systems/{pkey}/system_versions/fetch_default -> fetchSystemVersions(String pkey, ISearchContext)`
- `POST /extension/core/systems/{pkey}/system_merges -> createSystemMerge(String pkey, V2SystemMerge)`
- `PUT /extension/core/systems/{pkey}/system_merges/{key} -> updateSystemMerge(String pkey, String key, V2SystemMerge)`
- `GET /extension/core/systems/{pkey}/system_merges/{key} -> getSystemMerge(String pkey, String key)`
- `DELETE /extension/core/systems/{pkey}/system_merges/{key} -> removeSystemMerge(String pkey, String key)`
- `POST /extension/core/systems/{pkey}/system_merges/fetch_default -> fetchSystemMerges(String pkey, ISearchContext)`
- `GET /extension/core/deploy_systems/{key} -> getDeploySystem(String key)`
- `POST /extension/core/deploy_systems -> createDeploySystem(V2DeploySystem)`
- `PUT /extension/core/deploy_systems/{key} -> updateDeploySystem(String key, V2DeploySystem)`

Native data models:

- V2System: market_url, product_id, type, http_url_to_repo, default_branch, product_group_id.
- V2SystemSource: system_id, name, oss_file, digest, version.
- V2SystemMerge: system_id, merge_system_id, merge_system_source_id, valid_flag, order_value, settings, dependencies.
- V2SystemVersion: system_id, system_source_id, type, state, oss_file, digest, version, sources, default_flag.
- V2DeploySystem: system_id, system_version_id, oss_file, oss_file_digest, data_sources, settings.

K02 route options:

- `POST /devops/dynamodelapi/{id}/{model}/{key}/{method} (platform-superuser gate in DevOpsRestController).`
- `POST /{id}/extension/dynamodelapi/{model}/{key}/{method} (ExtensionGatewayRestController, extensiongateway=true).`
- `PLM entity actions POST /install, POST /reload, POST /uninstall carry UPDATE access and a resource key.`

K03 reusable path:

- PSCorePrdVerRTService.doUpdate(PSCorePrdVer) changes version name/default flag.
- PSCorePrdVerRTService.doRemove(PSCorePrdVer) deletes merge versions; it is not an explicit transactional rollback.
- ISysCloudExtensionUtilRuntime.applySystemVersion and HubSysExtensionUtilRuntimeBase.onApplySystemVersion can point a deploy system at a prior built version.
- Version publication uses deploysystem-{id}-ver and Nacos listener reloads only when reload gates are enabled.

K03 missing or unsafe for closure:

- There is no method named rollback in the native marketplace/version service.
- There is no read-only API here that proves previous runtime/data/permission snapshots are restored.
- The local file-store rollback receipts are independent of V2System/V2SystemSource/V2SystemMerge/V2DeploySystem state.

## Blocking Evidence

### runtime reload gates

- ServiceHubBase requires ServiceHubSetting.enableReloadSystem and DeploySystem.enableReload=true, and ignores reload while debug or before installation.
- NacosServiceHubSettingBase reads enablereloadsystem; no current live value was read by this audit.

### permissions

- DevOpsRestController.invokeDynaModelAPI rejects callers unless AuthenticationUser.superuser == 1.
- PLM install/reload/uninstall service metadata declares UPDATE and needResourceKey=true.
- The audit did not call either route and did not infer permission from hidden frontend buttons.

### frontend/native market gap

- modelingweb environment.js has marketAddress: "" and no native marketplace action contract.
- The PLM frontend has PSCorePrdFunc action metadata, but static metadata is not runtime acceptance.

### source/runtime byte alignment

- The current ibiz-service-hub source and older modelingservice mirror are both bound with independent hashes.
- No build, served-JAR hash, container replacement, or reload was performed in this audit.

## Source Bindings

| ID | Path and line | Method/signature | SHA-256 |
| --- | --- | --- | --- |
| cloud-extension-client | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/cloudutil/client/ICloudExtensionClient.java:77` | `V2System getSystem(@PathVariable("key") String key);` | `86dc578bec27a0c1c01d2e21a9ae6405ee0ad58ae01935b02a92d9b817649bee` |
| v2-system-model | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2System.java:11` | `public class V2System extends EntityBase` | `bd9b347b0dfa781ee8ffcafbad3a748b0dea74d167dfab6277321755ce458eaf` |
| v2-system-source-model | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemSource.java:11` | `public class V2SystemSource extends EntityBase` | `b1092e72826c570a6cd3fe7c993af7ec5c4f69bf33e28a10c21efa18ee4d66a6` |
| v2-system-merge-model | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemMerge.java:11` | `public class V2SystemMerge extends EntityBase` | `5a6b59dacec162299acb9bccae2b96028a15acdaeb10e84ed21d9773ef31d2fb` |
| v2-system-version-model | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemVersion.java:12` | `public class V2SystemVersion extends EntityBase` | `e058b32a67d44c2332aad7a5bd067be4624b148a3e1c9ffb3b19d1bbd402d0af` |
| v2-deploy-system-model | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2DeploySystem.java:12` | `public class V2DeploySystem extends EntityBase` | `50dd3296992912fc36cb0e3e9d09ac48378752befe9cd1a7db1dd44ad9b4c899` |
| merge-status-enum | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/util/domain/V2SystemMergeStatus.java:3` | `public enum V2SystemMergeStatus` | `47a766c6144a971739738b988a28d2a0e50b4e1e052c58237399ad265e5fc002` |
| cloud-extension-runtime-contract | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/sysutil/ISysCloudExtensionUtilRuntime.java:113` | `boolean publishDeploySystemVer(String id);` | `c9487dcbfe1b4aa827d8ffb63cbc2792584b3ff6f46882d8b2f4d186526a529d` |
| market-function-service | `ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdFuncRTService.java:621` | `protected Object doInstall(PSCorePrdFunc m) throws Exception` | `3193344850c96723e5057dc7d2a324302fff4ec7c8988c9edf55d621ec16b6b2` |
| market-version-service | `ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdVerRTService.java:350` | `public Object createMergeVersion(PSCorePrdVer m) throws Exception` | `12346ede0c069280ad0febfb7e57b20ce63c999a6b6b44a82bfa1f946082826a` |
| hub-runtime-apply | `ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/HubSysExtensionUtilRuntimeBase.java:1281` | `public V2DeploySystem applySystemVersion(String deploySystemId, String versionId, boolean publishVer)` | `d986fd0f24d246294d8461e76792df9436c9648b418aa3c701e6f5047ba9d6cc` |
| runtime-reload | `ibiz-service-hub/libs/ibiz-plugin-extension/src/main/java/net/ibizsys/central/plugin/extension/sysutil/SysExtensionUtilRuntimeBase.java:2064` | `public void reloadExtension(String strExtensionId)` | `65da6081ae1898c29b92f6cade7336bbced640f51b21872d9e64d2a18cc26f3f` |
| reload-config-gate | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/ServiceHubBase.java:372` | `if (this.getServiceHubSetting().isEnableReloadSystem() && !this.isEnableDebug())` | `cc47e4da9e2df0c4327dc0e185a31aa93311b6431711c78bbb1efa29b84311be` |
| reload-config-source | `ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/NacosServiceHubSettingBase.java:305` | `value = config.get("enablereloadsystem");` | `7d067ff8905a3ed3dae391dc1b8245f440c35ae7d2e01f8be2ee67ca7ff3b1f4` |
| devops-dynamodel-route | `ibiz-service-hub/libs/ibiz-cloud-devops-core/src/main/java/net/ibizsys/central/cloud/devops/core/spring/controller/DevOpsRestController.java:262` | `public ResponseEntity<Object> invokeDynaModelAPIGetMethod` | `bf4e37c9c5059978fb00f2f26f7ce7648658a6d7b809301e005c1dc540d8774c` |
| devops-dynamodel-dispatch | `ibiz-service-hub/libs/ibiz-cloud-devops-dynamodelapi/src/main/java/net/ibizsys/central/cloud/devops/dynamodelapi/addin/DefaultDevOpsDynaModelAPI.java:14` | `public class DefaultDevOpsDynaModelAPI extends DevOpsDynaModelAPIBase` | `e636e870bef8c6800742794c19c6b789d79560497ebc4f5172e10620122d8cae` |
| extension-gateway-route | `modelingservice/src/ibiz-cloud-core/net/ibizsys/central/cloud/core/spring/controller/ExtensionGatewayRestController.java:118` | `public ResponseEntity<Object> invokeDynaModelAPIGetMethod` | `7b02e0e1319c8d1a792ddb4484fed0d6355a0a7901f482bf98059b73cfae1b9f` |
| modelingservice-market-mirror | `modelingservice/src/ibiz-plugin-extension/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdFuncRTService.java:540` | `protected Object doInstall(PSCorePrdFunc m) throws Exception` | `cefb23063246468080ccb75500a194448acb8216c046d8823d50ef171f0695cb` |
| modelingservice-version-mirror | `modelingservice/src/ibiz-plugin-extension/net/ibizsys/central/plugin/extension/psmodel/service/PSCorePrdVerRTService.java:325` | `public Object createMergeVersion(PSCorePrdVer m) throws Exception` | `da9db15cdaec356316c212719a7b777ec2ab49200dc86ddf1afd7912ceb8ba21` |
| plm-service-api-model | `plm/model/PSSYSSERVICEAPIS/ServiceAPI.json:82341` | `"uniqueTag" : "PSCOREPRDFUNC__DEACTION__INSTALL"` | `a7d1e0969b12490870fb813fbfa62017706e85df035979f819252a214e191f28` |
| plm-web-market-actions | `plm-web/src/publish/model/entities/ps-core-prd-func.ts:817` | `codeName: 'install'` | `186d7f5ce692057668e61eb57cba3cc446d6df47dd80e1959a855e37bab23dea` |
| modelingweb-market-config | `modelingweb/app/public/environments/environment.js:16` | `marketAddress:` | `cb6db656032ea32d2bc03870efa081d598881be20c62512240e10a759ccec4aa` |

The `gitHead` and `gitStatusForPath` fields in the JSON report preserve the current repository revision and dirty-path observation without staging or modifying any repository.

## Existing Receipt Bindings

| Receipt | SHA-256 | Status/boundary observation |
| --- | --- | --- |
| `scripts/records/aibiz-real-marketplace-package-20261122.json` | `5506d65feef9a9481dc8ad0fdbcf55909315601295b785b83f0a7eeb2fad1038` | real-official-source-package-built-and-file-replayed-native-market-not-installed |
| `scripts/records/aibiz-offline-implementation-20261122.json` | `fb1608c9f923dea484f3f185f4efc4bd8355e285dbbafd30024d695245b25e13` | implemented-file-delivery-subset-native-offline-acceptance-blocked |
| `scripts/records/aibiz-personal-config-registration-20261122.json` | `44824876a54ff356d0bcc147b0906d0b09a18b7ec0d03c33ae3f8695b9c90ab1` | missing-native-system-registration-and-unaccepted-native-api-access |
| `scripts/docs/K02-K03-O01-CLOSEOUT-PLAN-20261127.md` | `cafe18f6e291542b13ae0960b1905a06ab59b04bf086d3640441350a4b3874fc` | BLOCKED-NATIVE-MARKET-UNEXECUTED, BLOCKED-NATIVE-UPDATE-ROLLBACK-UNEXECUTED |

The existing package and offline receipts explicitly keep native marketplace acceptance false. Their local file-store install/update/rollback evidence is not treated as native registration or native runtime rollback.

## Unexecuted Boundary

- `dockerCreateOrRecreate`: `false`
- `imagePull`: `false`
- `serviceStartOrRestart`: `false`
- `sharedDatabaseOrCacheWrite`: `false`
- `nativeMarketplaceRegistration`: `false`
- `nativeOSSUpload`: `false`
- `nativeInstall`: `false`
- `nativeUpdate`: `false`
- `nativeRollback`: `false`
- `nativeRuntimeReload`: `false`
- `realMarketplaceAcceptance`: `false`

Re-run the audit without side effects:

```sh
node scripts/k02-k03-native-marketplace-audit.mjs --format=json --output /tmp/k02-k03-native-marketplace-audit.json
node scripts/k02-k03-native-marketplace-audit.mjs --format=markdown --output /tmp/k02-k03-native-marketplace-audit.md
```
