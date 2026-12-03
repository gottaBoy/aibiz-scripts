import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import javax.servlet.DispatcherType;
import javax.servlet.Filter;
import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.ServletRequest;
import javax.servlet.ServletResponse;
import javax.servlet.http.HttpServlet;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.h2.jdbcx.JdbcDataSource;
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.ErrorPage;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.boot.web.servlet.context.AnnotationConfigServletWebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.Ordered;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.DefaultTransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import net.ibizsys.central.cloud.core.IServiceHub;
import net.ibizsys.central.cloud.core.servlet.IServiceHubFilter;
import net.ibizsys.central.cloud.core.spring.configuration.ServletAppConfig;
import net.ibizsys.central.cloud.core.spring.filter.AuthorizationFilter;
import net.ibizsys.central.cloud.core.spring.rt.util.TransactionalUtil;
import net.ibizsys.central.dataentity.DataEntityRuntime;
import net.ibizsys.central.dataentity.logic.DELogicSession;
import net.ibizsys.runtime.util.ASFutureActionBase;
import net.ibizsys.runtime.util.ActionSession;
import net.ibizsys.runtime.util.ActionSessionManager;
import net.ibizsys.runtime.util.ITransactionalUtil;

public final class A03AbandonedRequestTransactionsProbe {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<Map<String, Object>> EVENTS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> CALLBACKS = new CopyOnWriteArrayList<>();
    private static final List<Map<String, Object>> OBSERVATIONS = new CopyOnWriteArrayList<>();
    private static final List<String> UNEXPECTED = new CopyOnWriteArrayList<>();
    private static final ITransactionalUtil PREVIOUS = ActionSessionManager.getTransactionalUtil();
    private static Path runtime;
    private static JdbcDataSource source;
    private static JdbcTemplate jdbc;
    private static DataSourceTransactionManager manager;
    private static TransactionalUtil transactions;
    private static Abandoned active;
    private static EntryOwner entryOwner;

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int index = 0; index < values.length; index += 2) result.put(String.valueOf(values[index]), values[index + 1]);
        return result;
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static TransactionStatus status(Object token) throws Exception {
        Field field = token.getClass().getDeclaredField("status");
        field.setAccessible(true);
        return (TransactionStatus) field.get(token);
    }

    private static Map<String, Object> state() {
        return row("logicalSession", ActionSessionManager.getCurrentSession() != null,
            "headers", ActionSessionManager.getResponseHeaders() != null,
            "actionInfo", ActionSessionManager.getActionInfoBuilder() != null,
            "manualToken", transactions.getCurrentManualTransactionToken() != null,
            "physicalTransaction", TransactionSynchronizationManager.isActualTransactionActive(),
            "synchronization", TransactionSynchronizationManager.isSynchronizationActive(),
            "boundResource", !TransactionSynchronizationManager.getResourceMap().isEmpty());
    }

    private static void event(String phase, HttpServletRequest request) {
        EVENTS.add(row("phase", phase, "dispatcher", request.getDispatcherType().name(),
            "route", request.getRequestURI(), "thread", Thread.currentThread().getId(), "state", state()));
    }

    private static int committed(String id) throws Exception {
        try (Connection connection = source.getConnection();
                PreparedStatement query = connection.prepareStatement("select count(*) from owned_records where id = ?")) {
            query.setString(1, id);
            try (ResultSet result = query.executeQuery()) {
                require(result.next(), "Independent JDBC readback missing");
                return result.getInt(1);
            }
        }
    }

    private static long callbackCount(String id) {
        return CALLBACKS.stream().filter(item -> id.equals(item.get("id"))).count();
    }

    private static void scopedWrite(String id) throws Throwable {
        ActionSessionManager.executeSession(id, args -> {
            jdbc.update("insert into owned_records values (?)", id);
            ActionSessionManager.getCurrentSessionMust().registerFutureAction(new ASFutureActionBase() {
                private void record(String outcome) {
                    try {
                        CALLBACKS.add(row("id", id, "outcome", outcome, "committedRows", committed(id),
                            "physicalActive", TransactionSynchronizationManager.isActualTransactionActive(),
                            "thread", Thread.currentThread().getId()));
                    } catch (Exception failure) {
                        throw new IllegalStateException("Callback readback failed", failure);
                    }
                }
                @Override public void commit() { record("commit"); }
                @Override public void rollback() { record("rollback"); }
            });
            return null;
        }, null);
    }

    private static void cleanLogicalMarker(String id) {
        ActionSessionManager.openSession("leaked-logical-" + id);
        ActionSessionManager.setActionInfoBuilder(new StringBuilder(id));
        ActionSessionManager.getResponseHeadersIf().add("X-Abandoned-Probe", id);
    }

    private static final class OwnedContext {
        final Object token;
        final TransactionStatus status;
        final Object resource;
        final String rowId;
        final Thread thread = Thread.currentThread();

        OwnedContext(String rowId) throws Exception {
            this.token = transactions.getCurrentManualTransactionToken();
            require(this.token != null, "Successful begin has no token");
            this.status = status(this.token);
            this.resource = TransactionSynchronizationManager.getResource(source);
            this.rowId = rowId;
        }

        void verifyCurrent() throws Exception {
            require(this.thread == Thread.currentThread(), "Fixture owner changed thread");
            require(this.token == transactions.getCurrentManualTransactionToken(), "Fixture token is not current");
            require(this.resource == TransactionSynchronizationManager.getResource(source), "Fixture resource changed");
            require(!this.status.isCompleted() && !this.status.isRollbackOnly(), "Fixture status was completed/marked");
            require(committed(this.rowId) == 0, "Abandoned row physically committed");
        }
    }

    private static final class Abandoned {
        final String scenario;
        final List<OwnedContext> contexts = new ArrayList<>();
        final Thread thread = Thread.currentThread();

        Abandoned(String scenario) { this.scenario = scenario; }
    }

    private static final class EntryOwner {
        final String scenario;
        final boolean external;
        final boolean commit;
        final Object token;
        final TransactionStatus status;
        final Object resource;
        final Thread thread = Thread.currentThread();
        OwnedContext child;

        EntryOwner(String scenario) throws Throwable {
            this.scenario = scenario;
            this.external = scenario.startsWith("external-");
            this.commit = scenario.endsWith("commit");
            if (this.external) {
                this.status = manager.getTransaction(new DefaultTransactionDefinition());
                this.token = null;
            } else {
                transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRED);
                this.token = transactions.getCurrentManualTransactionToken();
                this.status = status(this.token);
            }
            this.resource = TransactionSynchronizationManager.getResource(source);
        }

        void verifyBoundary() throws Exception {
            require(this.thread == Thread.currentThread(), "Entry owner thread changed");
            require(this.token == transactions.getCurrentManualTransactionToken(), "Entry manual token changed");
            require(this.resource == TransactionSynchronizationManager.getResource(source), "Entry owner resource changed");
            require(!this.status.isCompleted() && !this.status.isRollbackOnly(), "Entry owner was completed/marked");
            require(committed(this.scenario) == 0 && callbackCount(this.scenario) == 0,
                "Entry owner data/future completed before its owner");
        }

        void complete() throws Throwable {
            verifyBoundary();
            if (this.external) {
                if (this.commit) manager.commit(this.status); else manager.rollback(this.status);
            } else {
                if (this.commit) transactions.commit(); else transactions.rollback();
            }
            require(this.status.isCompleted(), "Entry owner not completed by actual owner");
            require(committed(this.scenario) == (this.commit ? 1 : 0), "Entry owner's physical outcome differs");
            require(callbackCount(this.scenario) == 1, "Entry owner's callback not exactly once");
            OBSERVATIONS.add(row("kind", "legitimate-entry-owner", "scenario", this.scenario,
                "external", this.external, "preservedThroughMaintainedFilter", true,
                "ownerCompletion", this.commit ? "commit" : "rollback", "rows", committed(this.scenario)));
        }

        void inspectAndCleanChild() throws Throwable {
            if (this.child == null) return;
            this.child.verifyCurrent();
            require(!this.status.isCompleted(), "Inherited parent completed while child was abandoned");
            require(committed(this.scenario) == 0 && callbackCount(this.scenario) == 0,
                "Inherited owner completed with abandoned child");
            OBSERVATIONS.add(row("kind", "ABANDONED_CHILD_ABOVE_ENTRY_OWNER", "scenario", this.scenario,
                "external", this.external, "childTokenStillCurrent", true, "parentStatusIncomplete", true));
            transactions.rollback();
            require(this.child.status.isCompleted() && committed(this.child.rowId) == 0
                && callbackCount(this.child.rowId) == 1, "Exact fixture child rollback differed");
            this.child = null;
            verifyBoundary();
        }
    }

    private static void abandon(String scenario, HttpServletRequest request) throws Throwable {
        require(active == null && entryOwner == null, "Prior fixture owner was not cleaned");
        require(transactions.getCurrentManualTransactionToken() == null
            && !TransactionSynchronizationManager.isActualTransactionActive(), "Abandonment started dirty");
        Abandoned owned = new Abandoned(scenario);
        active = owned;
        int mode = scenario.startsWith("new-") ? ITransactionalUtil.PROPAGATION_REQUIRES_NEW
                : ITransactionalUtil.PROPAGATION_REQUIRED;
        transactions.begin(mode);
        owned.contexts.add(new OwnedContext(scenario + "-outer"));
        scopedWrite(scenario + "-outer");
        if (scenario.startsWith("nested-")) {
            transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
            owned.contexts.add(new OwnedContext(scenario + "-inner"));
            scopedWrite(scenario + "-inner");
        }
        cleanLogicalMarker(scenario);
        request.setAttribute("a03.abandoned", owned.scenario);
        OBSERVATIONS.add(row("kind", "abandoned-at-action-end", "scenario", scenario,
            "ownedContexts", owned.contexts.size(), "callbacksBeforePhysicalCompletion", 0));
        if (scenario.endsWith("throw")) {
            ServletException failure = new ServletException("Expected abandoned-request action failure");
            request.setAttribute("a03.original", failure);
            throw failure;
        }
    }

    private static Map<String, Object> inspect() throws Exception {
        if (active == null) {
            require(state().values().stream().allMatch(Boolean.FALSE::equals), "Independent request still dirty");
            return row("clean", true, "unexpected", false);
        }
        require(active.thread == Thread.currentThread(), "Abandoned request did not reuse its worker");
        OwnedContext top = active.contexts.get(active.contexts.size() - 1);
        top.verifyCurrent();
        List<Map<String, Object>> pending = new ArrayList<>();
        for (OwnedContext context : active.contexts) {
            require(!context.status.isCompleted(), "Suspended abandoned context completed");
            require(committed(context.rowId) == 0, "Suspended abandoned row committed");
            require(callbackCount(context.rowId) == 0, "Future completed without physical owner");
            pending.add(row("row", context.rowId, "committedRows", 0, "statusCompleted", false, "callbacks", 0));
        }
        require(ActionSessionManager.getCurrentSession() == null
            && ActionSessionManager.getResponseHeaders() == null
            && ActionSessionManager.getActionInfoBuilder() == null, "Logical marker was not cleaned");
        Map<String, Object> evidence = row("kind", "NEXT_HTTP_REQUEST_PHYSICAL_LEAK", "scenario", active.scenario,
            "sameWorker", true, "sameTopToken", true, "sameBoundResource", true,
            "logicalStateClean", true, "physicalTransactionActive", true,
            "manualContextsStillPending", active.contexts.size(), "pending", pending);
        OBSERVATIONS.add(evidence);
        return evidence;
    }

    private static void cleanupFixtureOwned() throws Throwable {
        require(active != null && active.thread == Thread.currentThread(), "No exact fixture-owned cleanup context");
        Abandoned owned = active;
        for (int index = owned.contexts.size() - 1; index >= 0; index--) {
            OwnedContext context = owned.contexts.get(index);
            context.verifyCurrent();
            transactions.rollback();
            require(context.status.isCompleted(), "Fixture-owned rollback did not consume its status");
            require(committed(context.rowId) == 0 && callbackCount(context.rowId) == 1,
                "Fixture-owned rollback data/future differs");
        }
        active = null;
        require(state().values().stream().allMatch(Boolean.FALSE::equals), "Fixture cleanup left thread state");
        OBSERVATIONS.add(row("kind", "EXPLICIT_FIXTURE_OWNER_CLEANUP", "scenario", owned.scenario,
            "exactTokenThreadAndResourceValidated", true, "contextsRolledBack", owned.contexts.size()));
    }

    private static void respond(HttpServletResponse response, int status, Object payload) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write(JSON.writeValueAsString(payload));
    }

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import(ServletAppConfig.class)
    public static class ProbeConfiguration {
        @Bean public AuthorizationFilter authorizationFilter() {
            return new AuthorizationFilter() {
                @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                        FilterChain chain) throws ServletException, IOException {
                    event("authorization", request);
                    super.doFilterInternal(request, response, chain);
                }
            };
        }

        @Bean public IServiceHub serviceHub() {
            // Probe-only allow decisions create no users, roles or grants.
            return (IServiceHub) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { IServiceHub.class, IServiceHubFilter.class }, (proxy, method, args) -> {
                    switch (method.getName()) {
                    case "doFilter": return true;
                    case "getServletAppBaseUrl": return "owned-resources";
                    case "toString": return "abandonment-controlled-boundary-no-grants";
                    case "hashCode": return System.identityHashCode(proxy);
                    case "equals": return proxy == args[0];
                    default: throw new UnsupportedOperationException(method.getName());
                    }
                });
        }

        @Bean public FilterRegistrationBean<Filter> ownerObserver() {
            Filter observer = (ServletRequest request, ServletResponse response, FilterChain chain) -> {
                HttpServletRequest http = (HttpServletRequest) request;
                event("before", http);
                String name = http.getRequestURI().substring(http.getRequestURI().lastIndexOf('/') + 1);
                boolean boundary = http.getDispatcherType() == DispatcherType.REQUEST
                    && (name.startsWith("external-") || name.startsWith("entry-manual-"));
                try {
                    if (boundary) {
                        require(entryOwner == null && active == null, "Boundary owner started with another fixture owner");
                        entryOwner = new EntryOwner(name);
                        event("entry-owner-before-authorization", http);
                    }
                    chain.doFilter(request, response);
                    if (boundary) {
                        entryOwner.inspectAndCleanChild();
                        entryOwner.verifyBoundary();
                        event("entry-owner-after-authorization", http);
                        entryOwner.complete();
                        entryOwner = null;
                    }
                } catch (IOException | ServletException failure) {
                    throw failure;
                } catch (Throwable failure) {
                    UNEXPECTED.add(failure.getClass().getName() + ": " + failure.getMessage());
                    throw new ServletException("Unexpected owner-boundary failure", failure);
                } finally {
                    event("after", http);
                }
            };
            FilterRegistrationBean<Filter> registration = new FilterRegistrationBean<>(observer);
            registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
            registration.setAsyncSupported(true);
            registration.setDispatcherTypes(EnumSet.of(DispatcherType.REQUEST, DispatcherType.ERROR));
            return registration;
        }

        @Bean public ServletRegistrationBean<HttpServlet> probeServlet() {
            HttpServlet servlet = new HttpServlet() {
                @Override protected void doGet(HttpServletRequest request, HttpServletResponse response)
                        throws IOException, ServletException {
                    event("servlet", request);
                    String name = request.getRequestURI().substring(request.getRequestURI().lastIndexOf('/') + 1);
                    try {
                        if (name.equals("inspect")) {
                            Map<String, Object> evidence = inspect();
                            respond(response, active == null ? 200 : 409, evidence);
                        } else if (name.equals("cleanup-fixture-owned")) {
                            cleanupFixtureOwned();
                            respond(response, 200, row("fixtureOwnerCleanup", true));
                        } else if (name.equals("error-target")) {
                            require(request.getDispatcherType() == DispatcherType.ERROR, "Not true ERROR dispatch");
                            Throwable original = (Throwable) request.getAttribute("a03.original");
                            Throwable dispatched = (Throwable) request.getAttribute("javax.servlet.error.exception");
                            while (dispatched != null && dispatched != original) dispatched = dispatched.getCause();
                            require(original != null && dispatched == original, "Original request failure was replaced");
                            require(active != null, "Throwing abandonment lost fixture owner");
                            active.contexts.get(active.contexts.size() - 1).verifyCurrent();
                            OBSERVATIONS.add(row("kind", "ERROR_DISPATCH_PHYSICAL_LEAK",
                                "scenario", active.scenario, "originalErrorPreserved", true, "state", state()));
                            respond(response, 500, row("expectedAbandonedFailure", true, "originalPreserved", true));
                        } else if (entryOwner != null) {
                            entryOwner.verifyBoundary();
                            scopedWrite(name);
                            entryOwner.verifyBoundary();
                            if (name.contains("-child-")) {
                                transactions.begin(ITransactionalUtil.PROPAGATION_REQUIRES_NEW);
                                entryOwner.child = new OwnedContext(name + "-child");
                                scopedWrite(name + "-child");
                            }
                            respond(response, 200, row("entryOwnerLeftToItsOwner", true));
                        } else {
                            abandon(name, request);
                            respond(response, 200, row("abandoned", true, "scenario", name));
                        }
                    } catch (IOException | ServletException failure) {
                        throw failure;
                    } catch (Throwable failure) {
                        UNEXPECTED.add(failure.getClass().getName() + ": " + failure.getMessage());
                        throw new ServletException("Unexpected abandoned-transaction fixture failure", failure);
                    }
                }
            };
            ServletRegistrationBean<HttpServlet> registration = new ServletRegistrationBean<>(servlet, "/abandoned/*");
            registration.setAsyncSupported(true);
            registration.setLoadOnStartup(1);
            return registration;
        }

        @Bean public TomcatServletWebServerFactory servletWebServerFactory() throws Exception {
            TomcatServletWebServerFactory factory = new TomcatServletWebServerFactory();
            factory.setAddress(InetAddress.getByName("127.0.0.1"));
            factory.setPort(0);
            factory.setBaseDirectory(runtime.resolve("tomcat").toFile());
            factory.addConnectorCustomizers(connector -> {
                connector.setProperty("maxThreads", "1");
                connector.setProperty("minSpareThreads", "1");
                connector.setProperty("maxConnections", "4");
            });
            factory.addErrorPages(new ErrorPage(Throwable.class, "/abandoned/error-target"));
            return factory;
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder();
        for (byte item : bytes) value.append(String.format("%02x", item & 255));
        return value.toString();
    }

    private static Map<String, Object> bind(Class<?> type, Path classes) throws Exception {
        String entry = type.getName().replace('.', '/') + ".class";
        byte[] bytes;
        try (java.io.InputStream input = type.getClassLoader().getResourceAsStream(entry)) { bytes = input.readAllBytes(); }
        Path origin = Path.of(type.getProtectionDomain().getCodeSource().getLocation().toURI()).toRealPath();
        if (type.getName().startsWith("net.ibizsys.") || type == A03AbandonedRequestTransactionsProbe.class) {
            require(origin.equals(classes.toRealPath()), "Wrong maintained class origin");
            require(Arrays.equals(bytes, Files.readAllBytes(classes.resolve(entry))), "Loaded bytes differ");
        }
        return row("name", type.getName(), "entry", entry, "sha256", hex(MessageDigest.getInstance("SHA-256").digest(bytes)),
            "origin", origin.toString());
    }

    private static void request(HttpClient client, int port, String name, int expected,
            List<Map<String, Object>> requests) throws Exception {
        HttpResponse<String> response = client.send(HttpRequest.newBuilder()
            .uri(URI.create("http://127.0.0.1:" + port + "/abandoned/" + name))
            .timeout(Duration.ofSeconds(8)).GET().build(), HttpResponse.BodyHandlers.ofString());
        requests.add(row("route", name, "status", response.statusCode(), "body", response.body()));
        require(response.statusCode() == expected, "Unexpected HTTP status at " + name);
        JSON.readValue(response.body(), Map.class);
        require(UNEXPECTED.isEmpty(), "Unexpected failures " + UNEXPECTED);
    }

    public static void main(String[] args) throws Exception {
        runtime = Path.of(args[0]);
        Path classes = Path.of(args[1]);
        Map<String, Object> result = row("contract", "a03-abandoned-request-transactions-native-v1", "status", "FAILED-FIXTURE",
            "realIdentityAuthorization", false, "businessHttpAcceptance", false, "parentClosure", false,
            "acceptance", false, "controlledBoundary", "Probe-only allow decisions, no identities/roles/grants");
        AnnotationConfigServletWebServerApplicationContext context = new AnnotationConfigServletWebServerApplicationContext();
        List<Map<String, Object>> requests = new ArrayList<>();
        int port = -1;
        try {
            source = new JdbcDataSource();
            source.setURL("jdbc:h2:mem:a03_abandoned_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=1000");
            jdbc = new JdbcTemplate(source);
            jdbc.execute("create table owned_records (id varchar(100) primary key)");
            manager = new DataSourceTransactionManager(source);
            transactions = new TransactionalUtil() {
                @Override public DataSourceTransactionManager getRealPlatformTransactionManager() { return manager; }
            };
            ActionSessionManager.setTransactionalUtil(transactions);
            context.register(ProbeConfiguration.class);
            context.refresh();
            port = context.getWebServer().getPort();
            result.put("privatePort", port);
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
            List<String> abandonment = Arrays.asList("required-return", "required-throw", "new-return",
                "new-throw", "nested-return", "nested-throw");
            for (String name : abandonment) {
                request(client, port, name, name.endsWith("throw") ? 500 : 200, requests);
                request(client, port, "inspect", 409, requests);
                request(client, port, "cleanup-fixture-owned", 200, requests);
                request(client, port, "inspect", 200, requests);
            }
            List<String> boundaries = Arrays.asList("external-commit", "external-rollback",
                "entry-manual-commit", "entry-manual-rollback", "external-child-commit", "entry-manual-child-commit");
            for (String name : boundaries) {
                request(client, port, name, 200, requests);
                request(client, port, "inspect", 200, requests);
            }
            require(active == null && entryOwner == null, "Fixture-owned contexts not explicitly cleaned");
            long nextLeaks = OBSERVATIONS.stream().filter(item -> item.get("kind").equals("NEXT_HTTP_REQUEST_PHYSICAL_LEAK")).count();
            require(nextLeaks == abandonment.size(), "Not all actual next requests reproduced the defect");
            require(OBSERVATIONS.stream().filter(item -> item.get("kind").equals("legitimate-entry-owner")).count() == boundaries.size(),
                "Legitimate ownership boundary coverage missing");
            List<Long> workers = new ArrayList<>();
            for (Map<String, Object> event : EVENTS) {
                if (event.get("phase").equals("servlet") && !workers.contains(event.get("thread")))
                    workers.add((Long) event.get("thread"));
            }
            require(workers.size() == 1, "Same-worker evidence not deterministic");
            for (Map<String, Object> callback : CALLBACKS) {
                require(callback.get("committedRows").equals(callback.get("outcome").equals("commit") ? 1 : 0),
                    "Callback/readback physical outcome differs");
            }
            result.put("abandonmentScenarios", abandonment);
            result.put("legitimateOwnerScenarios", boundaries);
            result.put("reproducedNextRequestLeaks", nextLeaks);
            result.put("workerThreads", workers);
            result.put("classes", Arrays.asList(bind(ActionSession.class, classes), bind(ActionSessionManager.class, classes),
                bind(TransactionalUtil.class, classes), bind(DELogicSession.class, classes), bind(DataEntityRuntime.class, classes),
                bind(AuthorizationFilter.class, classes), bind(ServletAppConfig.class, classes),
                bind(A03AbandonedRequestTransactionsProbe.class, classes),
                bind(org.apache.catalina.startup.Tomcat.class, classes), bind(JdbcDataSource.class, classes),
                bind(DataSourceTransactionManager.class, classes), bind(TransactionSynchronizationManager.class, classes)));
            result.put("status", "DEFECT-REPRODUCED-ABANDONED-REQUEST");
        } catch (Throwable failure) {
            result.put("failure", row("type", failure.getClass().getName(), "message", String.valueOf(failure.getMessage())));
            failure.printStackTrace();
        } finally {
            context.close();
            result.put("contextClosed", !context.isActive());
            if (port > 0) {
                try (Socket socket = new Socket()) {
                    socket.connect(new InetSocketAddress("127.0.0.1", port), 300);
                    result.put("listenerClosed", false);
                    result.put("status", "FAILED-LISTENER-CLEANUP");
                } catch (IOException expected) { result.put("listenerClosed", true); }
            }
            try {
                if (source != null) try (Connection connection = source.getConnection(); Statement statement = connection.createStatement()) {
                    statement.execute("shutdown");
                    result.put("databaseShutdown", true);
                }
            } catch (Throwable failure) {
                result.put("databaseShutdown", false);
                result.put("status", "FAILED-DATABASE-CLEANUP");
            }
            ActionSessionManager.setTransactionalUtil(PREVIOUS);
            result.put("requests", requests);
            result.put("events", EVENTS);
            result.put("observations", OBSERVATIONS);
            result.put("callbacks", CALLBACKS);
            result.put("unexpected", UNEXPECTED);
            Files.writeString(runtime.resolve("native-result.private.json"), JSON.writeValueAsString(result));
        }
        System.out.println(JSON.writeValueAsString(row("status", result.get("status"), "httpRequests", requests.size(),
            "reproducedNextRequestLeaks", result.get("reproducedNextRequestLeaks"),
            "contextClosed", result.get("contextClosed"), "listenerClosed", result.get("listenerClosed"),
            "databaseShutdown", result.get("databaseShutdown"))));
        System.exit("DEFECT-REPRODUCED-ABANDONED-REQUEST".equals(result.get("status")) ? 1 : 2);
    }
}
