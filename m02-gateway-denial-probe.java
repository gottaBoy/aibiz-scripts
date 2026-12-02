import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.ibizsys.central.SystemGatewayException;
import net.ibizsys.central.cloud.core.IServiceHub;
import net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler;
import net.ibizsys.central.cloud.core.spring.controller.GatewayRestController;
import net.ibizsys.runtime.security.IUserContext;
import net.ibizsys.runtime.util.Errors;
import org.springframework.http.ResponseEntity;

class M02GatewayDenialProbe {
    static class Controller extends GatewayRestController {
        @Override
        protected IUserContext getDevOpsUserContext() {
            return null;
        }
    }

    static Map<String, Object> row(String name, Throwable failure) throws Exception {
        Controller controller = new Controller();
        int[] calls = { 0 };
        IServiceHub hub = (IServiceHub) Proxy.newProxyInstance(
            IServiceHub.class.getClassLoader(), new Class<?>[] { IServiceHub.class },
            (proxy, method, values) -> {
                if (method.getName().equals("invokeDevOpsAction")) {
                    calls[0]++;
                    if (failure != null) throw failure;
                    return "owned-result";
                }
                if (method.getName().equals("toString")) return "controlled-service-hub";
                return null;
            });
        Field field = GatewayRestController.class.getDeclaredField("systemGateway");
        field.setAccessible(true);
        field.set(controller, hub);
        Object body = new Object();
        Throwable caught = null;
        ResponseEntity<?> response = null;
        try {
            response = controller.executeDevOpsAction("owned-system", "getsysteminfo", null, body);
        } catch (Throwable error) {
            caught = error;
            response = new ResponseExceptionHandler().getResponseEntity(error);
        }
        if (calls[0] != 1) throw new IllegalStateException("Gateway must call the service exactly once");
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        row.put("status", response.getStatusCodeValue());
        row.put("sameException", caught != null && caught == failure);
        row.put("originalCause", caught != null && caught.getCause() == failure);
        row.put("errorCode", caught instanceof SystemGatewayException
            ? ((SystemGatewayException) caught).getErrorCode() : null);
        row.put("calls", calls[0]);
        if (failure == null && !"owned-result".equals(response.getBody())) {
            throw new IllegalStateException("Successful result changed");
        }
        return row;
    }

    public static void main(String[] args) throws Exception {
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(row("denied", new SystemGatewayException(null, "owned denial", Errors.ACCESSDENY)));
        rows.add(row("ordinary-gateway", new SystemGatewayException(null, "owned internal failure")));
        rows.add(row("ordinary-runtime", new IllegalStateException("owned ordinary failure")));
        rows.add(row("message-only", new IllegalStateException("403 ACCESSDENY text is not authority")));
        rows.add(row("success", null));
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("rows", rows);
        report.put("gatewayOrigin", GatewayRestController.class.getProtectionDomain().getCodeSource().getLocation().toString());
        report.put("handlerOrigin", ResponseExceptionHandler.class.getProtectionDomain().getCodeSource().getLocation().toString());
        report.put("httpExecuted", false);
        report.put("nativeAuthenticationExecuted", false);
        report.put("controlledServiceHub", true);
        System.out.println("M02_GATEWAY_JSON=" + new ObjectMapper().writeValueAsString(report));
    }
}
