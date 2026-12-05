#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { sourceContractFacts } from './inspect-native-scoped-admin-contract.mjs';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = resolve(workspace, 'standalone-uaa/source');
const provenancePath = resolve(workspace, 'standalone-uaa/provenance.json');
const schemaModelPath = 'standalone-uaa/source/uaa-core/src/main/resources/static/model/cn/ibizlab/PSSYSDBSCHEMES/DEFAULT.json';
const retainedSchemaPath = '.artifacts/native-nonadmin-fixtures/6189aef47735/00-schema-only.sql';

const paths = {
  evaluator: 'uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java',
  authUser: 'uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java',
  organizationResource:
    'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationResource.java',
  roleMemberResource:
    'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysRoleMemberResource.java',
  organizationalRoleResource:
    'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationalRoleResource.java',
  memberResource: 'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysMemberResource.java',
  personResource: 'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysPersonResource.java',
  roleMemberDomain:
    'uaa-core/src/main/java/cn/ibizlab/core/authorization/domain/SysRoleMember.java',
  roleMemberDto: 'uaa-core/src/main/java/cn/ibizlab/api/dto/SysRoleMemberDTO.java',
  roleMemberMapper:
    'uaa-core/src/main/resources/mapper/authorization/SysRoleMember/SysRoleMemberMapper.xml',
  roleMemberMapping:
    'uaa-core/src/main/java/cn/ibizlab/api/mapping/apiSysRoleMemberDTOMapping.java',
  personMapper: 'uaa-core/src/main/resources/mapper/ad/SysPerson/SysPersonMapper.xml',
  permissionRegistry: 'uaa-core/src/main/resources/permission/resource.json',
  policy: 'uaa-user/src/main/java/cn/ibizlab/util/security/ScopedOrganizationAdminPolicy.java',
};

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => fs.readFileSync(join(sourceRoot, path), 'utf8');
const write = (root, path, bytes) => {
  const target = join(root, path);
  fs.mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
};

const roleAuthority = 'ROLE_UAA_ORGADMIN';
const allowedActions = [
  'SysOrganization-Get',
  'SysOrganization-Update',
  'SysOrganization-Save',
  'SysOrganization-FetchDefault',
  'SysOrganization-FetchMaintenance',
  'SysOrganization-FetchMyOrg',
  'SysOrganization-FetchNav',
  'SysOrganization-FetchParentOrg',
  'SysOrganization-All',
  'SysMember-Create',
  'SysMember-Get',
  'SysMember-Remove',
  'SysMember-Update',
  'SysMember-Save',
  'SysMember-FetchDefault',
  'SysOrganizationalRole-Create',
  'SysOrganizationalRole-Get',
  'SysOrganizationalRole-Remove',
  'SysOrganizationalRole-Update',
  'SysOrganizationalRole-Save',
  'SysOrganizationalRole-FetchCurPersonGroup',
  'SysOrganizationalRole-FetchDefault',
  'SysPerson-Get',
  'SysPerson-Update',
  'SysPerson-Save',
  'SysRoleMember-Create',
  'SysRoleMember-Get',
  'SysRoleMember-Remove',
  'SysRoleMember-Update',
  'SysRoleMember-Save',
  'SysRoleMember-FetchDefault',
  'SysRoleMember-FetchNav',
  'SysRoleMember-FetchRoleByGroupId',
  'SysRoleMember-FetchRoleByPersonId',
  'SysRoleMember-FetchRolesByUserId',
  'SysRoleMember-FetchUsersByRoleId',
  'SysRoleMember-Member',
  'SysRoleMember-ListByRoleIds',
];

const forbiddenActions = [
  'SysOrganization-Create',
  'SysOrganization-Remove',
  'SysRole-Create',
  'SysRole-Update',
  'SysRole-Remove',
  'SysRole-PermissionAuth',
  'SysRole-PersonAuth',
  'SysPermission-Create',
  'SysPermission-Update',
  'SysPermission-Remove',
  'SysDeploySystem-Create',
  'SysDeploySystem-Update',
  'SysDeploySystem-Remove',
];

const roleMemberQueries = [
  ['fetchdefault', 'FetchDefault', 'Default', 'default'],
  ['fetchnav', 'FetchNav', 'Nav', 'view'],
  ['fetchrolebygroupid', 'FetchRoleByGroupId', 'RoleByGroupId', 'roleByGroupId'],
  ['fetchrolebypersonid', 'FetchRoleByPersonId', 'RoleByPersonId', 'roleByPersonId'],
  ['fetchrolesbyuserid', 'FetchRolesByUserId', 'RolesByUserId', 'users'],
  ['fetchusersbyroleid', 'FetchUsersByRoleId', 'UsersByRoleId', 'users'],
];

const candidateJavaPaths = [
  paths.policy,
  paths.evaluator,
  paths.authUser,
  paths.organizationResource,
  paths.roleMemberResource,
  paths.organizationalRoleResource,
  paths.memberResource,
  paths.personResource,
  paths.roleMemberDomain,
  paths.roleMemberDto,
  paths.roleMemberMapping,
].map(path => path);

const requiredAnchors = {
  evaluator: [
    'public boolean hasPermission(Authentication authentication, Object targetDomainObject, Object permission)',
    'if (!this.isEnablePermissionValid())',
    'AuthenticationUser authenticationUser = null;',
  ],
  authUser: [
    'Set<String> roleIds = this.sysRoleMemberService.listRolesByUserId',
    'List<SysRole> sysRoles = this.sysRoleService.all',
  ],
  organizationResource: [
    '@GetMapping({"sys_organizations/{id}"})',
    '@PostMapping({"sys_organizations/all"})',
  ],
  roleMemberResource: [
    '@GetMapping({"sys_role_members/{id}"})',
    '@PostMapping({"sys_role_members/{id}/member"})',
  ],
  organizationalRoleResource: [
    '@PostMapping({"sys_organizational_roles/{id}/roleauth"})',
  ],
  personResource: [
    '@PostMapping({"sys_people/{id}/roleauth"})',
  ],
  roleMemberDomain: [
    '@TableField("organization_id")',
    'private String organizationId;',
  ],
  roleMemberDto: [
    '@JsonProperty("organization_id")',
    'private String organizationId;',
  ],
  roleMemberMapper: [
    '<result property="organizationId" column="organization_id" />',
  ],
};

const policySource = `package cn.ibizlab.util.security;

import cn.ibizlab.core.ad.domain.SysMember;
import cn.ibizlab.core.ad.domain.SysDepartment;
import cn.ibizlab.core.ad.domain.SysOrganization;
import cn.ibizlab.core.ad.domain.SysOrganizationalRole;
import cn.ibizlab.core.ad.domain.SysPerson;
import cn.ibizlab.core.ad.service.SysMemberService;
import cn.ibizlab.core.ad.service.SysDepartmentService;
import cn.ibizlab.core.ad.service.SysOrganizationService;
import cn.ibizlab.core.ad.service.SysOrganizationalRoleService;
import cn.ibizlab.core.ad.service.SysPersonService;
import cn.ibizlab.core.authorization.domain.SysRole;
import cn.ibizlab.core.authorization.domain.SysRoleMember;
import cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext;
import cn.ibizlab.core.authorization.service.SysGrantedAuthorityService;
import cn.ibizlab.core.authorization.service.SysRoleMemberService;
import cn.ibizlab.core.authorization.service.SysRoleService;
import cn.ibizlab.util.domain.IEntity;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.util.ObjectUtils;

/**
 * Candidate-only native organization scope. The binding is the existing
 * SYS_ROLE_MEMBER row, never a role name or a UI/menu flag.
 */
@Component
public final class ScopedOrganizationAdminPolicy {
    private static final org.slf4j.Logger LOG =
        org.slf4j.LoggerFactory.getLogger(ScopedOrganizationAdminPolicy.class);
    public static final String ROLE_AUTHORITY = "${roleAuthority}";
    private static final Set<String> ALLOWED = new HashSet<>(Arrays.asList(
${allowedActions.map(action => `        "${action}"`).join(',\n')}
    ));
    private static final Set<String> QUERY_ACTIONS = new HashSet<>(Arrays.asList(
${[...roleMemberQueries.map(row => `SysRoleMember-${row[1]}`), 'SysRoleMember-Member', 'SysRoleMember-ListByRoleIds']
  .map(action => `        "${action}"`).join(',\n')}
    ));

    @Autowired
    private SysRoleMemberService sysRoleMemberService;
    @Autowired
    private SysOrganizationService sysOrganizationService;
    @Autowired
    private SysMemberService sysMemberService;
    @Autowired
    private SysOrganizationalRoleService sysOrganizationalRoleService;
    @Autowired
    private SysPersonService sysPersonService;
    @Autowired
    private SysDepartmentService sysDepartmentService;
    @Autowired
    private SysRoleService sysRoleService;
    @Autowired
    private SysGrantedAuthorityService sysGrantedAuthorityService;

    public boolean applies(Authentication authentication, String permission) {
        if (authentication == null || !(authentication.getPrincipal() instanceof AuthenticationUser)) {
            return false;
        }
        return authentication.getAuthorities() != null
            && authentication.getAuthorities().stream()
                .anyMatch(authority -> ROLE_AUTHORITY.equals(authority.getAuthority()));
    }

    public boolean allows(Authentication authentication, Object target, String permission) {
        if (!applies(authentication, permission)
            || !(authentication.getPrincipal() instanceof AuthenticationUser)) {
            return denied("not-scoped-identity");
        }
        AuthenticationUser user = (AuthenticationUser) authentication.getPrincipal();
        String action = normalize(permission);
        if (user.isSuperUser() || user.isApiUser()) return denied("elevated-identity");
        if (!ALLOWED.contains(action)) return denied("operation-not-scoped");
        if (!hasGrant(authentication, action)) return denied("missing-operation-grant");
        if (hasMalformedIdentity(user)) return denied("malformed-identity");
        if (isForbiddenRoleMutation(action, target)) {
            return denied("forbidden-role-escalation");
        }
        Object persisted = resolveTarget(target);
        if (target instanceof IEntity && ((IEntity) target).get("id") != null && persisted == null) {
            return denied("persisted-target-missing");
        }
        String targetOrg = targetOrganization(persisted != null ? persisted : target);
        if (ObjectUtils.isEmpty(targetOrg) || !targetOrg.equals(user.getOrganizationId())) {
            return denied("target-organization-mismatch");
        }
        String targetDc = targetDc(persisted != null ? persisted : target);
        if (!sameOptional(user.getDc(), targetDc)) {
            return denied("target-dc-mismatch");
        }
        if (!samePersistedAssociation(target, persisted, user)) {
            return denied("persisted-association-mismatch");
        }
        SysRoleMemberSearchContext context = new SysRoleMemberSearchContext();
        context.getDatacontext().put("member_uid", user.getUserid());
        List<SysRoleMember> bindings = sysRoleMemberService.listRoleByPersonId(context);
        boolean allowed = bindings.stream().anyMatch(binding ->
            "inetOrgPerson".equals(binding.getMemberType())
                && user.getUserid().equals(binding.getMemberUid())
                && ROLE_AUTHORITY.equals(binding.getRoleAuthority())
                && sameOptional(user.getDc(), binding.getDc())
                && user.getOrganizationId().equals(binding.getOrganizationId())
                && Integer.valueOf(1).equals(binding.getEnabled()));
        return allowed || denied("active-direct-binding-missing");
    }

    public static final class QueryScope {
        private final boolean global;
        private final String organizationId;
        private final String dc;
        private final String personId;
        private final java.util.List<String> roleIds;
        private final String actorId;
        private final String grant;
        private final boolean administrative;

        private QueryScope(boolean global, String organizationId, String dc, String personId,
            java.util.List<String> roleIds, String actorId, String grant, boolean administrative) {
            this.global = global;
            this.organizationId = organizationId;
            this.dc = dc;
            this.personId = personId;
            this.roleIds = java.util.Collections.unmodifiableList(new java.util.ArrayList<>(roleIds));
            this.actorId = actorId;
            this.grant = grant;
            this.administrative = administrative;
        }

        public boolean isGlobal() { return global; }
        public String getOrganizationId() { return organizationId; }
        public String getDc() { return dc; }
        public String getPersonId() { return personId; }
        public java.util.List<String> getRoleIds() { return roleIds; }
        public String getActorId() { return actorId; }
        public String getGrant() { return grant; }
        public boolean isAdministrative() { return administrative; }
    }

    public SysRoleMemberSearchContext prepareMemberQuery(SysRoleMember input, String action) {
        if (input == null) throw queryDenied();
        if (!ObjectUtils.isEmpty(input.getId()) && !ObjectUtils.isEmpty(input.getRoleId())
            && !input.getId().equals(input.getRoleId())) throw queryDenied();
        SysRoleMemberSearchContext context = new SysRoleMemberSearchContext();
        context.setOrganizationIdEQ(input.getOrganizationId());
        context.setDepartmentIdEQ(input.getDepartmentId());
        context.setMemberGroupIdEQ(input.getMemberGroupId());
        context.setMemberNameLIKE(input.getMemberName());
        context.setMemberUidEQ(input.getMemberUid());
        context.getDatacontext().put("dc", input.getDc());
        context.getDatacontext().put("role_id",
            ObjectUtils.isEmpty(input.getId()) ? input.getRoleId() : input.getId());
        return prepareQuery(context, action);
    }

    public SysRoleMemberSearchContext prepareQuery(SysRoleMemberSearchContext context, String action) {
        Authentication authentication = org.springframework.security.core.context.SecurityContextHolder
            .getContext().getAuthentication();
        if (context == null || authentication == null || !authentication.isAuthenticated()
            || !(authentication.getPrincipal() instanceof AuthenticationUser)
            || !QUERY_ACTIONS.contains(action)) throw queryDenied();
        AuthenticationUser user = (AuthenticationUser) authentication.getPrincipal();
        if (user.isApiUser()) throw queryDenied();
        java.util.Map data = context.getDatacontext();
        java.util.Map params = context.getParams();
        validateQueryInput(context, data, params);
        java.util.Map<String, Object> selectors = new java.util.LinkedHashMap<>();
        Object requestedUser = queryValue(data, params, "user_id");
        Object requestedMember = queryValue(data, params, "member_uid");
        Object requestedRole = queryValue(data, params, "role_id");
        Object requestedRoles = queryValue(data, params, "role_ids");
        Object requestedDc = queryValue(data, params, "dc");
        for (String key : new String[] {"_scopedAdminQuery", "_scopedAdminRoleIds",
            "user_id", "member_uid", "role_id", "role_ids", "dc"}) {
            data.remove(key);
            if (params != null) params.remove(key);
        }
        boolean global = authority(authentication, "ROLE_SUPERADMIN");
        boolean scoped = authority(authentication, ROLE_AUTHORITY);
        boolean explicitAll = authority(authentication, "uaa-" + action + "-all");
        boolean self = !global && !scoped && !explicitAll
            && "SysRoleMember-FetchRolesByUserId".equals(action);
        if (!global) {
            if (requestedDc != null && (!(requestedDc instanceof String)
                || !sameOptional(user.getDc(), (String) requestedDc))) throw queryDenied();
            if (ObjectUtils.isEmpty(user.getUserid())
                || scoped && ObjectUtils.isEmpty(user.getOrganizationId())) throw queryDenied();
            SysPerson current = sysPersonService.getById(user.getUserid());
            if (current == null || !user.getUserid().equals(current.getId())
                || !sameOptional(user.getOrganizationId(), current.getOrganizationId())
                || !sameOptional(user.getDc(), current.getDc())
                || !Integer.valueOf(1).equals(current.getEnabled())
                || "0".equals(current.getStatus())) throw queryDenied();
            if (scoped) {
                if (!hasGrant(authentication, action) || !currentQueryBinding(user, action)) throw queryDenied();
            } else if (!explicitAll && !self) throw queryDenied();
        }
        QueryScope scope = new QueryScope(global,
            global || explicitAll && !scoped || ObjectUtils.isEmpty(user.getOrganizationId()) ? null : user.getOrganizationId(),
            user.getDc(), self ? user.getUserid() : null, java.util.Collections.emptyList(),
            user.getUserid(), "uaa-" + action + "-orgadmin", scoped && !global);
        if (!ObjectUtils.isEmpty(context.getOrganizationIdEQ())) {
            SysOrganization organization = sysOrganizationService.getById(context.getOrganizationIdEQ());
            if (organization == null || !inQueryScope(scope, organization.getId(), organization.getDc())) throw queryDenied();
        }
        if (!ObjectUtils.isEmpty(context.getDepartmentIdEQ())) {
            SysDepartment department = sysDepartmentService.getById(context.getDepartmentIdEQ());
            if (department == null || !inQueryScope(scope, department.getOrganizationId(), department.getDc())) throw queryDenied();
        }
        if (!ObjectUtils.isEmpty(context.getMemberGroupIdEQ())) queryGroup(context.getMemberGroupIdEQ(), scope);
        if (!ObjectUtils.isEmpty(context.getIdEQ())) {
            SysRoleMember binding = sysRoleMemberService.getById(context.getIdEQ());
            if (binding == null || !inQueryScope(scope, binding.getOrganizationId(), binding.getDc())) throw queryDenied();
        }
        if (!ObjectUtils.isEmpty(context.getMemberUidIN())) {
            String[] ids = context.getMemberUidIN().split(",", -1);
            if (ids.length > 64) throw queryDenied();
            for (String id : ids) queryMember(id, context.getMemberTypeEQ(), scope);
        }
        String member = queryId(requestedMember);
        if (member == null) member = context.getMemberUidEQ();
        if ("SysRoleMember-FetchRoleByGroupId".equals(action)) {
            if (member == null) throw queryDenied();
            queryGroup(member, scope);
            selectors.put("member_uid", member);
        } else if ("SysRoleMember-FetchRoleByPersonId".equals(action)) {
            if (member == null) member = user.getUserid();
            queryPerson(member, scope);
            selectors.put("member_uid", member);
        } else if (member != null) {
            queryMember(member, context.getMemberTypeEQ(), scope);
            selectors.put("member_uid", member);
        }
        if (!ObjectUtils.isEmpty(context.getMemberUidEQ())
            && !context.getMemberUidEQ().equals(member)) queryMember(context.getMemberUidEQ(), context.getMemberTypeEQ(), scope);
        String person = queryId(requestedUser);
        if ("SysRoleMember-FetchRolesByUserId".equals(action)) {
            if (person == null) person = ObjectUtils.isEmpty(context.getMemberUidEQ())
                ? user.getUserid() : context.getMemberUidEQ();
            queryPerson(person, scope);
            selectors.put("user_id", person);
        } else if (person != null) {
            queryPerson(person, scope);
            selectors.put("user_id", person);
        }
        java.util.List<String> roles = new java.util.ArrayList<>();
        if (context.getContextParentKey() != null) {
            String parent = queryId(context.getContextParentKey());
            String entity = context.getContextParentEntity();
            if (ObjectUtils.isEmpty(entity)) throw queryDenied();
            if (cn.ibizlab.util.enums.Entities.SYS_ROLE.equals(entity)) roles.add(parent);
            else if (cn.ibizlab.util.enums.Entities.SYS_COMMON_NAME.equals(entity))
                queryMember(parent, null, scope);
            else if (cn.ibizlab.util.enums.Entities.SYS_PERSON.equals(entity)) queryPerson(parent, scope);
            else if (cn.ibizlab.util.enums.Entities.SYS_ORGANIZATIONAL_ROLE.equals(entity)) queryGroup(parent, scope);
            else if (cn.ibizlab.util.enums.Entities.SYS_ORGANIZATION.equals(entity)) {
                SysOrganization organization = sysOrganizationService.getById(parent);
                if (organization == null || !inQueryScope(scope, organization.getId(), organization.getDc())) throw queryDenied();
            } else if (cn.ibizlab.util.enums.Entities.SYS_DEPARTMENT.equals(entity)) {
                SysDepartment department = sysDepartmentService.getById(parent);
                if (department == null || !inQueryScope(scope, department.getOrganizationId(), department.getDc())) throw queryDenied();
            } else throw queryDenied();
        }
        if (!ObjectUtils.isEmpty(context.getRoleIdEQ())) roles.add(context.getRoleIdEQ());
        if (requestedRole != null) {
            if (!(requestedRole instanceof String) || ((String) requestedRole).length() > 32768) throw queryDenied();
            java.util.List<String> requestedIds = new java.util.ArrayList<>();
            for (String id : ((String) requestedRole).split(",", -1)) {
                queryId(id);
                roles.add(id);
                requestedIds.add(id);
            }
            selectors.put("role_id", String.join(",", new java.util.LinkedHashSet<>(requestedIds)));
        }
        if (requestedRoles != null) {
            if (!(requestedRoles instanceof java.util.Collection) || ((java.util.Collection) requestedRoles).size() > 64)
                throw queryDenied();
            java.util.List<String> requestedIds = new java.util.ArrayList<>();
            for (Object item : (java.util.Collection) requestedRoles) {
                String id = queryId(item);
                if (id == null) throw queryDenied();
                roles.add(id);
                requestedIds.add(id);
            }
            selectors.put("role_ids", java.util.Collections.unmodifiableList(
                new java.util.ArrayList<>(new java.util.LinkedHashSet<>(requestedIds))));
        }
        roles = new java.util.ArrayList<>(new java.util.LinkedHashSet<>(roles));
        if (roles.size() > 64) throw queryDenied();
        for (String id : roles) {
            queryId(id);
            SysRole persisted = sysRoleService.getById(id);
            if (persisted == null || !scope.isGlobal() && !sameOptional(scope.getDc(), persisted.getDc())) throw queryDenied();
        }
        if (roles.size() == 1) selectors.put("role_id", roles.get(0));
        else if (!roles.isEmpty()) selectors.put("_scopedAdminRoleIds",
            java.util.Collections.unmodifiableList(new java.util.ArrayList<>(roles)));
        // Native parameter-mode filters resolve from both maps before their wrapper is cached.
        data.putAll(selectors);
        if (params != null && params != data) params.putAll(selectors);
        // Use the same complete bean/JsonAnyGetter conversion as the native wrapper, including dates.
        java.util.Map<String, Object> values =
            cn.ibizlab.util.helper.JacksonUtils.toObj(context, java.util.LinkedHashMap.class);
        validateQueryParameters(values);
        java.util.Map<cn.ibizlab.util.filter.QueryFilter.SegmentCond, String> references =
            new java.util.IdentityHashMap<>();
        registerQueryParameters(context.getFilter(), context.getSearchConditions(), references,
            0, new int[] {256});
        normalizeQueryFilterParameters(context.getFilter(), values, params, references, 0, new int[] {256},
            java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>()));
        // Native DTO mapping replaces params; lazy materialization replaces its constructor alias.
        context.getSelectCond();
        data = context.getDatacontext();
        for (String key : new String[] {"_scopedAdminQuery", "_scopedAdminRoleIds",
            "user_id", "member_uid", "role_id", "role_ids", "dc"}) {
            data.remove(key);
            if (params != null) params.remove(key);
        }
        selectors.remove("role_ids");
        if (roles.size() > 1) selectors.remove("role_id");
        data.putAll(selectors);
        data.put("_scopedAdminQuery", new QueryScope(scope.isGlobal(), scope.getOrganizationId(), scope.getDc(),
            "SysRoleMember-FetchRolesByUserId".equals(action) ? person : scope.getPersonId(), roles,
            scope.getActorId(), scope.getGrant(), scope.isAdministrative()));
        return context;
    }

    private static void validateQueryInput(SysRoleMemberSearchContext context, java.util.Map data,
        java.util.Map params) {
        if (!ObjectUtils.isEmpty(context.getCustomCond()) || !ObjectUtils.isEmpty(context.getDataQueryList()))
            throw queryDenied();
        validateQueryParameters(data);
        if (params != null && params != data) validateQueryParameters(params);
        validateSearchConditions(context.getSearchConditions(), 0, new int[] {256});
        validateQueryFilter(context.getFilter(), 0, new int[] {256},
            java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>()));
    }

    private static void validateQueryParameters(java.util.Map values) {
        for (Object item : values.keySet()) {
            if (!(item instanceof String)) throw queryDenied();
            String key = (String) item;
            if (("customcond".equalsIgnoreCase(key) || "customparams".equalsIgnoreCase(key)
                || "dataquerylist".equalsIgnoreCase(key)) && !ObjectUtils.isEmpty(values.get(item)))
                throw queryDenied();
            if (key.startsWith("n_")) validateQueryOperator(
                cn.ibizlab.util.filter.QueryFilter.Segment.from(key).toString());
        }
    }

    private static void validateSearchConditions(java.util.List<cn.ibizlab.util.filter.SearchCondition> conditions,
        int depth, int[] remaining) {
        if (conditions == null) return;
        if (depth > 32) throw queryDenied();
        for (cn.ibizlab.util.filter.SearchCondition condition : conditions) {
            if (condition == null || --remaining[0] < 0 || !ObjectUtils.isEmpty(condition.getCustomCond()))
                throw queryDenied();
            validateSearchConditions(condition.getSearchConds(), depth + 1, remaining);
        }
    }

    private static void validateQueryFilter(cn.ibizlab.util.filter.QueryFilter filter, int depth, int[] remaining,
        java.util.Set<cn.ibizlab.util.filter.QueryFilter> seen) {
        if (filter == null) return;
        if (depth > 32 || --remaining[0] < 0 || !seen.add(filter)) throw queryDenied();
        for (cn.ibizlab.util.filter.QueryFilter.SegmentCond condition : filter.any().values()) {
            if (condition == null) throw queryDenied();
            for (String operator : condition.any().keySet()) validateQueryOperator(operator);
        }
        if (filter.get$and() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$and())
            validateQueryFilter(child, depth + 1, remaining, seen);
        if (filter.get$or() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$or())
            validateQueryFilter(child, depth + 1, remaining, seen);
        seen.remove(filter);
    }

    private static void registerQueryParameters(cn.ibizlab.util.filter.QueryFilter filter,
        java.util.List<cn.ibizlab.util.filter.SearchCondition> sources,
        java.util.Map<cn.ibizlab.util.filter.QueryFilter.SegmentCond, String> references, int depth, int[] remaining) {
        if (filter == null || sources == null) return;
        if (depth > 32 || --remaining[0] < 0) throw queryDenied();
        for (cn.ibizlab.util.filter.SearchCondition source : sources) {
            if (source.getFilter() == filter)
                registerQueryConditionParameters(source, filter, references, 0, new int[] {256});
        }
        if (filter.get$and() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$and())
            registerQueryParameters(child, sources, references, depth + 1, remaining);
        if (filter.get$or() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$or())
            registerQueryParameters(child, sources, references, depth + 1, remaining);
    }

    private static void registerQueryConditionParameters(cn.ibizlab.util.filter.SearchCondition source,
        cn.ibizlab.util.filter.QueryFilter filter,
        java.util.Map<cn.ibizlab.util.filter.QueryFilter.SegmentCond, String> references, int depth, int[] remaining) {
        if (filter == null) return;
        if (depth > 32 || --remaining[0] < 0) throw queryDenied();
        if ("DEFIELD".equals(source.getCondType())) {
            if (source.isParamMode() && source.getValue() instanceof String
                && ("IN".equals(source.getCondOp()) || "NOTIN".equals(source.getCondOp()))) {
                cn.ibizlab.util.filter.QueryFilter.SegmentCond condition = filter.any().get(source.getFieldname());
                if (condition != null) references.put(condition, "$." + source.getValue());
            }
            return;
        }
        // Native GROUP/ITEMS creates ordered child filters without caching each child SearchCondition.
        java.util.List<cn.ibizlab.util.filter.QueryFilter> children =
            "OR".equals(source.getCondOp()) && "GROUP".equals(source.getCondType())
                ? filter.get$or() : filter.get$and();
        if (children == null || source.getSearchConds() == null) return;
        int index = 0;
        for (cn.ibizlab.util.filter.SearchCondition child : source.getSearchConds()) {
            if (child.getFilter() == null) continue;
            if (index >= children.size()) throw queryDenied();
            registerQueryConditionParameters(child, children.get(index++), references, depth + 1, remaining);
        }
        if (index != children.size()) throw queryDenied();
    }

    private static void normalizeQueryFilterParameters(cn.ibizlab.util.filter.QueryFilter filter,
        java.util.Map values, java.util.Map params,
        java.util.Map<cn.ibizlab.util.filter.QueryFilter.SegmentCond, String> references,
        int depth, int[] remaining, java.util.Set<Object> normalized) {
        if (filter == null || !normalized.add(filter)) return;
        if (depth > 32 || --remaining[0] < 0) throw queryDenied();
        for (cn.ibizlab.util.filter.QueryFilter.SegmentCond condition : filter.any().values()) {
            if (!normalized.add(condition)) continue;
            for (String operator : new java.util.ArrayList<>(condition.any().keySet())) {
                validateQueryOperator(operator);
                Object value = condition.any().get(operator);
                boolean list = "$in".equals(operator) || "$notIn".equals(operator);
                String marker = references.get(condition);
                if (list && marker != null) {
                    java.util.List<Object> bound = new java.util.ArrayList<>();
                    appendQueryParameter(bound, queryParameterValue(marker, values, params));
                    if (bound.isEmpty()) throw queryDenied();
                    condition.set(operator, java.util.Collections.unmodifiableList(bound));
                } else if (value instanceof String && ((String) value).startsWith("$.")) {
                    Object parameter = queryParameterValue((String) value, values, params);
                    if (list) {
                        java.util.List<Object> bound = new java.util.ArrayList<>();
                        appendQueryParameter(bound, parameter);
                        condition.set(operator, java.util.Collections.unmodifiableList(bound));
                    } else {
                        // Leave scalar markers for the native resolver's single lookup.
                        queryScalar(parameter);
                    }
                }
            }
        }
        if (filter.get$and() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$and())
            normalizeQueryFilterParameters(child, values, params, references, depth + 1, remaining, normalized);
        if (filter.get$or() != null) for (cn.ibizlab.util.filter.QueryFilter child : filter.get$or())
            normalizeQueryFilterParameters(child, values, params, references, depth + 1, remaining, normalized);
    }

    private static Object queryParameterValue(String marker, java.util.Map values, java.util.Map params) {
        String key = queryId(marker.substring(2));
        // Jackson can stringify non-finite numbers; preserve the input numeric bound before using its value view.
        Object raw = params == null ? null : params.get(key);
        if (raw instanceof Number && !Double.isFinite(((Number) raw).doubleValue())) throw queryDenied();
        if (raw instanceof java.util.Collection) for (Object item : (java.util.Collection<?>) raw)
            if (item instanceof Number && !Double.isFinite(((Number) item).doubleValue())) throw queryDenied();
        Object value = values.get(key);
        if (value == null) throw queryDenied();
        return value;
    }

    private static void appendQueryParameter(java.util.List<Object> output, Object value) {
        if (value instanceof java.util.Collection) {
            if (((java.util.Collection<?>) value).isEmpty() || ((java.util.Collection<?>) value).size() > 64)
                throw queryDenied();
            for (Object item : (java.util.Collection<?>) value) appendQueryScalar(output, item);
        } else if (value instanceof String) {
            queryScalar(value);
            for (String item : ((String) value).split(";|,|；|，", -1)) appendQueryScalar(output, item);
        } else appendQueryScalar(output, value);
    }

    private static void appendQueryScalar(java.util.List<Object> output, Object value) {
        if (output.size() >= 64) throw queryDenied();
        output.add(queryScalar(value));
    }

    private static Object queryScalar(Object value) {
        if (value instanceof String && ((String) value).length() <= 32768
            && ((String) value).indexOf(0) < 0) return value;
        if (value instanceof Boolean || value instanceof Number && Double.isFinite(((Number) value).doubleValue()))
            return value;
        throw queryDenied();
    }

    private static void validateQueryOperator(String operator) {
        if (!java.util.Arrays.asList("$eq", "$ne", "$gt", "$gte", "$lt", "$lte", "$null", "$notNull",
            "$in", "$notIn", "$like", "$startsWith", "$endsWith").contains(operator)) throw queryDenied();
    }

    private boolean currentQueryBinding(AuthenticationUser user, String action) {
        SysRoleMemberSearchContext context = new SysRoleMemberSearchContext();
        context.getDatacontext().put("member_uid", user.getUserid());
        return sysRoleMemberService.listRoleByPersonId(context).stream().anyMatch(binding -> {
            if (!"inetOrgPerson".equals(binding.getMemberType()) || !user.getUserid().equals(binding.getMemberUid())
                || !ROLE_AUTHORITY.equals(binding.getRoleAuthority()) || !sameOptional(user.getDc(), binding.getDc())
                || !user.getOrganizationId().equals(binding.getOrganizationId())
                || !Integer.valueOf(1).equals(binding.getEnabled()) || ObjectUtils.isEmpty(binding.getRoleId())) return false;
            SysRole role = sysRoleService.getById(binding.getRoleId());
            return role != null && ROLE_AUTHORITY.equals(role.getAuthority())
                && Integer.valueOf(1).equals(role.getEnabled()) && sameOptional(user.getDc(), role.getDc())
                && sysGrantedAuthorityService.findByRoleId(role.getId()).stream().anyMatch(grant ->
                    ("uaa-" + action + "-orgadmin").equals(grant.getAuthority())
                        && "API".equals(grant.getPermissionType()));
        });
    }

    private static boolean authority(Authentication authentication, String expected) {
        return authentication.getAuthorities() != null && authentication.getAuthorities().stream()
            .anyMatch(value -> expected.equals(value.getAuthority()));
    }

    private static Object queryValue(java.util.Map data, java.util.Map params, String key) {
        Object left = data.get(key), right = params == null ? null : params.get(key);
        if (left != null && right != null && !java.util.Objects.equals(left, right)) throw queryDenied();
        return left == null ? right : left;
    }

    private static String queryId(Object value) {
        if (value == null) return null;
        if (!(value instanceof String) || ((String) value).isEmpty()
            || ((String) value).length() > 512 || ((String) value).indexOf(0) >= 0) throw queryDenied();
        return (String) value;
    }

    private static boolean inQueryScope(QueryScope scope, String organization, String dc) {
        boolean ownOrganization = scope.getOrganizationId() == null
            ? scope.getPersonId() == null || ObjectUtils.isEmpty(organization)
            : scope.getOrganizationId().equals(organization);
        return scope.isGlobal() || ownOrganization
            && sameOptional(scope.getDc(), dc);
    }

    private void queryPerson(String id, QueryScope scope) {
        if (queryId(id) == null) throw queryDenied();
        SysPerson person = sysPersonService.getById(id);
        if (person == null || !inQueryScope(scope, person.getOrganizationId(), person.getDc())
            || scope.getPersonId() != null && !scope.getPersonId().equals(id)) throw queryDenied();
    }

    private void queryGroup(String id, QueryScope scope) {
        if (queryId(id) == null) throw queryDenied();
        SysOrganizationalRole group = sysOrganizationalRoleService.getById(id);
        if (group == null) throw queryDenied();
        if (scope.getPersonId() != null) {
            if (!sameOptional(scope.getDc(), group.getDc()) || scope.getOrganizationId() != null
                && !scope.getOrganizationId().equals(group.getOrganizationId())) throw queryDenied();
            boolean member = sysMemberService.findByPersonId(scope.getPersonId()).stream().anyMatch(row ->
                scope.getPersonId().equals(row.getPersonId()) && id.equals(row.getOrganizationalRoleId()));
            if (!member) throw queryDenied();
        } else if (!inQueryScope(scope, group.getOrganizationId(), group.getDc())) throw queryDenied();
    }

    private void queryMember(String id, String type, QueryScope scope) {
        if (queryId(id) == null) throw queryDenied();
        if ("organizationalRole".equals(type)) queryGroup(id, scope);
        else if ("inetOrgPerson".equals(type) || sysPersonService.getById(id) != null) queryPerson(id, scope);
        else queryGroup(id, scope);
    }

    private static org.springframework.security.access.AccessDeniedException queryDenied() {
        return new org.springframework.security.access.AccessDeniedException(
            org.springframework.security.core.SpringSecurityMessageSource.getAccessor().getMessage(
                "AbstractAccessDecisionManager.accessDenied", "Access is denied",
                org.springframework.context.i18n.LocaleContextHolder.getLocale()));
    }

    private boolean denied(String reason) {
        LOG.debug("Scoped administration refused: {}", reason);
        return false;
    }

    private boolean hasGrant(Authentication authentication, String action) {
        String expected = "uaa-" + action + "-orgadmin";
        return authentication.getAuthorities().stream()
            .anyMatch(authority -> expected.equals(authority.getAuthority()));
    }

    private boolean isForbiddenRoleMutation(String action, Object target) {
        if (!action.startsWith("SysRoleMember-") || !(target instanceof IEntity)) {
            return false;
        }
        Object roleId = ((IEntity) target).get("role_id");
        if (roleId == null) {
            roleId = ((IEntity) target).get("roleId");
        }
        if (roleId == null) {
            return false;
        }
        SysRole role = sysRoleService.getById(String.valueOf(roleId));
        return role != null && ("ROLE_SUPERADMIN".equals(role.getAuthority())
            || "ROLE_APIUSERS".equals(role.getAuthority()));
    }

    private Object resolveTarget(Object target) {
        if (!(target instanceof IEntity)) {
            return null;
        }
        IEntity entity = (IEntity) target;
        Object id = entity.get("id");
        if (id == null) {
            return null;
        }
        if (target instanceof SysOrganization) return sysOrganizationService.getById(String.valueOf(id));
        if (target instanceof SysMember) return sysMemberService.getById(String.valueOf(id));
        if (target instanceof SysOrganizationalRole) return sysOrganizationalRoleService.getById(String.valueOf(id));
        if (target instanceof SysPerson) return sysPersonService.getById(String.valueOf(id));
        if (target instanceof SysRoleMember) return sysRoleMemberService.getById(String.valueOf(id));
        return null;
    }

    private boolean samePersistedAssociation(Object target, Object persisted, AuthenticationUser user) {
        if (!(target instanceof IEntity)) return false;
        IEntity input = (IEntity) target;
        IEntity stored = persisted instanceof IEntity ? (IEntity) persisted : null;
        Object organization = fieldValue(input, "organization_id");
        if (organization != null && !user.getOrganizationId().equals(String.valueOf(organization))) return false;
        Object dc = input.get("dc");
        if (dc != null && !sameOptional(user.getDc(), String.valueOf(dc))) return false;
        if (target instanceof SysOrganizationalRole) {
            String departmentId = ((SysOrganizationalRole) target).getDepartmentId();
            if (!ObjectUtils.isEmpty(departmentId)) {
                SysDepartment department = sysDepartmentService.getById(departmentId);
                if (department == null || !user.getOrganizationId().equals(department.getOrganizationId())
                    || !sameOptional(user.getDc(), department.getDc())) return false;
            }
        }
        if (target instanceof SysPerson && ((SysPerson) target).getMemberOf() != null) {
            for (SysMember member : ((SysPerson) target).getMemberOf()) {
                if (!ObjectUtils.isEmpty(member.getPersonId())
                    && !((SysPerson) target).getId().equals(member.getPersonId())) return false;
                SysOrganizationalRole group = sysOrganizationalRoleService.getById(member.getOrganizationalRoleId());
                if (group == null || !user.getOrganizationId().equals(group.getOrganizationId())
                    || !sameOptional(user.getDc(), group.getDc())) return false;
                if (!ObjectUtils.isEmpty(member.getId())) {
                    SysMember actualMember = sysMemberService.getById(member.getId());
                    if (actualMember == null || !((SysPerson) target).getId().equals(actualMember.getPersonId())
                        || !group.getId().equals(actualMember.getOrganizationalRoleId())) return false;
                }
            }
        }
        if (stored == null) {
            if (target instanceof SysRoleMember) {
                SysRoleMember binding = (SysRoleMember) target;
                if (!"inetOrgPerson".equals(binding.getMemberType())) return false;
                SysPerson member = sysPersonService.getById(binding.getMemberUid());
                return member != null && user.getOrganizationId().equals(member.getOrganizationId())
                    && sameOptional(user.getDc(), member.getDc());
            }
            if (target instanceof SysMember) {
                SysMember member = (SysMember) target;
                SysPerson person = sysPersonService.getById(member.getPersonId());
                SysOrganizationalRole group = sysOrganizationalRoleService.getById(member.getOrganizationalRoleId());
                return person != null && group != null
                    && user.getOrganizationId().equals(person.getOrganizationId())
                    && user.getOrganizationId().equals(group.getOrganizationId())
                    && sameOptional(user.getDc(), person.getDc()) && sameOptional(user.getDc(), group.getDc());
            }
            return true;
        }
        for (String field : new String[] {"person_id", "member_uid", "member_type", "role_id",
            "organization_id", "dc", "organizational_role_id", "department_id", "mdepartment_id"}) {
            Object requested = fieldValue(input, field);
            Object actual = fieldValue(stored, field);
            if (requested != null && !String.valueOf(requested).equals(String.valueOf(actual))) {
                return false;
            }
        }
        return true;
    }

    private static Object fieldValue(IEntity entity, String field) {
        Object value = entity.get(field);
        if (value != null) return value;
        if ("person_id".equals(field)) return entity.get("personId");
        if ("member_uid".equals(field)) return entity.get("memberUid");
        if ("member_type".equals(field)) return entity.get("memberType");
        if ("role_id".equals(field)) return entity.get("roleId");
        if ("organization_id".equals(field)) return entity.get("organizationId");
        if ("organizational_role_id".equals(field)) return entity.get("organizationalRoleId");
        if ("department_id".equals(field)) return entity.get("departmentId");
        if ("mdepartment_id".equals(field)) return entity.get("mdepartmentId");
        return null;
    }

    private static boolean hasMalformedIdentity(AuthenticationUser user) {
        return ObjectUtils.isEmpty(user.getUserid()) || ObjectUtils.isEmpty(user.getOrganizationId());
    }

    private static boolean sameOptional(String left, String right) {
        return ObjectUtils.isEmpty(left) ? ObjectUtils.isEmpty(right) : left.equals(right);
    }

    private static String normalize(String permission) {
        if (ObjectUtils.isEmpty(permission)) return "";
        String value = permission.replace(':', '-');
        if (value.startsWith("uaa-")) value = value.substring(4);
        if (value.endsWith("-all")) value = value.substring(0, value.length() - 4);
        if (value.endsWith("-orgadmin")) value = value.substring(0, value.length() - 9);
        return value;
    }

    private static String targetOrganization(Object target) {
        if (target instanceof IEntity) {
            Object value = ((IEntity) target).get("organization_id");
            if (value == null) value = ((IEntity) target).get("organizationId");
            if (value == null && target instanceof SysOrganization) {
                value = ((IEntity) target).get("id");
            }
            return value == null ? null : String.valueOf(value);
        }
        return null;
    }

    private static String targetDc(Object target) {
        if (target instanceof IEntity) {
            Object value = ((IEntity) target).get("dc");
            return value == null ? null : String.valueOf(value);
        }
        return null;
    }
}
`.replace('${roleAuthority}', roleAuthority);

function baselineManifest(root = workspace) {
  const provenance = JSON.parse(fs.readFileSync(resolve(root, 'standalone-uaa/provenance.json')));
  assert.equal(provenance.contract, 'standalone-uaa-maintained-source-origin-v1');
  assert.equal(provenance.sourceAuthenticityVerified, false);
  assert.equal(provenance.nativeAcceptance, false);
  const hashes = Object.fromEntries(Object.entries(paths)
    .filter(([key]) => key !== 'policy')
    .map(([key, path]) => [key, {
      path,
      sha256: sha256(read(path)),
    }]));
  const model = JSON.parse(fs.readFileSync(resolve(root, schemaModelPath)));
  const roleMemberModel = model.getAllPSSysDBTables.find(table => table.name === 'SYS_ROLE_MEMBER');
  const modelColumns = roleMemberModel?.getAllPSSysDBColumns?.map(column => column.name) ?? [];
  const retainedSchemaFile = resolve(root, retainedSchemaPath);
  const retainedSchema = fs.existsSync(retainedSchemaFile)
    ? fs.readFileSync(retainedSchemaFile, 'utf8')
    : '';
  const retainedMatch = retainedSchema.match(/CREATE TABLE[^;]*?SYS_ROLE_MEMBER[^;]*?\(([^;]+)\)\s*ENGINE/is);
  const physicalColumns = retainedMatch ? [...retainedMatch[1].matchAll(/[`"]([A-Z0-9_]+)[`"]\s+/gi)]
    .map(match => match[1].toUpperCase()) : [];
  const schemaEvidence = {
    modelPath: schemaModelPath,
    modelSha256: sha256(fs.readFileSync(resolve(root, schemaModelPath))),
    modelHasEnabled: modelColumns.includes('ENABLED'),
    retainedSchemaPath,
    retainedSchemaSha256: fs.existsSync(retainedSchemaFile) ? sha256(Buffer.from(retainedSchema)) : null,
    retainedPhysicalSchemaObserved: Boolean(retainedMatch),
    physicalColumns,
    physicalHasEnabled: physicalColumns.includes('ENABLED'),
    migrationRequired: modelColumns.includes('ENABLED') && !physicalColumns.includes('ENABLED'),
  };
  return {
    provenance: {
      path: 'standalone-uaa/provenance.json',
      sha256: sha256(fs.readFileSync(resolve(root, 'standalone-uaa/provenance.json'))),
      classification: provenance.classification,
      selectedBuild: provenance.selectedBuild,
      selectedStarterBuild: provenance.selectedStarterBuild,
    },
    sourceHashes: hashes,
    schemaEvidence,
  };
}

function assertAnchors(root = workspace) {
  for (const [key, anchors] of Object.entries(requiredAnchors)) {
    const text = read(paths[key]);
    for (const anchor of anchors) {
      assert.equal(text.split(anchor).length - 1, 1,
        `Expected exactly one source anchor for ${key}: ${anchor}`);
    }
  }
}

function replaceOnce(text, anchor, replacement) {
  const count = text.split(anchor).length - 1;
  assert.equal(count, 1, `Candidate patch anchor count is ${count}: ${anchor}`);
  return text.replace(anchor, replacement);
}

function candidatePatches() {
  const patches = [
    {
      path: paths.evaluator,
      operations: [
        {
          anchor: 'import cn.ibizlab.util.service.AbstractPermissionEvaluator;\n',
          replacement: 'import cn.ibizlab.util.service.AbstractPermissionEvaluator;\n'
            + 'import cn.ibizlab.util.security.ScopedOrganizationAdminPolicy;\n'
            + 'import org.springframework.beans.factory.annotation.Autowired;\n',
        },
        {
          anchor: '    private final Set<String> allowEntityCodeNames = new HashSet<>(Arrays.asList(Entities.SYS_ORGANIZATION.codeName, Entities.SYS_DEPARTMENT.codeName, Entities.SYS_PERSON.codeName, Entities.SYS_MEMBER.codeName, Entities.SYS_ROLE.codeName, Entities.SYS_ROLE_MEMBER.codeName));\n',
          replacement: '    private final Set<String> allowEntityCodeNames = new HashSet<>(Arrays.asList(Entities.SYS_ORGANIZATION.codeName, Entities.SYS_DEPARTMENT.codeName, Entities.SYS_PERSON.codeName, Entities.SYS_MEMBER.codeName, Entities.SYS_ROLE.codeName, Entities.SYS_ROLE_MEMBER.codeName));\n\n'
            + '    @Autowired\n'
            + '    private ScopedOrganizationAdminPolicy scopedOrganizationAdminPolicy;\n',
        },
        {
          anchor: '        try {\n            if (!this.isEnablePermissionValid()) {\n',
          replacement: '        try {\n            if (scopedOrganizationAdminPolicy != null\n                && scopedOrganizationAdminPolicy.applies(authentication, String.valueOf(permission))) {\n                return scopedOrganizationAdminPolicy.allows(authentication, targetDomainObject, String.valueOf(permission));\n            }\n            if (!this.isEnablePermissionValid()) {\n',
        },
      ],
    },
    {
      path: paths.authUser,
      operations: [
        {
          anchor: '        Set<String> roleIds = this.sysRoleMemberService.listRolesByUserId(sysRoleMemberSearchContext).stream().map(e -> e.getRoleId()).distinct().collect(Collectors.toSet());\n',
          replacement: '        Set<String> roleIds = this.sysRoleMemberService.listRolesByUserId(sysRoleMemberSearchContext).stream()\n'
            + '            .filter(e -> ObjectUtils.isEmpty(e.getOrganizationId()) || person.getOrganizationId().equals(e.getOrganizationId()))\n'
            + '            .map(e -> e.getRoleId()).distinct().collect(Collectors.toSet());\n',
        },
        {
          anchor: '            List<SysRole> sysRoles = this.sysRoleService.all(new SysRole().setDc(person.getDc())).stream().filter(e -> roleIds.contains(e.getId())).collect(Collectors.toList());\n',
          replacement: '            SysRoleMemberSearchContext directContext = new SysRoleMemberSearchContext();\n'
            + '            directContext.getDatacontext().put("member_uid", person.getId());\n'
            + '            List<SysRoleMember> directBindings = this.sysRoleMemberService.listRoleByPersonId(directContext);\n'
            + '            List<SysRole> sysRoles = this.sysRoleService.all(new SysRole().setDc(person.getDc())).stream()\n'
            + '                .filter(e -> roleIds.contains(e.getId()))\n'
            + '                .filter(role -> !"ROLE_UAA_ORGADMIN".equals(role.getAuthority()) || directBindings.stream().anyMatch(binding ->\n'
            + '                    "inetOrgPerson".equals(binding.getMemberType()) && person.getId().equals(binding.getMemberUid())\n'
            + '                    && role.getId().equals(binding.getRoleId()) && person.getOrganizationId().equals(binding.getOrganizationId())\n'
            + '                    && java.util.Objects.equals(person.getDc(), binding.getDc()) && Integer.valueOf(1).equals(binding.getEnabled())))\n'
            + '                .collect(Collectors.toList());\n',
        },
      ],
    },
    {
      path: paths.organizationResource,
      operations: [
        {
          anchor: 'import org.springframework.security.access.prepost.PreAuthorize;\n',
          replacement: 'import org.springframework.security.access.prepost.PostAuthorize;\n'
            + 'import org.springframework.security.access.prepost.PreAuthorize;\n',
        },
        {
          anchor: '   @GetMapping({"sys_organizations/{id}"})\n',
          replacement: `   @PostAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysOrganizationDtoMapping.toDomain(returnObject.body),'uaa-SysOrganization-Get')")\n`
            + '   @GetMapping({"sys_organizations/{id}"})\n',
        },
        {
          anchor: '   @PostMapping({"sys_organizations/all"})\n',
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysOrganizationDtoMapping.toDomain(#dto),'uaa-SysOrganization-All')")\n`
            + '   @PostMapping({"sys_organizations/all"})\n',
        },
        {
          anchor: '      List<SysOrganization> rt = this.sysOrganizationService.all(domain);\n',
          replacement: '      List<SysOrganization> rt = this.sysOrganizationService.all(domain);\n'
            + '      cn.ibizlab.util.security.AuthenticationUser user = cn.ibizlab.util.security.AuthenticationUser.getAuthenticationUser();\n'
            + '      if (user.getAuthorities().stream().anyMatch(a -> "ROLE_UAA_ORGADMIN".equals(a.getAuthority()))) {\n'
            + '         rt = rt.stream().filter(org -> user.getOrganizationId().equals(org.getId()))\n'
            + '            .collect(java.util.stream.Collectors.toList());\n'
            + '      }\n',
        },
      ],
    },
    {
      path: paths.roleMemberResource,
      operations: [
        {
          anchor: 'import org.springframework.security.access.prepost.PreAuthorize;\n',
          replacement: 'import org.springframework.security.access.prepost.PostAuthorize;\n'
            + 'import org.springframework.security.access.prepost.PreAuthorize;\n',
        },
        {
          anchor: '   @GetMapping({"sys_role_members/{id}"})\n',
          replacement: `   @PostAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysRoleMemberService.get(#id),'uaa-SysRoleMember-Get')")\n`
            + '   @GetMapping({"sys_role_members/{id}"})\n',
        },
        {
          anchor: '   @PostMapping({"sys_role_members/{id}/member"})\n',
          replacement: '   @PreAuthorize("isAuthenticated()")\n'
            + '   @PostMapping({"sys_role_members/{id}/member"})\n',
        },
        {
          anchor: '   @PostMapping({"sys_role_members/listbyroleids"})\n',
          replacement: '   @PreAuthorize("isAuthenticated()")\n'
            + '   @PostMapping({"sys_role_members/listbyroleids"})\n',
        },
      ],
    },
    {
      path: paths.organizationalRoleResource,
      operations: [
        {
          anchor: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysOrganizationalRole-RoleAuth-all') or hasPermission(this.sysOrganizationalRoleDtoMapping.toDomain(#dto),'uaa-SysOrganizationalRole-RoleAuth')")\n`,
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysOrganizationalRoleDtoMapping.toDomain(#dto),'uaa-SysOrganizationalRole-RoleAuth')")\n`,
        },
      ],
    },
    {
      path: paths.personResource,
      operations: [
        {
          anchor: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysPerson-RoleAuth-all') or hasPermission(this.sysPersonDtoMapping.toDomain(#dto),'uaa-SysPerson-RoleAuth')")\n`,
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysPersonDtoMapping.toDomain(#dto),'uaa-SysPerson-RoleAuth')")\n`,
        },
      ],
    },
    {
      path: paths.roleMemberDomain,
      operations: [
        {
          anchor: '   private String organizationId;\n',
          replacement: '   private String organizationId;\n'
            + '   @TableField("enabled")\n'
            + '   private Integer enabled;\n',
        },
        {
          anchor: '   public SysRoleMember setOrganizationId(String organizationId) {\n',
          replacement: '   public SysRoleMember setEnabled(Integer enabled) { this.enabled = enabled; this.modify("enabled", enabled); return this; }\n\n'
            + '   public Integer getEnabled() { return this.enabled; }\n\n'
            + '   public SysRoleMember setOrganizationId(String organizationId) {\n',
        },
      ],
    },
    {
      path: paths.roleMemberDto,
      operations: [
        {
          anchor: '   private String organizationId;\n',
          replacement: '   private String organizationId;\n'
            + '   @JsonProperty("enabled")\n'
            + '   private Integer enabled;\n',
        },
        {
          anchor: '   public SysRoleMemberDTO setOrganizationId(String organizationId) {\n',
          replacement: '   public SysRoleMemberDTO setEnabled(Integer enabled) { this.enabled = enabled; this.modify("enabled", enabled); return this; }\n\n'
            + '   public Integer getEnabled() { return this.enabled; }\n\n'
            + '   public SysRoleMemberDTO setOrganizationId(String organizationId) {\n',
        },
      ],
    },
    {
      path: paths.roleMemberMapping,
      operations: [
        {
          anchor: '         return sysRoleMember;\n',
          replacement: '         if (arg0.getEnabled() != null) sysRoleMember.setEnabled(arg0.getEnabled());\n'
            + '         return sysRoleMember;\n',
        },
        {
          anchor: '         return sysRoleMemberDTO;\n',
          replacement: '         if (arg0.getEnabled() != null) sysRoleMemberDTO.setEnabled(arg0.getEnabled());\n'
            + '         return sysRoleMemberDTO;\n',
        },
      ],
    },
    {
      path: paths.personMapper,
      operations: [
        {
          anchor: '    <select id="findByMdepartmentId" resultMap="SysPersonResultMap">\n'
            + '        select t1.* from (\n            <include refid="default"/>\n',
          replacement: '    <select id="findByMdepartmentId" resultMap="SysPersonResultMap">\n'
            + '        select t1.* from (\n            <include refid="view"/>\n',
        },
        {
          anchor: '    <select id="findByOrganizationId" resultMap="SysPersonResultMap">\n'
            + '        select t1.* from (\n            <include refid="default"/>\n',
          replacement: '    <select id="findByOrganizationId" resultMap="SysPersonResultMap">\n'
            + '        select t1.* from (\n            <include refid="view"/>\n',
        },
      ],
    },
    {
      path: paths.roleMemberMapper,
      operations: [
        {
          anchor: '<result property="organizationId" column="organization_id" />',
          replacement: '<result property="organizationId" column="organization_id" />\n\t\t<result property="enabled" column="enabled" />',
        },
        {
          anchor: 't1.`ORGANIZATION_ID`, t11.`AUTHORITY`',
          replacement: 't1.`ORGANIZATION_ID`, t1.`ENABLED`, t11.`AUTHORITY`',
          all: true,
        },
      ],
    },
  ];
  for (const [resource, mapping, service, entity] of [
    [paths.organizationResource, 'sysOrganizationDtoMapping', 'sysOrganizationService', 'SysOrganization'],
    [paths.personResource, 'sysPersonDtoMapping', 'sysPersonService', 'SysPerson'],
    [paths.roleMemberResource, 'sysRoleMemberDtoMapping', 'sysRoleMemberService', 'SysRoleMember'],
    [paths.organizationalRoleResource, 'sysOrganizationalRoleDtoMapping', 'sysOrganizationalRoleService', 'SysOrganizationalRole'],
    [paths.memberResource, 'sysMemberDtoMapping', 'sysMemberService', 'SysMember'],
  ]) {
    const operation = {
      anchor: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN','uaa-${entity}-Update-all') or hasPermission(this.${service}.get(#id),'uaa-${entity}-Update')")\n`,
      replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.${mapping}.toDomain(#dto).setId(#id),'uaa-${entity}-Update')")\n`,
    };
    const patch = patches.find(item => item.path === resource);
    if (patch) patch.operations.push(operation);
    else patches.push({ path: resource, operations: [operation] });
  }
  const roleQueries = patches.find(item => item.path === paths.roleMemberResource);
  roleQueries.operations.push({
    anchor: 'public abstract class AbstractSysRoleMemberResource {\n',
    replacement: 'public abstract class AbstractSysRoleMemberResource {\n'
      + '   @Autowired\n'
      + '   private cn.ibizlab.util.security.ScopedOrganizationAdminPolicy scopedOrganizationAdminPolicy;\n',
  });
  for (const [route, operation, method] of roleMemberQueries) {
    const mapping = `   @PostMapping({"sys_role_members/${route}"})\n`;
    const guarded = ['FetchDefault', 'FetchRoleByGroupId', 'FetchRoleByPersonId'].includes(operation);
    const prior = `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysRoleMember-${operation}-all') or hasPermission(#dto,'uaa-SysRoleMember-${operation}')")\n`;
    roleQueries.operations.push({
      anchor: guarded ? prior : mapping,
      replacement: '   @PreAuthorize("isAuthenticated()")\n' + (guarded ? '' : mapping),
    });
    const call = `      Page<SysRoleMember> domains = this.sysRoleMemberService.search${method}(context);\n`;
    roleQueries.operations.push({
      anchor: call,
      replacement: `      context = this.scopedOrganizationAdminPolicy.prepareQuery(context, "SysRoleMember-${operation}");\n` + call,
    });
  }
  for (const [method, action] of [['member', 'Member'], ['listByRoleIds', 'ListByRoleIds']]) {
    roleQueries.operations.push({
      anchor: `      List<SysRoleMember> rt = this.sysRoleMemberService.${method}(domain);\n`,
      replacement: `      SysRoleMemberSearchContext context = this.scopedOrganizationAdminPolicy.prepareMemberQuery(domain, "SysRoleMember-${action}");\n`
        + '      List<SysRoleMember> rt = this.sysRoleMemberService.listUsersByRoleId(context);\n',
    });
  }
  patches.find(item => item.path === paths.roleMemberMapper).operations.push(...queryMapperPatches());
  return patches;
}

function queryMapperPatches() {
  const source = read(paths.roleMemberMapper);
  const predicate = `
    <sql id="scopedAdminQueryScope">
        <where>
            <if test="ctx.datacontext._scopedAdminQuery.administrative">
                AND EXISTS (
                    SELECT 1 FROM SYS_ROLE_MEMBER scoped_binding
                    INNER JOIN SYS_ROLE scoped_admin_role ON scoped_admin_role.ID = scoped_binding.ROLE_ID
                    INNER JOIN SYS_PERSON scoped_actor ON scoped_actor.ID = scoped_binding.MEMBER_UID
                    INNER JOIN SYS_GRANTED_AUTHORITY scoped_grant ON scoped_grant.ROLE_ID = scoped_admin_role.ID
                    WHERE scoped_binding.MEMBER_TYPE = 'inetOrgPerson'
                        AND scoped_binding.MEMBER_UID = #{ctx.datacontext._scopedAdminQuery.actorId}
                        AND scoped_binding.ORGANIZATION_ID = #{ctx.datacontext._scopedAdminQuery.organizationId}
                        AND scoped_actor.ORGANIZATION_ID = #{ctx.datacontext._scopedAdminQuery.organizationId}
                        AND scoped_binding.ENABLED = 1 AND scoped_admin_role.ENABLED = 1
                        AND scoped_actor.ENABLED = 1 AND (scoped_actor.STATUS IS NULL OR scoped_actor.STATUS != '0')
                        AND scoped_admin_role.AUTHORITY = 'ROLE_UAA_ORGADMIN'
                        AND scoped_grant.AUTHORITY = #{ctx.datacontext._scopedAdminQuery.grant}
                        AND scoped_grant.PERMISSION_TYPE = 'API'
                    <choose>
                        <when test="ctx.datacontext._scopedAdminQuery.dc != null and ctx.datacontext._scopedAdminQuery.dc != ''">
                            AND scoped_binding.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                            AND scoped_admin_role.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                            AND scoped_actor.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                        </when>
                        <otherwise>
                            AND (scoped_binding.DC IS NULL OR scoped_binding.DC = '')
                            AND (scoped_admin_role.DC IS NULL OR scoped_admin_role.DC = '')
                            AND (scoped_actor.DC IS NULL OR scoped_actor.DC = '')
                        </otherwise>
                    </choose>
                )
            </if>
            <if test="!ctx.datacontext._scopedAdminQuery.global">
                <if test="ctx.datacontext._scopedAdminQuery.organizationId != null">
                    AND scoped.ORGANIZATION_ID = #{ctx.datacontext._scopedAdminQuery.organizationId}
                </if>
                <choose>
                    <when test="ctx.datacontext._scopedAdminQuery.dc != null and ctx.datacontext._scopedAdminQuery.dc != ''">
                        AND scoped.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                    </when>
                    <otherwise>AND (scoped.DC IS NULL OR scoped.DC = '')</otherwise>
                </choose>
                AND EXISTS (
                    SELECT 1 FROM SYS_ROLE scoped_role WHERE scoped_role.ID = scoped.ROLE_ID
                    <choose>
                        <when test="ctx.datacontext._scopedAdminQuery.dc != null and ctx.datacontext._scopedAdminQuery.dc != ''">
                            AND scoped_role.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                        </when>
                        <otherwise>AND (scoped_role.DC IS NULL OR scoped_role.DC = '')</otherwise>
                    </choose>
                )
                <if test="ctx.datacontext._scopedAdminQuery.organizationId != null">
                AND (
                    (scoped.MEMBER_TYPE = 'inetOrgPerson' AND EXISTS (
                        SELECT 1 FROM SYS_PERSON scoped_person WHERE scoped_person.ID = scoped.MEMBER_UID
                        <if test="ctx.datacontext._scopedAdminQuery.organizationId != null">
                            AND scoped_person.ORGANIZATION_ID = #{ctx.datacontext._scopedAdminQuery.organizationId}
                        </if>
                        <choose>
                            <when test="ctx.datacontext._scopedAdminQuery.dc != null and ctx.datacontext._scopedAdminQuery.dc != ''">
                                AND scoped_person.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                            </when>
                            <otherwise>AND (scoped_person.DC IS NULL OR scoped_person.DC = '')</otherwise>
                        </choose>
                    ))
                    OR (scoped.MEMBER_TYPE = 'organizationalRole' AND EXISTS (
                        SELECT 1 FROM SYS_ORGANIZATIONAL_ROLE scoped_group WHERE scoped_group.ID = scoped.MEMBER_UID
                        <if test="ctx.datacontext._scopedAdminQuery.organizationId != null">
                            AND scoped_group.ORGANIZATION_ID = #{ctx.datacontext._scopedAdminQuery.organizationId}
                        </if>
                        <choose>
                            <when test="ctx.datacontext._scopedAdminQuery.dc != null and ctx.datacontext._scopedAdminQuery.dc != ''">
                                AND scoped_group.DC = #{ctx.datacontext._scopedAdminQuery.dc}
                            </when>
                            <otherwise>AND (scoped_group.DC IS NULL OR scoped_group.DC = '')</otherwise>
                        </choose>
                    ))
                )
                </if>
            </if>
            <if test="ctx.datacontext._scopedAdminQuery.personId != null">
                AND scoped.MEMBER_TYPE = 'inetOrgPerson'
                AND scoped.MEMBER_UID = #{ctx.datacontext._scopedAdminQuery.personId}
            </if>
            <if test="ctx.datacontext._scopedAdminQuery.roleIds != null and ctx.datacontext._scopedAdminQuery.roleIds.size > 0">
                AND scoped.ROLE_ID IN
                <foreach collection="ctx.datacontext._scopedAdminQuery.roleIds" item="scopedRoleId" open="(" separator="," close=")">#{scopedRoleId}</foreach>
            </if>
        </where>
    </sql>
`;
  const operations = [{ anchor: '\n</mapper>', replacement: predicate + '\n</mapper>' }];
  for (const [, , method, fragment] of roleMemberQueries) {
    for (const prefix of ['search', 'list']) {
      const id = prefix + method;
      const start = source.indexOf(`<select id="${id}"`);
      assert.ok(start >= 0 && source.indexOf(`<select id="${id}"`, start + 1) < 0, id);
      const end = source.indexOf('</select>', start) + '</select>'.length;
      const block = source.slice(start, end);
      const legacy = method === 'Nav' ? 'nav' : fragment;
      const include = `<include refid="${legacy}"/>`;
      assert.equal(block.split(include).length, 2);
      const scopedFragment = method === 'Nav'
        ? '<choose><when test="ctx.datacontext._scopedAdminQuery.organizationId == null"><include refid="nav"/></when>'
          + '<otherwise><include refid="view"/></otherwise></choose>'
        : `<include refid="${fragment}"/>`;
      const replacement = `<choose><when test="ctx.datacontext._scopedAdminQuery != null">
                SELECT scoped.* FROM (
                    ${scopedFragment}
                ) scoped
                <include refid="scopedAdminQueryScope"/>
            </when><otherwise>${include}</otherwise></choose>`;
      operations.push({ anchor: block, replacement: block.replace(include, replacement) });
    }
  }
  const rawRoles = "<when test='ctx.datacontext.role_ids !=null and ctx.datacontext.role_ids != &quot;&quot; '>";
  operations.push({
    anchor: rawRoles,
    replacement: "<when test='ctx.datacontext._scopedAdminRoleIds !=null and ctx.datacontext._scopedAdminRoleIds.size > 0'>"
      + ' T1.ROLE_ID IN <foreach collection="ctx.datacontext._scopedAdminRoleIds" item="scopedRoleId" open="(" separator="," close=")">#{scopedRoleId}</foreach> </when>'
      + rawRoles,
    all: true,
  });
  return operations;
}

function applyTextPatches(sourceText, patchList) {
  return patchList.reduce((text, operation) => {
    if (!operation.all) {
      return replaceOnce(text, operation.anchor, operation.replacement);
    }
    const count = text.split(operation.anchor).length - 1;
    assert.ok(count > 0, `Candidate patch anchor is missing: ${operation.anchor}`);
    return text.split(operation.anchor).join(operation.replacement);
  }, sourceText);
}

function prepareCandidate({ root = workspace, output, onOutputCreated }) {
  assert.ok(onOutputCreated === undefined || typeof onOutputCreated === 'function',
    'onOutputCreated must be a synchronous function');
  assert.ok(output, 'A private output path is required');
  assert.equal(dirname(resolve(output)), join(root, '.artifacts'),
    'Candidate output must be a new private .artifacts child');
  assert.equal(fs.realpathSync(dirname(resolve(output))), dirname(resolve(output)),
    'Candidate parent must be canonical');
  assert.ok(fs.statSync(dirname(resolve(output))).isDirectory(), 'Candidate parent must already exist');
  assert.ok(!fs.existsSync(output), 'Candidate output must not already exist');
  fs.mkdirSync(output, { mode: 0o700 });
  if (onOutputCreated) {
    const value = onOutputCreated(output);
    assert.ok(!value || typeof value.then !== 'function', 'onOutputCreated must complete synchronously');
  }
  assertAnchors(root);
  const manifest = baselineManifest(root);
  const candidateRoot = join(output, 'source');
  const patchResults = [];
  for (const patch of candidatePatches()) {
    const before = read(patch.path);
    const after = applyTextPatches(before, patch.operations);
    write(candidateRoot, patch.path, after);
    patchResults.push({
      path: patch.path,
      beforeSha256: sha256(before),
      afterSha256: sha256(after),
      operations: patch.operations.map(operation => ({
        anchorSha256: sha256(operation.anchor),
        replacementSha256: sha256(operation.replacement),
      })),
    });
  }
  write(candidateRoot, paths.policy, policySource);
  patchResults.push({
    path: paths.policy,
    beforeSha256: null,
    afterSha256: sha256(policySource),
    operations: [{ kind: 'new-source', roleAuthority, allowedActions }],
  });

  const registryBefore = JSON.parse(read(paths.permissionRegistry));
  const registryAfter = structuredClone(registryBefore);
  const registryOperations = [];
  for (const api of registryAfter.apis ?? []) {
    for (const operation of api.operations ?? []) {
      const key = `${api.code_name}-${operation.code_name}`;
      if (allowedActions.includes(key)) {
        const scope = `${api.id}-${operation.code_name}-orgadmin`;
        if (!(operation.scopes ?? []).some(item => item.id === scope)) {
          operation.scopes = operation.scopes ?? [];
          operation.scopes.push({ id: scope, code_name: 'orgadmin',
            display_name: 'Assigned organization' });
          registryOperations.push(scope);
        }
      }
    }
  }
  write(candidateRoot, paths.permissionRegistry, Buffer.from(`${JSON.stringify(registryAfter, null, 4)}\n`));
  patchResults.push({
    path: paths.permissionRegistry,
    beforeSha256: sha256(read(paths.permissionRegistry)),
    afterSha256: sha256(Buffer.from(`${JSON.stringify(registryAfter, null, 4)}\n`)),
    operations: [{ kind: 'add-scope', codeName: 'orgadmin', entries: registryOperations }],
  });

  const receipt = {
    contract: 'native-scoped-admin-source-candidate-v1',
    status: 'candidate-private-not-deployed',
    sourceAuthenticity: manifest.provenance,
    roleAuthority,
    allowedActions,
    forbiddenActions,
    persistence: {
      source: 'SYS_ROLE_MEMBER.ORGANIZATION_ID',
      enabledColumn: 'SYS_ROLE_MEMBER.ENABLED',
      newMigrationRequired: manifest.schemaEvidence.migrationRequired,
      schemaEvidence: manifest.schemaEvidence,
      migrationPlan: manifest.schemaEvidence.migrationRequired
        ? 'On a private cloned schema, add SYS_ROLE_MEMBER.ENABLED using the authoritative model, rebuild domain/DTO/mapper, verify metadata and rollback; no shared DB writes are permitted.'
        : null,
      directBinding: {
        memberType: 'inetOrgPerson',
        memberUid: 'declared native Person ID',
        organizationId: 'declared native organization ID',
        dc: 'declared native tenant/DC',
        roleAuthority,
        enabled: 1,
      },
    },
    patchResults,
    sourceHashes: manifest.sourceHashes,
    writes: {
      productionSource: false,
      runtime: false,
      database: false,
      docker: false,
      sharedConfig: false,
    },
    ownerTransfer: {
      status: 'blocked',
      evidenceGap: 'SYS_ORGANIZATION has no owner field or owner transfer route in current UAA model.',
    },
    runtimeClassExecution: {
      status: 'not-run',
      reason: 'Source-only preparation does not execute Java; a separately reviewed native grant is required.',
    },
  };
  write(output, 'candidate-manifest.json', Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`));
  return receipt;
}

function javaHarnessSource() {
  return String.raw`package cn.ibizlab.core.authentication.service.impl;

import cn.ibizlab.api.rest.AbstractSysOrganizationResource;
import cn.ibizlab.api.rest.AbstractSysRoleMemberResource;
import cn.ibizlab.core.ad.domain.SysMember;
import cn.ibizlab.core.ad.domain.SysOrganization;
import cn.ibizlab.core.ad.domain.SysPerson;
import cn.ibizlab.core.authentication.domain.AuthGrantedRole;
import cn.ibizlab.core.authentication.domain.AuthGrantedSystem;
import cn.ibizlab.core.authentication.mapping.AuthGrantedSystemMappingImpl;
import cn.ibizlab.core.authorization.domain.SysRole;
import cn.ibizlab.core.authorization.domain.SysRoleMember;
import cn.ibizlab.core.authorization.service.SysRoleMemberService;
import cn.ibizlab.core.authorization.service.SysRoleService;
import cn.ibizlab.core.authorization.service.SysGrantedAuthorityService;
import cn.ibizlab.core.ad.service.SysMemberService;
import cn.ibizlab.core.ad.service.SysOrganizationService;
import cn.ibizlab.core.ad.service.SysOrganizationalRoleService;
import cn.ibizlab.core.ad.service.SysPersonService;
import cn.ibizlab.core.system.domain.SysDeploySystem;
import cn.ibizlab.core.system.service.SysDeploySystemService;
import cn.ibizlab.util.security.AuthPermissionEvaluator;
import cn.ibizlab.util.security.AuthenticationUser;
import cn.ibizlab.util.security.ScopedOrganizationAdminPolicy;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import org.springframework.security.access.prepost.PostAuthorize;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

public final class ScopedAdminCandidateHarness {
    private static final String USER = "person-hash";
    private static final String TENANT = "tenant-hash";
    private static final String OWN_ORG = "own-org-hash";
    private static final String FOREIGN_ORG = "foreign-org-hash";
    private static final String ROLE = "scoped-role-hash";
    private static org.apache.ibatis.session.Configuration queryMapper;

    public static void main(String[] args) throws Exception {
        check(args.length == 1, "exact candidate mapper path required; no classpath fallback");
        queryMapper = new org.apache.ibatis.session.Configuration();
        queryMapper.setDatabaseId("mysql");
        try (java.io.InputStream input = new java.io.FileInputStream(args[0])) {
            new org.apache.ibatis.builder.xml.XMLMapperBuilder(input, queryMapper, args[0],
                queryMapper.getSqlFragments()).parse();
        }
        List<SysRoleMember> rows = new ArrayList<>();
        rows.add(binding(OWN_ORG, 1));
        rows.add(binding(FOREIGN_ORG, 1));
        SysRoleMemberService roleMembers = proxy(SysRoleMemberService.class, (proxy, method, values) -> {
            if ("listRoleByPersonId".equals(method.getName()) || "listRolesByUserId".equals(method.getName())) {
                return rows;
            }
            if ("getById".equals(method.getName())) {
                String id = String.valueOf(values[0]);
                return rows.stream().filter(row -> id.equals(row.getId())).findFirst().orElse(null);
            }
            return defaultValue(method.getReturnType());
        });

        User user = new User();
        user.setId(USER);
        user.setUsername(USER);
        user.setDc(TENANT);
        user.setOrganizationId(OWN_ORG);
        user.setAuthorities(Arrays.<GrantedAuthority>asList(
            new SimpleGrantedAuthority("ROLE_UAA_ORGADMIN"),
            new SimpleGrantedAuthority("uaa-SysOrganization-Get-orgadmin"),
            new SimpleGrantedAuthority("uaa-SysMember-Update-orgadmin")));
        Authentication authentication = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());

        ScopedOrganizationAdminPolicy policy = new ScopedOrganizationAdminPolicy();
        setField(policy, "sysRoleMemberService", roleMembers);
        setField(policy, "sysOrganizationService", proxy(SysOrganizationService.class, (proxy, method, values) ->
            "getById".equals(method.getName())
                ? new SysOrganization().setId(String.valueOf(values[0]))
                    .setDc(TENANT) : defaultValue(method.getReturnType())));
        setField(policy, "sysMemberService", proxy(SysMemberService.class, (proxy, method, values) ->
            defaultValue(method.getReturnType())));
        setField(policy, "sysOrganizationalRoleService", proxy(SysOrganizationalRoleService.class,
            (proxy, method, values) -> defaultValue(method.getReturnType())));
        setField(policy, "sysPersonService", proxy(SysPersonService.class, (proxy, method, values) ->
            defaultValue(method.getReturnType())));
        setField(policy, "sysRoleService", proxy(SysRoleService.class, (proxy, method, values) ->
            "getById".equals(method.getName())
                ? ("super-role-hash".equals(String.valueOf(values[0]))
                    ? new SysRole().setId("super-role-hash").setAuthority("ROLE_SUPERADMIN")
                    : new SysRole().setId(String.valueOf(values[0])).setAuthority("ROLE_UAA_ORGADMIN"))
                : defaultValue(method.getReturnType())));
        AuthPermissionEvaluator evaluator = new AuthPermissionEvaluator();
        setField(evaluator, "scopedOrganizationAdminPolicy", policy);
        setField(evaluator, "enablePermissionValid", true);

        SysOrganization own = new SysOrganization() {}.setId(OWN_ORG).setDc(TENANT);
        SysOrganization foreign = new SysOrganization().setId(FOREIGN_ORG).setDc(TENANT);
        check(evaluator.hasPermission(authentication, own, "uaa-SysOrganization-Get"), "own read");
        check(!evaluator.hasPermission(authentication, foreign, "uaa-SysOrganization-Get"), "foreign read");
        check(!evaluator.hasPermission(authentication, own, "uaa-SysMember-Remove"), "missing scoped grant");
        check(!evaluator.hasPermission(authentication, own, "uaa-SysRole-Create"), "global operation");
        SysRoleMember forged = binding(OWN_ORG, 1).setId(rows.get(0).getId()).setMemberUid("other-person");
        check(!evaluator.hasPermission(authentication, forged, "uaa-SysMember-Update"), "forged association");
        SysRoleMember superRole = binding(OWN_ORG, 1).setId("binding-own").setRoleId("super-role-hash");
        check(!evaluator.hasPermission(authentication, superRole, "uaa-SysRoleMember-Create"),
            "super-role assignment");
        rows.get(0).setEnabled(0);
        check(!evaluator.hasPermission(authentication, own, "uaa-SysOrganization-Get"), "same-token revocation");
        user.setOrganizationId("");
        check(!evaluator.hasPermission(authentication, own, "uaa-SysOrganization-Get"), "malformed identity");

        AuthPermissionEvaluator old = new AuthPermissionEvaluator();
        setField(old, "enablePermissionValid", false);
        user.setOrganizationId(OWN_ORG);
        check(old.hasPermission(authentication, foreign, "uaa-SysOrganization-Get"), "legacy permissive read");
        check(!evaluator.hasPermission(authentication, own, "uaa-SysMember-Remove"), "revoked missing grant");
        check(!evaluator.hasPermission(authentication, own, "uaa-SysRole-Create"), "revoked global operation");

        Method orgGet = Arrays.stream(AbstractSysOrganizationResource.class.getDeclaredMethods())
            .filter(method -> "getById".equals(method.getName())).findFirst().get();
        Method orgAll = Arrays.stream(AbstractSysOrganizationResource.class.getDeclaredMethods())
            .filter(method -> "all".equals(method.getName())).findFirst().get();
        Method roleMemberGet = Arrays.stream(AbstractSysRoleMemberResource.class.getDeclaredMethods())
            .filter(method -> "getById".equals(method.getName())).findFirst().get();
        check(orgGet.isAnnotationPresent(PostAuthorize.class), "organization get guard");
        check(orgAll.isAnnotationPresent(PreAuthorize.class), "organization all guard");
        check(roleMemberGet.isAnnotationPresent(PostAuthorize.class), "role member get guard");
        check(orgGet.getParameters()[0].isNamePresent()
            && "id".equals(orgGet.getParameters()[0].getName()), "native SpEL parameter metadata");
        cn.ibizlab.api.mapping.apiSysRoleMemberDTOMapping dtoMapping =
            new cn.ibizlab.api.mapping.apiSysRoleMemberDTOMapping();
        cn.ibizlab.api.dto.SysRoleMemberDTO enabledDto =
            new cn.ibizlab.api.dto.SysRoleMemberDTO().setEnabled(1);
        check(Integer.valueOf(1).equals(dtoMapping.toDomain(enabledDto).getEnabled()),
            "HTTP enabled DTO to domain");
        check(Integer.valueOf(0).equals(dtoMapping.toDto(new SysRoleMember().setEnabled(0)).getEnabled()),
            "HTTP disabled domain to DTO");
        queryChecks(policy, user, rows);

        ExposedAuthUserService loader = new ExposedAuthUserService();
        SysMemberService memberService = proxy(SysMemberService.class, (proxy, method, values) ->
            "findByPersonId".equals(method.getName())
                ? Collections.singletonList(new SysMember().setOrganizationId(OWN_ORG))
                : defaultValue(method.getReturnType()));
        setField(loader, "sysMemberService", memberService);
        setField(loader, "sysRoleMemberService", roleMembers);
        setField(loader, "sysRoleService", proxy(SysRoleService.class, (proxy, method, values) ->
            "all".equals(method.getName())
                ? Arrays.asList(new SysRole().setId(ROLE).setAuthority("ROLE_UAA_ORGADMIN").setDc(TENANT),
                    new SysRole().setId("foreign-role-hash").setAuthority("ROLE_UAA_ORGADMIN").setDc(TENANT))
                : defaultValue(method.getReturnType())));
        setField(loader, "sysGrantedAuthorityService", proxy(SysGrantedAuthorityService.class,
            (proxy, method, values) -> "findByRoleId".equals(method.getName())
                ? Collections.emptyList() : defaultValue(method.getReturnType())));
        setField(loader, "sysDeploySystemService", proxy(SysDeploySystemService.class,
            (proxy, method, values) -> "all".equals(method.getName())
                ? Collections.emptyList() : defaultValue(method.getReturnType())));
        setField(loader, "authGrantedSystemMapping", new AuthGrantedSystemMappingImpl());
        SysPerson person = new SysPerson().setId(USER).setUid(USER).setDc(TENANT)
            .setOrganizationId(OWN_ORG).setStatus("1");
        rows.get(0).setEnabled(1);
        List<AuthGrantedSystem> systems = loader.expose(person);
        boolean scopedSeen = false;
        boolean foreignSeen = false;
        for (AuthGrantedSystem system : systems) {
            if (system.getRoles() == null) continue;
            for (AuthGrantedRole role : system.getRoles()) {
                scopedSeen |= ROLE.equals(role.getRoleId());
                foreignSeen |= "foreign-role-hash".equals(role.getRoleId());
            }
        }
        check(scopedSeen, "organization-bound role loaded");
        check(!foreignSeen, "foreign role filtered");
        System.out.println("candidate-java-harness: evaluator=pass, role-loader=pass, guards=pass");
    }

${queryHarnessSource()}
    private static SysRoleMember binding(String org, int enabled) {
        return new SysRoleMember().setId("binding-" + org).setRoleId(ROLE)
            .setRoleAuthority("ROLE_UAA_ORGADMIN").setMemberType("inetOrgPerson")
            .setMemberUid(USER).setOrganizationId(org).setDc(TENANT).setEnabled(enabled);
    }

    private static void check(boolean value, String label) {
        if (!value) throw new AssertionError(label);
    }

    private static void setField(Object target, String name, Object value) throws Exception {
        Class<?> type = target.getClass();
        while (type != null) {
            try {
                Field field = type.getDeclaredField(name);
                field.setAccessible(true);
                field.set(target, value);
                return;
            } catch (NoSuchFieldException ignored) {
                type = type.getSuperclass();
            }
        }
        throw new NoSuchFieldException(name);
    }

    private static <T> T proxy(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] { type }, handler));
    }

    private static Object defaultValue(Class<?> type) {
        if (!type.isPrimitive()) return null;
        if (type == boolean.class) return false;
        if (type == byte.class) return (byte) 0;
        if (type == short.class) return (short) 0;
        if (type == int.class) return 0;
        if (type == long.class) return 0L;
        if (type == float.class) return 0F;
        if (type == double.class) return 0D;
        if (type == char.class) return '\0';
        return null;
    }

    private static final class User extends AuthenticationUser.BaseImpl {
        private Collection<GrantedAuthority> authorities = Collections.emptyList();
        @Override
        public Collection<GrantedAuthority> getAuthorities() {
            return authorities;
        }
        public void setAuthorities(Collection<GrantedAuthority> authorities) {
            this.authorities = authorities;
        }
    }

    private static final class ExposedAuthUserService extends AuthUserServiceImpl {
        public List<AuthGrantedSystem> expose(SysPerson person) {
            return getAuthGrantedSystem(person);
        }
    }
}
`;
}

function queryHarnessSource() {
  return String.raw`
    private static void queryChecks(ScopedOrganizationAdminPolicy policy, User user, List<SysRoleMember> rows) throws Exception {
        org.springframework.security.core.context.SecurityContext previous =
            org.springframework.security.core.context.SecurityContextHolder.getContext();
        Collection<GrantedAuthority> oldAuthorities = user.getAuthorities();
        List<SysRoleMember> oldRows = new ArrayList<>(rows);
        Integer oldEnabled = rows.get(0).getEnabled();
        String oldOrganization = user.getOrganizationId();
        java.util.concurrent.atomic.AtomicInteger searches = new java.util.concurrent.atomic.AtomicInteger();
        java.util.concurrent.atomic.AtomicReference<cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext> lastQuery =
            new java.util.concurrent.atomic.AtomicReference<>();
        java.util.concurrent.atomic.AtomicReference<String> personStatus = new java.util.concurrent.atomic.AtomicReference<>("1");
        java.util.concurrent.atomic.AtomicReference<String> personOrganization = new java.util.concurrent.atomic.AtomicReference<>(OWN_ORG);
        List<cn.ibizlab.core.authorization.domain.SysGrantedAuthority> currentGrants = new ArrayList<>();
${[...roleMemberQueries.map(row => `SysRoleMember-${row[1]}`), 'SysRoleMember-Member', 'SysRoleMember-ListByRoleIds']
  .map(action => `        currentGrants.add(new cn.ibizlab.core.authorization.domain.SysGrantedAuthority().setRoleId(ROLE)\n`
    + `            .setAuthority("uaa-${action}-orgadmin").setPermissionType("API"));`).join('\n')}
        try {
            rows.get(0).setEnabled(1);
            setField(policy, "sysPersonService", proxy(SysPersonService.class, (p, method, values) -> {
                if (!"getById".equals(method.getName())) return defaultValue(method.getReturnType());
                String id = String.valueOf(values[0]);
                if (!USER.equals(id) && !"owned-peer".equals(id) && !"foreign-person".equals(id)) return null;
                return new SysPerson().setId(id).setDc(TENANT).setStatus(personStatus.get()).setEnabled(1)
                    .setOrganizationId("foreign-person".equals(id) ? FOREIGN_ORG
                        : USER.equals(id) ? personOrganization.get() : OWN_ORG);
            }));
            setField(policy, "sysRoleService", proxy(SysRoleService.class, (p, method, values) ->
                "getById".equals(method.getName()) ? new SysRole().setId(String.valueOf(values[0]))
                    .setAuthority("ROLE_UAA_ORGADMIN").setEnabled(1)
                    .setDc("foreign-role".equals(values[0]) ? "foreign-dc" : TENANT)
                    : defaultValue(method.getReturnType())));
            setField(policy, "sysGrantedAuthorityService", proxy(SysGrantedAuthorityService.class, (p, method, values) ->
                "findByRoleId".equals(method.getName())
                    ? ROLE.equals(values[0]) ? currentGrants : Collections.emptyList()
                    : defaultValue(method.getReturnType())));
            setField(policy, "sysOrganizationalRoleService", proxy(SysOrganizationalRoleService.class, (p, method, values) ->
                "getById".equals(method.getName()) ? new cn.ibizlab.core.ad.domain.SysOrganizationalRole()
                    .setId(String.valueOf(values[0])).setDc(TENANT)
                    .setOrganizationId("foreign-group".equals(values[0]) ? FOREIGN_ORG : OWN_ORG)
                    : defaultValue(method.getReturnType())));
            setField(policy, "sysDepartmentService", proxy(cn.ibizlab.core.ad.service.SysDepartmentService.class, (p, method, values) ->
                "getById".equals(method.getName()) ? new cn.ibizlab.core.ad.domain.SysDepartment()
                    .setId(String.valueOf(values[0])).setDc(TENANT)
                    .setOrganizationId("foreign-department".equals(values[0]) ? FOREIGN_ORG : OWN_ORG)
                    : defaultValue(method.getReturnType())));
            setField(policy, "sysMemberService", proxy(SysMemberService.class, (p, method, values) ->
                "findByPersonId".equals(method.getName()) ? Collections.singletonList(new SysMember()
                    .setPersonId(USER).setOrganizationalRoleId("own-group").setOrganizationId(OWN_ORG))
                    : defaultValue(method.getReturnType())));
            setField(policy, "sysOrganizationService", proxy(SysOrganizationService.class, (p, method, values) ->
                "getById".equals(method.getName()) ? new SysOrganization().setId(String.valueOf(values[0])).setDc(TENANT)
                    : defaultValue(method.getReturnType())));
            SysRoleMemberService queryService = proxy(SysRoleMemberService.class, (p, method, values) -> {
                if ("listRoleByPersonId".equals(method.getName())) {
                    cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext internal =
                        (cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext) values[0];
                    internal.getSelectCond();
                    check(USER.equals(internal.getDatacontext().get("member_uid")), "native internal person selector");
                    check(!internal.getDatacontext().containsKey("_scopedAdminQuery"), "native internal role loading remains unscoped");
                    queryBoundSql("listRoleByPersonId", internal, false);
                    return rows;
                }
                if ("getById".equals(method.getName())) return rows.stream()
                    .filter(row -> row.getId().equals(values[0])).findFirst().orElse(null);
                if (method.getName().startsWith("search") || "listUsersByRoleId".equals(method.getName())) {
                    cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context =
                        (cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext) values[0];
                    Object select = context.getSelectCond();
                    java.util.Map<String, Object> authoritative = context.getDatacontext();
                    Object value = context.getDatacontext().get("_scopedAdminQuery");
                    check(value instanceof ScopedOrganizationAdminPolicy.QueryScope, "actual native query scope type");
                    ScopedOrganizationAdminPolicy.QueryScope scope = (ScopedOrganizationAdminPolicy.QueryScope) value;
                    check(!scope.isGlobal() && java.util.Objects.equals(user.getOrganizationId(), scope.getOrganizationId())
                        && TENANT.equals(scope.getDc()), "trusted native organization and tenant");
                    if (user.getAuthorities().isEmpty()) check(USER.equals(scope.getPersonId()), "ordinary native self scope");
                    check(!context.getDatacontext().containsKey("role_ids"), "untrusted SQL role list removed");
                    java.util.Map<String, Object> projected = new java.util.LinkedHashMap<>(authoritative);
                    check(context.getSelectCond() == select && context.getDatacontext() == authoritative,
                        "second real native materialization retains authoritative map identity");
                    check(context.getSelectCond() == select && projected.equals(context.getDatacontext()),
                        "repeated real native materialization retains scope and normalized selectors");
                    if ("searchRoleByGroupId".equals(method.getName()))
                        check("own-group".equals(authoritative.get("member_uid")), "normalized native group selector");
                    if ("searchRoleByPersonId".equals(method.getName()))
                        check(USER.equals(authoritative.get("member_uid")), "normalized native person selector");
                    if ("searchRolesByUserId".equals(method.getName()))
                        check(scope.getPersonId().equals(authoritative.get("user_id")), "normalized native user selector");
                    if (!scope.getRoleIds().isEmpty()) {
                        check(scope.getRoleIds().size() == 1
                            ? scope.getRoleIds().get(0).equals(authoritative.get("role_id"))
                            : scope.getRoleIds().equals(authoritative.get("_scopedAdminRoleIds")),
                            "normalized native role selectors");
                        try { scope.getRoleIds().add("forged"); throw new AssertionError("mutable scope role list"); }
                        catch (UnsupportedOperationException expected) {}
                    }
                    queryBoundSql(method.getName(), context, true);
                    lastQuery.set(context);
                    searches.incrementAndGet();
                    return method.getName().startsWith("search")
                        ? new org.springframework.data.domain.PageImpl<SysRoleMember>(Collections.emptyList())
                        : Collections.emptyList();
                }
                return defaultValue(method.getReturnType());
            });
            setField(policy, "sysRoleMemberService", queryService);
            cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource =
                new cn.ibizlab.api.rest.AbstractSysRoleMemberResource() {};
            setField(resource, "scopedOrganizationAdminPolicy", policy);
            resource.sysRoleMemberService = queryService;
            resource.sysRoleMemberDtoMapping = new cn.ibizlab.api.mapping.apiSysRoleMemberDTOMapping();
            resource.sysRoleMemberFilterDtoMapping = new cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping();
            List<GrantedAuthority> grants = new ArrayList<>();
            grants.add(new SimpleGrantedAuthority("ROLE_UAA_ORGADMIN"));
${[...roleMemberQueries.map(row => `SysRoleMember-${row[1]}`), 'SysRoleMember-Member', 'SysRoleMember-ListByRoleIds']
  .map(action => `            grants.add(new SimpleGrantedAuthority("uaa-${action}-orgadmin"));`).join('\n')}
            user.setAuthorities(grants);
            org.springframework.security.core.context.SecurityContext context =
                org.springframework.security.core.context.SecurityContextHolder.createEmptyContext();
            context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
            org.springframework.security.core.context.SecurityContextHolder.setContext(context);
            List<Runnable> queries = ownedQueries(resource, Collections.emptyMap());
            for (Runnable query : queries) query.run();
            check(searches.get() == 8, "all eight actual generated query entries permit owned requests");
            java.util.Map<String, Object> nonempty = new java.util.HashMap<>();
            nonempty.put("query_marker", "mapped-nonempty");
            for (Runnable query : ownedQueries(resource, nonempty)) query.run();
            check(searches.get() == 16, "all eight entries retain scope with normally mapped nonempty DTO parameters");
            cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping nativeMapping =
                new cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping();
            for (java.util.Map<String, Object> params : Arrays.asList(
                Collections.<String, Object>emptyMap(), nonempty)) {
                cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext mapped = nativeMapping.toDomain(queryDto(params));
                check(mapped.getDatacontext() != mapped.getParams(), "real DTO mapping replaces constructor params alias");
            }
            resource.fetchRoleByGroupId(queryDto(Collections.singletonMap("member_uid", "own-group")));
            resource.fetchRoleByPersonId(queryDto(Collections.singletonMap("member_uid", USER)));
            resource.fetchRolesByUserId(queryDto(Collections.singletonMap("user_id", "owned-peer")));
            resource.fetchUsersByRoleId(queryDto(Collections.singletonMap("role_id", ROLE)));
            resource.fetchUsersByRoleId(queryDto(Collections.singletonMap("role_id", ROLE + ",second-role")));
            resource.fetchUsersByRoleId(queryDto(Collections.singletonMap("role_ids", Arrays.asList(ROLE, "second-role"))));
            parameterModeCheck(resource, lastQuery, "role_id", "role_id", ROLE, "searchUsersByRoleId");
            parameterModeCheck(resource, lastQuery, "user_id", "member_uid", "owned-peer", "searchRolesByUserId");
            parameterModeCheck(resource, lastQuery, "member_uid", "member_uid", USER, "searchRoleByPersonId");
            parameterModeCheck(resource, lastQuery, "member_uid", "member_uid", "own-group", "searchRoleByGroupId");
            parameterModeRolesCheck(resource, lastQuery, true);
            parameterModeRolesCheck(resource, lastQuery, false);
            nativeParameterCompatibilityChecks(resource, lastQuery);
            cachedParameterRefusals(policy, nativeMapping);
            nativeParameterCompatibilityRefusals(policy, nativeMapping);
            int parentStart = searches.get();
            for (String parent : new String[] {cn.ibizlab.util.enums.Entities.SYS_ROLE.codeName,
                cn.ibizlab.util.enums.Entities.SYS_COMMON_NAME.codeName, cn.ibizlab.util.enums.Entities.SYS_PERSON.codeName,
                cn.ibizlab.util.enums.Entities.SYS_ORGANIZATIONAL_ROLE.codeName, cn.ibizlab.util.enums.Entities.SYS_ORGANIZATION.codeName,
                cn.ibizlab.util.enums.Entities.SYS_DEPARTMENT.codeName}) {
                cn.ibizlab.api.dto.SysRoleMemberFilterDTO parentQuery = queryDto(nonempty);
                parentQuery.setContextParentEntity(parent);
                parentQuery.setContextParentKey(cn.ibizlab.util.enums.Entities.SYS_ROLE.equals(parent) ? ROLE
                    : cn.ibizlab.util.enums.Entities.SYS_ORGANIZATIONAL_ROLE.equals(parent) ? "own-group"
                    : cn.ibizlab.util.enums.Entities.SYS_ORGANIZATION.equals(parent) ? OWN_ORG
                    : cn.ibizlab.util.enums.Entities.SYS_DEPARTMENT.equals(parent) ? "own-department" : USER);
                resource.fetchDefault(parentQuery);
                cn.ibizlab.api.dto.SysRoleMemberFilterDTO foreignParent = queryDto(nonempty);
                foreignParent.setContextParentEntity(parent);
                foreignParent.setContextParentKey(cn.ibizlab.util.enums.Entities.SYS_ROLE.equals(parent) ? "foreign-role"
                    : cn.ibizlab.util.enums.Entities.SYS_ORGANIZATIONAL_ROLE.equals(parent) ? "foreign-group"
                    : cn.ibizlab.util.enums.Entities.SYS_ORGANIZATION.equals(parent) ? FOREIGN_ORG
                    : cn.ibizlab.util.enums.Entities.SYS_DEPARTMENT.equals(parent) ? "foreign-department" : "foreign-person");
                denyQuery(() -> resource.fetchDefault(foreignParent), searches, "foreign native parent " + parent);
            }
            check(searches.get() == parentStart + 6, "all six canonical native parent names permitted");
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO unknownParent = queryDto(nonempty);
            unknownParent.setContextParentEntity("SysUnsupported");
            unknownParent.setContextParentKey(USER);
            denyQuery(() -> resource.fetchDefault(unknownParent), searches, "unknown native parent");
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO custom = queryDto(nonempty);
            custom.setCustomCond("1=1");
            denyQuery(() -> resource.fetchNav(custom), searches, "raw custom SQL denied before materialization");
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(custom));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO dataQuery = queryDto(nonempty);
            dataQuery.setDataQueryList(Collections.singletonList("untrusted"));
            denyQuery(() -> resource.fetchNav(dataQuery), searches, "raw dataquery denied before materialization");
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(dataQuery));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO rawFilter = queryDto(nonempty);
            rawFilter.setFilter(cn.ibizlab.util.filter.QueryFilter.createQuery().eq("id", USER)
                .or(cn.ibizlab.util.filter.QueryFilter.createQuery().exist("id", "select 1")));
            denyQuery(() -> resource.fetchNav(rawFilter), searches, "nested raw exists filter denied before materialization");
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(rawFilter));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO notExists = queryDto(nonempty);
            notExists.setFilter(cn.ibizlab.util.filter.QueryFilter.createQuery().notExist("id", "select 1"));
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(notExists));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO customFilter = queryDto(nonempty);
            customFilter.setFilter(cn.ibizlab.util.filter.QueryFilter.createQuery().custom("1=1"));
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(customFilter));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO nestedCustom = queryDto(nonempty);
            nestedCustom.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                .setCustomCond("1=1")));
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(nestedCustom));
            denyQuery(() -> resource.fetchNav(queryDto(Collections.singletonMap("n_id_custom", "1=1"))),
                searches, "dynamic raw operator denied before materialization");
            denyUnmaterializedQuery(policy, nativeMapping.toDomain(queryDto(Collections.singletonMap("n_id_custom", "1=1"))));
            personStatus.set(null);
            resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO());
            personStatus.set("2");
            resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO());
            personStatus.set("0");
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()), searches, "native disabled status");
            personStatus.set("1");
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setOrganizationIdEQ(FOREIGN_ORG)),
                searches, "foreign organization query");
            denyQuery(() -> resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberUidEQ("foreign-person")),
                searches, "foreign person query");
            denyQuery(() -> resource.fetchRoleByGroupId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberUidEQ("foreign-group")),
                searches, "foreign group query");
            denyQuery(() -> resource.fetchDefault(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setDepartmentIdEQ("foreign-department")),
                searches, "foreign department query");
            denyQuery(() -> resource.fetchUsersByRoleId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setRoleIdEQ("foreign-role")),
                searches, "foreign tenant role query");
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO parentDto = new cn.ibizlab.api.dto.SysRoleMemberFilterDTO();
            parentDto.setContextParentEntity(cn.ibizlab.util.enums.Entities.SYS_COMMON_NAME.codeName);
            parentDto.setContextParentKey("foreign-person");
            denyQuery(() -> resource.fetchNav(parentDto), searches, "foreign context parent");
            cn.ibizlab.core.authorization.domain.SysGrantedAuthority navGrant = currentGrants.remove(1);
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()),
                searches, "revoked operation grant with cached token");
            resource.fetchDefault(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO());
            currentGrants.add(navGrant);
            rows.get(0).setEnabled(0);
            rows.add(binding(OWN_ORG, 1).setId("ungranted-binding").setRoleId("ungranted-role"));
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()),
                searches, "active ungranted role cannot borrow disabled role permission");
            rows.remove(rows.size() - 1); rows.get(0).setEnabled(1);
            rows.clear();
            for (Runnable query : queries) denyQuery(query, searches, "missing direct binding");
            rows.addAll(oldRows);
            rows.get(0).setEnabled(0);
            for (Runnable query : queries) denyQuery(query, searches, "disabled same-token binding");
            denyQuery(() -> resource.fetchUsersByRoleId(cachedParameterListDto()), searches,
                "disabled same-token cached list filter");
            rows.remove(0);
            for (Runnable query : queries) denyQuery(query, searches, "revoked same-token binding");
            denyQuery(() -> resource.fetchUsersByRoleId(cachedParameterListDto()), searches,
                "revoked same-token cached list filter");
            rows.clear(); rows.addAll(oldRows); rows.get(0).setEnabled(1);
            java.util.Map<String, Object> forged = new java.util.HashMap<>();
            forged.put("_scopedAdminQuery", java.util.Collections.singletonMap("global", true));
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO forgedDto = new cn.ibizlab.api.dto.SysRoleMemberFilterDTO();
            forgedDto.setParams(forged);
            resource.fetchNav(forgedDto);
            user.setAuthorities(Collections.emptyList());
            context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
            resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO());
            resource.fetchRolesByUserId(queryDto(Collections.singletonMap("user_id", USER)));
            parameterModeCheck(resource, lastQuery, "user_id", "member_uid", USER, "searchRolesByUserId");
            resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberGroupIdEQ("own-group"));
            denyQuery(() -> resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberGroupIdEQ("foreign-group")),
                searches, "ordinary self group filter requires native membership and scope");
            user.setOrganizationId(null); personOrganization.set(null);
            resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO());
            resource.fetchRolesByUserId(queryDto(Collections.singletonMap("user_id", USER)));
            parameterModeCheck(resource, lastQuery, "user_id", "member_uid", USER, "searchRolesByUserId");
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()),
                searches, "ordinary no-organization identity cannot administer");
            user.setOrganizationId(OWN_ORG); personOrganization.set(OWN_ORG);
            denyQuery(() -> resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberUidEQ("foreign-person")),
                searches, "ordinary self-read cannot select foreign person");
            denyQuery(() -> resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO().setMemberUidEQ("owned-peer")),
                searches, "ordinary self-read cannot select owned peer");
            denyQuery(() -> resource.fetchNav(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()), searches, "ordinary user cannot administer");
            user.setAuthorities(grants);
            context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
            rows.get(0).setEnabled(0);
            denyQuery(() -> resource.fetchRolesByUserId(new cn.ibizlab.api.dto.SysRoleMemberFilterDTO()),
                searches, "cached scoped token cannot fall back to self-read");
            user.setAuthorities(Collections.singletonList(new SimpleGrantedAuthority("ROLE_SUPERADMIN")));
            context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
            cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext global = policy.prepareQuery(
                nativeMapping.toDomain(queryDto(nonempty)), "SysRoleMember-FetchDefault");
            check(((ScopedOrganizationAdminPolicy.QueryScope) global.getDatacontext().get("_scopedAdminQuery")).isGlobal(),
                "native bootstrap global authority stays distinct");
            queryBoundSql("searchDefault", global, true);
            rawQueryRefusals(policy, "SysRoleMember-FetchDefault", "bootstrap");
            user.setAuthorities(Collections.singletonList(new SimpleGrantedAuthority("uaa-SysRoleMember-FetchDefault-all")));
            context.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
            cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext explicitAll = policy.prepareQuery(
                nativeMapping.toDomain(queryDto(nonempty)), "SysRoleMember-FetchDefault");
            ScopedOrganizationAdminPolicy.QueryScope allScope =
                (ScopedOrganizationAdminPolicy.QueryScope) explicitAll.getDatacontext().get("_scopedAdminQuery");
            check(!allScope.isGlobal() && !allScope.isAdministrative() && allScope.getOrganizationId() == null,
                "native explicit all keeps tenant scope without becoming owner");
            queryBoundSql("searchDefault", explicitAll, true);
            rawQueryRefusals(policy, "SysRoleMember-FetchDefault", "explicit-all");
            System.out.println("candidate-query-harness: entries=8, real-materialization/repeat/BoundSql/own/foreign/missing/disabled/revoked/self=pass");
        } finally {
            rows.clear(); rows.addAll(oldRows); rows.get(0).setEnabled(oldEnabled);
            user.setOrganizationId(oldOrganization);
            user.setAuthorities(oldAuthorities);
            org.springframework.security.core.context.SecurityContextHolder.setContext(previous);
        }
    }

    private static cn.ibizlab.api.dto.SysRoleMemberFilterDTO queryDto(java.util.Map<String, Object> params) {
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = new cn.ibizlab.api.dto.SysRoleMemberFilterDTO();
        dto.setParams(new java.util.HashMap<>(params));
        return dto;
    }

    private static List<Runnable> ownedQueries(cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource,
        java.util.Map<String, Object> params) {
        return Arrays.asList(
            () -> resource.fetchDefault(queryDto(params)),
            () -> resource.fetchNav(queryDto(params)),
            () -> resource.fetchRoleByGroupId(queryDto(params).setMemberUidEQ("own-group")),
            () -> resource.fetchRoleByPersonId(queryDto(params).setMemberUidEQ(USER)),
            () -> resource.fetchRolesByUserId(queryDto(params).setMemberUidEQ("owned-peer")),
            () -> resource.fetchUsersByRoleId(queryDto(params).setRoleIdEQ(ROLE)),
            () -> { cn.ibizlab.api.dto.SysRoleMemberDTO dto = new cn.ibizlab.api.dto.SysRoleMemberDTO();
                dto.setExtensionparams(new java.util.HashMap<>(params)); resource.memberById(ROLE, dto); },
            () -> { cn.ibizlab.api.dto.SysRoleMemberDTO dto = new cn.ibizlab.api.dto.SysRoleMemberDTO().setRoleId(ROLE);
                dto.setExtensionparams(new java.util.HashMap<>(params)); resource.listByRoleIds(dto); });
    }

    private static void parameterModeCheck(cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource,
        java.util.concurrent.atomic.AtomicReference<cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext> lastQuery,
        String selector, String field, String expectedValue, String statement) {
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap(selector, expectedValue));
        dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("DEFIELD").setFieldname(field).setCondOp("EQ").setParamMode(true).setValue(selector)));
        lastQuery.set(null);
        if ("searchUsersByRoleId".equals(statement)) resource.fetchUsersByRoleId(dto);
        else if ("searchRolesByUserId".equals(statement)) resource.fetchRolesByUserId(dto);
        else if ("searchRoleByPersonId".equals(statement)) resource.fetchRoleByPersonId(dto);
        else if ("searchRoleByGroupId".equals(statement)) resource.fetchRoleByGroupId(dto);
        else throw new AssertionError("unknown parameter-mode entry");
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context = lastQuery.get();
        check(context != null, "parameter-mode request reaches actual service boundary");
        assertOuterParameter(statement, context, field, expectedValue);
        assertOuterParameter("list" + statement.substring(6), context, field, expectedValue);
    }

    private static void assertOuterParameter(String statement,
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context, String field, String expectedValue) {
        Object select = context.getSelectCond();
        java.util.Map<String, Object> authoritative = context.getDatacontext();
        Object scope = authoritative.get("_scopedAdminQuery");
        java.util.Map<String, Object> parameters = new java.util.HashMap<>();
        parameters.put("ctx", context);
        parameters.put("ew", select);
        org.apache.ibatis.mapping.MappedStatement mapped = queryMapper.getMappedStatement(
            "cn.ibizlab.core.authorization.mapper.SysRoleMemberMapper." + statement, false);
        org.apache.ibatis.mapping.BoundSql first = mapped.getBoundSql(parameters);
        List<org.apache.ibatis.mapping.ParameterMapping> outer = first.getParameterMappings().stream()
            .filter(parameter -> parameter.getProperty().startsWith("ew.paramNameValuePairs."))
            .collect(java.util.stream.Collectors.toList());
        check(outer.size() == 1, "exactly one outer parameter-mode equality mapping");
        String property = outer.get(0).getProperty();
        check(property.matches("ew\\.paramNameValuePairs\\.MPGENVAL[1-9][0-9]*"),
            "actual outer wrapper ParameterMapping identity");
        String segment = context.getSelectCond().getSqlSegment().replace(String.valueOf((char) 96), "")
            .toLowerCase(java.util.Locale.ROOT);
        check(segment.contains(field + " = #{" + property.toLowerCase(java.util.Locale.ROOT) + "}"),
            "outer equality field is bound to its exact wrapper ParameterMapping");
        Object actual = first.hasAdditionalParameter(property) ? first.getAdditionalParameter(property)
            : queryMapper.newMetaObject(parameters).getValue(property);
        check(expectedValue.equals(actual), "exact outer parameter-mode value; inner scope values cannot satisfy this");
        check(context.getSelectCond() == select && context.getDatacontext() == authoritative
            && authoritative.get("_scopedAdminQuery") == scope, "parameter-mode repeated materialization preserves Q1 scope");
        org.apache.ibatis.mapping.BoundSql repeated = mapped.getBoundSql(parameters);
        List<String> repeatedOuter = repeated.getParameterMappings().stream()
            .map(org.apache.ibatis.mapping.ParameterMapping::getProperty)
            .filter(value -> value.startsWith("ew.paramNameValuePairs.")).collect(java.util.stream.Collectors.toList());
        check(repeatedOuter.equals(Collections.singletonList(property)), "repeat exact outer ParameterMapping identity");
        Object again = repeated.hasAdditionalParameter(property) ? repeated.getAdditionalParameter(property)
            : queryMapper.newMetaObject(parameters).getValue(property);
        check(expectedValue.equals(again) && first.getSql().equals(repeated.getSql()),
            "repeat exact outer parameter-mode value and SQL");
    }

    private static Object nativeParameterOracle(cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto, String key) {
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext nativeContext =
            new cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping().toDomain(dto);
        nativeContext.getSelectCond();
        Object value = nativeContext.getDatacontext().get(key);
        check(value != null, "real native DTO Jackson materialization supplies the compatibility oracle");
        return value;
    }

    private static void nativeParameterCompatibilityChecks(cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource,
        java.util.concurrent.atomic.AtomicReference<cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext> lastQuery) {
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO typed = queryDto(Collections.emptyMap());
        typed.setMemberNameEQ("literal-name");
        typed.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("DEFIELD").setFieldname("member_name").setCondOp("EQ").setParamMode(true)
            .setValue("n_member_name_eq")));
        Object typedValue = nativeParameterOracle(typed, "n_member_name_eq");
        compatibilityQuery(resource, lastQuery, typed, "member_name", new String[] {"=", "="},
            new int[] {1, 1}, Arrays.asList(typedValue, typedValue));
        for (String op : new String[] {"IN", "NOTIN"}) {
            for (boolean matchingKey : new boolean[] {false, true}) {
                cn.ibizlab.api.dto.SysRoleMemberFilterDTO literal = queryDto(matchingKey
                    ? Collections.singletonMap("literal", "rewritten") : Collections.emptyMap());
                literal.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                    .setCondType("DEFIELD").setFieldname("member_name").setCondOp(op).setParamMode(false)
                    .setValue(Arrays.asList("$.literal", "plain"))));
                compatibilityQuery(resource, lastQuery, literal, "member_name",
                    new String[] {"IN".equals(op) ? "in" : "notin"}, new int[] {2},
                    Arrays.<Object>asList("$.literal", "plain"));
            }
        }
        for (Object scalar : new Object[] {new java.util.Date(1700000000000L),
            new java.sql.Date(1700000000000L), new java.sql.Timestamp(1700000000000L),
            Integer.valueOf(17), Long.valueOf(1700000000000L), Double.valueOf(2.5), Boolean.TRUE, Boolean.FALSE}) {
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap("cutoff", scalar));
            String field = scalar instanceof java.util.Date ? "create_time" : "member_name";
            dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                .setCondType("DEFIELD").setFieldname(field).setCondOp("GT").setParamMode(true).setValue("cutoff")));
            Object expected = nativeParameterOracle(dto, "cutoff");
            compatibilityQuery(resource, lastQuery, dto, field, new String[] {">"}, new int[] {1},
                Collections.singletonList(expected));
        }
        for (List<?> supplied : Arrays.<List<?>>asList(
            Arrays.asList(new java.util.Date(1700000000000L), new java.sql.Date(1700000000000L),
                new java.sql.Timestamp(1700000000000L)),
            Arrays.asList(Integer.valueOf(17), Long.valueOf(1700000000000L), Double.valueOf(2.5), Boolean.TRUE))) {
            for (String op : new String[] {"IN", "NOTIN"}) {
                cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap("typed_values", supplied));
                dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                    .setCondType("DEFIELD").setFieldname("member_name").setCondOp(op).setParamMode(true)
                    .setValue("typed_values")));
                List<Object> expected = new ArrayList<>((java.util.Collection<?>) nativeParameterOracle(dto, "typed_values"));
                compatibilityQuery(resource, lastQuery, dto, "member_name",
                    new String[] {"IN".equals(op) ? "in" : "notin"}, new int[] {expected.size()}, expected);
            }
        }
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO nested = queryDto(
            Collections.singletonMap("names", Arrays.asList("first", "second")));
        cn.ibizlab.util.filter.SearchCondition group = new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("GROUP").setCondOp("OR").setSearchConds(Arrays.asList(
                new cn.ibizlab.util.filter.SearchCondition().setCondType("DEFIELD").setFieldname("member_name")
                    .setCondOp("IN").setParamMode(true).setValue("names"),
                new cn.ibizlab.util.filter.SearchCondition().setCondType("DEFIELD").setFieldname("member_name")
                    .setCondOp("NOTIN").setParamMode(false).setValue(Arrays.asList("$.literal", "plain"))));
        nested.setSearchConditions(Collections.singletonList(group));
        compatibilityQuery(resource, lastQuery, nested, "member_name", new String[] {"in", "notin"},
            new int[] {2, 2}, Arrays.<Object>asList("first", "second", "$.literal", "plain"));
        check(group.getFilter().get$or().size() == 2 && lastQuery.get().getFilter().get$and().get(0) == group.getFilter()
            && lastQuery.get().getSelectCond().getSqlSegment().contains(" OR "),
            "nested provenance retains OR and literal IN");
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO items = queryDto(Collections.singletonMap("names", "first,second"));
        items.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("ITEMS").setFieldname("member_name").setSearchConds(Collections.singletonList(
                new cn.ibizlab.util.filter.SearchCondition().setCondType("DEFIELD").setFieldname("member_name")
                    .setCondOp("IN").setParamMode(true).setValue("names")))));
        compatibilityQuery(resource, lastQuery, items, "member_name", new String[] {"in"}, new int[] {2},
            Arrays.<Object>asList("first", "second"));
    }

    private static void compatibilityQuery(cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource,
        java.util.concurrent.atomic.AtomicReference<cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext> lastQuery,
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto, String field, String[] operations, int[] counts, List<Object> expected) {
        lastQuery.set(null);
        resource.fetchNav(dto);
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context = lastQuery.get();
        check(context != null, "valid compatibility query reaches actual resource mapping policy service boundary");
        Object select = context.getSelectCond(), scope = context.getDatacontext().get("_scopedAdminQuery");
        java.util.Map<String, Object> authoritative = context.getDatacontext();
        for (String statement : new String[] {"searchNav", "listNav"}) {
            java.util.Map<String, Object> parameters = new java.util.HashMap<>();
            parameters.put("ctx", context); parameters.put("ew", select);
            org.apache.ibatis.mapping.MappedStatement mapped = queryMapper.getMappedStatement(
                "cn.ibizlab.core.authorization.mapper.SysRoleMemberMapper." + statement, false);
            org.apache.ibatis.mapping.BoundSql first = mapped.getBoundSql(parameters);
            List<String> properties = first.getParameterMappings().stream()
                .map(org.apache.ibatis.mapping.ParameterMapping::getProperty)
                .filter(value -> value.startsWith("ew.paramNameValuePairs.")).collect(java.util.stream.Collectors.toList());
            check(properties.size() == expected.size(), "exact compatibility outer ParameterMapping count");
            String segment = context.getSelectCond().getSqlSegment().replace(String.valueOf((char) 96), "")
                .toLowerCase(java.util.Locale.ROOT).replaceAll("\\s+", "");
            int offset = 0;
            for (int clause = 0; clause < operations.length; clause++) {
                List<String> placeholders = new ArrayList<>();
                for (int i = 0; i < counts[clause]; i++) {
                    String property = properties.get(offset++);
                    check(property.matches("ew\\.paramNameValuePairs\\.MPGENVAL[1-9][0-9]*"),
                        "compatibility actual outer mapping identity");
                    placeholders.add("#{" + property.toLowerCase(java.util.Locale.ROOT) + "}");
                }
                String expression = String.join(",", placeholders);
                if ("in".equals(operations[clause]) || "notin".equals(operations[clause])) expression = "(" + expression + ")";
                check(segment.contains(field + operations[clause] + expression),
                    "compatibility exact outer field operator and placeholders");
            }
            check(offset == expected.size(), "all compatibility outer parameters checked");
            org.apache.ibatis.mapping.BoundSql repeated = mapped.getBoundSql(parameters);
            List<String> again = repeated.getParameterMappings().stream()
                .map(org.apache.ibatis.mapping.ParameterMapping::getProperty)
                .filter(value -> value.startsWith("ew.paramNameValuePairs.")).collect(java.util.stream.Collectors.toList());
            for (int i = 0; i < properties.size(); i++) {
                String property = properties.get(i);
                Object actual = first.hasAdditionalParameter(property) ? first.getAdditionalParameter(property)
                    : queryMapper.newMetaObject(parameters).getValue(property);
                Object expectedValue = expected.get(i);
                check(actual != null && actual.equals(expectedValue) && actual.getClass().equals(expectedValue.getClass()),
                    "exact compatibility outer mapping values and native serialized types");
                Object repeat = repeated.hasAdditionalParameter(property) ? repeated.getAdditionalParameter(property)
                    : queryMapper.newMetaObject(parameters).getValue(property);
                check(actual.equals(repeat) && actual.getClass().equals(repeat.getClass()), "repeat exact compatibility value type");
            }
            check(properties.equals(again) && first.getSql().equals(repeated.getSql()) && context.getSelectCond() == select
                && context.getDatacontext() == authoritative && authoritative.get("_scopedAdminQuery") == scope,
                "repeat compatibility SQL mappings values types wrapper map and immutable scope");
        }
    }

    private static void nativeParameterCompatibilityRefusals(ScopedOrganizationAdminPolicy policy,
        cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping mapping) {
        for (Object value : new Object[] {null, Collections.singletonMap("unsupported", "object"),
            Double.NaN, Double.POSITIVE_INFINITY, String.join("", Collections.nCopies(32769, "x"))}) {
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap("cutoff", value));
            dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                .setCondType("DEFIELD").setFieldname("member_name").setCondOp("EQ").setParamMode(true).setValue("cutoff")));
            cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext mapped = mapping.toDomain(dto);
            denyUnmaterializedQuery(policy, mapped, "SysRoleMember-FetchNav");
            check(mapped.selectCond == null, "null unsupported nonfinite and oversized scalar parameters refused");
        }
        for (List<?> value : Arrays.<List<?>>asList(Collections.emptyList(), Collections.nCopies(65, "value"),
            Arrays.asList("value", null), Arrays.asList("value", Double.NEGATIVE_INFINITY))) {
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap("typed_values", value));
            dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                .setCondType("DEFIELD").setFieldname("member_name").setCondOp("IN").setParamMode(true)
                .setValue("typed_values")));
            cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext mapped = mapping.toDomain(dto);
            denyUnmaterializedQuery(policy, mapped, "SysRoleMember-FetchNav");
            check(mapped.selectCond == null, "empty oversized null-item and nonfinite list parameters refused");
        }
    }

    private static cn.ibizlab.api.dto.SysRoleMemberFilterDTO cachedParameterListDto() {
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(
            Collections.singletonMap("role_ids", Arrays.asList(ROLE, "second-role")));
        dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("DEFIELD").setFieldname("role_id").setCondOp("IN").setParamMode(true).setValue("role_ids")));
        return dto;
    }

    private static void cachedParameterRefusals(ScopedOrganizationAdminPolicy policy,
        cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping mapping) {
        for (String key : new String[] {"role_id", "role_ids"}) {
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO missing = queryDto(Collections.emptyMap());
            missing.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
                .setCondType("DEFIELD").setFieldname("role_id").setCondOp("IN").setParamMode(true).setValue(key)));
            cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context = mapping.toDomain(missing);
            denyUnmaterializedQuery(policy, context, "SysRoleMember-FetchUsersByRoleId");
            check(context.selectCond == null, "missing cached role-list parameter");
        }
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO scalar = queryDto(Collections.emptyMap());
        scalar.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("DEFIELD").setFieldname("role_id").setCondOp("EQ").setParamMode(true).setValue("missing")));
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext scalarContext = mapping.toDomain(scalar);
        denyUnmaterializedQuery(policy, scalarContext, "SysRoleMember-FetchUsersByRoleId");
        check(scalarContext.selectCond == null, "missing cached scalar parameter");
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO raw = cachedParameterListDto();
        raw.setFilter(cn.ibizlab.util.filter.QueryFilter.createQuery().in("role_id", "$.role_ids")
            .or(cn.ibizlab.util.filter.QueryFilter.createQuery().custom("1=1")));
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext rawContext = mapping.toDomain(raw);
        denyUnmaterializedQuery(policy, rawContext, "SysRoleMember-FetchUsersByRoleId");
        check(rawContext.selectCond == null, "raw operator cannot be hidden in collection normalization");
    }

    private static void parameterModeRolesCheck(cn.ibizlab.api.rest.AbstractSysRoleMemberResource resource,
        java.util.concurrent.atomic.AtomicReference<cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext> lastQuery,
        boolean csv) {
        List<String> expected = Arrays.asList(ROLE, "second-role");
        String selector = csv ? "role_id" : "role_ids";
        Object supplied = csv ? ROLE + ",second-role" : new ArrayList<>(expected);
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dto = queryDto(Collections.singletonMap(selector, supplied));
        dto.setSearchConditions(Collections.singletonList(new cn.ibizlab.util.filter.SearchCondition()
            .setCondType("DEFIELD").setFieldname("role_id").setCondOp("IN").setParamMode(true).setValue(selector)));
        lastQuery.set(null);
        resource.fetchUsersByRoleId(dto);
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context = lastQuery.get();
        check(context != null && !context.getDatacontext().containsKey("role_ids")
            && !context.getDatacontext().containsKey("role_id"), "multi-role filter aliases never enter legacy mapper SQL");
        for (String statement : new String[] {"searchUsersByRoleId", "listUsersByRoleId"}) {
            java.util.Map<String, Object> parameters = new java.util.HashMap<>();
            Object select = context.getSelectCond(), scope = context.getDatacontext().get("_scopedAdminQuery");
            parameters.put("ctx", context); parameters.put("ew", select);
            org.apache.ibatis.mapping.MappedStatement mapped = queryMapper.getMappedStatement(
                "cn.ibizlab.core.authorization.mapper.SysRoleMemberMapper." + statement, false);
            org.apache.ibatis.mapping.BoundSql first = mapped.getBoundSql(parameters);
            List<String> properties = first.getParameterMappings().stream()
                .map(org.apache.ibatis.mapping.ParameterMapping::getProperty)
                .filter(value -> value.startsWith("ew.paramNameValuePairs.")).collect(java.util.stream.Collectors.toList());
            check(properties.size() == 2, "exact two outer role-list ParameterMappings");
            List<Object> actual = new ArrayList<>();
            for (String property : properties) actual.add(first.hasAdditionalParameter(property)
                ? first.getAdditionalParameter(property) : queryMapper.newMetaObject(parameters).getValue(property));
            check(expected.equals(actual), "exact ordered outer CSV/list role values; inner scope cannot satisfy this");
            String outer = context.getSelectCond().getSqlSegment().replace(String.valueOf((char) 96), "")
                .toLowerCase(java.util.Locale.ROOT).replaceAll("\\s+", "");
            String placeholders = properties.stream().map(value -> "#{" + value.toLowerCase(java.util.Locale.ROOT) + "}")
                .collect(java.util.stream.Collectors.joining(","));
            check(outer.contains("role_idin(" + placeholders + ")"), "outer IN field uses exact role-list ParameterMappings");
            org.apache.ibatis.mapping.BoundSql repeated = mapped.getBoundSql(parameters);
            List<String> again = repeated.getParameterMappings().stream()
                .map(org.apache.ibatis.mapping.ParameterMapping::getProperty)
                .filter(value -> value.startsWith("ew.paramNameValuePairs.")).collect(java.util.stream.Collectors.toList());
            List<Object> values = new ArrayList<>();
            for (String property : again) values.add(repeated.hasAdditionalParameter(property)
                ? repeated.getAdditionalParameter(property) : queryMapper.newMetaObject(parameters).getValue(property));
            check(properties.equals(again) && expected.equals(values) && first.getSql().equals(repeated.getSql())
                && context.getSelectCond() == select && context.getDatacontext().get("_scopedAdminQuery") == scope,
                "repeat exact outer role-list mappings values SQL and Q1 scope");
        }
    }

    private static void queryBoundSql(String statement, cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context,
        boolean scoped) {
        Object select = context.getSelectCond();
        Object projection = context.getDatacontext().get("_scopedAdminQuery");
        java.util.Map<String, Object> parameters = new java.util.HashMap<>();
        parameters.put("ctx", context);
        parameters.put("ew", select);
        org.apache.ibatis.mapping.MappedStatement mapped = queryMapper.getMappedStatement(
            "cn.ibizlab.core.authorization.mapper.SysRoleMemberMapper." + statement, false);
        org.apache.ibatis.mapping.BoundSql first = mapped.getBoundSql(parameters);
        check(context.getSelectCond() == select && context.getDatacontext().get("_scopedAdminQuery") == projection,
            "BoundSql consumes stable native materialization");
        org.apache.ibatis.mapping.BoundSql repeated = mapped.getBoundSql(parameters);
        check(first.getSql().equals(repeated.getSql()), "repeat BoundSql SQL identity");
        check(first.getSql().contains("SELECT scoped.* FROM (") == scoped, "actual mapper scoped versus internal branch");
        List<Object> values = new ArrayList<>();
        List<String> properties = new ArrayList<>();
        for (org.apache.ibatis.mapping.ParameterMapping parameter : first.getParameterMappings()) {
            String property = parameter.getProperty();
            properties.add(property);
            values.add(first.hasAdditionalParameter(property) ? first.getAdditionalParameter(property)
                : queryMapper.newMetaObject(parameters).getValue(property));
        }
        check(properties.equals(repeated.getParameterMappings().stream().map(
            org.apache.ibatis.mapping.ParameterMapping::getProperty).collect(java.util.stream.Collectors.toList())),
            "repeat BoundSql parameter mappings");
        if (scoped) {
            ScopedOrganizationAdminPolicy.QueryScope scope = (ScopedOrganizationAdminPolicy.QueryScope) projection;
            if (scope.isAdministrative()) {
                check(first.getSql().contains("SYS_GRANTED_AUTHORITY scoped_grant")
                    && values.contains(scope.getActorId()) && values.contains(scope.getGrant())
                    && values.contains(scope.getOrganizationId()), "actual bound live admission and organization");
            }
            if (!scope.isGlobal()) check(values.contains(scope.getDc()), "actual bound tenant");
            if (scope.getPersonId() != null) check(values.contains(scope.getPersonId()), "actual bound self selector");
            for (String role : scope.getRoleIds()) check(values.contains(role), "actual bound normalized role selector");
            for (String key : new String[] {"member_uid", "user_id", "role_id"})
                if (context.getDatacontext().containsKey(key)) check(values.contains(context.getDatacontext().get(key)),
                    "actual bound normalized " + key);
            for (Object value : values) if (value instanceof String && !((String) value).isEmpty())
                check(!first.getSql().contains((String) value), "bound values never become SQL text");
        } else check(values.contains(USER), "actual internal role-loading binding");
        if (statement.startsWith("search")) queryBoundSql("list" + statement.substring(6), context, scoped);
    }

    private static void denyUnmaterializedQuery(ScopedOrganizationAdminPolicy policy,
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context) {
        denyUnmaterializedQuery(policy, context, "SysRoleMember-FetchNav");
    }

    private static void denyUnmaterializedQuery(ScopedOrganizationAdminPolicy policy,
        cn.ibizlab.core.authorization.filter.SysRoleMemberSearchContext context, String action) {
        check(context.selectCond == null, "raw input starts unmaterialized");
        try { policy.prepareQuery(context, action); throw new AssertionError("raw input accepted"); }
        catch (org.springframework.security.access.AccessDeniedException expected) {
            check(context.selectCond == null, "raw input refused before native select-condition materialization");
        }
    }

    private static void rawQueryRefusals(ScopedOrganizationAdminPolicy policy, String action, String authority) {
        cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping mapping =
            new cn.ibizlab.api.mapping.apiSysRoleMemberFilterDTOMapping();
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO custom = queryDto(Collections.emptyMap());
        custom.setCustomCond("1=1");
        cn.ibizlab.api.dto.SysRoleMemberFilterDTO dataQuery = queryDto(Collections.emptyMap());
        dataQuery.setDataQueryList(Collections.singletonList("untrusted"));
        List<cn.ibizlab.api.dto.SysRoleMemberFilterDTO> inputs = new ArrayList<>(Arrays.asList(custom, dataQuery));
        for (cn.ibizlab.util.filter.QueryFilter unsafe : Arrays.asList(
            cn.ibizlab.util.filter.QueryFilter.createQuery().custom("1=1"),
            cn.ibizlab.util.filter.QueryFilter.createQuery().exist("id", "select 1"),
            cn.ibizlab.util.filter.QueryFilter.createQuery().notExist("id", "select 1"))) {
            cn.ibizlab.api.dto.SysRoleMemberFilterDTO nested = queryDto(Collections.emptyMap());
            nested.setFilter(cn.ibizlab.util.filter.QueryFilter.createQuery().eq("id", USER).or(unsafe));
            inputs.add(nested);
        }
        for (cn.ibizlab.api.dto.SysRoleMemberFilterDTO input : inputs)
            denyUnmaterializedQuery(policy, mapping.toDomain(input), action);
        check(inputs.size() == 5, authority + " raw custom/dataquery/nested filter refusals");
    }

    private static void denyQuery(Runnable query, java.util.concurrent.atomic.AtomicInteger searches, String label) {
        int before = searches.get();
        try { query.run(); throw new AssertionError(label); }
        catch (org.springframework.security.access.AccessDeniedException expected) {
            check(searches.get() == before, label + " denied before query");
        }
    }
`;
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: options.timeout ?? 180_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    command,
    args,
    status: result.status,
    signal: result.signal,
    error: result.error?.message ?? null,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function parseRuntimeClasspath({ root = workspace, unzipPath = 'unzip' } = {}) {
  const runtimeJar = resolve(root, 'runtime-jars/ibizlab-uaa-api.jar');
  const dependencies = resolve(root, 'runtime-analysis/extracted/ibizlab-uaa-api');
  const idx = runCommand(unzipPath, ['-p', runtimeJar, 'BOOT-INF/classpath.idx']);
  assert.equal(idx.status, 0, `Failed to read current UAA classpath.idx: ${idx.stderr}`);
  const names = [...idx.stdout.matchAll(/BOOT-INF\/lib\/([^"\n]+)"/g)].map(match => match[1]);
  assert.ok(names.length > 0, 'Current UAA classpath index is empty');
  const missing = names.filter(name => !fs.existsSync(join(dependencies, name)));
  assert.deepEqual(missing, [], 'Current UAA dependency extraction is incomplete');
  return {
    runtimeJar,
    classpathIndexSha256: sha256(Buffer.from(idx.stdout)),
    entries: names.map(name => join(dependencies, name)),
  };
}

function compileAndExecuteCandidate({ root = workspace, output, javaHome } = {}) {
  assert.ok(output && fs.existsSync(output), 'Prepared candidate output is required');
  const java = resolve(javaHome ?? join(root,
    '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk'));
  const javac = join(java, 'bin/javac');
  const javaBin = join(java, 'bin/java');
  assert.ok(fs.existsSync(javac), `Candidate JDK javac is missing: ${javac}`);
  assert.ok(fs.existsSync(javaBin), `Candidate JDK java is missing: ${javaBin}`);
  const privateRoot = join(output, 'java-execution');
  const currentStage = join(privateRoot, 'current');
  const currentOuter = join(currentStage, 'outer');
  const currentUser = join(currentStage, 'uaa-user');
  const currentCore = join(currentStage, 'uaa-core');
  const candidateClasses = join(privateRoot, 'candidate-classes');
  const harnessSource = join(privateRoot, 'harness-src');
  const harnessClasses = join(privateRoot, 'harness-classes');
  for (const dir of [currentOuter, currentUser, currentCore, candidateClasses,
    harnessSource, harnessClasses]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const unzipPath = '/usr/bin/unzip';
  const runtime = parseRuntimeClasspath({ root, unzipPath });
  const extractPatterns = [
    'BOOT-INF/classes/cn/**',
    'BOOT-INF/classes/net/**',
    'BOOT-INF/classes/org/**',
    'BOOT-INF/classes/com/**',
    'BOOT-INF/classes/mapper/**',
    'BOOT-INF/classes/static/**',
    'BOOT-INF/classes/liquibase/**',
    'BOOT-INF/classes/application*.yml',
    'BOOT-INF/classes/logback*.xml',
  ];
  const extractCurrent = (archive, target, nested = false) => {
    const patterns = nested ? ['cn/**', 'net/**', 'org/**', 'com/**'] : extractPatterns;
    const extracted = runCommand(unzipPath, [
      '-q', archive, ...patterns, '-d', target,
    ]);
    assert.ok([0, 11].includes(extracted.status),
      `Failed to extract current UAA classes: ${extracted.stderr}`);
    return nested ? target : join(target, 'BOOT-INF/classes');
  };
  const outerClasses = extractCurrent(runtime.runtimeJar, currentOuter);
  const userClasses = extractCurrent(
    resolve(root, 'runtime-analysis/extracted/ibizlab-uaa-api/uaa-user-2.0.0-SNAPSHOT.jar'),
    currentUser,
    true,
  );
  const coreClasses = extractCurrent(
    resolve(root, 'runtime-analysis/extracted/ibizlab-uaa-api/uaa-core-2.0.0-SNAPSHOT.jar'),
    currentCore,
    true,
  );
  const currentClassDirs = [outerClasses, userClasses, coreClasses];
  assert.ok(fs.existsSync(join(userClasses, 'cn/ibizlab/util/security/AuthPermissionEvaluator.class')));
  const classpath = [...currentClassDirs, ...runtime.entries].join(':');
  const candidateSourceRoot = join(output, 'source');
  const sourceFiles = candidateJavaPaths.map(path => join(candidateSourceRoot, path));
  for (const sourceFile of sourceFiles) assert.ok(fs.existsSync(sourceFile), sourceFile);
  const compile = runCommand(javac, [
    '-J-Xmx384m', '-J-XX:ActiveProcessorCount=2',
    '-proc:none', '-parameters', '-encoding', 'UTF-8', '-source', '8', '-target', '8',
    '-cp', classpath, '-d', candidateClasses, ...sourceFiles,
  ], { timeout: 300_000 });
  fs.writeFileSync(join(privateRoot, 'candidate-javac.stdout.private.log'), compile.stdout, { mode: 0o600 });
  fs.writeFileSync(join(privateRoot, 'candidate-javac.stderr.private.log'), compile.stderr, { mode: 0o600 });
  if (compile.status !== 0) {
    return {
      status: 'candidate-java-compile-failed',
      javaHome: java,
      runtime,
      compile,
      runtimeClassExecution: 'not-run',
      classpathOrder: [...currentClassDirs, ...runtime.entries],
    };
  }
  const harnessPath = join(harnessSource, 'ScopedAdminCandidateHarness.java');
  fs.writeFileSync(harnessPath, javaHarnessSource(), { flag: 'wx', mode: 0o600 });
  const harnessCompile = runCommand(javac, [
    '-J-Xmx384m', '-J-XX:ActiveProcessorCount=2',
    '-proc:none', '-encoding', 'UTF-8', '-source', '8', '-target', '8',
    '-cp', [candidateClasses, classpath].join(':'),
    '-d', harnessClasses, harnessPath,
  ], { timeout: 300_000 });
  fs.writeFileSync(join(privateRoot, 'harness-javac.stdout.private.log'), harnessCompile.stdout, { mode: 0o600 });
  fs.writeFileSync(join(privateRoot, 'harness-javac.stderr.private.log'), harnessCompile.stderr, { mode: 0o600 });
  if (harnessCompile.status !== 0) {
    return {
      status: 'candidate-harness-compile-failed',
      javaHome: java,
      runtime,
      compile,
      harnessCompile,
      runtimeClassExecution: 'not-run',
      classpathOrder: [harnessClasses, candidateClasses, ...currentClassDirs, ...runtime.entries],
    };
  }
  const execution = runCommand(javaBin, [
    '-Xmx256m', '-XX:ActiveProcessorCount=2',
    '-cp', [harnessClasses, candidateClasses, classpath].join(':'),
    'cn.ibizlab.core.authentication.service.impl.ScopedAdminCandidateHarness',
    join(candidateSourceRoot, paths.roleMemberMapper),
  ], { timeout: 180_000 });
  fs.writeFileSync(join(privateRoot, 'candidate-java.stdout.private.log'), execution.stdout, { mode: 0o600 });
  fs.writeFileSync(join(privateRoot, 'candidate-java.stderr.private.log'), execution.stderr, { mode: 0o600 });
  return {
    status: execution.status === 0 ? 'candidate-java-runtime-passed' : 'candidate-java-runtime-failed',
    javaHome: java,
    runtime,
    compile,
    harnessCompile,
    execution,
    runtimeClassExecution: execution.status === 0 ? 'passed' : 'failed',
    classpathOrder: [harnessClasses, candidateClasses, ...currentClassDirs, ...runtime.entries],
  };
}

function normalizeIdentity(identity) {
  return identity && {
    uid: identity.uid,
    personId: identity.personId,
    dc: identity.dc,
    organizationId: identity.organizationId,
  };
}

function identityValid(identity) {
  const value = normalizeIdentity(identity);
  return value && value.uid && value.personId && value.dc && value.organizationId
    && value.uid === value.personId && value.dc !== value.organizationId;
}

function newDecision({ identity, bindings, operation, target }) {
  if (!identityValid(identity) || !allowedActions.includes(operation)) return false;
  if (forbiddenActions.includes(operation) || target?.ownerTransfer) return false;
  if (!target || target.organizationId !== identity.organizationId
      || target.dc !== identity.dc) return false;
  if (target.memberUid && target.memberUid !== identity.personId) return false;
  return bindings.some(binding =>
    binding.enabled === 1
    && binding.memberType === 'inetOrgPerson'
    && binding.memberUid === identity.personId
    && binding.organizationId === identity.organizationId
    && binding.dc === identity.dc
    && binding.roleAuthority === roleAuthority);
}

function oldDecision({ identity, operation, target, superUser = false }) {
  if (superUser) return true;
  if (operation.startsWith('SysOrganization-Get') || operation === 'SysOrganization-FetchDefault') {
    return true;
  }
  return Boolean(identity && target && operation);
}

function executeScopedAdminMatrix() {
  const identity = {
    uid: 'synthetic-user-hash',
    personId: 'synthetic-user-hash',
    dc: 'synthetic-tenant-hash',
    organizationId: 'synthetic-organization-hash',
  };
  const binding = {
    memberType: 'inetOrgPerson',
    memberUid: identity.personId,
    organizationId: identity.organizationId,
    dc: identity.dc,
    roleAuthority,
    enabled: 1,
  };
  const own = { organizationId: identity.organizationId, dc: identity.dc };
  const foreign = { organizationId: 'foreign-organization-hash', dc: identity.dc };
  const otherTenant = { organizationId: identity.organizationId, dc: 'foreign-tenant-hash' };
  const cases = [
    ['own-read', 'SysOrganization-Get', own, true],
    ['own-create-member', 'SysMember-Create', own, true],
    ['own-update-member', 'SysMember-Update', own, true],
    ['own-remove-member', 'SysMember-Remove', own, true],
    ['foreign-read', 'SysOrganization-Get', foreign, false],
    ['foreign-update', 'SysMember-Update', foreign, false],
    ['global-role-create', 'SysRole-Create', own, false],
    ['owner-transfer', 'SysOrganization-Update', { ...own, ownerTransfer: true }, false],
    ['other-tenant', 'SysMember-Update', otherTenant, false],
    ['missing-identity', 'SysMember-Create', own, false, { ...identity, personId: '' }],
    ['malformed-identity', 'SysMember-Create', own, false, { ...identity, dc: identity.organizationId }],
    ['forged-association', 'SysMember-Update', { ...own, memberUid: 'other-person-hash' }, false],
  ];
  const results = cases.map(([name, operation, target, expected, identityOverride]) => {
    const candidate = newDecision({
      identity: identityOverride ?? identity,
      bindings: [binding],
      operation,
      target,
    });
    const legacy = oldDecision({ identity: identityOverride ?? identity, operation, target });
    return { name, operation, legacy, candidate, expected, pass: candidate === expected };
  });
  const revoked = newDecision({ identity, bindings: [{ ...binding, enabled: 0 }],
    operation: 'SysMember-Update', target: own });
  results.push({ name: 'same-token-revocation', operation: 'SysMember-Update',
    legacy: true, candidate: revoked, expected: false, pass: revoked === false });
  return {
    contract: 'native-scoped-admin-old-new-execution-v1',
    status: results.every(result => result.pass) ? 'candidate-matrix-passed' : 'candidate-matrix-failed',
    runtimeClassExecution: false,
    results,
  };
}

export {
  allowedActions,
  applyTextPatches,
  baselineManifest,
  candidatePatches,
  compileAndExecuteCandidate,
  executeScopedAdminMatrix,
  forbiddenActions,
  javaHarnessSource,
  prepareCandidate,
  policySource,
  roleMemberQueries,
  sourceContractFacts,
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: { output: { type: 'string' } },
  });
  assert.ok(values.output, '--output is required');
  const receipt = prepareCandidate({ output: resolve(values.output) });
  const matrix = executeScopedAdminMatrix();
  write(resolve(values.output), 'matrix.json', Buffer.from(`${JSON.stringify(matrix, null, 2)}\n`));
  const javaExecution = compileAndExecuteCandidate({ output: resolve(values.output) });
  receipt.runtimeClassExecution = {
    status: javaExecution.runtimeClassExecution,
    javaHome: javaExecution.javaHome,
    classpathOrder: javaExecution.classpathOrder,
  };
  fs.writeFileSync(join(resolve(values.output), 'candidate-manifest.json'),
    `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600 });
  write(resolve(values.output), 'java-execution.json',
    Buffer.from(`${JSON.stringify({
      status: javaExecution.status,
      runtimeClassExecution: javaExecution.runtimeClassExecution,
      javaHome: javaExecution.javaHome,
      classpathOrder: javaExecution.classpathOrder,
      compile: {
        status: javaExecution.compile.status,
        stderr: javaExecution.compile.stderr,
      },
      harnessCompile: javaExecution.harnessCompile && {
        status: javaExecution.harnessCompile.status,
        stderr: javaExecution.harnessCompile.stderr,
      },
      execution: javaExecution.execution && {
        status: javaExecution.execution.status,
        stdout: javaExecution.execution.stdout,
        stderr: javaExecution.execution.stderr,
      },
    }, null, 2)}\n`));
  console.log(JSON.stringify({
    status: receipt.status,
    matrix: matrix.status,
    roleAuthority,
    productionWrites: receipt.writes.productionSource,
    runtimeClassExecution: javaExecution.runtimeClassExecution,
    javaExecution: javaExecution.status,
  }, null, 2));
}
