# M2-PREFLIGHT-01：合约脚手架与平台能力预检

状态：`NON_EVIDENCE` / `SYNTHETIC_ONLY` / `Draft`

## 范围

本预检用可执行的供应商中立合约，提前暴露 M2 实施中的身份状态、主体隔离和平台能力差异。它包含：

- 绑定、解绑、恢复、重新认证和冲突的 synthetic 身份状态合约；
- 强制携带 `subjectId + purpose + action + policyVersion + consentVersion` 的仓储端口；
- 仅用于合约测试的内存 reference adapter 和可复用 conformance suite；
- `web-mobile`、`web-desktop`、`weapp` 三端能力矩阵及 fail-closed 校验。

## 非目标

本预检不接入真实身份提供方、手机号、外网、云服务、MySQL、Redis 或供应商 SDK；不创建 UI、客户端壳、正式账户或业务数据；不批准 OpenAPI、ADR、DEC 或任何 Gate 状态。内存 adapter 只证明合约可执行，不代表数据库、事务隔离、跨进程一致性或生产性能已经验证。

## 旅程状态合约摘要

1. 绑定与冲突：用户发起绑定后只能进入成功、幂等或冲突状态；冲突不得自动合并账户，错误状态不得回显身份标识或凭据。
2. 恢复与重新认证：恢复只能由当前绑定归属执行，并单调增加 `authVersion`；旧版本 session 必须同步拒绝并引导中性的重新认证状态。
3. 主体数据访问：每次读写都携带完整授权上下文；跨主体、旧策略/同意版本和缺失上下文均默认拒绝，弱网重试不得绕过幂等或审计不变量。

上述仅是状态合约摘要，不是 UI 验收，也未决定具体文案、导航或无障碍实现。

## 平台约束

能力状态只允许 `REQUIRED`、`PLATFORM_ADAPTER`、`EXPLICIT_DEGRADE`、`OUT_OF_SCOPE`。认证合约、受控错误、幂等、主体范围、弱网重试和敏感字段保护不可降级；矩阵缺平台、缺能力、包含非法状态或 `TBD`、以及没有原因与 fallback 的隐式降级均失败。

## 待真人决策

- 身份主体、账户合并与恢复的正式 ADR；
- 各端身份适配器和能力降级的产品、安全及隐私审批；
- session 撤销传播、审计保留、事务与存储实现；
- 正式 OpenAPI、错误码、体验文案和无障碍验收。

任何上述选择均不得从此 synthetic reference implementation 推导为已批准。

## 回滚与停止条件

预检仅新增隔离的 workspace package、测试、矩阵和校验脚本；回滚时移除这些入口并恢复构建别名及边界清单，不迁移数据。出现真实标识/凭据、网络副作用、供应商耦合、自动账户合并、跨主体读取、旧 session 继续有效、不可降级能力被降级、或有人试图把输出登记为 Evidence 时，立即停止并交回真人决策。

## 运行与限制

运行 `pnpm verify:m2-preflight` 可执行矩阵校验和定向合约测试。结果只能表明本地 synthetic 合约脚手架满足当前预检断言，不能作为 M2 完成、Gate A 通过或发布就绪的证据，也不得创建 Evidence ID 或更新 Evidence Index。
