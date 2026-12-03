import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { PRODUCT_ADDON_INITIALIZATION_CODE, PRODUCT_ADDON_INIT_PATHS,
  ORIGINAL_PRODUCT_SERVICE_API_SHA256, planProductAddonInitialization,
  productAddonInitializationModels } from '../prepare-resource-addon-settings-initialization.mjs';
import { RESOURCE_ADDON_COUNTERS } from '../repair-resource-addon-read-counters.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const read = path => fs.readFileSync(join(workspace, path), 'utf8');
const json = path => JSON.parse(read(path));
const sha = data => createHash('sha256').update(data).digest('hex');
const originalCreateCommit = '24dd8022a2d3df50a204977c06acf0318acbe682';
const originalSource = path => execFileSync('git', ['--no-pager', '-C', join(workspace, 'plm'),
  'show', `${originalCreateCommit}:${path.slice(4)}`], {
  env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
});

test('product Create retains original contract; explicit initialization requires UPDATE and REQUIRED', () => {
  const { logic, action, hook } = productAddonInitializationModels();
  assert.deepEqual(json(PRODUCT_ADDON_INIT_PATHS.logic), logic);
  assert.deepEqual(json(PRODUCT_ADDON_INIT_PATHS.action), action);
  const entity = json(PRODUCT_ADDON_INIT_PATHS.entity), create = json(PRODUCT_ADDON_INIT_PATHS.create);
  assert.deepEqual(entity.getAllPSDEActions.find(row => row.codeName === 'Create'), create);
  assert.deepEqual(entity.getAllPSDEActions.find(row => row.codeName === action.codeName), action);
  assert.deepEqual(entity.getAllPSDELogics.find(row => row.codeName === logic.codeName), logic);
  assert.equal(action.dataAccessAction, 'UPDATE');
  assert.equal(action.transactionMode, 'REQUIRED');
  assert.equal(create.dataAccessAction, 'CREATE');
  const after = create.getAfterPSDEActionLogics;
  assert.ok(!after.some(row => row.codeName === hook.codeName));
  assert.ok(after.at(-1).getPSDELogic.path.endsWith('/auto_create_members.json'));
  assert.ok(after.every(row => !row.asyncMode && !row.async));
  for (const role of ['USER_R', 'USER_RW']) {
    const value = entity.getAllPSDEUserRoles.find(row => row.roleTag === role);
    assert.ok(!value.getPSDEUserRoleOPPrivs.some(row => row.dataAccessAction === 'UPDATE'));
  }
  assert.ok(entity.getAllPSDEUserRoles.find(row => row.roleTag === 'ADMIN_RW')
    .getPSDEUserRoleOPPrivs.some(row => row.dataAccessAction === 'UPDATE'));
});

test('first-use-only script gates permissions, context and active transaction before any addon side effect', () => {
  const code = PRODUCT_ADDON_INITIALIZATION_CODE;
  const acl = code.indexOf("testDataAccessActionIf(actor, ownerId, 'UPDATE')");
  const fetch = code.indexOf("sys.getDataEntityRuntime('addon')");
  const create = code.indexOf('addon.create(fresh)');
  assert.ok(acl > 0 && acl < fetch && fetch < create);
  assert.ok(code.indexOf("fail('ADDON_INIT_CONTEXT', true)") < fetch);
  assert.ok(code.indexOf("fail('ADDON_INIT_RESOURCE', true)") < fetch);
  assert.ok(code.indexOf("fail('ADDON_INIT_TRANSACTION')") < fetch);
  assert.match(code, /isActualTransactionActive\(\)/);
  assert.match(code, /isCurrentTransactionReadOnly\(\)/);
  assert.match(code, /if \(!owners\.isEmpty\(\)\) \{ return \}/);
  assert.ok(code.indexOf('if (!owners.isEmpty())') < code.indexOf('validate(fetch(true)'));
  assert.match(code, /addon\.fillEntityKeyValue\(fresh\)/);
  assert.ok(!/\b(?:template|row|stored|incoming)\.(?:set|reset|create|update|save|remove)\s*\(/.test(code));
  assert.ok(!/\baddon\.(?:save|update|remove)\s*\(/.test(code));
  assert.ok(!/\b(?:SQL|INSERT INTO|UPDATE ADDON|DELETE FROM|KeyValueUtils\.gen)/i.test(code));
});

test('model runtime places synchronous AFTER work inside the normal REQUIRED action boundary', () => {
  const central = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java');
  const base = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java');
  assert.match(central, /ActionSessionManager\.getCurrentSession\(\)\.execute\(this, new IAction\(\)/);
  assert.match(central, /return onExecuteAction\(strActionName, iPSDEAction2, args, null\)/);
  assert.ok(base.indexOf('objRet = onExecuteActionReal(strActionName, iPSDEAction, args, actionData);')
    < base.indexOf('objRet = this.executeActionLogics(args, objRet, iPSDEAction, DEActionLogicAttachModes.AFTER'));
  const propagation = base.slice(base.indexOf('protected int getTransactionalPropagation('));
  assert.match(propagation, /TransactionModes\.REQUIRED/);
  assert.match(propagation, /return ITransactionalUtil\.PROPAGATION_REQUIRED/);
  assert.match(base, /this\.fillEntityKeyValue\(iEntityBase\)/);
  assert.match(base, /this\.checkKeyState\(strUniqueTag\)/);
  const addon = json('plm/model/PSMODULES/Base/PSDATAENTITIES/addon.json');
  assert.equal(addon.unionKeyMode, 'DIGEST');
  assert.deepEqual(addon.getUnionKeyValuePSDEFields.map(row => row.codeName),
    ['addon_type', 'owner_type', 'owner_subtype', 'owner_id']);
  const table = json('plm/model/PSSYSDBSCHEMES/DEFAULT.json').getAllPSSysDBTables.find(row => row.name === 'ADDON');
  assert.equal(table.getAllPSSysDBColumns.find(row => row.name === 'ID').pKey, true);
});

test('current Create is byte-identical to immutable original including no-members caller contract', () => {
  const bytes = originalSource(PRODUCT_ADDON_INIT_PATHS.create);
  assert.equal(sha(bytes), '4ceb7f993922a1957cb7255a72b447c86f8a33ff08fd6ce72db0f6287118132b');
  const old = JSON.parse(bytes), current = json(PRODUCT_ADDON_INIT_PATHS.create);
  assert.ok(!old.getAfterPSDEActionLogics.some(row => row.codeName === 'InitializeAddonSettings'));
  assert.ok(old.getAfterPSDEActionLogics.at(-1).getPSDELogic.path.endsWith('/auto_create_members.json'));
  assert.deepEqual(current, old);
  assert.equal(read(PRODUCT_ADDON_INIT_PATHS.create), bytes.toString());
});

test('native source binds new DTO, nested members, ordered hooks and model logic selection without navigation rebinding', () => {
  const base = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.java');
  const central = read('ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java');
  const after = base.indexOf('objRet = this.executeActionLogics(args, objRet, iPSDEAction, DEActionLogicAttachModes.AFTER');
  const nested = base.indexOf('this.translateEntityNestedDERsAfterProceed((IEntityBase)objRet');
  assert.ok(nested > 0 && nested < after);
  const internal = central.slice(central.indexOf('if (nActionLogicType == DEActionLogicTypes.INTERNAL)'));
  assert.ok(internal.indexOf('this.getDELogicRuntime(iPSDEActionLogic.getPSDELogicMust())')
    < internal.indexOf('iDELogicRuntime.execute(new Object[] { dstEntityDTO })'));
  assert.match(internal, /dstEntityDTO = iEntityDTO/);
  assert.match(central, /createDefaultDELogicRuntime\(IPSDELogic iPSDELogic\) \{\s*return new DELogicRuntime\(\)/);
  const members = json('plm/model/PSSYSAPPS/plmweb/PSAPPDATAENTITIES/product_member.json')
    .getAllPSAppDEUILogics.find(row => row.codeName === 'create_default_temp_members');
  const params = members.getPSDEUILogicNodes.find(row => row.codeName === 'PREPAREJSPARAM1').getPSDEUILogicNodeParams;
  assert.ok(params.some(row => row.dstFieldName === 'role_id' && row.srcValue === 'admin'));
  assert.ok(params.some(row => row.dstFieldName === 'user_id' && row.srcFieldName === 'srfuserid'));
  assert.ok(!PRODUCT_ADDON_INITIALIZATION_CODE.includes('session.getAppContext()'));
});

test('explicit initializer has one normal resource-key UPDATE service declaration without frontend catalog changes', () => {
  const service = json('plm/model/PSSYSSERVICEAPIS/ServiceAPI.json').getPSDEServiceAPIs
    .find(row => row.getPSDataEntity?.path === PRODUCT_ADDON_INIT_PATHS.entity.slice('plm/model/'.length));
  assert.ok(service);
  const methods = service.getPSDEServiceAPIMethods.filter(row =>
    row.getPSDEAction?.path === PRODUCT_ADDON_INIT_PATHS.action.slice('plm/model/'.length));
  assert.deepEqual(methods, [productAddonInitializationModels().serviceMethod]);
  const app = json('plm/model/PSSYSAPPS/plmweb/PSAPPDATAENTITIES/product.json');
  assert.ok(!app.getAllPSAppDEMethods.some(row => row.codeName === 'initialize_addon_settings'));
});

test('exact inverse restores original product, Create and approved clean ServiceAPI bytes', () => {
  const { action, logic, serviceMethod } = productAddonInitializationModels();
  let entity = read(PRODUCT_ADDON_INIT_PATHS.entity);
  for (const item of [action, logic]) {
    const token = `, ${JSON.stringify(item)} `;
    assert.equal(entity.split(token).length, 2, item.codeName);
    entity = entity.replace(token, '');
  }
  assert.equal(sha(entity), '7915ead75ba4479a74ce6e4436727777dfe1a1f71cc925e46edcfe1b56aeba7a');
  assert.equal(entity, originalSource(PRODUCT_ADDON_INIT_PATHS.entity).toString());
  const create = read(PRODUCT_ADDON_INIT_PATHS.create);
  assert.equal(create, originalSource(PRODUCT_ADDON_INIT_PATHS.create).toString());
  const api = read(PRODUCT_ADDON_INIT_PATHS.serviceApi);
  const token = `, ${JSON.stringify(serviceMethod)} `;
  assert.equal(api.split(token).length, 2);
  assert.equal(sha(api.replace(token, '')), ORIGINAL_PRODUCT_SERVICE_API_SHA256);
});

test('native data-access chain uses existing product access manager and owned row identity', () => {
  const code = PRODUCT_ADDON_INITIALIZATION_CODE;
  assert.match(code, /actor\.isAnonymoususer\(\)/);
  assert.match(code, /actor\.getOrgid\(\)/);
  assert.match(code, /product\.getDataEntityAccessManager\(\)\.testDataAccessActionIf/);
  assert.ok(!code.includes("session.getAppContext()"), 'Navigation context is not the target identity');
  assert.match(code, /incoming\.get\('product_id'\) != ownerId/);
  assert.match(code, /stored\.get\('id'\) != ownerId/);
  const manager = read('ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/dataentity/security/DataEntityAccessManager.java');
  assert.match(manager, /getPSDEUserRoles\(.*strAccessAction\)/);
  assert.match(manager, /return existsData\(iUserContext, objKey, strAccessAction\)/);
  const adminQuery = json('plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEDATAQUERIES/admin/PSDEDQCODES/MYSQL5.json');
  assert.ok(adminQuery.getPSDEDataQueryCodeConds.some(row =>
    row.customCond.includes('PRODUCT_MEMBER') && row.customCond.includes("'admin'")));
});

test('initialization leaves delivered result-only counter code byte-identical', () => {
  const receipt = json('scripts/records/b01-addon-read-counters-20261202.json');
  for (const file of receipt.modelFiles.filter(row => row.path.includes('/PSDELOGICS/'))) {
    assert.equal(sha(fs.readFileSync(join(workspace, file.path))), file.sha256, file.path);
  }
  for (const spec of RESOURCE_ADDON_COUNTERS) {
    const entity = json(spec.entityPath), counter = json(spec.logicPath);
    assert.deepEqual(entity.getAllPSDELogics.find(row => row.codeName === spec.name), counter);
    assert.ok(!/\.\s*(create|update|save|remove|reset)\(/.test(counter.getPSDELogicNodes.find(row => row.code).code));
  }
});

test('preparation is idempotent and preserves unrelated existing bytes', t => {
  assert.ok(planProductAddonInitialization().every(row => row.before === row.after && row.additions === 0));
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-addon-init-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const entity = json(PRODUCT_ADDON_INIT_PATHS.entity);
  const create = json(PRODUCT_ADDON_INIT_PATHS.create);
  entity.getAllPSDEActions = entity.getAllPSDEActions.filter(row => row.codeName !== 'initialize_addon_settings');
  entity.getAllPSDELogics = entity.getAllPSDELogics.filter(row => row.codeName !== 'initialize_addon_settings');
  entity.fixtureUserEdit = 'keep 中文😀';
  const serviceText = read(PRODUCT_ADDON_INIT_PATHS.serviceApi)
    .replace(`, ${JSON.stringify(productAddonInitializationModels().serviceMethod)} `, '');
  for (const [path, value] of [[PRODUCT_ADDON_INIT_PATHS.entity, entity], [PRODUCT_ADDON_INIT_PATHS.create, create]]) {
    fs.mkdirSync(dirname(join(root, path)), { recursive: true });
    fs.writeFileSync(join(root, path), path === PRODUCT_ADDON_INIT_PATHS.create
      ? read(path) : JSON.stringify(value, null, 3));
  }
  fs.mkdirSync(dirname(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi)), { recursive: true });
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi), serviceText);
  const plan = planProductAddonInitialization({ workspace: root });
  const patched = plan.find(row => row.path === PRODUCT_ADDON_INIT_PATHS.entity);
  assert.ok(patched.after.includes('"fixtureUserEdit": "keep 中文😀"'));
  assert.equal(JSON.parse(patched.after).fixtureUserEdit, entity.fixtureUserEdit);
  assert.equal(plan.reduce((sum, row) => sum + row.additions, 0), 5);
  const api = JSON.parse(serviceText);
  const product = api.getPSDEServiceAPIs.find(row => row.codeName === 'product');
  product.getPSDEServiceAPIMethods.push(productAddonInitializationModels().serviceMethod,
    productAddonInitializationModels().serviceMethod);
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi), JSON.stringify(api));
  assert.throws(() => planProductAddonInitialization({ workspace: root }), /Duplicate initializer/);
  product.getPSDEServiceAPIMethods.pop();
  product.getPSDEServiceAPIMethods.at(-1).dataAccessAction = 'READ';
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi), JSON.stringify(api));
  assert.throws(() => planProductAddonInitialization({ workspace: root }), /Conflicting initializer/);
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi), `${serviceText}\n`);
  assert.throws(() => planProductAddonInitialization({ workspace: root }), /Unreviewed ServiceAPI baseline/);
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.serviceApi), serviceText);
  const malformed = JSON.parse(fs.readFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.create)));
  malformed.getAfterPSDEActionLogics.reverse();
  fs.writeFileSync(join(root, PRODUCT_ADDON_INIT_PATHS.create), JSON.stringify(malformed));
  assert.throws(() => planProductAddonInitialization({ workspace: root }));
});

const nativeEnabled = process.env.AIBIZ_ADDON_INIT_NATIVE === '1';
const nativeProbe = String.raw`
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Proxy
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.h2.jdbcx.JdbcDataSource
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import net.ibizsys.central.SystemRuntime
import net.ibizsys.central.dataentity.IDataEntityRuntime
import net.ibizsys.central.dataentity.logic.*
import net.ibizsys.central.util.EntityDTO
import net.ibizsys.central.util.IEntityDTO
import net.ibizsys.central.util.SearchContextDTO
import net.ibizsys.central.util.ISearchContextDTO
import net.ibizsys.central.util.script.ISystemRTScriptContext
import net.ibizsys.central.cloud.core.security.IEmployeeContext
import net.ibizsys.model.PSModelServiceImpl
import net.ibizsys.model.dataentity.IPSDataEntity
import net.ibizsys.model.dataentity.defield.IPSDEField
import net.ibizsys.model.dataentity.priv.IPSDEUserRole
import net.ibizsys.model.dataentity.priv.IPSDEOPPriv
import net.ibizsys.model.dataentity.logic.IPSDELogic
import net.ibizsys.runtime.security.IUserContext
import net.ibizsys.runtime.util.IEntityBase
import net.ibizsys.runtime.util.ActionSessionManager
import net.ibizsys.runtime.util.AppContext

class NativeAddonInput extends SearchContextDTO {
    Map filters = [:]
    SearchContextDTO eq(String name, Object value) { filters[name]=value; super.eq(name,value); this }
    SearchContextDTO nvl(String name) { filters[name]=null; super.nvl(name); this }
}
class NativeAddonStore extends net.ibizsys.central.dataentity.DataEntityRuntime {
    static EntityDTO dto(Map values) {
        def entity = new EntityDTO()
        values.each { key,value -> entity.set(key.toString(),value) }
        entity
    }
    IPSDataEntity model
    JdbcTemplate jdbc
    Map templates
    List writes = Collections.synchronizedList([])
    ThreadLocal<Integer> count = new ThreadLocal<>()
    boolean malformed = false
    boolean duplicateTemplates = false
    int failAt = 0
    CountDownLatch ready
    CountDownLatch release
    protected void prepare() {}
    protected synchronized IPSDataEntity internalGetPSDataEntity() { model }
    String getName() { 'addon' }
    IPSDEField getKeyPSDEField() { model.keyPSDEField }
    IPSDEField getUniTagPSDEField() { model.keyPSDEField }
    List<IPSDEField> getUnionKeyValuePSDEFields() { model.unionKeyValuePSDEFields }
    String getUnionKeyMode() { model.unionKeyMode }
    Object getFieldValue(IEntityBase entity, IPSDEField field) { entity.get(field.lowerCaseName) }
    void setFieldValue(IEntityBase entity, IPSDEField field, Object value) { entity.set(field.lowerCaseName,value) }
    IEntityDTO createEntity() { new EntityDTO() }
    ISearchContextDTO createSearchContext() { new NativeAddonInput() }
    Object fetchDataSet(String name, net.ibizsys.model.dataentity.ds.IPSDEDataSet ignored, Object[] args) {
        assert name == 'Default'
        def query = args[0]
        assert query.filters.owner_type == 'product'
        assert !query.filters.containsKey('owner_subtype')
        def rows
        if (query.filters.owner_id == null) {
            rows = templates.values().collect { dto(new LinkedHashMap(it)) }
            if (duplicateTemplates && rows) rows.add(dto(new LinkedHashMap(templates.values().first())))
            if (malformed && rows) rows[0].set('owner_id','foreign')
        } else {
            rows = jdbc.queryForList('select * from addon where owner_id=? order by id',query.filters.owner_id).collect { map ->
                dto(map.collectEntries { key,value -> [key.toLowerCase(),value] })
            }
        }
        new PageImpl(rows,PageRequest.of(0,1001),rows.size())
    }
    void create(IEntityDTO row) {
        if (ready != null && (count.get() ?: 0) == 0) {
            ready.countDown()
            assert release.await(10,TimeUnit.SECONDS)
        }
        int n = (count.get() ?: 0) + 1
        count.set(n)
        if (failAt > 0 && n == failAt) throw new IllegalStateException('owned-mid-initialization-failure')
        def nativeKey = row.get('id')
        assert fillEntityKeyValue(row) && row.get('id') == nativeKey
        jdbc.update('insert into addon(id,addon_type,owner_type,owner_subtype,owner_id,is_enabled,name,description,order_value,setting_model) values(?,?,?,?,?,?,?,?,?,?)',
            row.get('id'),row.get('addon_type'),row.get('owner_type'),row.get('owner_subtype'),row.get('owner_id'),
            row.get('is_enabled'),row.get('name'),row.get('description'),row.get('order_value'),row.get('setting_model'))
        writes.add([method:'Create',id:row.get('id')])
    }
    void updateEnabled(String id, int value) {
        assert jdbc.update('update addon set is_enabled=? where id=?',value,id) == 1
        writes.add([method:'Update',id:id])
    }
}
class OwnedProductAccess extends net.ibizsys.central.cloud.core.dataentity.security.DataEntityAccessManager {
    net.ibizsys.central.cloud.core.dataentity.IDataEntityRuntime runtime
    IPSDataEntity model
    JdbcTemplate jdbc
    String adminCondition
    Map roleByUser
    net.ibizsys.central.cloud.core.dataentity.IDataEntityRuntime getDataEntityRuntime() { runtime }
    IPSDEOPPriv getPSDEOPPriv(IDataEntityRuntime parent, String access, boolean mustMap) { null }
    protected List<IPSDEUserRole> getPSDEUserRoles(IEmployeeContext actor, String action) {
        def role = model.allPSDEUserRoles.find { it.roleTag == roleByUser[actor.userid] }
        role != null && role.PSDEUserRoleOPPrivs.any { it.dataAccessAction == action } ? [role] : []
    }
    protected boolean existsData(IUserContext actor,Object key,String action) {
        assert action == 'UPDATE'
        jdbc.queryForObject('select count(*) from product t1 where t1.id=? and t1.org_id=? and '+adminCondition,
            Long.class,key,actor.orgid,actor.userid) == 1L
    }
}
class OwnedInitSystem extends SystemRuntime {
    Map entities
    ISystemRTScriptContext scriptContext
    IDataEntityRuntime getDataEntityRuntime(String name) { assert entities.containsKey(name); entities[name] }
    ISystemRTScriptContext getSystemRTScriptContext() { scriptContext }
    protected boolean isEnableAddins(String prefix) { false }
    Object getRuntimeObject(Class type,String tag) { null }
    String getServiceId() { 'owned-addon-validation' }
    void log(int level,String category,String info,Object value) {}
}
class OwnedLogicSelector extends net.ibizsys.central.dataentity.DataEntityRuntime {
    net.ibizsys.central.ISystemRuntime system
    net.ibizsys.central.ISystemRuntime getSystemRuntime() { system }
    net.ibizsys.central.system.ISystemModuleUtilRuntime getSystemModuleUtilRuntime() { null }
}
class OwnedNativeAction extends OwnedLogicSelector {
    IPSDataEntity model
    IDataEntityRuntime target
    protected synchronized IPSDataEntity internalGetPSDataEntity() { model }
    String getName() { 'product' }
    String getId() { model.id }
    String getDataSourceTag() { net.ibizsys.runtime.dataentity.IDataEntityRuntime.DATASOURCETAGPREFIX_DB+'owned_addon_h2' }
    net.ibizsys.runtime.dataentity.action.IDEActionRuntime getDEActionRuntime(net.ibizsys.model.dataentity.action.IPSDEAction action) { null }
    net.ibizsys.model.dataentity.wf.IPSDEWF getDefaultPSDEWF() { null }
    IDELogicRuntime getDELogicRuntime(IPSDELogic flow) {
        def logic = createDELogicRuntime(flow)
        logic.init([getDataEntityRuntime:{ -> target }] as net.ibizsys.runtime.dataentity.IDataEntityRuntimeBaseContext,flow)
        logic
    }
    Object real(net.ibizsys.model.dataentity.action.IPSDEAction action,Object[] args) {
        super.doExecuteActionReal(action.name,action,args,null)
    }
    Object dispatch(net.ibizsys.model.dataentity.action.IPSDEAction action,Object[] args) {
        int propagation=getTransactionalPropagation(action.name,action)
        assert propagation==net.ibizsys.runtime.util.ITransactionalUtil.PROPAGATION_REQUIRED
        ActionSessionManager.getCurrentSessionMust().execute(this,
            [execute:{ Object[] actual -> real(action,actual) }] as net.ibizsys.runtime.util.IAction,args,propagation)
    }
    Object attemptWholeCreate(net.ibizsys.model.dataentity.action.IPSDEAction action,IEntityDTO input) {
        super.onExecuteAction(action.name,action,[input] as Object[],null)
    }
}
class OwnedTransactions extends net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil {
    org.springframework.transaction.PlatformTransactionManager manager
    protected org.springframework.transaction.PlatformTransactionManager getRealPlatformTransactionManager() { manager }
}
class OwnedServiceApi extends net.ibizsys.central.service.SysServiceAPIRuntime {
    net.ibizsys.central.ISystemRuntime system
    net.ibizsys.model.service.IPSSysServiceAPI model
    net.ibizsys.central.dataentity.service.IDEServiceAPIRuntime product
    net.ibizsys.central.ISystemRuntime getSystemRuntime() { system }
    net.ibizsys.model.service.IPSSysServiceAPI getPSSysServiceAPI() { model }
    int getAPILevel() { net.ibizsys.central.service.SysServiceAPILevels.CORE }
    net.ibizsys.central.dataentity.service.IDEServiceAPIRuntime getDEServiceAPIRuntime(String name,boolean optional) {
        assert name.equalsIgnoreCase(product.PSDEServiceAPI.name) || name.equalsIgnoreCase('product')
        product
    }
    net.ibizsys.central.dataentity.service.IDEServiceAPIRSRuntime getDEServiceAPIRSRuntime(String name,boolean optional) {
        assert optional
        null
    }
}
class OwnedMappings extends net.ibizsys.central.cloud.core.service.StandardSysServiceAPIRequestMappingAdapter {
    List captured=[]
    void map(net.ibizsys.central.dataentity.service.IDEServiceAPIRuntime entity,
        net.ibizsys.central.service.ISysServiceAPIRuntime system) { super.registerDEServiceAPIMapping(entity,system) }
    void registerMapping(net.ibizsys.central.service.ISysServiceAPIRuntime system,
        org.springframework.web.servlet.mvc.method.RequestMappingInfo mapping,Object handler,java.lang.reflect.Method method) {
        captured.add([mapping:mapping,handler:handler,method:method])
    }
}
def loggers = org.slf4j.LoggerFactory.getILoggerFactory()
if (loggers instanceof ch.qos.logback.classic.LoggerContext) loggers.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME).setLevel(ch.qos.logback.classic.Level.OFF)
def inputs = new JsonSlurper().parse(System.in)
def models = new PSModelServiceImpl()
models.setPSModelFolderPath(args[0])
def flow = models.getPSModelObject(null,IPSDELogic.class,inputs.logicPath)
def node = flow.PSDELogicNodes.find { it.codeName == 'InitializeSettings' }
assert node.code == inputs.code
def productModel = models.getPSModelObject(null,IPSDataEntity.class,'PSMODULES/ProdMgmt/PSDATAENTITIES/product.json')
def addonModel = models.getPSModelObject(null,IPSDataEntity.class,'PSMODULES/Base/PSDATAENTITIES/addon.json')
def serviceModel = models.getPSModelObject(null,net.ibizsys.model.service.IPSSysServiceAPI.class,'PSSYSSERVICEAPIS/ServiceAPI.json')
def productApi = serviceModel.PSDEServiceAPIs.find { it.PSDataEntity.id==productModel.id }
assert productApi.PSDEServiceAPIMethods.count { it.codeName=='initialize_addon_settings' }==1
def ds = new JdbcDataSource()
ds.setURL('jdbc:h2:mem:addon_first_use_'+UUID.randomUUID().toString().replace('-','')+';DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000')
def jdbc = new JdbcTemplate(ds)
jdbc.execute('create table product(id varchar(100) primary key, org_id varchar(100), is_deleted int, is_archived int)')
jdbc.execute('create table product_member(product_id varchar(100), user_id varchar(100), role_id varchar(100))')
jdbc.execute('create table addon(id varchar(100) primary key, addon_type varchar(100), owner_type varchar(100), owner_subtype varchar(100), owner_id varchar(100), is_enabled int, name varchar(200), description varchar(2000), order_value int, setting_model clob)')
jdbc.update('insert into product values(?,?,0,0)','owned-product','org-one')
jdbc.update('insert into product values(?,?,0,0)','foreign-product','org-two')
['owner','admin'].each { jdbc.update('insert into product_member values(?,?,?)','owned-product',it,'admin') }
def template = { type,flag -> [addon_type:type,owner_type:'product',owner_subtype:null,owner_id:null,
    is_enabled:flag,name:'中文😀 '+type,description:'original',order_value:4,setting_model:'{"x":"quoted\\\\value"}'] }
def store = new NativeAddonStore(model:addonModel,jdbc:jdbc,templates:[
    alpha:template('alpha',1), beta:template('beta',0), unicode:template('组件😀e\u0301',null)])
def startingTemplates = JsonOutput.toJson(store.templates)
def access = new OwnedProductAccess(model:productModel,jdbc:jdbc,roleByUser:[
    owner:'ADMIN_RW',admin:'ADMIN_RW',member:'USER_RW',reader:'USER_R',nonmember:'ADMIN_RW',foreign:'ADMIN_RW'])
access.adminCondition = inputs.adminCondition.replace(Character.toString((char)96),'').replace('#{ctx.sessioncontext.srfpersonid}','?')
def sys, actionDispatcher
def runtime = Proxy.newProxyInstance(this.class.classLoader,[net.ibizsys.central.cloud.core.dataentity.IDataEntityRuntime] as Class[],
    { proxy,method,arguments ->
        switch(method.name) {
            case 'getDataEntityAccessManager': return access
            case 'getSimpleEntity':
                def rows=jdbc.queryForList('select id,is_deleted,is_archived from product where id=?',arguments[0])
                return rows ? NativeAddonStore.dto(rows[0].collectEntries { key,value -> [key.toLowerCase(),value] }) : null
            case 'isEnableWF': return false
            case 'testDataAccessAction': return true
            case 'getName': return 'product'
            case 'getLogicName': return 'owned product'
            case 'getId': return productModel.id
            case 'getSystemRuntime': return sys
            case 'isEnableVersionControl':
            case 'isEnableVersionStorage': return false
            case 'getKeyPSDEField': return productModel.keyPSDEField
            case 'getDEMethodDTO': return NativeAddonStore.dto(new LinkedHashMap(arguments[1]))
            case 'fillEntityDTORefCheckData':
                assert arguments[1].any().keySet().every { it in ['id','owner_id','owner_type','owner_subtype','product_id'] }
                return [:]
            case 'executeAction':
                assert arguments[1].codeName=='initialize_addon_settings'
                return actionDispatcher.dispatch(arguments[1],arguments[2])
            case 'toString': return 'owned-product-adapter'
            default: throw new AssertionError('Unexpected native product dependency '+method.name)
        }
    } as InvocationHandler)
access.runtime = runtime
sys = new OwnedInitSystem(entities:[product:runtime,addon:store])
sys.entities[productModel.id]=runtime
sys.scriptContext = [getSystemRuntime:{ -> sys }] as ISystemRTScriptContext
def selector = new OwnedLogicSelector(system:sys)
actionDispatcher = new OwnedNativeAction(system:sys,model:productModel,target:runtime)
def manager = new DataSourceTransactionManager(ds)
def tx = new TransactionTemplate(manager)
ActionSessionManager.setTransactionalUtil(new OwnedTransactions(manager:manager))
def sysApi = new OwnedServiceApi(system:sys,model:serviceModel)
def apiRuntime = new net.ibizsys.central.dataentity.service.DEServiceAPIRuntime()
apiRuntime.init([getSysServiceAPIRuntime:{ -> sysApi }] as net.ibizsys.central.service.ISysServiceAPIRuntimeContext,productApi)
sysApi.product=apiRuntime
def mappings=new OwnedMappings()
mappings.map(apiRuntime,sysApi)
def mapped=mappings.captured.findAll {
    it.mapping.patternsCondition.patterns.any { path -> path.endsWith('/products/{key}/initialize_addon_settings') }
}
assert mapped.size()==1
assert mapped[0].mapping.methodsCondition.methods*.name()==['POST']
def controllerMethod=mapped[0].handler.class.getDeclaredMethod('onExecute',String.class,Object.class,String.class)
controllerMethod.setAccessible(true)
def makeActor = { String name ->
    Proxy.newProxyInstance(this.class.classLoader,[IEmployeeContext] as Class[],
        { proxy,method,arguments ->
            switch(method.name) {
                case 'getUserid': return name
                case 'getOrgid': return name == 'foreign' ? 'org-two' : 'org-one'
                case 'isAnonymoususer': return name == 'anonymous'
                case 'isSuperuser': return false
                case 'getAppContext': return new AppContext()
                case 'toString': return 'owned-actor-'+name
                default: throw new AssertionError('Unexpected actor dependency '+method.name)
            }
        } as InvocationHandler)
}
def rows = { ->
    ds.connection.withCloseable { connection ->
        connection.prepareStatement('select id,addon_type,owner_id,is_enabled,name,setting_model from addon order by addon_type').withCloseable { statement ->
            statement.executeQuery().withCloseable { result ->
                def values=[]
                while(result.next()) values.add([id:result.getString(1),type:result.getString(2),
                    owner:result.getString(3),enabled:result.getInt(4),name:result.getString(5),settings:result.getString(6)])
                values
            }
        }
    }
}
def invoke = { String actorName='owner', Map additions=[:], String context='owned-product' ->
    def actionSession=ActionSessionManager.openSession()
    actionSession.setUserContext(makeActor(actorName))
    def app=new AppContext(); app.set('product',context); actionSession.setAppContext(app)
    store.count.remove()
    def incoming=NativeAddonStore.dto([id:'owned-product']+additions)
    def before = JsonOutput.toJson(incoming.any())
    def logic = selector.createDELogicRuntime(flow)
    assert logic.class == DELogicRuntime
    logic.init([getDataEntityRuntime:{ -> runtime }] as net.ibizsys.runtime.dataentity.IDataEntityRuntimeBaseContext,flow)
    assert logic.getDELogicNodeRuntime('Begin',false).class == SimpleDELogicNodeRuntime
    assert logic.getDELogicNodeRuntime('InitializeSettings',false).class == DELogicRawSFCodeNodeRuntime
    assert logic.getDELogicNodeRuntime('END1',false).class == DELogicEndNodeRuntime
    try {
        logic.execute([incoming] as Object[])
        assert JsonOutput.toJson(incoming.any()) == before
    }
    finally { ActionSessionManager.closeSession(false); store.count.remove() }
}
def results=[]
def causes = { Throwable failure ->
    def chain=[], seen=Collections.newSetFromMap(new IdentityHashMap())
    while(failure!=null && seen.add(failure)) {
        assert chain.size()<32
        chain.add(failure);failure=failure.cause
    }
    chain
}
def reject = { String id, int errorCode, String code, Closure operation ->
    def before=rows(), writes=store.writes.size(), failure=null
    try { operation() } catch(Throwable actual) { failure=actual }
    assert failure != null:id
    def business = causes(failure).find { it instanceof net.ibizsys.runtime.util.ErrorException &&
        it.errorCode == errorCode && it.message.contains('['+code+']') }
    if (business == null) throw failure
    assert rows() == before:id
    assert store.writes.size() == writes:id
    results.add([id:id,rejected:true,unchanged:true,errorCode:business.errorCode,code:code])
}
def denied = net.ibizsys.runtime.util.Errors.ACCESSDENY
def invalid = net.ibizsys.runtime.util.Errors.INPUTERROR
['member','reader','nonmember','foreign','anonymous'].each { actor ->
    reject('denied-'+actor,denied,'ADDON_INIT_ACCESS') { tx.execute { invoke(actor) } }
}
reject('forged-association',denied,'ADDON_INIT_CONTEXT') { tx.execute { invoke('owner',[owner_id:'foreign-product']) } }
reject('without-transaction',invalid,'ADDON_INIT_TRANSACTION') { invoke() }
def readOnlyTx = new TransactionTemplate(new DataSourceTransactionManager(ds))
readOnlyTx.setReadOnly(true)
reject('readonly-transaction',invalid,'ADDON_INIT_TRANSACTION') { readOnlyTx.execute { invoke() } }
store.duplicateTemplates=true
reject('duplicate-template',invalid,'ADDON_INIT_DUPLICATE') { tx.execute { invoke() } }
store.duplicateTemplates=false
store.malformed=true
reject('foreign-template',invalid,'ADDON_INIT_FOREIGN') { tx.execute { invoke() } }
store.malformed=false
store.templates.alpha.is_enabled='invalid'
reject('invalid-template-enabled',invalid,'ADDON_INIT_ENABLED') { tx.execute { invoke() } }
store.templates.alpha.is_enabled=1
store.templates.alpha.owner_subtype='foreign'
reject('foreign-template-subtype',invalid,'ADDON_INIT_FOREIGN') { tx.execute { invoke() } }
store.templates.alpha.owner_subtype=null
tx.execute { invoke('owner',[:],'previous-selected-product') }
assert rows().size()==3
assert rows().find { it.type=='alpha' }.enabled==1
assert rows().find { it.type=='beta' }.enabled==0
assert rows().find { it.type=='组件😀e\u0301' }.enabled==1
assert JsonOutput.toJson(store.templates)==startingTemplates
results.add([id:'first-use-commit',created:3,independentReadback:true,unrelatedNavigationContext:true])
def stored=rows()
tx.execute { invoke() }
assert rows()==stored
results.add([id:'repeat-idempotent',created:0])
def alpha=rows().find { it.type=='alpha' }
tx.execute { assert access.testDataAccessActionIf(makeActor('owner'),'owned-product','UPDATE'); store.updateEnabled(alpha.id,0) }
assert rows().find { it.id==alpha.id }.enabled==0
store.templates.alpha.is_enabled=1
store.templates.remove('beta')
store.templates.newer=template('newer',1)
def chosen=rows()
tx.execute { invoke() }
assert rows()==chosen
results.add([id:'edit-and-template-change-preserved',independentReadback:true])
jdbc.update('delete from addon where addon_type<>?','alpha')
chosen=rows()
tx.execute { invoke() }
assert rows()==chosen
results.add([id:'partial-stale-not-migrated',created:0])
jdbc.update('delete from addon')
def savedTemplates=store.templates
store.templates=[:]
tx.execute { invoke() }
assert rows().isEmpty()
results.add([id:'no-template-empty',created:0])
store.templates=savedTemplates
store.failAt=2
def failure=null
try { tx.execute { invoke() } } catch(Throwable actual) { failure=actual }
assert failure!=null && rows().isEmpty()
if (!causes(failure).any { it instanceof IllegalStateException && it.message=='owned-mid-initialization-failure' }) throw failure
results.add([id:'mid-initialization-rollback',independentReadback:true])
store.failAt=0
store.ready=new CountDownLatch(2)
store.release=new CountDownLatch(1)
def pool=Executors.newFixedThreadPool(2)
def futures=(1..2).collect { pool.submit({ ->
    try { tx.execute { invoke() }; return [outcome:'committed'] }
    catch(Throwable actual) {
        def duplicate=causes(actual).find { it instanceof java.sql.SQLException && it.SQLState=='23505' && it.errorCode==23505 }
        if(duplicate==null) throw actual
        return [outcome:'duplicate-rolled-back',sqlState:duplicate.SQLState,vendorCode:duplicate.errorCode]
    }
} as java.util.concurrent.Callable) }
assert store.ready.await(10,TimeUnit.SECONDS)
store.release.countDown()
def outcomes=futures.collect { it.get(15,TimeUnit.SECONDS) }.sort { it.outcome }
pool.shutdownNow()
assert outcomes*.outcome==['committed','duplicate-rolled-back']
assert rows().size()==store.templates.size()
store.ready=null;store.release=null
chosen=rows()
tx.execute { invoke() }
assert rows()==chosen
results.add([id:'concurrent-key-collision-and-retry',outcomes:outcomes,independentReadback:true])
def serviceInvoke = { String actorName='owner', Map body=[:], String key='owned-product' ->
    def actor=makeActor(actorName)
    def actionSession=ActionSessionManager.openSession()
    actionSession.setUserContext(actor)
    net.ibizsys.runtime.security.UserContext.setCurrent(actor)
    store.count.remove()
    try { controllerMethod.invoke(mapped[0].handler,[null,[id:'untrusted-body-id']+body,key] as Object[]) }
    finally {
        ActionSessionManager.closeSession(false)
        net.ibizsys.runtime.security.UserContext.setCurrent(null)
        store.count.remove()
    }
}
['member','reader','nonmember','foreign','anonymous'].each { actor ->
    def before=rows(),writes=store.writes.size(),failure2=null
    try { serviceInvoke(actor) } catch(Throwable actual) { failure2=actual }
    assert failure2!=null
    def typed=causes(failure2).find {
        it instanceof net.ibizsys.central.dataentity.service.DEServiceAPIRuntimeException && it.errorCode==denied
    }
    if(typed==null) throw failure2
    assert rows()==before && store.writes.size()==writes
    results.add([id:'service-denied-'+actor,errorCode:typed.errorCode,unchanged:true])
}
jdbc.update('delete from addon')
serviceInvoke()
assert rows().size()==store.templates.size()
assert rows().every { it.owner=='owned-product' }
results.add([id:'service-explicit-initialization',nativeServiceDispatch:true,nativeRequiredTransaction:true,
    independentReadback:true,urlResourceKeyWins:true])
chosen=rows()
serviceInvoke()
assert rows()==chosen
results.add([id:'service-initializer-retry',unchanged:true])
jdbc.update('delete from addon')
store.failAt=2
def serviceFailure=null
try { serviceInvoke() } catch(Throwable actual) { serviceFailure=actual }
assert serviceFailure!=null && rows().isEmpty()
if(!causes(serviceFailure).any { it instanceof IllegalStateException && it.message=='owned-mid-initialization-failure' }) throw serviceFailure
store.failAt=0
results.add([id:'service-native-required-rollback',independentReadback:true])
def wholeCreateAttempt
def actionSession=ActionSessionManager.openSession()
actionSession.setUserContext(makeActor('member'))
try {
    tx.execute {
        def create=productModel.allPSDEActions.find { it.codeName=='Create' }
        assert !create.afterPSDEActionLogics.any { it.codeName=='InitializeAddonSettings' }
        actionDispatcher.attemptWholeCreate(create,NativeAddonStore.dto([id:'new-memberless-product']))
    }
    throw new AssertionError('Unexpected unproven full Create completion')
} catch(Throwable actual) {
    if(actual instanceof AssertionError && actual.message=='Unexpected unproven full Create completion') throw actual
    wholeCreateAttempt=[method:'DataEntityRuntimeBase.onExecuteAction',accepted:false,
        failureClass:actual.class.getName(),causeClasses:causes(actual).collect { it.class.getName() },
        diagnostic:actual.message,stack:actual.stackTrace.collect { it.toString() }]
} finally { ActionSessionManager.closeSession(false) }
assert rows().isEmpty()
assert node.code==inputs.code
def rss=(new File('/proc/self/status').text =~ /(?m)^VmHWM:\s+(\d+) kB$/)
println JsonOutput.toJson([results:results,modelsLoaded:true,scriptRuntime:
    DELogicScriptNodeRuntime.class.getProtectionDomain().getCodeSource().getLocation().toString(),
    nativeKeyRuntime:net.ibizsys.central.dataentity.DataEntityRuntime.class.getProtectionDomain().getCodeSource().getLocation().toString(),
    nativeAccessManager:net.ibizsys.central.cloud.core.dataentity.security.DataEntityAccessManager.class.getProtectionDomain().getCodeSource().getLocation().toString(),
    physicalTransactionManager:DataSourceTransactionManager.class.getProtectionDomain().getCodeSource().getLocation().toString(),
    jdbcDriver:JdbcDataSource.class.getProtectionDomain().getCodeSource().getLocation().toString(),
    actualNativeCreateLifecycleExecuted:false,controlledPersistenceAdapter:true,
    actualGenericLogicGraphExecuted:true,logicRuntime:DELogicRuntime.class.getName(),
    actualServiceApiMethodDispatchExecuted:true,wholeCreateAttempt:wholeCreateAttempt,
    actualStandardMappingAndControllerCoreExecuted:true,
    sharedHttpExecuted:false,sharedDatabaseAccessed:false,peakRssKiB:rss.find()?rss.group(1).toLong():null])
`;
test('owned native initialization transaction, permission denial, readback and duplicate rollback', {
  skip: !nativeEnabled && 'Explicit native validation slot required; lightweight contracts do not start JVM',
}, () => {
  const receipt = fs.readFileSync(join(workspace, '.artifacts/plm-publication-provider-candidate-20261123-r4/report.private.json'));
  assert.equal(sha(receipt), '57b4be760a3f0ec4e90d14fa851bee318ad337206b65fe5df74fa2fbabe65b24');
  const provider = JSON.parse(receipt), paths = [...Object.values(PRODUCT_ADDON_INIT_PATHS),
    'scripts/prepare-resource-addon-settings-initialization.mjs',
    'scripts/tests/resource-addon-settings-initialization.test.mjs',
    'plm/model/PSMODULES/Base/PSDATAENTITIES/addon.json',
    'plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEDATAQUERIES/admin/PSDEDQCODES/MYSQL5.json',
    ...RESOURCE_ADDON_COUNTERS.map(row => row.logicPath)];
  const inputs = paths.map(path => ({ path, sha256: sha(fs.readFileSync(join(workspace, path))) }));
  const verify = () => {
    for (const item of inputs) assert.equal(sha(fs.readFileSync(join(workspace, item.path))), item.sha256);
    for (const item of provider.dependencies) assert.equal(sha(fs.readFileSync(item.file)), item.sha256);
  };
  verify();
  const condition = json('plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/product/PSDEDATAQUERIES/admin/PSDEDQCODES/MYSQL5.json')
    .getPSDEDataQueryCodeConds[0].customCond;
  const result = spawnSync(provider.compilation.command.executable, [
    '-Xmx192m', '-XX:MaxMetaspaceSize=128m', '-XX:ReservedCodeCacheSize=64m', '-XX:+UseSerialGC',
    '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false', '-cp',
    provider.dependencies.map(row => row.file).join(':'), 'groovy.ui.GroovyMain', '-e',
    nativeProbe, join(workspace, 'plm/model'),
  ], { input: JSON.stringify({ logicPath: PRODUCT_ADDON_INIT_PATHS.logic.slice('plm/model/'.length),
    code: PRODUCT_ADDON_INITIALIZATION_CODE, adminCondition: condition }),
    encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 ** 2 });
  const nodePeakRssKiB = Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)?.[1]);
  const privateDir = fs.mkdtempSync(join(workspace, '.artifacts/b01-addon-first-use-native-'));
  fs.chmodSync(privateDir, 0o700);
  const privateReceipt = { contract: 'product-addon-first-use-native-attempt-v1',
    timestamp: new Date().toISOString(), status: result.status, signal: result.signal,
    error: result.error?.message ?? null, stdout: result.stdout, stderr: result.stderr,
    inputs, providerReceiptSha256: sha(receipt),
    dependenciesFingerprint: sha(JSON.stringify(provider.dependencies.map(({ sha256 }) => sha256))),
    executableSha256: sha(fs.readFileSync(provider.compilation.command.executable)),
    nodePeakRssKiB };
  fs.writeFileSync(join(privateDir, 'attempt.private.json'), `${JSON.stringify(privateReceipt, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({ privateNativeAttempt: privateDir.slice(workspace.length + 1),
    privateReceiptSha256: sha(fs.readFileSync(join(privateDir, 'attempt.private.json'))), status: result.status }));
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stderr);
  verify();
  const report = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.ok(report.results.some(row => row.id === 'first-use-commit' && row.created === 3));
  assert.ok(report.results.some(row => row.id === 'concurrent-key-collision-and-retry'));
  assert.ok(report.peakRssKiB < 384 * 1024);
  assert.ok(nodePeakRssKiB > 0);
  assert.ok(report.peakRssKiB + nodePeakRssKiB < 768 * 1024);
  assert.equal(report.actualNativeCreateLifecycleExecuted, false);
  assert.equal(report.actualGenericLogicGraphExecuted, true);
  assert.equal(report.actualServiceApiMethodDispatchExecuted, true);
  assert.equal(report.actualStandardMappingAndControllerCoreExecuted, true);
  assert.equal(report.wholeCreateAttempt.accepted, false);
  console.log(JSON.stringify({ contract: 'product-addon-first-use-owned-native-evidence-v1',
    rows: report.results.length, nativePeakRssKiB: report.peakRssKiB,
    nodePeakRssKiB, sourceInputsFingerprint: sha(JSON.stringify(inputs)),
    providerReceiptSha256: sha(receipt), evidenceSha256: sha(JSON.stringify(report)),
    sourceCandidateOnly: true, actualGenericLogicGraphExecuted: true,
    actualNativeCreateLifecycleExecuted: false, actualServiceApiMethodDispatchExecuted: true,
    actualStandardMappingAndControllerCoreExecuted: true,
    wholeCreateAccepted: report.wholeCreateAttempt.accepted, results: report.results }));
});
