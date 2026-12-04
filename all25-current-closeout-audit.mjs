#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const scriptsRoot = path.dirname(fileURLToPath(import.meta.url));
const workspaceDefault = path.resolve(scriptsRoot, '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export const TASK_IDS = Object.freeze([
  'F06', 'M01', 'M02', 'M03', 'M04',
  'A01', 'A02', 'A03', 'A04',
  'B01', 'B02', 'B03', 'B04',
  'L01', 'L02', 'L03',
  'D01', 'D02', 'D03',
  'K01', 'K02', 'K03',
  'O01', 'O02', 'O03',
]);

export const EXPECTED_STATUSES = Object.freeze({
  F06: 'PARTIAL',
  M01: 'ACTIVE',
  M02: 'ACTIVE',
  M03: 'ACTIVE',
  M04: 'OPEN',
  A01: 'PARTIAL',
  A02: 'BLOCKED',
  A03: 'BLOCKED',
  A04: 'PARTIAL',
  B01: 'PARTIAL',
  B02: 'PARTIAL',
  B03: 'PARTIAL',
  B04: 'PARTIAL',
  L01: 'PARTIAL',
  L02: 'PARTIAL',
  L03: 'PARTIAL',
  D01: 'PARTIAL',
  D02: 'PARTIAL',
  D03: 'PARTIAL',
  K01: 'PARTIAL',
  K02: 'PARTIAL',
  K03: 'OPEN',
  O01: 'OPEN',
  O02: 'PARTIAL',
  O03: 'OPEN',
});

export const EXPECTED_COUNTS = Object.freeze({
  PARTIAL: 16,
  ACTIVE: 3,
  OPEN: 4,
  BLOCKED: 2,
});

export const RECORD_PATH = 'scripts/records/all25-current-closeout-audit-20261204-r60.json';
export const TASK_SOURCE = 'scripts/docs/ALL-TASKS-20261111.md';
export const ROUND_RECORDS = Object.freeze([
  'scripts/records/aibiz-multiagent-progress-20261130-r21.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r22.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r23.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r24.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r25.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r26.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r27.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r28.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r29.json',
  'scripts/records/aibiz-multiagent-progress-20261130-r30.json',
  'scripts/records/aibiz-multiagent-progress-20261201-r31.json',
  'scripts/records/aibiz-multiagent-progress-20261201-r32.json',
  'scripts/records/aibiz-multiagent-progress-20261201-r33.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r34.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r35.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r36.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r37.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r38.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r39.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r40.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r41.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r42.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r43.json',
  'scripts/records/aibiz-multiagent-progress-20261202-r44.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r45.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r46.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r47.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r48.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r49.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r50.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r51.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r52.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r53.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r54.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r55.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r56.json',
  'scripts/records/aibiz-multiagent-progress-20261203-r57.json',
  'scripts/records/aibiz-multiagent-progress-20261204-r58.json',
  'scripts/records/aibiz-multiagent-progress-20261204-r59.json',
  'scripts/records/aibiz-multiagent-progress-20261204-r60.json',
]);

const EVIDENCE_PATHS = Object.freeze({
  F06: ['scripts/docs/F06-CONFIG-POLICY-AUDIT-20261130.md'],
  M01: ['scripts/docs/ALL25-PROGRESS-20261130-R30.md', 'scripts/docs/MODELING-NATIVE-PROVISIONING-20261202.md'],
  M02: ['scripts/docs/ALL25-PROGRESS-20261202-R35.md', 'scripts/m02-current-owned-next-steps.md',
    'scripts/docs/MODELING-NATIVE-PROVISIONING-20261202.md'],
  M03: ['scripts/docs/OWNED-RUNTIME-BLOCKERS-20261115.md'],
  M04: ['scripts/docs/M04-NATIVE-BOOTSTRAP-PREFLIGHT-20261202.md',
    'scripts/docs/MODELING-NATIVE-PROVISIONING-20261202.md'],
  A01: ['scripts/docs/ALL25-PROGRESS-20261129-R9.md'],
  A02: ['scripts/docs/ALL25-PROGRESS-20261130-R27.md'],
  A03: ['scripts/docs/ALL25-PROGRESS-20261130-R27.md', 'scripts/docs/A03-BACKGROUND-LIFECYCLE-20261202.md',
    'scripts/docs/A03-MANUAL-TRANSACTION-20261202.md', 'scripts/docs/A03-TEST-EXECUTE-OWNERSHIP-20261203.md',
    'scripts/docs/A03-DELOGIC-SESSION-OWNERSHIP-20261203.md',
    'scripts/docs/A03-CURRENT-SERVLET-TRANSACTIONS-20261203.md',
    'scripts/docs/A03-ABANDONED-REQUEST-TRANSACTIONS-20261203.md',
    'scripts/docs/A03-REQUEST-TRANSACTION-CLEANUP-20261203.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R49.md'],
  A04: ['scripts/docs/ALL25-PROGRESS-20261130-R26.md'],
  B01: ['scripts/docs/ALL25-PROGRESS-20261201-R33.md', 'scripts/docs/ALL25-PROGRESS-20261202-R35.md',
    'scripts/docs/B01-ADDON-READ-COUNTERS-20261202.md',
    'scripts/docs/B01-ADDON-CREATE-COMPATIBILITY-20261203.md',
    'scripts/docs/B01-ADDON-SETTINGS-UI-20261203.md', 'scripts/docs/B01-ADDON-UI-NATIVE-BRIDGE-20261203.md'],
  B02: ['scripts/docs/ALL25-FOLLOWUP-20261128.md'],
  B03: ['scripts/docs/ALL25-PROGRESS-20261201-R33.md'],
  B04: ['scripts/docs/M04-NATIVE-BOOTSTRAP-PREFLIGHT-20261202.md',
    'scripts/docs/MODELING-NATIVE-PROVISIONING-20261202.md'],
  L01: ['scripts/docs/ALL25-PROGRESS-20261130-R29.md', 'scripts/docs/L01-BUSINESS-LOCALE-20261202.md',
    'scripts/docs/L01-NUMERIC-UNIT-20261202.md', 'scripts/docs/L01-NATIVE-SOURCE-UI-20261202.md',
    'scripts/docs/L01-NATIVE-LOADING-LIFECYCLE-20261203.md',
    'scripts/docs/L01-CUSTOMER-GRID-NATIVE-20261203.md',
    'scripts/docs/L01-MOBILE-FILTER-20261203.md', 'scripts/docs/ALL25-PROGRESS-20261203-R49.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R50.md', 'scripts/docs/ALL25-PROGRESS-20261203-R51.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R52.md', 'scripts/docs/ALL25-PROGRESS-20261203-R53.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R54.md', 'scripts/docs/ALL25-PROGRESS-20261203-R55.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R56.md', 'scripts/docs/ALL25-PROGRESS-20261203-R57.md',
    'scripts/docs/ALL25-PROGRESS-20261204-R58.md', 'scripts/docs/ALL25-PROGRESS-20261204-R59.md',
    'scripts/docs/ALL25-PROGRESS-20261204-R60.md'],
  L02: ['scripts/docs/ALL25-PROGRESS-20261130-R22.md', 'scripts/docs/L01-BUSINESS-LOCALE-20261202.md',
    'scripts/docs/L01-NUMERIC-UNIT-20261202.md', 'scripts/docs/L01-NATIVE-SOURCE-UI-20261202.md',
    'scripts/docs/L01-NATIVE-LOADING-LIFECYCLE-20261203.md',
    'scripts/docs/L01-CUSTOMER-GRID-NATIVE-20261203.md',
    'scripts/docs/L01-MOBILE-FILTER-20261203.md',
    'scripts/docs/L02-SHARED-COMPONENTS-CLOSURE-20261203.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R49.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R50.md',
    'scripts/docs/L02-LINKED-CANDIDATE-20261203.md', 'scripts/docs/ALL25-PROGRESS-20261203-R51.md',
    'scripts/docs/L02-MODULE-PRESERVATION-20261203.md', 'scripts/docs/ALL25-PROGRESS-20261203-R52.md',
    'scripts/docs/L02-STAR-RESOLUTION-20261203.md', 'scripts/docs/L02-FORWARDING-MAPS-20261203.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R53.md', 'scripts/docs/ALL25-PROGRESS-20261203-R54.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R55.md', 'scripts/docs/ALL25-PROGRESS-20261203-R56.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R57.md', 'scripts/docs/ALL25-PROGRESS-20261204-R58.md',
    'scripts/docs/ALL25-PROGRESS-20261204-R59.md', 'scripts/docs/ALL25-PROGRESS-20261204-R60.md'],
  L03: ['scripts/docs/ALL25-PROGRESS-20261130-R23.md'],
  D01: ['scripts/docs/DELIVERY-CLOSEOUT-20261123.md', 'scripts/docs/K01-RECURSIVE-CLOSURE-20261202.md',
    'scripts/docs/K01-MAVEN-CLOSURE-20261202.md', 'scripts/docs/K01-EXACT-PLATFORM-INPUTS-20261202.md'],
  D02: ['scripts/docs/ALL25-PROGRESS-20261130-R22.md', 'scripts/docs/ALL25-PROGRESS-20261203-R49.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R50.md', 'scripts/docs/ALL25-PROGRESS-20261203-R51.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R52.md', 'scripts/docs/ALL25-PROGRESS-20261203-R53.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R54.md', 'scripts/docs/ALL25-PROGRESS-20261203-R55.md',
    'scripts/docs/ALL25-PROGRESS-20261203-R56.md', 'scripts/docs/ALL25-PROGRESS-20261203-R57.md',
    'scripts/docs/ALL25-PROGRESS-20261204-R58.md', 'scripts/docs/ALL25-PROGRESS-20261204-R59.md',
    'scripts/docs/ALL25-PROGRESS-20261204-R60.md'],
  D03: ['scripts/docs/D03-VERSION-RUNTIME-AUDIT-20261130.md'],
  K01: ['scripts/docs/ALL25-PROGRESS-20261130-R24.md', 'scripts/docs/K01-RECURSIVE-CLOSURE-20261202.md',
    'scripts/docs/K01-MAVEN-CLOSURE-20261202.md', 'scripts/docs/K01-EXACT-PLATFORM-INPUTS-20261202.md'],
  K02: ['scripts/docs/ALL25-PROGRESS-20261130-R24.md'],
  K03: ['scripts/docs/ALL25-PROGRESS-20261130-R24.md'],
  O01: ['scripts/docs/O01-OFFLINE-REBUILD-AUDIT-20261130.md'],
  O02: ['scripts/docs/O02-O03-CURRENT-RESOURCE-AUDIT-20261130.md'],
  O03: ['scripts/docs/O02-O03-CURRENT-RESOURCE-AUDIT-20261130.md'],
});

const BLOCKERS = Object.freeze({
  F06: '组织管理员、跨租户个人目录策略、撤权和当前运行字节仍未闭合。',
  M01: '当前成员/中心数据为空或服务契约失败，合法非空中心导航与完整工作流仍未验收。',
  M02: '当前身份没有合法开发根，原生创建被拒；五实体 CRUD、初始化来源和读回未闭合。',
  M03: '保存局部回执伴随浏览器错误/守卫请求失败，八种编辑器组合和完整 CRUD 未闭合。',
  M04: 'viewer 非空数据、完整布局导航、负向写入和 48 行角色矩阵未执行。',
  A01: '完整当前维护源码绑定和 36 条 typed/null/empty/numeric 根 HTTP 仍未验收。',
  A02: '权威 WXMP 刷新、能力撤权、同 token 多节点事务可见性与延迟未部署验证。',
  A03: '请求归属清理已通过 195 项 JVM 和 64 次隔离 HTTP；真实身份业务、共享部署、未知结果持久恢复及工作线程退出策略仍未闭合。',
  A04: 'Cloud 下游、最小服务 scope、密钥轮换及 LB 多节点仍缺当前运行证据。',
  B01: '初始化 UI/API 源码和控制集成已验证；共享加载、真实设置 HTTP/浏览器、完整 Create/知识分享及全角色业务仍未闭合。',
  B02: '73 插件角色/生命周期、当前模板转义、物理副作用和完整清理矩阵仍未闭合。',
  B03: '受限组织管理员、完整角色矩阵及独立 Modeling/Data Model 能力仍未闭合。',
  B04: 'Data Model/Modeling IDE 原生 CRUD、宿主集成和独立 IDE 实时日志未验收。',
  L01: 'jsPDF 局部 v4 全摘要比较及新模块 85–87 原始结构比较通过；完整构建、分页/筛选运行字节及双语业务未闭合。',
  L02: '已认证120个模块/15批，真实96MiB最终认证与公开续跑接口均通过；1281模块及完整194来源、目标转换、JS/CSS和插件/IDE发布未闭合。',
  L03: '真实 DTO mapper/序列化、认证 API、嵌套目标和角色读回仍失败或缺失。',
  D01: '12 组件递归来源、依赖、工具链和完整构建未闭合。',
  D02: '当前源码到 build、image、mount 和非空 served HTTP 的全链路未闭合。',
  D03: '未挂载源码、缓存、动态配置、构建等价和 served HTTP 输入仍未闭合。',
  K01: '23 个 catalog 的安装 revision、来源真实性、传递许可/依赖和宿主闭包未闭合。',
  K02: '原生 marketplace 注册、合并、重载、资源和权限读回仍未执行。',
  K03: '原生 marketplace 更新、运行重载、失败回滚和业务关系读回仍未执行。',
  O01: '干净主机、固定工具链、递归依赖和全 12 组件离线重放仍缺失。',
  O02: '整栈备份/恢复、迁移/回滚及数据、模型、配置一致性仍未验收。',
  O03: '完整共享发布范围、书面窗口、多角色回归和精确失败恢复仍未闭合。',
});

const NEXT_GATES = Object.freeze({
  F06: '补受限组织管理员、个人目录共享/撤权和当前运行字节读回。',
  M01: '建立合法非空中心与成员数据，完成双语视口、切换、拒写和清理。',
  M02: '取得合法开发/中心管理员身份，完成五实体原生 CRUD、跨中心拒绝和读回。',
  M03: '修复真实 guard/500，重跑八种编辑器组合、持久化、新会话和只读拒写。',
  M04: '建立自有非空 viewer/no-access 数据，执行完整 48 格矩阵及跨根清理。',
  A01: '以当前源码快照重跑 12 absent 与 36 typed 根 HTTP，并绑定物理快照。',
  A02: '部署候选并验证同 token、撤权传播、多节点事务可见性和延迟。',
  A03: '审查动态调用兼容性及未知结果恢复/工作线程退出策略，再补真实角色共享业务和受控部署验收。',
  A04: '配置自有 Cloud client，验证 scope、下游、轮换、撤销和多节点读回。',
  B01: '验证共享模型/API及设置命令的真实 HTTP/浏览器拒写、初始化和编辑读回，再补完整 Create、分享和多角色生命周期。',
  B02: '发布当前模板/插件字节，完成 73 插件角色、转义、拒写和清理矩阵。',
  B03: '补受限组织管理员和完整角色矩阵，独立验收 Modeling/Data Model。',
  B04: '用正常账号完成原生模型 CRUD、IDE 集成、实时日志和断线恢复。',
  L01: '核对实际成功批次与后续受保护续跑输入，再完成静态审计、完整构建及当前双语浏览器流程。',
  L02: '从已认证r5的batch15检查点审查并执行有界当前版本续跑；保留历史拒绝/OOM，完成1401模块、194名称来源及发布验收。',
  L03: '补权威 DTO 字段和 nested 目标，完成 mapper/API/角色 HTTP 读回。',
  D01: '闭合 12 组件递归来源、工具链、依赖、构建产物和完整重建。',
  D02: '逐组件绑定 current source、build bytes、image、mount 与非空 HTTP bytes。',
  D03: '补所有 mount/cache/启动复制/动态输入，并绑定 served bytes 等价。',
  K01: '为 23 catalog 绑定 exact revision、LICENSE、递归依赖和宿主源码。',
  K02: '在自有 marketplace 中执行注册/合并/重载、资源权限读回和清理。',
  K03: '执行原生 marketplace 更新、失败恢复、回滚和业务关系/权限读回。',
  O01: '在 disposable clean host 断网重建全组件并留存启动、served-byte 和 smoke。',
  O02: '在独占恢复目标验证整栈 schema/model/resource/权限读回和回滚。',
  O03: '审查完整发布输入和窗口，执行多角色回归、失败恢复、回滚和再发布。',
});

function assertTaskIds(ids, label = 'task rows') {
  assert.equal(ids.length, TASK_IDS.length, `${label} must contain exactly 25 rows`);
  assert.deepEqual([...new Set(ids)].sort(), [...TASK_IDS].sort(), `${label} IDs must match the 25-parent set`);
}

export function parseAllTasks(markdown) {
  assert.equal(typeof markdown, 'string');
  const rows = [];
  const pattern = /^\|\s*(F06|M0[1-4]|A0[1-4]|B0[1-4]|L0[1-3]|D0[1-3]|K0[1-3]|O0[1-3])\s*\|\s*([A-Z]+)\s*\|\s*(.*?)\s*$/gm;
  for (const match of markdown.matchAll(pattern)) {
    rows.push({ id: match[1], status: match[2], description: match[3] });
  }
  assertTaskIds(rows.map(row => row.id), 'ALL-TASKS checkpoint');
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  for (const id of TASK_IDS) {
    assert.equal(byId[id].status, EXPECTED_STATUSES[id], `${id} status drift`);
    assert.ok(byId[id].description.length > 20, `${id} evidence description is empty`);
  }
  const counts = Object.fromEntries(Object.keys(EXPECTED_COUNTS)
    .map(status => [status, rows.filter(row => row.status === status).length]));
  assert.deepEqual(counts, EXPECTED_COUNTS, 'ALL-TASKS status counts drift');
  assert.equal(rows.some(row => row.status === 'VERIFIED'), false,
    'A VERIFIED parent row must not be introduced by this closeout audit');
  return { rows, byId, counts };
}

function readBinding(root, relativePath) {
  const absolute = path.join(root, relativePath);
  const bytes = fs.readFileSync(absolute);
  return { path: relativePath, bytes: bytes.length, sha256: sha256(bytes) };
}

function inspectRoundRecord(root, relativePath) {
  const binding = readBinding(root, relativePath);
  const value = JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
  const remainingParents = value.remainingParents ?? value.parentCount;
  assert.equal(remainingParents, 25, `${relativePath}: parent count drift`);
  assert.deepEqual(value.parentStatus, EXPECTED_COUNTS, `${relativePath}: parentStatus drift`);
  assert.deepEqual(value.closedParents, [], `${relativePath}: closedParents must remain empty`);
  const boundaries = value.boundaries ?? {};
  const all25Accepted = value.all25Accepted ?? boundaries.all25Accepted;
  assert.equal(all25Accepted, false, `${relativePath}: all25Accepted drift`);
  const r33 = relativePath.endsWith('r33.json');
  const r34 = relativePath.endsWith('r34.json');
  const ownedBusinessRound = relativePath.endsWith('r32.json') || r33;
  for (const key of [
    'dockerCreateRequests', 'dockerRecreateRequests', 'imagePullRequests',
    'sharedRestartRequests', 'sharedReloadRequests',
    'sharedCacheFlushes', 'sharedBrokerPublishes', 'cloudOperations',
  ]) {
    assert.equal(boundaries[key] ?? 0, 0, `${relativePath}: ${key} must be zero`);
  }
  if (ownedBusinessRound) {
    assert.equal(boundaries.sharedDatabaseWrites, true,
      `${relativePath}: owned role matrix must record its database writes`);
    assert.equal(boundaries.ownedBusinessRowsCleaned, !r33,
      `${relativePath}: owned role matrix cleanup state drift`);
    if (r33) assert.equal(boundaries.retainedKanbanFixture, true,
      `${relativePath}: failed Kanban cleanup must remain explicit`);
  } else {
    assert.equal(boundaries.sharedDatabaseWrites ?? 0, 0,
      `${relativePath}: sharedDatabaseWrites must be zero`);
  }
  if (r34) {
    assert.equal(boundaries.sharedDatabaseWrites ?? 0, 0,
      `${relativePath}: inventory round must not claim shared database writes`);
    assert.equal(boundaries.ownedBusinessRowsCleaned ?? false, false,
      `${relativePath}: inventory round cannot claim cleanup`);
  }
  assert.equal(boundaries.historicalReceiptsOverwritten, false,
    `${relativePath}: historicalReceiptsOverwritten drift`);
  if ('networkDownloads' in boundaries) assert.equal(boundaries.networkDownloads, 0);
  return {
    ...binding,
    status: value.status,
    parentStatus: value.parentStatus,
    deliveryIds: (value.deliveries ?? []).flatMap(delivery => delivery.items ?? []),
    boundaries: {
      dockerOperations: 0,
      sharedWrites: 0,
      cloudOperations: 0,
      sharedDatabaseWrites: ownedBusinessRound ? 1 : 0,
      ownedBusinessRowsCleaned: ownedBusinessRound ? boundaries.ownedBusinessRowsCleaned === true : false,
      historicalReceiptsOverwritten: false,
      networkDownloads: boundaries.networkDownloads ?? 0,
    },
  };
}

function evidenceBinding(root, id) {
  const paths = EVIDENCE_PATHS[id];
  assert.ok(paths?.length, `${id}: recent evidence mapping missing`);
  return paths.map(relativePath => ({
    ...readBinding(root, relativePath),
    classification: 'current-checkpoint-context',
    acceptedAsClosure: false,
  }));
}

function publicParent(row, evidence) {
  return {
    id: row.id,
    status: row.status,
    evidence: evidence.map(item => ({
      path: item.path,
      bytes: item.bytes,
      sha256: item.sha256,
      acceptedAsClosure: false,
    })),
    blocker: BLOCKERS[row.id],
    nextGate: NEXT_GATES[row.id],
    closure: {
      accepted: false,
      historicalReceiptPromotion: false,
      sourceTestPromotion: false,
      emptyHttpPromotion: false,
      currentRuntimeReadback: false,
    },
  };
}

export function buildAudit({ root = workspaceDefault } = {}) {
  root = path.resolve(root);
  const taskBinding = readBinding(root, TASK_SOURCE);
  const tasks = parseAllTasks(fs.readFileSync(path.join(root, TASK_SOURCE), 'utf8'));
  const rounds = ROUND_RECORDS.map(relativePath => inspectRoundRecord(root, relativePath));
  const parents = TASK_IDS.map(id => {
    const row = tasks.byId[id];
    const evidence = evidenceBinding(root, id);
    assert.ok(BLOCKERS[id] && NEXT_GATES[id], `${id}: blocker/next gate missing`);
    return publicParent(row, evidence);
  });
  assertTaskIds(parents.map(parent => parent.id), 'audit parents');
  const statusCounts = Object.fromEntries(Object.keys(EXPECTED_COUNTS)
    .map(status => [status, parents.filter(parent => parent.status === status).length]));
  assert.deepEqual(statusCounts, EXPECTED_COUNTS);
  const sourceBindings = [
    taskBinding,
    ...rounds.map(round => ({ path: round.path, bytes: round.bytes, sha256: round.sha256 })),
    ...parents.flatMap(parent => parent.evidence),
  ];
  const uniqueBindings = [...new Map(sourceBindings.map(binding => [binding.path, binding])).values()];
  const report = {
    contract: 'all25-current-closeout-audit-v1',
    auditedOn: '2026-12-04',
    timezone: 'America/New_York',
    status: 'REVIEWED-NOT-CLOSED',
    parentCount: 25,
    statusCounts,
    closedParents: [],
    all25Accepted: false,
    publicSummary: {
      decision: 'NO_PARENT_CLOSED',
      statusCounts,
      rows: parents.map(parent => ({
        id: parent.id,
        status: parent.status,
        blocker: parent.blocker,
        nextGate: parent.nextGate,
      })),
      refusal: [
        'Historical receipts remain context only and cannot close a current parent.',
        'Source-only or test-only evidence cannot close a runtime/business parent.',
        'HTTP 200, empty arrays, empty bodies, or controller injection cannot close a parent.',
      ],
    },
    parents,
    roundChecks: rounds.map(round => ({
      path: round.path,
      sha256: round.sha256,
      status: round.status,
      parentStatus: round.parentStatus,
      deliveryIds: round.deliveryIds,
      boundaries: round.boundaries,
    })),
    privateBindings: {
      sourceBindings: uniqueBindings,
      evidenceMap: Object.fromEntries(parents.map(parent => [
        parent.id,
        parent.evidence.map(item => ({ path: item.path, sha256: item.sha256 })),
      ])),
    },
    execution: {
      networkRequests: 0,
      dockerOperations: 0,
      sharedServiceChanges: 0,
      sharedDatabaseWrites: 0,
      sharedCacheWrites: 0,
      sharedBrokerPublishes: 0,
      cloudOperations: 0,
      credentialsRead: false,
      tokensPersisted: false,
    },
  };
  assertNoSecrets(report);
  return report;
}

function assertNoSecrets(value) {
  assert.doesNotMatch(JSON.stringify(value), /Bearer\s|access_token|refresh_token|password|secretkey|accesskey|MYSQL_PWD/i);
}

function writeExclusive(filename, value) {
  assert.ok(path.isAbsolute(filename));
  assert.equal(fs.realpathSync(path.dirname(filename)), path.dirname(filename));
  const fd = fs.openSync(filename, fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
  try {
    fs.writeFileSync(fd, jsonBytes(value));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

export function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({
    args,
    options: { check: { type: 'boolean' }, 'write-record': { type: 'boolean' }, root: { type: 'string' } },
    strict: true,
  });
  assert.ok(!(values.check && values['write-record']), 'Select one record operation');
  const root = path.resolve(values.root ?? workspaceDefault);
  const report = buildAudit({ root });
  const bytes = jsonBytes(report);
  const target = path.resolve(root, RECORD_PATH);
  if (values.check) assert.equal(fs.readFileSync(target, 'utf8'), bytes.toString('utf8'), 'Audit record drift');
  if (values['write-record']) writeExclusive(target, report);
  console.log(JSON.stringify({
    contract: report.contract,
    status: report.status,
    parentCount: report.parentCount,
    statusCounts: report.statusCounts,
    closedParents: report.closedParents,
    all25Accepted: report.all25Accepted,
    record: values.check || values['write-record'] ? RECORD_PATH : undefined,
    sha256: values.check || values['write-record'] ? sha256(bytes) : undefined,
  }));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`all25 closeout audit refused: ${error.message}`);
    process.exitCode = 1;
  }
}
