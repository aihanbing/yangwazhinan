# Gate A Engineering Spike 02

## 证据与决策状态

- Spike 02 工程证据：**PASS**。
- Gate A 总体决策：**PENDING**。
- ADR-A03：**Proposed**。
- 生产发布：**NOT APPROVED**。

以上状态只表示合成数据与可替换端口的工程语义已经取得本页列出的证据。Spike 02 的 PASS 不会自动批准 Gate A、数据库或框架选型、云服务、生产方案或生产发布。

## 决策边界

SPIKE02-D01：本 Spike 使用 Node.js 22 内置的 node:sqlite 进行最小关系事务验证。该 API 仍带实验性告警，只能用于 Gate A 工程试验；不得据此声称生产兼容性、并发容量、恢复能力或合规性已证明。

不在范围内：客户端壳、正式身份、通知、研究、支付、AI、SafetyRules 网络调用、正式内容迁移以及任何真实用户或健康数据。

## 组件与信任边界

```mermaid
flowchart LR
  Caller[合成测试调用方] -->|不透明合成凭据| HTTP[Loopback HTTP Adapter\n127.0.0.1 临时端口]
  HTTP -->|服务端解析 Principal| App[Async Application Port]
  App --> Rel[Relational Adapter PoC]
  Rel --> DB[(临时 SQLite PoC 库)]
  Runtime[Worker Runtime Facade\nstart / stop / drainOnce] --> Proc[独立 Node Worker 进程]
  Proc --> DB
  DB --> State[synthetic consent state]
  DB --> Audit[append-only audit]
  DB --> Outbox[immutable outbox]
  DB --> Ledger[consumer delivery / lease ledger]
  DB --> Sink[synthetic projection sink]
```

HTTP 适配器不能取得数据库、领域服务、SafetyRules、Outbox 或 Worker。Worker 在构造时固定绑定合成 projection sink；HTTP 调用方不能注入 handler。应用和领域契约不导入 SQL、HTTP 或进程模块。

## 撤权与响应中断

```mermaid
sequenceDiagram
  participant C as Synthetic caller
  participant H as Loopback HTTP
  participant A as Async application port
  participant D as SQLite transaction
  participant W as Worker process
  C->>H: POST revocation + opaque credential
  H->>H: strict schema + server principal mapping
  H->>A: revoke(grantId, principalRef)
  A->>D: BEGIN IMMEDIATE
  D->>D: state/version + audit + outbox + delivery
  D->>D: COMMIT
  A-->>H: same committed revocation version
  Note over H,C: response may be interrupted after commit
  C->>H: retry same command
  H->>A: revoke again
  A-->>H: idempotent committed version, no duplicate effects
  W->>D: claim with DB-time lease and token
  W->>D: write synthetic projection once
  W->>D: token-checked acknowledgement
```

测试专用 driver 可以在 state 后、audit 后、outbox 后和 commit 前注入故障；这些能力不通过 HTTP 或公共 Worker facade 暴露。

## Worker 语义

- consumer_delivery 以 (consumer_id, event_id) 为主键；synthetic_outbox.idempotency_key 唯一；synthetic_projection 以 (consumer_id, event_id) 为主键。
- Worker 支持使用数据库时间和 lease token 认领、过期接管、确认或标记失败；没有 renewal API。过期或陈旧 token 的 ack/fail 被拒绝。
- handler 成功但 ack 前进程退出时允许再次投递，整体语义是 at-least-once；合成 projection 依赖唯一键实现最终一次结果。
- poison 事件在达到有限尝试次数后进入 dead-letter，不能阻塞其他事件。
- last_error_code 仅保存受控错误码，不保存自由文本或异常堆栈。
- 多进程证据仅覆盖同一台主机上的独立 Node.js 进程竞争同一个 SQLite 文件，不证明跨主机协调。

## HTTP 契约

运行时契约与 openapi/gate-a-synthetic-v0.yaml 一致：

- POST /v0/synthetic/consents/{grantId}/revocations
- GET /v0/synthetic/subjects/{subjectId}/contents/{contentId}?consentVersion=...

读取端点是受授权的合成资源读取，不表示正式内容模型已迁移。认证仅为服务端把 synthetic opaque credential 映射到固定 synthetic principal；它不是真实身份认证。请求严格拒绝未知字段、调用方自报角色、assurance、accountId 和自由文本。400、401、403、404、409、415、503 使用受控错误，不返回 SQL 或堆栈细节。资源存在性隐藏只针对未授权调用方；已授权管理员查询缺失资源可以得到受控 404。trace/correlation 标识由服务端生成。

## 迁移、回滚与销毁

PoC migration 仅位于 migrations/gate-a-poc。迁移记录包含 checksum；自动化测试覆盖空库升级，以及对已经应用且 checksum 相同的 migration 进行幂等跳过。相同版本的 checksum 发生变化时会被拒绝；这里的“migration 幂等”不表示任意新旧 schema 或不同 migration 集合可以互换重放。seed 文件独立且只包含 SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE 数据。

本 Spike 没有生产数据，因此所谓回滚只指：停止本地进程、保留失败数据库副本用于诊断（仍仅允许合成数据）、删除明确位于临时测试目录的 PoC 数据库并从 migration 重新创建。这里没有生产回滚、备份恢复、并发容量或灾难恢复证明。

## 2026-09-01 QA 摘要

验证环境：Windows、Node.js v22.22.1、pnpm 11.19.0。

正式证据登记：[EV-20260901-SPIKE02-001](../../../deliverables/项目文档_V2.0/evidence/tests/SPIKE-02/20260901_test_SPIKE02_synthetic-local_v1.meta.md)。由于历史运行缺少原始 stdout/stderr、精确起止时间、附件哈希和实名执行/复核，该记录当前为“已执行-阻塞”；以下 PASS 是本页工程摘要，不等同于 Evidence Index 中的正式“已通过”。

### 持续自动化证据

- 关系型定向测试：tests/spike-02-relational.test.ts，9/9 通过。
- 完整门禁：pnpm verify exit 0；8 个测试文件、58 项测试全部通过。
- pnpm verify 中的 format、typecheck、build、test、dependency boundaries 和 DLP 均通过。
- DLP 结论只覆盖脚本配置的受控仓库源码文本扫描及其内置探针；脚本排除 deliverables/（含 Evidence 目录）、构建产物等目录，因此不证明这些目录、运行时数据流、二进制文件、外部系统或真实数据已经通过 DLP 审查。

### 代码审查证据

- 撤权实现使用 BEGIN IMMEDIATE，把 consent 状态和版本、最小审计、Outbox 及初始 delivery 记录放入同一 SQLite 事务；已注入的 state/audit/outbox/commit 前故障会回滚。
- schema 约束确认：consumer_delivery 主键是 (consumer_id, event_id)，Outbox 的 idempotency_key 唯一，projection 主键是 (consumer_id, event_id)。
- Worker 接口和实现支持认领、过期接管、ack/fail，没有 lease renewal API。

代码审查用于确认实现结构与 schema 事实，不替代运行时自动化或生产环境验证。

### 一次性 QA 不可变性探针

2026-09-01 的定向 QA 探针直接尝试变更临时数据库：

- audit 的 UPDATE 与 DELETE 均被触发器以 SYNTHETIC_AUDIT_IMMUTABLE 拒绝；
- Outbox 的 UPDATE 与 DELETE 均被触发器以 SYNTHETIC_OUTBOX_IMMUTABLE 拒绝。

该结果是一次性 QA 探针，不是 pnpm verify 中持续执行的自动化门禁。

## 已关闭缺陷与测试同步

### S2/Major：seed 与 schema 必填列漂移（已关闭）

- 原始复现：在空 SQLite 上执行 001_synthetic_core.sql 后执行 seed-synthetic.sql，报错 NOT NULL constraint failed: synthetic_consent.purpose_code。
- 根因：seed 的 synthetic_consent INSERT 遗漏 purpose_code、resource_scope、allowed_action 和 policy_version 四个必填列。
- 修复：补入受控值 SYNTHETIC_COLLABORATION、SYNTHETIC_PUBLISHED_CONTENT、read 和 1。
- 持续回归：关系型测试真实执行空库 migration → seed，再读取并逐列核对完整 consent；该用例已经进入 pnpm verify。

关系型套件另同步了三处 auditCount 测试期望，使其包含已认证策略拒绝和授权读取产生的最小审计。该项只修改测试期望，没有改变生产审计行为。

## 残余风险与未证明项

- Node.js 22 的 node:sqlite 仍产生实验性 API 告警；尚未证明生产适用性或长期兼容性。
- 只验证同机、多 Node.js 进程访问同一 SQLite 文件；未证明跨主机租约、分布式协调、生产并发容量、性能或隔离级别。
- Worker 没有 renewal API；长时间 handler 的租约策略和重复投递风险仍需生产设计。
- 尚未证明操作系统或主机故障恢复、备份恢复、RPO/RTO、生产迁移/回滚、dead-letter 人工运维和监控告警。
- HTTP 只监听 loopback，并只做 synthetic opaque credential 映射；未证明真实认证、TLS、公开网络边界、限流、设备会话或稳定性承诺。
- DLP 只扫描受控源码文本；未证明运行时、外部系统、构建产物、日志、数据库或真实数据的 DLP 与合规性。
- 一次性不可变性探针尚未成为持续自动化门禁。
- 未使用真实用户、真实健康数据或临床流程；隐私、合规和临床安全均未证明。

## 下一 Gate / ADR 决策

1. Gate A 决策者需基于本页证据和残余风险另行作出 go、conditional go 或 no-go；当前仍为 PENDING。
2. ADR-A03 需决定生产持久化技术、事务与隔离要求、跨主机消费协调、迁移/恢复策略及可观测性；当前仍为 Proposed。
3. 任何生产发布前必须另行批准真实身份与网络安全、生产数据边界、DLP/隐私/合规、容量与恢复验证，并决定是否把不可变性探针纳入持续门禁；当前生产发布为 NOT APPROVED。
