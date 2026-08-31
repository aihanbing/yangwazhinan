# Gate A Engineering Spike 01 架构

> 状态：Proposed engineering spike（非签署证据）  
> 数据：SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE  
> ADR-A03：Proposed / 待签署  
> 限制：内存适配器只验证单进程语义，不构成数据库、并发、恢复、性能或合规证明。

## 1. 系统上下文

```mermaid
flowchart LR
    subgraph Callers["合成调用方"]
        TEST["测试工具"]
        FUTURE["未来 HTTP / 客户端 adapter（未实现）"]
    end
    APP["Closure Application Facade<br/>只接收 principal reference 与受控命令"]
    PRINCIPAL["Trusted Principal/Authorization Port<br/>服务端映射角色与 assurance"]
    PEP["Collaborator PEP"]
    PDP["PDP：deny by default<br/>subject / purpose / scope / action / version / validity"]
    DOMAIN["Consent / Content / Snapshot 应用服务"]
    RULES["SafetyRules Router<br/>确定性合成枚举"]
    WORKROOT["Worker Composition Root<br/>受控 drain"]
    STORE["内存 TransactionalStatePort adapter"]
    subgraph MockBoundary["外部边界：仅 mock / synthetic"]
        IDP["Mock External Identity"]
        NOTICE["Mock Neutral Notification"]
        RESEARCH["Mock De-identified Research Export"]
    end
    TEST --> APP
    APP --> PRINCIPAL
    FUTURE -. "未来 adapter 必须先认证、校验并经 PEP/命令策略" .-> APP
    APP --> PEP --> PDP
    PDP --> DOMAIN
    APP --> DOMAIN
    APP --> RULES
    DOMAIN --> STORE
    WORKROOT --> STORE
    WORKROOT -. "当前测试 handler；未来仅 mock adapter" .-> NOTICE
    APP -. "端口存在，当前 root 未接线" .-> IDP
    APP -. "端口存在，当前 root 未接线" .-> RESEARCH
```

调用方只能获得冻结的闭包 Application Facade 或 Worker Composition Root，不能取得 store、Content service、SafetyRules router、OutboxWorker 或队列对象。公开 Worker drain 的唯一参数是 handler，JavaScript 强传的第二参数不会传给 Worker；handler 成功到 mark 前的崩溃注入只保留在 test driver 或 outbox 隔离测试。公开命令不能携带自报角色/assurance；Principal Port 用服务端 synthetic 映射解析可信上下文。故障点仅由单独 test driver 暴露，不属于应用 facade。测试仍会直接实例化各包的 Port/adapter 做隔离语义测试；本 Spike 没有网络 API。

## 2. 应用组件与事务边界

```mermaid
flowchart TB
    APP["Closure Application Facade"] --> PRINCIPAL["Principal Authorization Port"]
    PRINCIPAL --> CMD["Role Policy<br/>OWNER / ADMIN / REVIEWER / COLLABORATOR"]
    APP --> PEP["Policy Enforcement Point"]
    PEP --> PDP["Policy Decision Point + Clock"]
    PDP --> CREPO["ConsentRepository Port"]
    CMD --> CONSENT["Consent Revocation Service"]
    CMD --> CONTENT["Content + Snapshot Service"]
    APP --> SAFETY["SafetyRules（仅经 facade）"]
    subgraph TX["一次内存抽象事务：拷贝后统一提交或异常丢弃"]
        STATE["Consent / Content / Snapshot 状态"]
        AUDIT["受控最小审计"]
        OUTBOX["allowlist Outbox Events"]
    end
    CREPO --> STATE
    CONSENT --> STATE
    CONSENT --> AUDIT
    CONSENT --> OUTBOX
    CONTENT --> STATE
    CONTENT --> AUDIT
    CONTENT --> OUTBOX
    WORKROOT["Worker Composition Root"] --> WORKER["At-least-once Worker"]
    WORKER --> OUTBOX
    WORKER --> LEDGER["consumer + idempotencyKey ledger<br/>内存、非权威证明"]
    WORKER --> DLQ["retry / dead-letter 状态<br/>内存模拟"]
```

应用服务依赖 PrincipalAuthorizationPort、ConsentRepository、AuditPort、TransactionalStatePort 和 Worker state Port；InMemory 实现仅在 composition root 与测试中组装。已认证合法命令的策略拒绝只在事务内写一条 DENY audit，不写状态或 Outbox。handler 成功但 ledger 标记前崩溃会重复投递，这正是测试表达的至少一次窗口；普通未分类异常统一为 UNCLASSIFIED_SYNTHETIC_ERROR。

## 3. 模块依赖与信任边界

```mermaid
flowchart LR
    CONTRACTS["contracts<br/>受控类型 / Clock / 校验"]
    OUTBOX["outbox-poc<br/>Port / 内存 adapter / Worker"] --> CONTRACTS
    AUTHZ["authz<br/>PDP / PEP / 撤权"] --> CONTRACTS
    AUTHZ --> OUTBOX
    CONTENT["content-snapshot-poc"] --> CONTRACTS
    CONTENT --> OUTBOX
    FIXTURES["test-fixtures<br/>SYNTHETIC_ONLY"] --> CONTRACTS
    SAFETY["safety-rules-poc<br/>无网络 / 模型 / 搜索"]
    ROOT["api-composition-root"] --> CONTRACTS
    ROOT --> AUTHZ
    ROOT --> OUTBOX
    ROOT --> CONTENT
    ROOT --> SAFETY
    subgraph Untrusted["未实现或不可信边界"]
        CLIENTS["Web / PC / WeChat"]
        QUEUE["真实队列"]
        DATABASE["真实数据库"]
        EXTERNALS["身份 / 通知 / 研究供应商"]
    end
    CLIENTS -. "未来只能经 API adapter + PEP/命令策略" .-> ROOT
    QUEUE -. "未接入" .-> OUTBOX
    DATABASE -. "未接入" .-> OUTBOX
    EXTERNALS -. "只有 mock port" .-> ROOT
```

边界脚本动态发现所有 workspace 包和所有源码，解析 ESM 与静态 CJS require，校验声明依赖、允许依赖图、源码深导入与未声明导入，并递归扫描 SafetyRules 的网络、模型和搜索调用。新增包若没有显式边界策略会失败。DLP 从仓库根递归扫描受控文本扩展名，显式排除 .git、node_modules、dist、deliverables、coverage 和 .pnpm-store，并运行内置检出探针。

## 4. 撤权与 Outbox 时序

```mermaid
sequenceDiagram
    participant Tool as Synthetic Test Tool
    participant App as Application Facade
    participant Tx as TransactionalStatePort
    participant PEP as PEP/PDP
    participant Worker as Worker Root
    participant Mock as Synthetic Handler
    Tool->>App: revokeSyntheticConsent(controlled actor, trace, grant)
    App->>Tx: begin abstract transaction
    Tx->>Tx: active=false + consentVersion++
    Tx->>Tx: append controlled minimal audit
    Tx->>Tx: append allowlist Outbox event
    alt 任一步注入失败
        Tx-->>App: rollback state + audit + outbox
    else 全部成功
        Tx-->>App: commit once
    end
    Tool->>App: collaborator read(old consentVersion)
    App->>PEP: subject/purpose/scope/action/policy/consent/time
    PEP-->>App: DENY synchronously
    Worker->>Tx: poll pending event for consumer
    Worker->>Mock: invoke idempotent handler
    alt handler success and ledger mark success
        Worker->>Tx: mark consumer + idempotencyKey processed
    else handler success then process crash
        Worker-->>Worker: event remains pending; later redelivery
    else handler failure
        Worker->>Tx: attempts++ then retry/dead-letter
        Note over Tx: 授权状态保持 revoked，不因传播失败恢复
    end
```

重复撤权在发现 grant 已 inactive 后直接返回当前版本，不追加第二份审计或 Outbox。传播是后置副作用，不能恢复权威授权状态。

## 5. 发布、撤回与快照

- 作者自审和审批者重复会拒绝，并提交不含正文、自由文本或健康内容的受控拒绝审计。
- 两名不同审批者后才可发布；发布和撤回把状态、最小审计、审批计数摘要与 Outbox 纳入一次内存抽象事务。
- snapshotId 首次写入后，相同完整快照可幂等返回，不同内容或版本冲突拒绝；发布 v2 不会覆盖既有 v1 快照。
- 快照创建时读取状态为 ACTIVE / CONTENT_ACTIVE；来源内容撤回后，历史内容、来源版本和审计不变，但读取返回 INVALIDATED / CONTENT_WITHDRAWN，调用方不得再将其作为有效建议。
- adapter 拒绝事务重入，能够验证单 adapter、单进程唯一检查；未验证真实数据库并发竞争或跨进程唯一约束。

## 6. 明确非目标

- 正式 UI、页面、HTTP API、真实登录、会话、通知、支付、研究数据或外部身份集成；
- 医学建议、自由文本路由、模型、搜索或 RAG；
- MySQL、Redis、真实队列、云部署、加密、备份恢复、RPO/RTO 或性能结论；
- 多进程并发、网络分区、真实 dead-letter 人工运营；
- 任何 Gate 签署、真实用户验证、临床/隐私/合规结论、试点或生产发布。
