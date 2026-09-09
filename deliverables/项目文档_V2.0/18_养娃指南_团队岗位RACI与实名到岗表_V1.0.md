# 养娃指南：团队岗位 RACI 与实名到岗表 V1.0

> 建立日期：2026-09-04
> 当前状态：**Draft / Blocked——岗位责任已填写，实名人员与授权依据待组织确认**
> CEO 管理审核：**Conditional Go（2026-09-09；仅允许继续编制和非正式技术准备，不是正式 Gate 批准）**
> 适用范围：Gate A M1 解阻、正式 M2 准备、受控试点准备
> 不构成：劳动关系、组织任命、实名授权、正式审批、真实执行记录、独立复核或 Gate 签署

## 1. 填写规则

- 每项工作只有一个 `A`（最终负责者）；`R` 可多人，`C` 为咨询/会签，`I` 为知会。
- 正式 `A` 必须是可核验的实名自然人，具备覆盖当前范围的组织授权；Agent 只列入“Agent 支持”，不得代替正式 RACI 人员。
- 当前已完整填写岗位、职责、职责分离、Agent 支持和阶段容量；由于仓库中没有真实姓名、授权记录、投入承诺和替补信息，相应字段保持 `TBD-REAL-PERSON`。
- 姓名、授权、签署、执行、复核、用户研究和运行证据不得由 AI、Git 作者或文档作者推测或生成。

## 2. 当前 M1 解阻 RACI

| 工作/决策项 | A（实名岗位） | R（实名岗位） | C | I | Agent 支持 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| M1 范围、预算与继续/停止 | Sponsor | Delivery Owner | 产品、架构、QA、安全隐私 | 项目团队 | `ceo` 汇总取舍，`senior_project_manager` 汇总状态 | 待实名/待授权 |
| M1 交付范围与验收 | Delivery Owner | Project Manager | Product Owner、Architect、QA Lead | Sponsor | `senior_project_manager`、`senior_product_manager` | 待实名 |
| DLP 技术方法、阈值、排除及安全控制批准 | Security Control Approver | Security Technical Owner | Privacy/Data Protection Owner、Evidence Owner、QA Lead | Sponsor、Delivery Owner | `senior_security_privacy_engineer` 仅提供技术方案 | 待实名/待批准 |
| 数据范围、隐私合法性、访问与保留批准 | Privacy/Data Protection Owner | Data Custodian | Security Control Approver、Legal/Compliance Reviewer、Evidence Owner | Sponsor、Delivery Owner | 安全隐私 Agent 准备数据流与控制建议 | 待实名/待批准 |
| 法律与合规适用性审查 | Legal/Compliance Owner | Legal/Compliance Reviewer | Privacy/Data Protection Owner、Delivery Owner | Sponsor | Agent 只整理待审事项，不提供正式法律意见 | 待实名/待审查 |
| Tested commit、命令和预期冻结 | Release/Configuration Owner | Evidence Coordinator、Code Custodian | QA Lead、SRE/Environment Owner | Delivery Owner | `evidence_release_manager` 编排，`senior_platform_sre_engineer` 提供环境信息 | 待实名/待冻结 |
| 隔离环境与 provenance | M1 Execution Owner | Environment Owner、Build Executor | Security/Privacy、QA Lead | Release Owner | `senior_platform_sre_engineer` | 待实名/待执行 |
| 正式重跑 | M1 Execution Owner | Named Executor | QA Lead、Environment Owner | Sponsor、Evidence Owner | `senior_software_engineer` 与 SRE 可辅助；不得成为虚构执行身份 | 待实名/未执行 |
| 结果验证与独立复核 | Independent QA Lead | QA Executor、Independent Reviewer | Evidence Coordinator、Security/Privacy | Sponsor、Delivery Owner | `senior_qa_engineer` 可验证；不能替代实名独立意见 | 待实名/未执行 |
| Evidence 包完整性与状态建议 | Evidence Owner | Evidence Coordinator | Delivery Owner、QA Lead、Privacy/Data Protection Owner、Security Control Approver、Release/Configuration Owner | Sponsor | `evidence_release_manager` 整理，不得自审或升级正式 Evidence | 待实名/未执行 |
| M1/Gate A 正式决定 | Sponsor | Delivery Owner | 必需签署方 S1—S8 | 全体利益相关方 | `ceo` 仅给建议 | Blocked |

## 3. 正式 M2 RACI

| 工作/决策项 | A（实名岗位） | R（实名岗位） | C | I | Agent 支持 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 产品目标、目标用户、范围与产品验收 | Product Owner | Product Manager | UX、Research、Architect、Domain Safety | Sponsor、Delivery Owner | `senior_product_manager` | 待实名/未批准 |
| M2 协议、样本、停止条件 | Research Owner | Research Lead | Product、UX、Statistics、Privacy、Domain Safety | Sponsor | `product_analytics_researcher` 仅准备方案或处理获授权数据 | 待实名/未批准 |
| 招募、知情同意和特殊人群保护 | Ethics/Privacy Owner | Research Operations | Legal、Domain Expert | Research Owner | 研究 Agent 不接触未授权个人数据 | 待实名/未批准 |
| 数据最小化、访问、保留与删除 | Privacy/Data Protection Owner | Data Custodian | Security Control Approver、Research Owner、Architect、Legal/Compliance Reviewer | Sponsor、QA | `senior_security_privacy_engineer` | 待实名/未批准 |
| 安全控制及 DLP 技术批准 | Security Control Approver | Security Technical Owner | Privacy/Data Protection Owner、Architect、QA | Sponsor | `senior_security_privacy_engineer` 提供技术建议，不正式批准 | 待实名/未批准 |
| 法律与合规适用性审查 | Legal/Compliance Owner | Legal/Compliance Reviewer | Privacy、Security、Product、Research | Sponsor | Agent 只整理问题和证据 | 待实名/未批准 |
| 预算、采购与产品外研究支付 | Commercial/Finance Owner | Finance/Procurement、Research Operations | Sponsor、Legal、Privacy、Product | Delivery Owner | `ceo` 和项目角色仅提供取舍建议 | 待实名/未批准 |
| 育儿、健康与高风险内容安全 | Domain Safety Owner | Content Reviewers | Credentialed Medical Reviewer、Legal、Product、UX | Sponsor、QA | `content_safety_domain_reviewer` 初筛，不替代持证审查 | 待实名/未批准 |
| 医疗主张、锁定文案与专业升级审查 | Credentialed Medical Reviewer | Medical Content Owner | Domain Safety Owner、Legal、Product、QA | Sponsor | 内容安全 Agent 准备风险清单 | 待实名/未批准 |
| 后端/数据模块 | Engineering Owner | Backend/Data Engineer(s) | Architect、Security、QA | Product、PM | 按模块实例化 `senior_software_engineer`，唯一文件 Owner | 待实名/未开工 |
| Web 前端模块 | Engineering Owner | Web Engineer | UX、Architect、QA | Product、PM | 按 Web 文件边界实例化工程角色 | 待实名/未开工 |
| 微信小程序/移动端模块 | Engineering Owner | WeApp/Mobile Engineer | UX、Architect、QA | Product、PM | 按小程序文件边界实例化工程角色 | 待实名/未开工 |
| CI、环境、部署、观测与回滚 | Operations Owner | Platform/SRE Engineer | Security、Engineering、QA | Release Owner | `senior_platform_sre_engineer` | 待实名/未开工 |
| 测试、回归与质量结论 | Independent QA Lead | QA Engineer(s) | Product、Engineering、Security、Domain Safety | Sponsor、Release Owner | `senior_qa_engineer` | 待实名/未执行 |
| M2 Evidence 冻结与独立审核 | Release/Configuration Owner | Evidence Coordinator | QA Lead、Data Owner、Independent Review Lead | Sponsor | `evidence_release_manager` | 待实名/未执行 |
| M2 Gate 决定 | Sponsor | Research/Delivery Owner | Privacy、QA、Independent Review、Domain Safety | 项目团队 | `ceo` 仅给建议 | No-Go，等待 M1 与实名授权 |

## 4. 受控试点 RACI

| 工作/决策项 | A（实名岗位） | R（实名岗位） | C | I | Agent 支持 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 试点范围、用户和成功指标 | Product Owner | Product/Research Team | UX、Data、Operations | Sponsor | 产品与研究 Agent | 未批准 |
| 发布窗口与变更批准 | Change/Release Authority | Release Engineer、SRE | QA、Security、Product | Support、Sponsor | SRE 与 Evidence Agent 准备材料 | 未批准 |
| 内容与领域安全 | Domain Safety Owner | Content Reviewers | 医学/法律专家、Product、UX | Support、Sponsor | 内容安全 Agent 初筛 | 未批准 |
| 运行准备、监控、容量与恢复 | Operations Owner | SRE/Platform Team | Engineering、QA、Support | Product Owner | `senior_platform_sre_engineer` | 未批准 |
| 用户支持、投诉和反馈闭环 | Support Owner | Support Operators | Product、Privacy、Domain Safety | Operations Owner | `customer_operations_lead` | 未批准 |
| 安全/隐私事件响应 | Incident Commander | On-call Responders | Security、Privacy、Product、Legal | Sponsor、Support | Agent 可辅助诊断，不代替指挥 | 未批准 |
| 紧急暂停、停止、回滚与恢复决定 | Pilot Sponsor | Incident Commander、Release Authority | Product、Security、Privacy、Domain Safety | 试点相关方 | CEO/SRE Agent 提供建议 | 未批准；Incident Commander 有权立即暂停止损，重启/继续/终止由 Pilot Sponsor 决定 |
| 试点 Go/No-Go | Pilot Sponsor | Product Owner | QA、Operations、Security、Privacy、Domain Safety | 项目团队 | Agent 汇总证据，不批准 | No-Go |

## 5. Agent 能力到岗表

| Agent 角色 | 启用阶段 | 核心职责 | 写入边界 | 状态 |
| --- | --- | --- | --- | --- |
| `ceo` | 当前 | 目标、优先级、投入取舍、go/no-go 建议 | 只读 | 已配置 |
| `senior_project_manager` | 当前 | 计划、依赖、风险、验收协调 | 只读 | 已配置 |
| `senior_product_manager` | 当前 | 产品目标、范围、优先级、产品验收 | 只读 | 已配置 |
| `senior_architect` | 当前 | 架构、接口、数据与质量属性 | 只读 | 已配置 |
| `senior_security_privacy_engineer` | 当前 | 威胁、隐私、DLP 技术方案 | 只读 | 已配置 |
| `senior_software_engineer` | 当前/按模块实例化 | 产品生产代码与工程验证 | 仅获分配的生产代码 | 已配置 |
| `senior_qa_engineer` | 当前 | 测试、复现、自动化与质量建议 | 测试及测试辅助 | 已配置 |
| `senior_ux_designer` | 当前 | 用户流程、交互状态、可访问性 | 只读 | 已配置 |
| `evidence_release_manager` | 当前 | 追溯、冻结、Evidence/发布材料 | 仅证据元数据与发布材料，不自审 | 已配置 |
| `senior_platform_sre_engineer` | 当前 | CI/IaC、环境、观测、运行手册、回滚 | 仅平台与运行资产 | 已配置 |
| `content_safety_domain_reviewer` | 正式 M2 前 | 高风险内容审查与专业升级 | 只读 | 已配置，待阶段启用 |
| `product_analytics_researcher` | 正式 M2 方案设计前 | 研究、指标、数据质量与分析 | 仅获授权研究/分析材料 | 已配置，待阶段启用 |
| `customer_operations_lead` | 试点准备前 | 支持、反馈、值班与事件升级 | 仅运营材料和获授权非生产自动化 | 已配置，待阶段启用 |

## 6. 真实人员到岗登记

以下字段必须由组织提供并可核验；当前未收到任何可据实填写的个人身份，因此不以 Agent 名或文档作者代填。

| 真实岗位 | 实名 | 组织/正式岗位 | 授权依据 | 授权范围 | 投入/SLA | 替补 | 职责分离 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Sponsor | TBD-REAL-PERSON | TBD | TBD | Gate A/M1 范围、预算、停止/继续 | 建议 0.05—0.1 FTE | TBD | 不兼任唯一执行/独立复核 | 缺岗 |
| Delivery Owner / M1 Owner | TBD-REAL-PERSON | TBD | TBD | M1 范围、验收、升级；可经明示兼任 M1 Execution Owner | 建议 0.5—1.0 FTE | TBD | 不作为唯一 Gate 签署方 | 缺岗 |
| Product Owner | TBD-REAL-PERSON | TBD | TBD | 产品范围、优先级、产品验收 | 建议 1.0 FTE（M2） | TBD | 不批准安全/医疗结论 | 缺岗 |
| Commercial/Finance Owner | TBD-REAL-PERSON | TBD | TBD | 预算、采购、财务承诺、产品外研究支付 | 按 Gate 和采购窗口 | TBD | 仅在书面财务授权范围内批准 | 缺岗 |
| Technical/Engineering Owner | TBD-REAL-PERSON | TBD | TBD | 架构与工程模块；指定 Code Custodian/Build Executor | 建议 1.0 FTE | TBD | 不作为唯一独立 QA | 缺岗 |
| Environment/Operations Owner | TBD-REAL-PERSON | TBD | TBD | 隔离环境、运行权限、观测、恢复 | M1 按窗口；M2 0.5—1.0 FTE | TBD | 环境操作不等于证据接受 | 缺岗 |
| Named Executor | TBD-REAL-PERSON | TBD | TBD | 隔离环境正式重跑 | 按执行窗口 | TBD | 不得兼任 Independent Reviewer | 缺岗 |
| Independent QA Lead | TBD-REAL-PERSON | TBD | TBD | 测试策略、质量结论和准出建议 | 建议 0.5—1.0 FTE | TBD | 与主要作者分离 | 缺岗 |
| Independent Reviewer | TBD-REAL-PERSON | TBD | TBD | hash、范围、附件和限制的独立复核 | 按复核窗口 | TBD | 与 Executor/Evidence Coordinator 分离 | 缺岗 |
| Privacy/Data Protection Owner | TBD-REAL-PERSON | TBD | TBD | 数据合法性、最小化、访问、保留删除和隐私风险接受 | 建议 0.2—0.5 FTE | TBD | 技术作者不得替代正式批准 | 缺岗 |
| Security Control Approver | TBD-REAL-PERSON | TBD | TBD | DLP 技术方法、安全控制和安全风险接受 | 建议 0.2—0.5 FTE | TBD | DLP 方法作者不得成为唯一批准人 | 缺岗 |
| Legal/Compliance Owner/Reviewer | TBD-REAL-PERSON | TBD | TBD | 法律适用性、合同、研究/内容/数据合规审查 | 按 Gate 节点 | TBD | Agent 不提供正式法律结论 | 缺岗 |
| Evidence Owner | TBD-REAL-PERSON | TBD | TBD | Evidence 范围、manifest、访问保留和状态审计 | 建议 0.2—0.5 FTE | TBD | Evidence Coordinator 不得自我接受 | 缺岗 |
| Release/Configuration Owner | TBD-REAL-PERSON | TBD | TBD | Tested commit、命令/预期冻结、发布配置 | 建议 0.2—0.5 FTE | TBD | Release Executor 不得成为唯一 Authority | 缺岗 |
| Domain Safety Owner | TBD-REAL-PERSON | TBD | TBD | 育儿/健康内容安全、政策和专业升级 | M2 前确认 | TBD | 内容作者不得自批 | 缺岗 |
| Credentialed Medical Reviewer | TBD-REAL-PERSON | TBD | TBD | 医疗主张、锁定文案和高风险升级审查 | M2 前确认；可外部兼职 | TBD | 必须具备适用资质，不由 Agent 代替 | 缺岗 |
| Research Owner | TBD-REAL-PERSON | TBD | TBD | 研究协议、样本、指标、停止规则和结果解释 | M2 设计前确认 | TBD | 执行与独立审核分离 | 缺岗 |
| Data Custodian | TBD-REAL-PERSON | TBD | TBD | 数据环境、访问、导出、保留与删除操作 | M2 设计前确认 | TBD | 不单独批准自身访问规则 | 缺岗 |
| Support Owner | TBD-REAL-PERSON | TBD | TBD | 支持渠道、投诉和升级 | 试点前确认 | TBD | 不越权作医疗/法律承诺 | 缺岗 |
| Incident Commander | TBD-REAL-PERSON | TBD | TBD | 事件指挥和立即暂停止损 | 试点前确认并有值班替补 | TBD | 严重事件关闭需独立授权 | 缺岗 |
| Pilot Sponsor / Change Authority | TBD-REAL-PERSON | TBD | TBD | 试点 Go/No-Go、重启、继续、终止和变更批准 | 试点前确认 | TBD | 不兼任唯一 Release Executor | 缺岗 |

### 6.1 岗位名称映射

- `Delivery Owner / M1 Owner` 只有经书面指定时才同时承担 `M1 Execution Owner`；不得因此兼任 Named Executor 或 Independent Reviewer。
- `Release Owner` 与 `Release/Configuration Owner` 是同一岗位称谓；`Evidence Owner` 与 `Evidence Coordinator` 是不同责任，前者对范围和接受负责，后者只整理材料。
- `Independent QA Lead` 对测试策略和质量结论负责，`QA Executor` 执行测试；`Independent Reviewer` 对 Evidence 做独立复核。可由同一实名人员兼任 QA Lead/Reviewer，但不能与代码作者、Named Executor 或 Evidence Coordinator 冲突。
- `Engineering Owner` 指定 `Code Custodian` 和 `Build Executor`；`Environment/Operations Owner` 指定 `Environment Owner`。每项兼任都必须写入授权和职责分离检查。
- `Privacy/Data Protection Owner`、`Security Control Approver` 和 `Legal/Compliance Reviewer` 默认分立；只有同一真人具有三类可核验授权时才可书面兼任。
## 7. 分阶段容量与启用决定

| 阶段 | 建议真实容量 | 必须到岗 | 当前决定 |
| --- | ---: | --- | --- |
| M1 解阻 | 约 3.5—5 FTE，另加 Sponsor 0.05—0.1 | Sponsor、M1 Owner、技术/执行、独立 QA、Privacy/Security、Release/Evidence | Conditional Go：只做材料与环境准备 |
| 正式 M2 | 约 7.5—10 FTE | Product、Research、Architect、后端/数据、Web、小程序、QA、UX、安全隐私、平台、内容安全 | No-Go：等待 M1、实名与预算 |
| 受控试点 | 约 10—14 FTE | 增加研究分析、客户支持、事故指挥、领域专业复核 | No-Go |
| 发布运营 | 约 12—16 FTE | 关键模块双人覆盖、值班、持续安全与回归 | No-Go |

正式 M2 工程容量至少拆分为后端/数据 1—2 人、Web 前端 1 人、微信小程序/移动端 1 人、QA 自动化 1 人、平台/SRE 0.5—1 人。Agent 实施时按模块实例化工程任务所有者并指定唯一文件边界，不靠创建同名角色解决容量问题。

商业财务、法律合规、隐私、安全、持证医学和 Evidence 职责可以由具备相应授权的兼职人员或外部专业人员承担，因此不机械叠加到 FTE 总数；但每项必须实名、记录授权范围、投入和替补，不能以“已咨询”代替唯一 A。

## 8. 强制职责分离与停止条件

- 代码主要作者不得成为唯一 Independent QA Lead。
- M1/M2 Executor 不得成为同一材料的 Independent Reviewer。
- DLP 方法作者不得成为唯一最终 Approver。
- Evidence Coordinator 不得成为 Evidence 最终接受人。
- 内容作者不得成为 Domain Safety 最终批准人。
- Release Executor 不得成为唯一 Release Authority。
- Incident Commander 在达到预先批准的高风险阈值时有权立即暂停运行和启动止损，不等待 Sponsor；Pilot Sponsor 对重启、继续或终止负责。
- Agent 输出创建者不得被表述为“人类独立复核”。

任一关键职责没有唯一实名 `A`、授权范围不可核验、执行与独立复核无法分离、DLP 未经真实批准、Tested commit 未冻结，或使用 Agent/共享账号代替实名人员时，正式 M1/M2/试点均保持 No-Go 或 Blocked。

## 9. 实名人员接受确认模板

每位承担 A/R/C 的人员至少补齐：

- 实名、组织/部门、正式岗位和组织联系方式；
- 授权依据链接、授权范围、生效/失效日期；
- 每周投入、响应 SLA、替补及替补授权；
- 利益冲突、职责分离检查、本人接受日期与记录链接。

完成填写后，由 Sponsor 核验岗位覆盖和授权，由 CEO 角色复核范围与容量建议，由 PM 更新依赖和到岗状态；正式签署仍进入 12 号 Gate A 签署包。

## 10. CEO 审核记录

> 审核日期：2026-09-09
> 审核结论：**Conditional Go——文档编制与非正式技术预检可继续；正式 M1、M2 真实研究/真实数据、外部试点和发布均为 No-Go。**
> 审核性质：CEO Agent 的管理建议，不是 Sponsor、组织 Owner、Gate、隐私、安全、医学或法律正式批准。

CEO 必须修正项已纳入本版：

- 显式增加 Commercial/Finance Owner 和 Evidence Owner；
- 将隐私、数据保护、安全控制和法律合规职责拆分；
- 增加 Credentialed Medical Reviewer 和 Data Custodian；
- 将产品分析研究员提前到正式 M2 方案设计前；
- 统一 Delivery、Release、Evidence、QA/Reviewer 与工程环境岗位映射；
- 明确 Incident Commander 可立即暂停止损，Pilot Sponsor 决定重启、继续或终止。

下一次 CEO 复核发生在组织填入实名、部门、授权依据、投入、替补和生效时间后。
