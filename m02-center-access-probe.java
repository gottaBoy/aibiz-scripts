import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Proxy;
import java.net.URL;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.ibizsys.central.cloud.core.dataentity.IDataEntityRuntime;
import net.ibizsys.central.util.EntityDTO;
import net.ibizsys.central.util.ISearchContextDTO;
import net.ibizsys.central.util.SearchContextDTO;
import net.ibizsys.model.dataentity.defield.IPSDEField;
import net.ibizsys.modeling.core.dataentity.security.PSDevCenterDEAccessManager;
import net.ibizsys.modeling.core.security.IPSDevUser;
import net.ibizsys.modeling.core.security.PSDevUser;
import net.ibizsys.runtime.util.Conditions;
import net.ibizsys.runtime.util.ISearchCond;
import net.ibizsys.runtime.util.ISearchFieldCond;

class M02CenterAccessProbe {
    private static final List<Map<String, Object>> checks = new ArrayList<>();

    private static final class Manager extends PSDevCenterDEAccessManager {
        IPSDevUser actor;
        final IDataEntityRuntime runtime = proxy(IDataEntityRuntime.class, (method, arguments) -> {
            if ("getKeyPSDEField".equals(method)) {
                return proxy(IPSDEField.class, (fieldMethod, ignored) -> {
                    if ("getLowerCaseName".equals(fieldMethod)) return "psdevcenterid";
                    if ("getName".equals(fieldMethod)) return "PSDEVCENTERID";
                    throw new AssertionError("Unexpected field operation: " + fieldMethod);
                });
            }
            throw new AssertionError("Unexpected runtime operation: " + method);
        });

        @Override
        protected IPSDevUser getCurrentPSDevUser() {
            return actor;
        }

        @Override
        public IDataEntityRuntime getDataEntityRuntime() {
            return runtime;
        }

        boolean search(ISearchContextDTO context, String action) throws Exception {
            return onTestDataAccessAction(null, null, null, context, action);
        }

        boolean record(Object key, EntityDTO input, String action) throws Exception {
            return onTestDataAccessAction(null, key, input, action);
        }
    }

    private interface Invocation {
        Object apply(String method, Object[] arguments) throws Throwable;
    }

    private static <T> T proxy(Class<T> type, Invocation invocation) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (instance, method, arguments) -> {
                    if ("toString".equals(method.getName())) return type.getSimpleName() + "Fixture";
                    if ("hashCode".equals(method.getName())) return System.identityHashCode(instance);
                    if ("equals".equals(method.getName())) return instance == arguments[0];
                    return invocation.apply(method.getName(), arguments);
                }));
    }

    private static PSDevUser actor(String center, boolean admin) {
        PSDevUser actor = new PSDevUser();
        actor.setPSDevUserId("owned-developer");
        actor.setPSDevCenterId(center);
        actor.setAdminMode(admin);
        return actor;
    }

    private static void check(String name, boolean success) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        row.put("passed", success);
        checks.add(row);
    }

    private static boolean scoped(SearchContextDTO context, int originalCount, String center) {
        List<ISearchCond> conditions = context.getSearchConds();
        if (conditions == null || conditions.size() != originalCount + 1) return false;
        ISearchCond last = conditions.get(originalCount);
        if (!(last instanceof ISearchFieldCond)) return false;
        ISearchFieldCond scope = (ISearchFieldCond) last;
        return "psdevcenterid".equals(scope.getFieldName())
                && Conditions.EQ.equals(scope.getCondOp())
                && scope.isParamMode()
                && center.equals(context.get(scope.getValue().toString()));
    }

    private static void deniedSearch(Manager manager, IPSDevUser actor, String action, String name)
            throws Exception {
        manager.actor = actor;
        SearchContextDTO context = new SearchContextDTO();
        context.set("owned_unchanged", "original");
        Map<String, Object> before = new LinkedHashMap<>(context.any());
        boolean result = manager.search(context, action);
        check(name, !result && before.equals(context.any())
                && (context.getSearchConds() == null || context.getSearchConds().isEmpty()));
    }

    private static URL origin(Class<?> type) {
        return type.getProtectionDomain().getCodeSource().getLocation();
    }

    public static void main(String[] arguments) throws Exception {
        Manager manager = new Manager();
        manager.actor = actor("center-a", false);
        SearchContextDTO fresh = new SearchContextDTO();
        check("member search appends authenticated center EQ",
                manager.search(fresh, "READ") && scoped(fresh, 0, "center-a"));

        for (boolean admin : Arrays.asList(false, true)) {
            manager.actor = actor("center-a", admin);
            SearchContextDTO context = new SearchContextDTO();
            context.set("psdevcenterid", "center-b");
            context.set("n_psdevcenterid_eq", "center-b");
            context.set("n_psdevcenterid_eq_2", "center-c");
            ISearchCond existing = context.or().eq("psdevcenterid", "center-b")
                    .eq("psdevcenterid", "center-c");
            Map<String, Object> before = new LinkedHashMap<>(context.any());
            boolean allowed = manager.search(context, "READ");
            check((admin ? "admin" : "member") + " caller params and OR cannot replace scope",
                    allowed && scoped(context, 1, "center-a")
                    && context.getSearchConds().get(0) == existing
                    && before.entrySet().stream().allMatch(
                            entry -> entry.getValue().equals(context.get(entry.getKey()))));
        }

        deniedSearch(manager, null, "READ", "absent developer denied without context mutation");
        deniedSearch(manager, actor(null, false), "READ", "null developer center denied");
        deniedSearch(manager, actor("", true), "READ", "empty admin center denied");
        for (String action : Arrays.asList("CREATE", "UPDATE", "DELETE", "NONE", "DENY", "")) {
            deniedSearch(manager, actor("center-a", true), action,
                    "search " + action + " denied without context mutation");
        }
        manager.actor = actor("center-a", false);
        check("null search input denied", !manager.search(null, "READ"));

        EntityDTO input = new EntityDTO();
        input.set("owned_unchanged", "original");
        Map<String, Object> before = new LinkedHashMap<>(input.any());
        check("member reads own center", manager.record("center-a", input, "READ"));
        check("member cannot read foreign center", !manager.record("center-b", input, "READ"));
        check("member cannot update own center", !manager.record("center-a", input, "UPDATE"));
        manager.actor = actor("center-a", true);
        check("admin updates own center", manager.record("center-a", input, "UPDATE"));
        check("admin cannot update foreign center", !manager.record("center-b", input, "UPDATE"));
        check("admin cannot create center", !manager.record("center-a", input, "CREATE"));
        check("admin cannot delete center", !manager.record("center-a", input, "DELETE"));
        check("record authorization leaves input unchanged", before.equals(input.any()));

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("scope", "actual-manager-protected-authorization-hooks-and-real-framework-search-context");
        report.put("database", false);
        report.put("http", false);
        report.put("actorProvisioning", false);
        report.put("managerOrigin", origin(PSDevCenterDEAccessManager.class).toString());
        report.put("searchContextOrigin", origin(SearchContextDTO.class).toString());
        report.put("checks", checks);
        long passed = checks.stream().filter(row -> Boolean.TRUE.equals(row.get("passed"))).count();
        report.put("passed", passed);
        report.put("failed", checks.size() - passed);
        report.put("status", passed == checks.size() ? "PASS_SOURCE_SCOPE_CONTRACT" : "FAILS_REQUIRED_SCOPE");
        System.out.println("M02_PROBE_JSON=" + new ObjectMapper().writeValueAsString(report));
        if (passed != checks.size()) System.exit(2);
    }
}
