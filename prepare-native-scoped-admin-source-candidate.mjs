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
  personResource: 'uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysPersonResource.java',
  roleMemberDomain:
    'uaa-core/src/main/java/cn/ibizlab/core/authorization/domain/SysRoleMember.java',
  roleMemberDto: 'uaa-core/src/main/java/cn/ibizlab/api/dto/SysRoleMemberDTO.java',
  roleMemberMapper:
    'uaa-core/src/main/resources/mapper/authorization/SysRoleMember/SysRoleMemberMapper.xml',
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

const candidateJavaPaths = [
  paths.policy,
  paths.evaluator,
  paths.authUser,
  paths.organizationResource,
  paths.roleMemberResource,
  paths.organizationalRoleResource,
  paths.personResource,
  paths.roleMemberDomain,
  paths.roleMemberDto,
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
import cn.ibizlab.core.ad.domain.SysOrganization;
import cn.ibizlab.core.ad.domain.SysOrganizationalRole;
import cn.ibizlab.core.ad.domain.SysPerson;
import cn.ibizlab.core.ad.service.SysMemberService;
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
    public static final String ROLE_AUTHORITY = "${roleAuthority}";
    private static final Set<String> ALLOWED = new HashSet<>(Arrays.asList(
${allowedActions.map(action => `        "${action}"`).join(',\n')}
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
    private SysRoleService sysRoleService;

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
            return false;
        }
        AuthenticationUser user = (AuthenticationUser) authentication.getPrincipal();
        String action = normalize(permission);
        if (user.isSuperUser() || user.isApiUser() || !ALLOWED.contains(action)
            || !hasGrant(authentication, action) || hasMalformedIdentity(user)) {
            return false;
        }
        if (isForbiddenRoleMutation(action, target)) {
            return false;
        }
        Object persisted = resolveTarget(target);
        if (target instanceof IEntity && ((IEntity) target).get("id") != null && persisted == null) {
            return false;
        }
        String targetOrg = targetOrganization(persisted != null ? persisted : target);
        if (ObjectUtils.isEmpty(targetOrg) || !targetOrg.equals(user.getOrganizationId())) {
            return false;
        }
        String targetDc = targetDc(persisted != null ? persisted : target);
        if (!sameOptional(user.getDc(), targetDc)) {
            return false;
        }
        if (!samePersistedAssociation(target, persisted, user)) {
            return false;
        }
        SysRoleMemberSearchContext context = new SysRoleMemberSearchContext();
        context.getDatacontext().put("member_uid", user.getUserid());
        List<SysRoleMember> bindings = sysRoleMemberService.listRoleByPersonId(context);
        return bindings.stream().anyMatch(binding ->
            "inetOrgPerson".equals(binding.getMemberType())
                && user.getUserid().equals(binding.getMemberUid())
                && ROLE_AUTHORITY.equals(binding.getRoleAuthority())
                && sameOptional(user.getDc(), binding.getDc())
                && user.getOrganizationId().equals(binding.getOrganizationId())
                && Integer.valueOf(1).equals(binding.getEnabled()));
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
        String type = target.getClass().getSimpleName();
        if ("SysOrganization".equals(type)) return sysOrganizationService.getById(String.valueOf(id));
        if ("SysMember".equals(type)) return sysMemberService.getById(String.valueOf(id));
        if ("SysOrganizationalRole".equals(type)) return sysOrganizationalRoleService.getById(String.valueOf(id));
        if ("SysPerson".equals(type)) return sysPersonService.getById(String.valueOf(id));
        if ("SysRoleMember".equals(type)) return sysRoleMemberService.getById(String.valueOf(id));
        return null;
    }

    private boolean samePersistedAssociation(Object target, Object persisted, AuthenticationUser user) {
        if (!(target instanceof IEntity)) return false;
        IEntity input = (IEntity) target;
        IEntity stored = persisted instanceof IEntity ? (IEntity) persisted : null;
        if (stored == null) {
            Object inputPerson = input.get("person_id");
            if (inputPerson == null) inputPerson = input.get("personId");
            return inputPerson == null || user.getUserid().equals(String.valueOf(inputPerson));
        }
        for (String field : new String[] {"person_id", "member_uid", "member_type", "role_id"}) {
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
            if (value == null && "SysOrganization".equals(target.getClass().getSimpleName())) {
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
  return [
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
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(#dto,'uaa-SysOrganization-All')")\n`
            + '   @PostMapping({"sys_organizations/all"})\n',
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
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(this.sysRoleMemberService.get(#id),'uaa-SysRoleMember-Member')")\n`
            + '   @PostMapping({"sys_role_members/{id}/member"})\n',
        },
        {
          anchor: '   @PostMapping({"sys_role_members/listbyroleids"})\n',
          replacement: `   @PreAuthorize("hasAnyAuthority('ROLE_SUPERADMIN') or hasPermission(#dto,'uaa-SysRoleMember-ListByRoleIds')")\n`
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

function prepareCandidate({ root = workspace, output }) {
  assert.ok(output, 'A private output path is required');
  assert.equal(dirname(resolve(output)), join(root, '.artifacts'),
    'Candidate output must be a new private .artifacts child');
  assert.ok(!fs.existsSync(output), 'Candidate output must not already exist');
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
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
      reason: 'No local Java compiler/Maven executable is available; live runtime remains unchanged.',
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

    public static void main(String[] args) throws Exception {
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

        SysOrganization own = new SysOrganization().setId(OWN_ORG).setDc(TENANT);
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
    '-proc:none', '-encoding', 'UTF-8', '-source', '8', '-target', '8',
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
    '-cp', [harnessClasses, candidateClasses, classpath].join(':'),
    'cn.ibizlab.core.authentication.service.impl.ScopedAdminCandidateHarness',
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
  prepareCandidate,
  policySource,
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
