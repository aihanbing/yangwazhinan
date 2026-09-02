# 养娃指南：Gate A M1 证据与治理台账 V1.0

> 建账日期：2026-09-02
> 当前状态：**Blocked——框架已建立，实名 Owner、目标日期、原始证据与真实签署尚未闭环**
> 当前授权：维持 Gate A Conditional Go；本台账不构成正式会签或范围扩大
> 证据索引：[Evidence Index](./evidence/INDEX.md)
> 正式决策入口：[Gate A 决策登记与签署包](./12_养娃指南_GateA决策登记与签署包_V1.0.md)
> 解阻入口：[M1 责任确认与证据重跑包](./17_养娃指南_GateA_M1责任确认与证据重跑包_V1.0.md)

## 1. 目的与效力边界

本台账用于把 Gate A 的归纳工作流、ADR、专业决策、H3/H7、Evidence ID 和最终签署责任建立可追踪关系。它是 M1 管理工具，不替代任何 ADR、专业意见、研究预注册或真实签名。

- 真实姓名、授权依据、目标日期和签署日期必须由真实组织提供；未知项保持 TBD-GATE-A。
- 计划 Owner、会议日期或 Git 作者不能被视为真实签署人。
- 工程测试摘要不能替代原始输出、完整性 hash 和实名独立复核。
- M1 完成只允许进入后续去风险活动，不授权 MVP-0、真实数据、试点、公开 AI 或 Gate B/C 预算。

## 2. 治理完成度快照

| 对象              | 总数 |   已完成 | 当前状态                       |
| ----------------- | ---: | -------: | ------------------------------ |
| ADR-A01—A11       |   11 |        0 | 全部 Proposed / 待签署         |
| 业务与专业决策    |    8 |        0 | 全部待签署                     |
| H3/H7 预注册项    |    7 |        0 | 全部 TBD-GATE-A / 待签署       |
| Gate A 最终签署方 |    8 |        0 | 姓名、决定、日期和证据链接为空 |
| 正式 Evidence ID  |    1 | 0 个通过 | 1 个历史摘要为已执行-阻塞      |

## 3. GA-P0 归纳工作流

GA-P0-01—11 是 M1 的归纳跟踪工作流，不与 ADR-A01—A11 一一对应，也不能替代 ADR、DEC、H3/H7 或最终会签。

| ID       | 工作流                 | 主要关联对象                                           | 建议职责角色       | 实名 Owner | 目标日期   | 当前 Evidence                             | 状态    | 退出条件                                                     |
| -------- | ---------------------- | ------------------------------------------------------ | ------------------ | ---------- | ---------- | ----------------------------------------- | ------- | ------------------------------------------------------------ |
| GA-P0-01 | 正式 Evidence ID       | A01—A11；全部 DEC/H3/H7                                | QA/发布            | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（阻塞）           | Blocked | 索引、原始附件、hash、实名执行/复核和状态审计完整            |
| GA-P0-02 | 真实签署               | A01—A11；全部 DEC/H3/H7；S1—S8                         | Sponsor/项目负责人 | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | 必需签署方实名、授权可核验，条件与异议有留痕                 |
| GA-P0-03 | 身份                   | A01；依赖 A03/A06；DEC-PLT/PRIV                        | 身份 Owner         | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | 提供方、绑定/找回/冲突/再认证/会话/申诉及威胁模型冻结        |
| GA-P0-04 | 目标数据库与访问层     | A04；依赖 A03/A05/A06；DEC-PRIV/OPS                    | 数据架构           | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅候选输入）     | Blocked | 目标引擎、隔离、主体边界、最小权限、迁移和回滚证据齐备       |
| GA-P0-05 | 恢复                   | A02/A05/A06；依赖 A04；DEC-PRIV/OPS                    | 平台/运维          | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | RPO/RTO、备份恢复、撤权/墓碑重放、故障切换和退出计划可复核   |
| GA-P0-06 | Worker/Outbox/可观测性 | A05；依赖 A02/A04/A06；DEC-OPS/PRIV                    | 平台               | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅候选输入）     | Blocked | 跨主机、fencing、幂等、顺序、退避、DLQ、容量、告警和值班冻结 |
| GA-P0-07 | 安全与 DLP             | A01/A02/A04/A05/A06/A07/A09；DEC-PRIV/PLT/OPS          | 安全               | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅静态候选输入） | Blocked | 网络、TLS、密钥、最小权限、供应链和运行时数据流控制获批      |
| GA-P0-08 | 医学                   | A07/A08/A10；DEC-MED/OPS/RSCH；H3-01—04                | 医学安全           | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | 规则来源、禁止输出、升级条件、锁定文案和对抗计划完成会签     |
| GA-P0-09 | 隐私                   | A01/A02/A04/A05/A06/A07/A09/A11；DEC-PRIV/RSCH/COM/OPS | 隐私/法务          | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | 数据地图、PIA、依据/同意、保留删除、主体权利和供应商清单会签 |
| GA-P0-10 | 研究                   | A09/A10/A11；DEC-BUS/PRIV/RSCH/COM；全部 H3/H7         | 研究               | TBD-GATE-A | TBD-GATE-A | 无                                        | Blocked | 招募、知情、隔离环境、预注册、缺失处理、退出和导出契约冻结   |
| GA-P0-11 | 平台与 API 最小方案    | A01/A02/A03/A04/A05/A07/A08；DEC-BUS/PLT/OPS/BUD       | 产品/技术/QA       | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅候选输入）     | Blocked | 三端范围、无障碍/弱网、正式 API、团队能力和容量成本完成评审  |

## 4. ADR 建账

| ADR     | 主题                            | 主关联 GA-P0   | 角色 Owner     | 实名 Owner | 目标日期   | Evidence ID                               | 状态     | M1 退出条件                                             |
| ------- | ------------------------------- | -------------- | -------------- | ---------- | ---------- | ----------------------------------------- | -------- | ------------------------------------------------------- |
| ADR-A01 | 三端登录、身份绑定与找回        | 02/03/07/09/11 | 身份 Owner     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | Owner、会签、身份候选、威胁模型和证据要求明确           |
| ADR-A02 | 云、地域、网络、KMS、备份与退出 | 02/05/06/07/09 | 平台 Owner     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 云/地域候选、RPO/RTO、密钥、恢复与退出验证路径明确      |
| ADR-A03 | Node/Taro/Nest/MySQL 版本与升级 | 02/04/11       | 技术负责人     | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（不构成选型）     | Proposed | 技术栈边界、版本、团队能力、升级/回滚证据要求明确       |
| ADR-A04 | 数据访问层与事务隔离            | 02/04/09       | 数据架构 Owner | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅事务形状输入） | Proposed | 目标数据库、SubjectScopedRepository、隔离和迁移验收明确 |
| ADR-A05 | Outbox/Worker、重试、死信与幂等 | 02/05/06       | 平台 Owner     | TBD-GATE-A | TBD-GATE-A | EV-20260901-SPIKE02-001（仅合成语义输入） | Proposed | 拓扑、事件契约、fencing、重试/DLQ、运维和恢复验收明确   |
| ADR-A06 | L3/L5 加密、导出与恢复          | 02/03/05/07/09 | 安全 Owner     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 密钥、轮换、导出、保留和恢复后墓碑重放路径明确          |
| ADR-A07 | 内容运营台与管理员 MFA          | 02/07/08/11    | 内容运营 Owner | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | SOP、RBAC/MFA、双人批准和撤回验证要求明确               |
| ADR-A08 | SafetyRules 与锁定文案          | 02/07/08       | 医学安全 Owner | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 规则 Owner、来源、版本、响应和回滚验收明确              |
| ADR-A09 | 研究环境、知情、保留与导出      | 02/07/09/10    | 研究负责人     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 独立环境、知情、保留删除和单向导出要求明确              |
| ADR-A10 | Gate B 队列与 H3/H7             | 02/08/10       | 研究 Owner     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 预注册、样本/时间、阈值和停止条件明确                   |
| ADR-A11 | 产品外研究支付                  | 02/09/10       | 商业 Owner     | TBD-GATE-A | TBD-GATE-A | 无                                        | Proposed | 法务/隐私/财务审批路径和去识别结果契约明确              |

## 5. 业务与专业决策建账

| 决策 ID     | 主题                         | 主关联 GA-P0         | 角色 Owner   | 实名 Owner | 目标日期   | Evidence ID | 状态   |
| ----------- | ---------------------------- | -------------------- | ------------ | ---------- | ---------- | ----------- | ------ |
| DEC-BUS-01  | 城市、真实问题、三旅程范围   | 10/11                | 产品/Sponsor | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-MED-01  | S0/S1/S2、升级与禁止输出     | 08                   | 医学安全     | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-PRIV-01 | 字段、依据、保留、删除与权利 | 03/04/05/06/07/09/10 | 隐私/法务    | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-RSCH-01 | 招募、知情、环境、分析与退出 | 08/09/10             | 研究         | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-COM-01  | H7 与独立支付流程            | 09/10                | 商业/财务    | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-PLT-01  | Web/PC/微信能力与发布矩阵    | 03/07/11             | 产品/UX/技术 | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-OPS-01  | 内容运营、纠错、MFA 与审计   | 04/05/06/07/08/09/11 | 内容运营     | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |
| DEC-BUD-01  | 团队、采购、预算与退出点     | 11                   | Sponsor/财务 | TBD-GATE-A | TBD-GATE-A | 无          | 待签署 |

## 6. H3/H7 稳定编号

| ID    | 项目                  | 主关联 GA-P0 | 角色 Owner             | 实名 Owner | 目标日期   | 证据要求                     | 状态   |
| ----- | --------------------- | ------------ | ---------------------- | ---------- | ---------- | ---------------------------- | ------ |
| H3-01 | 最小变化              | 08/10        | 研究/统计/医学/产品    | TBD-GATE-A | TBD-GATE-A | 预注册阈值与理由             | 待签署 |
| H3-02 | 个体恶化上限          | 08/10        | 研究/医学/情绪安全     | TBD-GATE-A | TBD-GATE-A | 停止规则与升级路径           | 待签署 |
| H3-03 | 质性否决              | 08/10        | 研究/产品/医学         | TBD-GATE-A | TBD-GATE-A | 质性标准和判定流程           | 待签署 |
| H3-04 | ITT、完成者与缺失处理 | 08/10        | 研究/统计              | TBD-GATE-A | TBD-GATE-A | 分析集、缺失与敏感性方案     | 待签署 |
| H7-01 | 最低有效支付人数/比例 | 10           | 商业/财务/研究         | TBD-GATE-A | TBD-GATE-A | 阈值、样本与判定规则         | 待签署 |
| H7-02 | 退款/可退订金观察期   | 10           | 商业/法务/财务         | TBD-GATE-A | TBD-GATE-A | 观察期、退款和退出规则       | 待签署 |
| H7-03 | 设计合作有效性        | 09/10        | 商业/法务/隐私/Sponsor | TBD-GATE-A | TBD-GATE-A | 买方 Owner、预算路径和下一步 | 待签署 |

## 7. 最终签署方建账

计划信息不能写入正式签署页。只有真实签署动作发生后，才允许在 12 号签署包填写姓名、决定、条件、日期和 Evidence ID。

| 代码 | 签署角色        | 实名签署人 | 授权依据   | 计划评审日期 | 当前状态 |
| ---- | --------------- | ---------- | ---------- | ------------ | -------- |
| S1   | Sponsor         | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S2   | 产品负责人      | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S3   | 医学安全负责人  | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S4   | 隐私/法务负责人 | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S5   | 技术负责人      | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S6   | 研究负责人      | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S7   | 商业/财务负责人 | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |
| S8   | QA/发布负责人   | TBD-GATE-A | TBD-GATE-A | TBD-GATE-A   | Blocked  |

## 8. CR-A03-001（Open / Advisory）

| 字段                | 内容                                                                               |
| ------------------- | ---------------------------------------------------------------------------------- |
| 类型                | Change request；不是 ADR 决定                                                      |
| 当前状态            | Open / 待真实技术负责人评审                                                        |
| 建议 A03a           | Node/Nest 后端 runtime、framework 与 support matrix                                |
| 建议 A03b           | Taro、客户端平台与 build/release matrix                                            |
| MySQL               | 引擎和精确版本建议归 ADR-A04                                                       |
| 原 ADR-A03          | 继续 Proposed                                                                      |
| Superseded 条件     | 只有替代 ADR 已 Accepted、完成真实签署且建立双向链接后，原 A03 才能改为 Superseded |
| Owner/日期/Evidence | TBD-GATE-A / TBD-GATE-A / 无                                                       |

本记录只保存评审建议。若真实技术负责人否决拆分，应关闭 CR-A03-001，不改变 ADR-A03 的编号和状态。

## 9. M1 完成定义

M1 只有同时满足以下条件才能由真实项目负责人提请复审：

1. GA-P0-01—11 均有实名 Owner、ISO 目标日期、证据要求和退出/停止条件。
2. 11 个 ADR、8 个专业决策、7 个 H3/H7 项均有实名 Owner 和目标日期。
3. S1—S8 全部实名，授权依据可核验，评审日历已确认。
4. GA-P0 到 ADR、DEC、H3/H7、Evidence 和签署方的映射无悬空对象。
5. Evidence Index 可追到完整 tested commit、环境、原始附件、hash、状态和实名复核。
6. 12 或 13 号文件链接具体 Evidence ID；目录路径或结果摘要不能替代。
7. 51 个产品 P0 不因语义相似或 Spike 摘要被批量改成通过。
8. ADR-A03/A04/A05 和所有未签对象继续保持原状态，除非完成真实决策流程。
9. 当前 Conditional Go 的禁止范围不变。

## 10. 当前阻塞与下一动作

| 阻塞                  | 需要的真实动作                                   | 完成前状态                              |
| --------------------- | ------------------------------------------------ | --------------------------------------- |
| 实名责任缺失          | Sponsor 指定 ADR、DEC、H3/H7、GA-P0 和证据 Owner | M1 Blocked                              |
| 目标日期缺失          | Owner 提交并由项目负责人确认 ISO 日期            | M1 Blocked                              |
| Spike 02 原始证据缺失 | 在固定干净 commit 上按实际日期重跑并直接捕获附件 | EV-20260901-SPIKE02-001 保持已执行-阻塞 |
| 独立复核缺失          | 实名 QA/发布负责人复核附件、hash、范围和限制     | Evidence 不得标通过                     |
| 最终签署人未确认      | Sponsor 核验 S1—S8 身份与授权                    | Gate A 不升级                           |

下一步执行顺序以 [17 号解阻包](./17_养娃指南_GateA_M1责任确认与证据重跑包_V1.0.md) 为准：先确认真实 Owner、执行者、独立复核者和补充 DLP 方法，再冻结并执行新的 Evidence；不得直接进入正式 M2。

回滚规则：尚未进入 Evidence Index 的台账草稿或链接错误可通过 Git revert 恢复；Evidence ID 一旦进入 Index，其关键字段不得静默改写或删除，必须创建更正/替代记录并在 Index 关系侧保留双向关联。旧元数据若因签名或留存要求冻结，不强制改写，由新 Evidence 的 Supersedes 与 Index 中的旧→新关系共同完成双向追踪。
