import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.ibizsys.central.ISystemPersistentAdapter;
import net.ibizsys.central.ISystemRuntimeContext;
import net.ibizsys.central.ISystemRuntimeSetting;
import net.ibizsys.central.SystemRuntime;
import net.ibizsys.central.cloud.core.security.AuthenticationUser;
import net.ibizsys.central.cloud.core.security.IEmployeeContext;
import net.ibizsys.central.dataentity.IDataEntityRuntime;
import net.ibizsys.central.dataentity.DataEntityRuntime;
import net.ibizsys.central.util.EntityDTO;
import net.ibizsys.central.util.IEntityDTO;
import net.ibizsys.central.util.ISearchContextDTO;
import net.ibizsys.model.IPSSystem;
import net.ibizsys.model.PSModelServiceImpl;
import net.ibizsys.model.dataentity.IPSDataEntity;
import net.ibizsys.model.dataentity.action.IPSDEAction;
import net.ibizsys.model.dataentity.wf.IPSDEWF;
import net.ibizsys.model.res.IPSSysUtil;
import net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime;
import net.ibizsys.modeling.core.security.ISystemAccessManager;
import net.ibizsys.modeling.core.security.SystemAccessManagerBase;
import net.ibizsys.runtime.res.ISysSFPluginRuntime;
import net.ibizsys.runtime.res.ISysUtilRuntime;
import net.ibizsys.runtime.res.SysSFPluginRuntime;
import net.ibizsys.runtime.dataentity.action.IDEActionRuntime;
import net.ibizsys.runtime.util.ActionSessionManager;
import net.ibizsys.runtime.util.IAction;
import net.ibizsys.runtime.util.ITransactionalUtil;
import net.ibizsys.runtime.security.UserContext;
import org.springframework.security.core.context.SecurityContextHolder;

public class ModelingNativeProvisioningProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Map<String, Object>> CHECKS = new ArrayList<>();
    private static final Map<Path, IPSSystem> MODELS = new HashMap<>();
    private interface Call { Object invoke(String method, Object[] arguments) throws Throwable; }

    private static <T> T proxy(Class<T> type, Call call) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (instance, method, args) -> {
                    if ("toString".equals(method.getName())) return "Controlled" + type.getSimpleName();
                    if ("hashCode".equals(method.getName())) return System.identityHashCode(instance);
                    if ("equals".equals(method.getName())) return instance == args[0];
                    return call.invoke(method.getName(), args);
                }));
    }

    private static void check(String name, boolean passed) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        row.put("passed", passed);
        CHECKS.add(row);
        if (!passed) throw new AssertionError(name);
    }

    private static String hash(byte[] bytes) throws Exception {
        StringBuilder result = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(bytes)) {
            result.append(String.format("%02x", value & 255));
        }
        return result.toString();
    }

    private static Map<String, Object> plan() {
        Map<String, Object> value = new LinkedHashMap<>();
        value.put("contract", "modeling-native-deployment-provisioning-v1");
        value.put("runId", "owned-controlled-fixture-0001");
        value.put("deploymentSystemId", "ibizmodeling");
        value.put("authorizationReference", "sha256:" + "a".repeat(64));
        value.put("tenantId", "controlled-tenant");
        value.put("nativeCenterId", "controlled-tenant");
        value.put("organizationId", "controlled-organization");
        value.put("personId", "controlled-person");
        value.put("loginName", "controlled-login");
        value.put("uaaUserId", "controlled-uaa-user");
        value.put("centerName", "Controlled center");
        value.put("developerName", "Controlled developer");
        value.put("allowCreateCenter", true);
        value.put("grantCenterAdministrator", true);
        return value;
    }

    private static void identity(String tenant, String person, String login, boolean superuser) {
        AuthenticationUser authentication = new AuthenticationUser();
        authentication.setUserid("controlled-uaa-user");
        authentication.setPersonid(person);
        authentication.setUsername(login);
        authentication.setLoginname(login);
        authentication.setSuperuser(superuser ? 1 : 0);
        IEmployeeContext employee = proxy(IEmployeeContext.class, (name, args) -> {
            if ("getTenant".equals(name)) return tenant;
            if ("getUserid".equals(name)) return person;
            if ("getOrgid".equals(name)) return "controlled-organization";
            if ("getUaauserid".equals(name)) return "controlled-uaa-user";
            if ("getSystemid".equals(name)) return "ibizmodeling";
            if ("getUsername".equals(name)) return login;
            if ("getAppContext".equals(name)) return null;
            throw new AssertionError("Unexpected identity access: " + name);
        });
        AuthenticationUser.setCurrent(authentication, employee);
    }

    private static final class Harness extends SystemRuntime {
        final IPSSystem system;
        final IPSSystem businessModel;
        final Map<String, String> settings = new HashMap<>();
        final Map<String, Map<String, EntityDTO>> rows = new LinkedHashMap<>();
        final List<String> actions = new ArrayList<>();
        final Map<String, IDataEntityRuntime> entities = new HashMap<>();
        final ISystemRuntimeSetting configuration;
        final ISystemRuntimeContext context;
        final SysSFPluginRuntime plugin = new SysSFPluginRuntime();
        ModelingNativeProvisioningSysUtilRuntime initializer;
        int transactions;
        int rollbacks;
        int factoryReads;
        String failAction;
        boolean corruptObject;
        String defaultCenter = "controlled-tenant";
        boolean driftEmployeeBeforeTransaction;
        final Path directory;

        Harness(Path model, Path business, Path directory) throws Exception {
            this.directory = directory;
            Files.createDirectory(directory, PosixFilePermissions.asFileAttribute(
                    PosixFilePermissions.fromString("rwx------")));
            system = loadedModel(model);
            businessModel = loadedModel(business);
            configuration = proxy(ISystemRuntimeSetting.class, (name, args) -> {
                if ("getParam".equals(name)) return settings.getOrDefault(args[0].toString(),
                        args.length == 2 ? (String) args[1] : null);
                if ("containsParam".equals(name)) return settings.containsKey(args[0]);
                if ("getParams".equals(name)) return args.length == 2 ? args[1] : null;
                throw new AssertionError("Unexpected setting operation: " + name);
            });
            context = proxy(ISystemRuntimeContext.class, (name, args) -> {
                if ("getSystemRuntime".equals(name)) return this;
                throw new AssertionError("Unexpected context operation: " + name);
            });
            plugin.init(context, system.getAllPSSysSFPlugins().get(0));
            IPSSysUtil declaration = system.getAllPSSysUtils().get(0);
            ISysUtilRuntime utility = registerPSSysUtil(declaration);
            initializer = (ModelingNativeProvisioningSysUtilRuntime) utility;
            EntityDTO employee = new EntityDTO();
            employee.set("userid", "controlled-person");
            employee.set("loginname", "controlled-login");
            employee.set("orgid", "controlled-organization");
            table("SYS_EMP").put("controlled-person", employee);
            EntityDTO existingRole = new EntityDTO();
            existingRole.set("sys_user_roleid", "controlled-existing-role-link");
            existingRole.set("userid", "controlled-person");
            existingRole.set("sys_roleid", "controlled-existing-plm-role");
            table("SYS_USER_ROLE").put("controlled-existing-role-link", existingRole);
        }

        @Override public IPSSystem getPSSystem() { return system; }
        @Override public String getDeploySystemId() { return "ibizmodeling"; }
        @Override public ISystemRuntimeSetting getSystemRuntimeSetting() { return configuration; }
        @Override public net.ibizsys.central.security.ISystemAccessManager getSystemAccessManager() {
            return proxy(ISystemAccessManager.class, (name, args) -> {
                if ("getDefaultDCId".equals(name)) return defaultCenter;
                throw new AssertionError("Unexpected native manager operation: " + name);
            });
        }
        @Override protected ISystemRuntimeContext getSystemRuntimeContext() { return context; }
        @Override public void autowareObject(Object value) {}
        @Override public ISysSFPluginRuntime getSysSFPluginRuntime(String tag, boolean tryMode) {
            factoryReads++;
            if (!tag.equals(system.getAllPSSysSFPlugins().get(0).getId())) {
                throw new AssertionError("Factory requested an unexpected plugin");
            }
            return plugin;
        }

        Map<String, EntityDTO> table(String name) {
            return rows.computeIfAbsent(name, key -> new LinkedHashMap<>());
        }

        IPSDataEntity model(String name) {
            return businessModel.getAllPSDataEntities().stream()
                    .filter(entity -> name.equals(entity.getName())).findFirst()
                    .orElseThrow(() -> new AssertionError("Missing authoritative entity: " + name));
        }

        private Object transaction(IAction action, Object[] arguments, int propagation) throws Throwable {
            checkPropagation(propagation);
            transactions++;
            if (driftEmployeeBeforeTransaction) {
                table("SYS_EMP").get("controlled-person").set("reserver", "controlled-person");
            }
            Map<String, Map<String, EntityDTO>> snapshot = new LinkedHashMap<>();
            rows.forEach((entity, values) -> {
                Map<String, EntityDTO> copied = new LinkedHashMap<>();
                values.forEach((key, value) -> copied.put(key, copy(value)));
                snapshot.put(entity, copied);
            });
            try { return action.execute(arguments); }
            catch (Throwable failure) {
                rows.clear();
                rows.putAll(snapshot);
                rollbacks++;
                throw failure;
            }
        }

        private void checkPropagation(int value) {
            if (value != ITransactionalUtil.PROPAGATION_REQUIRES_NEW) {
                throw new AssertionError("Initializer must request an independent native transaction");
            }
        }

        @Override public IDataEntityRuntime getDataEntityRuntime(String name, boolean tryMode) {
            return entities.computeIfAbsent(name, entity -> proxy(IDataEntityRuntime.class, (method, args) -> {
                if ("getName".equals(method)) return entity;
                if ("getPSDataEntity".equals(method)) return model(entity);
                if ("createEntity".equals(method)) return new EntityDTO();
                if ("get".equals(method)) return table(entity).get(args[0].toString());
                if ("execute".equals(method)) {
                    ITransactionalUtil previous = ActionSessionManager.getTransactionalUtil();
                    try {
                        ActionSessionManager.setTransactionalUtil(proxy(ITransactionalUtil.class, (tx, txArgs) -> {
                            if ("execute".equals(tx)) return transaction((IAction) txArgs[0],
                                    (Object[]) txArgs[1], (Integer) txArgs[2]);
                            if ("required_new".equals(tx)) return transaction((IAction) txArgs[0],
                                    (Object[]) txArgs[1], ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
                            throw new AssertionError("Unexpected transaction operation: " + tx);
                        }));
                        return ActionSessionManager.execute((IAction) args[0], (Object[]) args[1], (Integer) args[2]);
                    } finally { ActionSessionManager.setTransactionalUtil(previous); }
                }
                if ("select".equals(method)) {
                    ISearchContextDTO query = (ISearchContextDTO) args[0];
                    List<IEntityDTO> result = new ArrayList<>();
                    for (EntityDTO row : table(entity).values()) {
                        boolean match = true;
                        for (String field : List.of("psdevcenterid", "loginname", "reserver", "userid")) {
                            Object filter = query.get("n_" + field + "_eq");
                            if (filter != null && !filter.equals(row.get(field))) match = false;
                        }
                        if (match) result.add(row);
                    }
                    return result;
                }
                if ("executeAction".equals(method)) {
                    String action = args[0].toString();
                    actions.add(entity + "." + action);
                    if ((entity + "." + action).equals(failAction)) throw new Exception("CONTROLLED_PERSISTENCE_FAILURE");
                    Object payload = ((Object[]) args[2])[0];
                    if ("Remove".equals(action)) {
                        table(entity).remove(payload.toString());
                        if ("PSDEVUSER".equals(entity)) table("PSDEVUSEROBJ").remove(payload.toString());
                        return null;
                    }
                    if (!("PSDEVCENTER".equals(entity) && "Create".equals(action))
                            && !("PSDEVUSER".equals(entity) && "CreateEx".equals(action))) {
                        throw new AssertionError("Unexpected mutation: " + entity + "." + action);
                    }
                    EntityDTO row = copy((IEntityDTO) payload);
                    String key = row.getString(entity.equals("PSDEVCENTER") ? "psdevcenterid" : "psdevuserid", null);
                    if (table(entity).putIfAbsent(key, row) != null) throw new AssertionError("Duplicate creation");
                    if ("PSDEVUSER".equals(entity) && !corruptObject) {
                        EntityDTO inherited = new EntityDTO();
                        inherited.set("psdevuserobjid", key);
                        inherited.set("psdevcenterid", row.get("psdevcenterid"));
                        inherited.set("psdevuserobjtype", "USER");
                        table("PSDEVUSEROBJ").put(key, inherited);
                    }
                    return null;
                }
                throw new AssertionError("Unexpected controlled storage operation: " + entity + "." + method);
            }));
        }

        void manifest(Map<String, Object> value) throws Exception {
            Path filename = directory.resolve("manifest.private.json");
            byte[] bytes = JSON.writeValueAsBytes(value);
            Files.write(filename, bytes);
            Files.setPosixFilePermissions(filename, PosixFilePermissions.fromString("rw-------"));
            String prefix = "sysutil.modelingnativeprovisioning.";
            settings.put(prefix + "manifest-path", filename.toString());
            settings.put(prefix + "manifest-sha256", hash(bytes));
            settings.put(prefix + "journal-path", directory.resolve("journal.private.json").toString());
        }

        void invoke(String mode) throws Exception { installData(mode); }
        String status() { return initializer.getLastResult().get("status").toString(); }
        boolean absent() {
            return table("PSDEVCENTER").isEmpty() && table("PSDEVUSER").isEmpty()
                    && table("PSDEVUSEROBJ").isEmpty();
        }
    }

    private static IPSSystem loadedModel(Path path) throws Exception {
        if (!MODELS.containsKey(path)) {
            PSModelServiceImpl service = new PSModelServiceImpl();
            service.setPSModelFolderPath(path.toString());
            MODELS.put(path, service.getPSSystem());
        }
        return MODELS.get(path);
    }

    private static EntityDTO copy(IEntityDTO value) {
        EntityDTO result = new EntityDTO();
        result.putAll(new LinkedHashMap<>(value.any()));
        return result;
    }

    private static void denied(Harness harness, String message, String code) throws Exception {
        int writes = harness.actions.size();
        try {
            harness.invoke(ModelingNativeProvisioningSysUtilRuntime.PROVISION);
            throw new AssertionError("Expected denial: " + message);
        } catch (Exception failure) {
            if (!contains(failure, code)) throw new AssertionError(message, failure);
            check(message, harness.actions.size() == writes);
        }
    }

    private static boolean contains(Throwable failure, String code) {
        for (Throwable current = failure; current != null; current = current.getCause()) {
            if (current.getMessage() != null && current.getMessage().contains(code)) return true;
        }
        return false;
    }

    private static final class NativeCreateEx extends DataEntityRuntime {
        final IPSDataEntity entity;
        final List<String> calls = new ArrayList<>();
        NativeCreateEx(IPSDataEntity entity) { this.entity = entity; }
        @Override protected IPSDataEntity internalGetPSDataEntity() { return entity; }
        @Override public String getId() { return entity.getId(); }
        @Override public IDEActionRuntime getDEActionRuntime(IPSDEAction action) { return null; }
        @Override public IPSDEWF getDefaultPSDEWF() { return null; }
        @Override public int getStorageMode() { return entity.getStorageMode(); }
        @Override public net.ibizsys.model.dataentity.defield.IPSDEField getKeyPSDEField() {
            return entity.getKeyPSDEFieldMust();
        }
        @Override public ISystemPersistentAdapter getSystemPersistentAdapter() {
            return proxy(ISystemPersistentAdapter.class, (name, args) -> {
                if (!"create".equals(name)) throw new AssertionError("Unexpected native adapter operation");
                calls.add(((IPSDEAction) args[1]).getName());
                return args[2];
            });
        }
        void executeCreateEx(IEntityDTO input) throws Throwable {
            IPSDEAction action = entity.getAllPSDEActions().stream()
                    .filter(value -> "CreateEx".equals(value.getName())).findFirst()
                    .orElseThrow(() -> new AssertionError("Missing source CreateEx"));
            super.doExecuteActionReal("CreateEx", action,
                    new Object[] {input}, null);
        }
    }

    public static void main(String[] arguments) throws Throwable {
        Path model = Path.of(arguments[0]);
        Path business = Path.of(arguments[1]);
        Path outputs = Path.of(arguments[2]);
        try {
            SecurityContextHolder.clearContext();
            UserContext.setCurrent(null);
            Harness missing = new Harness(model, business, outputs.resolve("missing"));
            missing.invoke("DEFAULT");
            check("default installData is inert without authority or a native session", missing.actions.isEmpty());
            denied(missing, "explicit provisioning without pinned deployment input is denied",
                    "MISSING_TRUSTED_DEPLOYMENT_MANIFEST");
            check("production native factory resolves the candidate plugin before installData",
                    missing.factoryReads == 1 && missing.initializer.getClass().getName().equals(
                            "net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime"));
            missing.manifest(plan());
            denied(missing, "pinned input without a genuine native context is denied", "MISSING_NATIVE_SESSION");

            identity("controlled-tenant", "controlled-person", "controlled-login", true);
            Harness forged = new Harness(model, business, outputs.resolve("forged"));
            forged.manifest(plan());
            Files.writeString(forged.directory.resolve("manifest.private.json"), "{}");
            denied(forged, "forged manifest content cannot replace the deployment hash pin",
                    "TRUSTED_MANIFEST_HASH_MISMATCH");

            for (String field : List.of("tenantId", "nativeCenterId", "organizationId", "personId", "loginName", "uaaUserId",
                    "deploymentSystemId")) {
                Harness wrong = new Harness(model, business, outputs.resolve("wrong-" + field.toLowerCase()));
                Map<String, Object> value = plan();
                value.put(field, "controlled-wrong");
                wrong.manifest(value);
                denied(wrong, "cross-boundary " + field + " is denied even for UAA superuser", "MISMATCH");
            }
            Harness noGrant = new Harness(model, business, outputs.resolve("no-grant"));
            Map<String, Object> unapproved = plan();
            unapproved.put("grantCenterAdministrator", false);
            noGrant.manifest(unapproved);
            denied(noGrant, "UAA superuser supplies no implicit center administration",
                    "FIRST_CENTER_REQUIRES_EXPLICIT_ADMIN_GRANT");
            Harness override = new Harness(model, business, outputs.resolve("default-center-override"));
            override.manifest(plan());
            override.defaultCenter = "controlled-runtime-override";
            denied(override, "configured or thread-bound native center mapping cannot be guessed from tenant",
                    "NATIVE_DEFAULT_CENTER_MAPPING_MISMATCH");

            identity("controlled-tenant", "controlled-person", "controlled-login", false);
            Harness upstream = new Harness(model, business, outputs.resolve("upstream-mismatch"));
            upstream.manifest(plan());
            upstream.table("SYS_EMP").get("controlled-person").set("loginname", "another-login");
            denied(upstream, "native employee lookup must agree with native session and manifest",
                    "UPSTREAM_NATIVE_EMPLOYEE_MISMATCH");
            Harness empLink = new Harness(model, business, outputs.resolve("existing-emp-link"));
            empLink.manifest(plan());
            empLink.table("SYS_EMP").get("controlled-person").set("reserver", "controlled-person");
            denied(empLink, "existing EMP links cannot be exposed to cleanup role removal",
                    "EXISTING_EMP_LINK_REQUIRES_SEPARATE_CLEANUP");
            Harness drift = new Harness(model, business, outputs.resolve("upstream-transaction-drift"));
            drift.manifest(plan());
            drift.driftEmployeeBeforeTransaction = true;
            denied(drift, "native EMP cleanup precondition is repeated within the native transaction",
                    "EXISTING_EMP_LINK_REQUIRES_SEPARATE_CLEANUP");
            Harness existing = new Harness(model, business, outputs.resolve("existing-inherited-object"));
            existing.manifest(plan());
            EntityDTO preexistingObject = new EntityDTO();
            preexistingObject.set("psdevuserobjid", "controlled-person");
            preexistingObject.set("psdevcenterid", "another-center");
            existing.table("PSDEVUSEROBJ").put("controlled-person", preexistingObject);
            byte[] inheritedBefore = JSON.writeValueAsBytes(preexistingObject);
            denied(existing, "pre-existing inherited objects are never adopted or overwritten",
                    "PREEXISTING_BINDING_REQUIRES_NATIVE_ADMIN");
            check("pre-existing inherited object remains byte-equivalent after denial",
                    Arrays.equals(inheritedBefore, JSON.writeValueAsBytes(
                            existing.table("PSDEVUSEROBJ").get("controlled-person"))));
            check("sealed native default-center implementation resolves the actual selected tenant",
                    "controlled-tenant".equals(new SystemAccessManagerBase() {}.getDefaultDCId()));

            Harness success = new Harness(model, business, outputs.resolve("success"));
            success.manifest(plan());
            byte[] employeeBefore = JSON.writeValueAsBytes(success.table("SYS_EMP"));
            byte[] rolesBefore = JSON.writeValueAsBytes(success.table("SYS_USER_ROLE"));
            success.invoke(ModelingNativeProvisioningSysUtilRuntime.PROVISION);
            check("native installData issues only center Create and developer CreateEx",
                    success.actions.equals(List.of("PSDEVCENTER.Create", "PSDEVUSER.CreateEx")));
            check("controlled nonempty center developer and inherited object read back",
                    "PROVISIONED".equals(success.status()) && !success.absent()
                    && Boolean.TRUE.equals(success.initializer.getLastResult().get("independentReadback")));
            success.invoke(ModelingNativeProvisioningSysUtilRuntime.PROVISION);
            check("exact repeated initialization reads back without new actions",
                    "IDEMPOTENT_EXACT_READBACK".equals(success.status()) && success.actions.size() == 2);
            success.table("PSDEVUSER").get("controlled-person").set("adminmode", 0);
            denied(success, "idempotency rejects modified privilege instead of escalating it",
                    "EXISTING_BINDING_CONFLICT");
            success.table("PSDEVUSER").get("controlled-person").set("adminmode", 1);
            EntityDTO dependency = new EntityDTO();
            dependency.set("psdevcenterid", "controlled-tenant");
            success.table("PSDEVSLN").put("controlled-dependent-solution", dependency);
            int beforeCleanup = success.actions.size();
            try {
                success.invoke(ModelingNativeProvisioningSysUtilRuntime.CLEANUP);
                throw new AssertionError("Expected cleanup dependency denial");
            } catch (Exception failure) {
                check("cleanup refuses native inbound dependencies without delete actions",
                        contains(failure, "CLEANUP_BLOCKED_BY_CENTER_DEPENDENCIES")
                        && success.actions.size() == beforeCleanup);
            }
            success.table("PSDEVSLN").clear();
            success.failAction = "PSDEVCENTER.Remove";
            try {
                success.invoke(ModelingNativeProvisioningSysUtilRuntime.CLEANUP);
                throw new AssertionError("Expected native cleanup failure");
            } catch (Exception failure) {
                check("native cleanup failure preserves the original error and rolls back both owned records",
                        contains(failure, "CONTROLLED_PERSISTENCE_FAILURE") && !success.absent()
                        && success.table("PSDEVUSER").containsKey("controlled-person")
                        && success.table("PSDEVUSEROBJ").containsKey("controlled-person")
                        && Arrays.equals(employeeBefore, JSON.writeValueAsBytes(success.table("SYS_EMP")))
                        && Arrays.equals(rolesBefore, JSON.writeValueAsBytes(success.table("SYS_USER_ROLE"))));
            }
            success.failAction = null;
            int deleteStart = success.actions.size();
            success.invoke(ModelingNativeProvisioningSysUtilRuntime.CLEANUP);
            check("cleanup uses native reverse actions and independently reads back absence",
                    success.absent() && success.actions.subList(deleteStart, deleteStart + 2).equals(
                            List.of("PSDEVUSER.Remove", "PSDEVCENTER.Remove"))
                    && "CLEANED".equals(success.status()));
            int afterDelete = success.actions.size();
            success.invoke(ModelingNativeProvisioningSysUtilRuntime.CLEANUP);
            check("cleanup is exactly idempotent and preserves the existing EMP",
                    success.actions.size() == afterDelete && "IDEMPOTENT_CLEANUP_ABSENCE".equals(success.status())
                    && Arrays.equals(employeeBefore, JSON.writeValueAsBytes(success.table("SYS_EMP")))
                    && Arrays.equals(rolesBefore, JSON.writeValueAsBytes(success.table("SYS_USER_ROLE"))));

            Harness failed = new Harness(model, business, outputs.resolve("failed-create"));
            failed.manifest(plan());
            failed.failAction = "PSDEVUSER.CreateEx";
            try {
                failed.invoke(ModelingNativeProvisioningSysUtilRuntime.PROVISION);
                throw new AssertionError("Expected native failure");
            } catch (Exception failure) {
                check("failure is preserved and native REQUIRES_NEW rollback is independently checked",
                        contains(failure, "CONTROLLED_PERSISTENCE_FAILURE") && failed.rollbacks == 1
                        && failed.absent() && Boolean.TRUE.equals(
                                failed.initializer.getLastResult().get("centerAbsent")));
            }
            denied(failed, "failed intent cannot silently be replayed or adopted",
                    "JOURNAL_REQUIRES_FAILURE_REVIEW");
            Harness broken = new Harness(model, business, outputs.resolve("broken-inheritance"));
            broken.manifest(plan());
            broken.corruptObject = true;
            try {
                broken.invoke(ModelingNativeProvisioningSysUtilRuntime.PROVISION);
                throw new AssertionError("Expected inheritance failure");
            } catch (Exception failure) {
                check("missing native inherited developer object rolls the controlled transaction back",
                        contains(failure, "NATIVE_INHERITED_OBJECT_MISSING") && broken.absent()
                        && broken.rollbacks == 1);
            }

            ActionSessionManager.openSession();
            try {
                NativeCreateEx nativeAction = new NativeCreateEx(success.model("PSDEVUSER"));
                EntityDTO input = new EntityDTO();
                input.set("psdevuserid", "controlled-person");
                input.set("loginname", "controlled-login");
                nativeAction.executeCreateEx(input);
                check("actual framework CreateEx CREATE mode reaches native persistence without Create renaming",
                        nativeAction.calls.equals(List.of("CreateEx"))
                        && "controlled-person".equals(input.get("psdevuserid"))
                        && "controlled-login".equals(input.get("loginname")));
            } finally { ActionSessionManager.closeSession(true); }
            Map<String, Object> report = new LinkedHashMap<>();
            report.put("status", "PASS_CONTROLLED_NATIVE_FACTORY_INSTALLDATA_CANDIDATE");
            report.put("checks", CHECKS);
            report.put("passed", CHECKS.size());
            report.put("transactionBoundary", "actual ActionSessionManager with controlled transaction/storage adapter");
            report.put("factory", "PSModelServiceImpl -> SystemRuntime.registerPSSysUtil -> createSysUtilRuntime"
                    + " -> SysSFPluginRuntime -> SysUtil.init -> SystemRuntime.installData -> SysUtil.installData");
            report.put("nativeActionDispatch", "actual DataEntityRuntime.doExecuteActionReal CreateEx with controlled adapter");
            report.put("realDatabase", false);
            report.put("realAuthenticatedHTTP", false);
            report.put("sharedProvisioning", false);
            Map<String, String> origins = new LinkedHashMap<>();
            for (Class<?> type : List.of(SystemRuntime.class, SysSFPluginRuntime.class,
                    DataEntityRuntime.class, ActionSessionManager.class,
                    ModelingNativeProvisioningSysUtilRuntime.class)) {
                origins.put(type.getName(), type.getProtectionDomain().getCodeSource().getLocation().toString());
            }
            report.put("classOrigins", origins);
            System.out.println("MODELING_NATIVE_PROVISIONING_JSON=" + JSON.writeValueAsString(report));
        } finally {
            SecurityContextHolder.clearContext();
            UserContext.setCurrent(null);
            ActionSessionManager.setTransactionalUtil(null);
        }
    }
}
