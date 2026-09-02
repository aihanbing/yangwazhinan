# 养娃指南 Gate A Engineering Spikes 01–02

这是一个只使用合成数据的 TypeScript 工程尖峰仓库。Spike 01 验证受控授权、同步撤权、内存事务、Outbox、确定性 SafetyRules、内容审批和不可变快照语义；Spike 02 在可销毁的本地关系库上验证持久化撤权事务、租约式多进程 Worker 和仅回环地址可用的合成 HTTP 契约。

## 当前边界

- SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE；不得接入真实身份、健康数据或生产系统。
- ADR-A03 仍为 Proposed / 待签署。Spike 02 使用 Node 22 实验性的 node:sqlite 作为可替换、spike-only 的本地验证载体，不代表生产数据库或技术栈已经选定。本仓库没有采用 React、Taro、Nest、MySQL、Redis、云服务或模型服务。
- 内存适配器只验证单进程语义；SQLite 适配器只验证当前 PoC schema、单机关系事务、文件持久化和本地多进程租约语义。两者都不证明生产隔离、跨主机并发、恢复、性能或合规。
- 不包含正式 UI、公开/生产 HTTP API、真实登录、通知、支付、研究系统或 AI。Spike 02 HTTP 适配器只监听 127.0.0.1，并只接受合成 credential 与受控字段。
- 外部身份、通知和研究只有合成 mock 端口；当前 composition root 不连接供应商。

架构和信任边界见 [Spike 01 架构图](./docs/architecture/gate-a/README.md)与 [Spike 02 架构及故障模型](./docs/architecture/gate-a/spike-02.md)。Gate A 的正式证据状态以 [Evidence Index](./deliverables/项目文档_V2.0/evidence/INDEX.md) 为准；历史 Spike 02 摘要因缺原始附件和实名复核仍为“已执行-阻塞”。PoC migration 位于 [migrations/gate-a-poc](./migrations/gate-a-poc/)，实验性契约位于 [openapi/gate-a-synthetic-v0.yaml](./openapi/gate-a-synthetic-v0.yaml)。V1/V2 产品文档继续保留在 deliverables/；工程尖峰不会把待签署事项改成已批准。

## 本地运行

```bash
pnpm install --frozen-lockfile
pnpm verify
```

pnpm verify 依次执行格式检查、类型检查、构建、测试、动态依赖边界检查和 DLP 扫描。CI 使用相同的 frozen 安装和验证命令。

测试中的 SQLite 文件只创建在明确的临时目录并在用例结束后清理。node:sqlite 在当前 Node 22 运行时会输出实验性功能警告，这是已知限制，不应在正式选型前被静默忽略。

## 已验证的应用语义

- 授权默认拒绝；purpose、scope、action、reason、事件类型和 assurance 都是受控字面量并做运行时检查。
- 公共命令只接收 principal reference；服务端 Principal/Authorization Port 从固定 synthetic 映射解析账户、OWNER/ADMIN/REVIEWER/COLLABORATOR 角色和 assurance，调用方不能自报角色或 assurance。
- grant/revoke 仅资源 owner 或 admin，publish/withdraw 仅 admin，reviewer 只审批，collaborator 没有管理权限；已认证且格式合法的策略拒绝只追加一条受控 DENY audit，不改变状态、版本或 Outbox。
- grant 必须包含合法的 validFrom/expiresAt，时间来自可注入 Clock；到期边界及之后拒绝。
- 撤权状态、consentVersion、最小审计和 Outbox 在同一内存抽象事务提交；任一注入故障全部回滚，重复撤权不重复副作用。
- 发布/撤回状态、审批摘要、最小审计和 Outbox 在同一内存抽象事务提交；作者自审和不足两人审批会留下不含正文的拒绝审计。
- snapshotId 相同且完整内容相同才幂等返回；内容不同则冲突，旧快照不被新内容版本覆盖。来源内容撤回后快照数据仍不可变，但读取生命周期变为 INVALIDATED / CONTENT_WITHDRAWN，不能继续视为有效建议。
- Outbox payload 按事件类型使用显式字段和值 allowlist；Worker 幂等键包含 consumer，失败可重试并进入 dead-letter。
- Worker 是至少一次语义：handler 成功但 ledger 标记前崩溃会重复投递，因此 handler 仍须幂等。
- Application Facade 与独立 Worker Composition Root 是冻结的闭包接口；Object.keys、Reflect.ownKeys 和直接属性访问只能看到明确命令方法，取不到 store、领域服务、SafetyRules router 或 Worker 实例。公开 Worker drain 只接受 handler，忽略 JavaScript 强传的第二参数；崩溃窗口故障注入只存在于单独的测试 driver 或 outbox 隔离测试。
- Boundary 检查同时解析 ESM 与静态 CJS require；DLP 从仓库根递归扫描受控文本文件并使用显式排除清单，两者都有内置探针。

## 包

| 包                     | 责任                                                                        |
| ---------------------- | --------------------------------------------------------------------------- |
| contracts              | 受控授权/审计契约、Clock、输入校验和外部 mock 端口                          |
| test-fixtures          | 显式合成 fixture、FixedClock 和 mock 端口                                   |
| authz                  | ConsentRepository/AuditPort、deny-by-default PDP/PEP、原子撤权              |
| outbox-poc             | TransactionalStatePort、内存适配器、allowlist Outbox、Worker/幂等账本       |
| safety-rules-poc       | 离线确定性合成枚举路由；未知输入 fail closed                                |
| content-snapshot-poc   | 双人审批、发布/撤回事务和冲突安全的固定版本任务快照                         |
| api-composition-root   | Application Facade 与独立 Worker Composition Root；隐藏具体实现             |
| relational-adapter-poc | Spike-only SQLite migration、关系事务、租约、幂等 projection 与 dead-letter |
| worker-runtime-poc     | 固定合成 sink 的独立 OS 进程 Worker runtime                                 |
| http-adapter-poc       | 仅监听 127.0.0.1 的严格合成 HTTP 契约与服务端 credential 解析               |

## Spike 02 已验证的最小纵切

- 合成撤权状态、版本、最小审计和 Outbox 在一个 SQLite 事务中提交；state/audit/outbox/commit 前故障全部回滚。
- 数据库重开后权威撤权状态、Outbox、delivery ledger 与 projection 保持；Worker 停止不会恢复旧授权。
- 两个独立 OS 进程可竞争同一 delivery；当前且未过期的 lease token 才能 ack/fail，过期 lease 可接管，stale ack 被拒绝。
- handler 成功而 ack 前退出允许重新投递，但 consumer + idempotencyKey 约束保证合成 projection 最终一次。
- poison event 达到阈值后进入持久 dead-letter，且不阻塞后续正常事件。
- loopback HTTP 只接受不透明 synthetic credential；roles、assurance、accountId、未知字段、非 JSON 媒体类型和自由文本均被拒绝，受控错误不返回 SQL 或内部异常。
- migration 支持空库应用和幂等重跑，并拒绝已应用 migration 的 checksum 漂移。

## 尚未证明

- SQLite 之外的数据库方言、生产隔离级别、跨主机竞争和真实高并发；
- 操作系统/主机故障恢复、备份恢复、RPO/RTO、队列供应商语义和人工 dead-letter 运维；
- 公开网络 API 的 TLS、真实认证、限流、设备会话、稳定性承诺或生产 PEP；
- SQLite WAL/STRICT 与 Windows 文件锁在生产负载下的适用性；
- 真实用户、真实健康数据、临床安全、隐私、合规或任何 Gate 签署结论。
- GitHub Actions 仍使用版本标签而非固定 commit SHA；这是待后续供应链加固项。
