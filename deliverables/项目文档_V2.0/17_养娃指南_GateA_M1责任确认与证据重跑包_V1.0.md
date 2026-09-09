# 养娃指南：Gate A M1 责任确认与证据重跑包 V1.0

> 建立日期：2026-09-02
> 当前状态：**Draft / Blocked——等待真实 Sponsor 指定责任人与批准证据边界**
> 适用范围：仅合成数据、隔离环境、Gate A 去风险活动
> 不授权：MVP-0 正式开发、真实个人或健康数据、产品试点、公开 AI、Gate B/C 预算或 Gate 状态升级

## 1. 目的与启动规则

本包是 [M1 证据与治理台账](./16_养娃指南_GateA_M1证据与治理台账_V1.0.md) 的解阻入口，用于先确认责任、授权和证据边界，再由真实执行者完成一次新的 Spike 02 正式重跑。它不是签署记录、执行日志或 Evidence。

启动正式重跑前，以下三项必须同时具备：

1. 真实 Evidence Owner、执行者和职责分离的独立复核者已确认；
2. Privacy/Security 已批准 deliverables/ 的补充 DLP/PII 扫描方法；
3. 被测提交、适用对象、预期计数、证据保留与访问规则已冻结。

任一项缺失时，只能准备环境和候选规则，不得创建正式 Evidence ID、不得声称已经执行，也不得把预演测试摘要登记为通过。

## 2. Sponsor / 授权方待确认表

以下字段只能由真实组织填写。Git 作者、文档作者、AI 团队或模拟角色不得代填。

| 待确认项                | 必需内容                               | 当前值     | 关闭标准                                       |
| ----------------------- | -------------------------------------- | ---------- | ---------------------------------------------- |
| Sponsor / 授权依据      | 姓名、组织身份、授权来源               | TBD-GATE-A | 身份与授权可由组织系统核验                     |
| M1 项目负责人           | 姓名、职责、升级路径                   | TBD-GATE-A | 能协调 Owner、日期与阻塞升级                   |
| Evidence Owner          | 姓名、证据范围、保留责任               | TBD-GATE-A | 对 manifest、访问和状态审计负责                |
| 执行者                  | 姓名、组织账号、执行环境权限           | TBD-GATE-A | 能在隔离 clean checkout 运行并直接捕获原始输出 |
| 独立复核者              | 姓名、授权角色、与执行者职责分离说明   | TBD-GATE-A | 能复算 hash、核对范围并签署复核意见            |
| Privacy/Security 审批人 | 姓名、补充 DLP/PII 方法批准记录        | TBD-GATE-A | 扫描器、规则版本、哨兵和排除项获批             |
| 目标执行窗口            | ISO-8601 起止时间与时区                | TBD-GATE-A | 只是计划窗口，不写入实际执行时间               |
| 数据与环境              | synthetic 数据集、L1—L5 说明、环境标识 | TBD-GATE-A | 明确不含真实个人、健康或临床数据               |
| 访问与保留              | 原件位置、权限、保留期、删除/事件流程  | TBD-GATE-A | 与 PIA、组织政策和 Evidence 规则一致           |

此表完成不等于最终 Gate A 会签；S1—S8 的正式决定仍只能写入 [12 号签署包](./12_养娃指南_GateA决策登记与签署包_V1.0.md)。

岗位级责任、Agent 支持能力、职责分离和实名缺口汇总见 [18 号团队岗位 RACI 与实名到岗表](./18_养娃指南_团队岗位RACI与实名到岗表_V1.0.md)；该表不得替代本节真实组织填写。

## 3. 重跑前冻结契约

### 3.1 Evidence 身份

- 历史 [EV-20260901-SPIKE02-001](./evidence/tests/SPIKE-02/20260901_test_SPIKE02_synthetic-local_v1.meta.md) 永久保持“已执行-阻塞”，不得补造附件或覆盖。
- 新 Evidence ID 只能在正式运行发生时，按实际日期和 [Evidence Index](./evidence/INDEX.md) 中的下一可用序号创建；当前不预留具体 ID。
- 新重跑证据与历史摘要使用 Related evidence / Replaces for Gate 关系；只有纠正旧记录事实时才使用 Supersedes，不得把重跑伪装成历史原件的修订。
- Tested commit 必须写完整 SHA。候选基线是 d96b9942d0dfd0d96b2ad75873c30d713c948d6d，但仍须由真实 Owner 在执行前明确批准；本模板不能代替该批准。
- Evidence commit 在证据提交后由 Git 历史解析，不写循环自引用 hash。

### 3.2 适用范围与预期

正式预注册至少包含：

- 关联 Gate、ADR、Requirement 和 Test ID；相似语义不等于完整 P0 覆盖；
- 能证明与不能证明的边界；不得证明生产、合规、临床、恢复或真实身份；
- 历史 8 个测试文件、58 项通过只属于 EV-20260901-SPIKE02-001 的摘要；新增 M1-READY-01 工具测试后，正式重跑必须在执行前从获批 Tested commit 冻结当前文件数、用例数、0 fail 和 0 未获批 skip/todo，不能沿用历史计数；
- Spike 02 HTTP、关系型、Worker 定向套件逐用例通过，其中关系型基线为 9/9；
- 不可变性 UPDATE/DELETE 探针若未按新方案重跑并保存前后状态，必须列入 cannot_prove 或另建 Evidence；
- DLP 分成受控源码扫描与 deliverables/ 补充扫描，结论不得互相替代。

计数或命令若因代码变更需要调整，必须在执行前由 Owner 与 QA 重新冻结，不能在看到结果后回填预期。

截至 2026-09-03，M1-READY-01 开发工作树的 NON_EVIDENCE QA 回归为 9 个测试文件、80/80。该计数只用于表明新增工具测试已改变工程基线，不是正式重跑的冻结值、原始附件或 Evidence；未来仍须从获批 Tested commit 在执行前重新确认。

## 4. 隔离 clean checkout 预检

正式执行应使用新的隔离 worktree 或 CI checkout。最低预检命令如下；执行器必须直接记录 stdout、stderr、开始/结束时间、时区和 exit code。

```powershell
git rev-parse HEAD
git status --porcelain=v1 --untracked-files=all
git diff --no-ext-diff --binary
git diff --cached --no-ext-diff --binary
git show -s --format=fuller HEAD
node --version
pnpm --version
Get-FileHash -Algorithm SHA256 package.json,pnpm-lock.yaml
```

预检通过要求：HEAD 等于获批的完整 SHA；工作树、未跟踪文件和暂存区均为空；OS/架构、时区、Node/pnpm、lockfile/config hash 已进入 provenance。预检失败时停止正式测试，状态保持“未执行/无证据”或按真实情况登记“已执行-阻塞”。

## 5. 最低正式运行集

命令以获批 Tested commit 中的 package.json 为准。最低运行集：

```powershell
pnpm install --frozen-lockfile
pnpm verify
pnpm exec vitest run tests/spike-02-http.test.ts tests/spike-02-relational.test.ts tests/spike-02-worker.test.ts --reporter=verbose
pnpm verify:dlp
```

每条命令必须独立记录：完整命令、工作目录、ISO-8601 起止时间与时区、持续时间、stdout、stderr、exit code、缓存状态、配置 hash、pass/fail/skip/todo。pnpm verify 内含的 DLP 与单独 DLP 都要保留结果；后一次成功不能遮盖前一次失败。

正式运行结束后必须再次捕获以下命令，并与执行前结果比较：

```powershell
git status --porcelain=v1 --untracked-files=all
git diff --no-ext-diff --binary
git diff --cached --no-ext-diff --binary
```

证据附件应写入 worktree 外的受限临时目录。结束时出现新的未跟踪文件或任何受跟踪/暂存差异，均须解释并由复核者判定；无法证明被测输入未变化时不得进入“已执行-待复核”。

## 6. 原始附件清单

建议同一 stem 保存以下不可拆分材料；实际格式由 Owner 与 Privacy/Security 在执行前冻结：

| 附件                              | 最小内容                                                |
| --------------------------------- | ------------------------------------------------------- |
| .meta.md                          | 关联对象、预期、实际、证明边界、人员与状态              |
| .run-manifest.json                | 命令顺序、时间、退出码、环境和结果计数                  |
| .provenance.txt                   | commit/status/diff、OS、Node/pnpm、lockfile/config hash |
| .install.stdout.log / .stderr.log | frozen install 原始输出                                 |
| .verify.stdout.log / .stderr.log  | 完整门禁原始输出                                        |
| .spike02.stdout.log / .stderr.log | 定向套件逐用例原始输出                                  |
| .junit.xml 或 .results.json       | 机器可读结果；不得覆盖首次运行日志                      |
| .dlp-controlled.log               | verify:dlp 受控源码扫描与排除清单                       |
| .dlp-deliverables.log             | 获批规则对交付与 Evidence 目录的补充扫描                |
| .redaction-manifest               | 脱敏字段、理由、原件位置和访问控制                      |
| .sha256                           | 最终附件清单 hash；manifest 不包含自身 hash             |
| 受保护复核记录                    | 实名复核者、组织身份、结论、条件和覆盖范围              |

原始日志若含真实秘密或不应入库的受控信息，立即隔离并按事故流程撤销/轮换；仓库只保存获批脱敏副本、原件 hash 和受控位置，不得为“证据完整”提交秘密。

## 7. deliverables/ 补充 DLP/PII 契约

仓库 verify:dlp 当前明确排除 deliverables/，所以其 exit 0 不能覆盖本证据包。正式运行前必须由 Privacy/Security 批准：

1. 扫描器、规则版本、扫描目录、允许的唯一排除项与保留策略；
2. 安全假 secret/假 PII 哨兵，用于证明规则不是空运行；哨兵验证后不得留在最终包；
3. 首次扫描、修正记录、最终包复扫和扫描报告自身处理方式；
4. 对被脱敏日志的 redaction manifest 和受控原件访问规则。

当前团队执行的临时正则扫描只能作为工作区 QA 检查，不能代替上述获批方法或登记为正式 Evidence。

M1-READY-01 提供的候选扫描与捕获预演见 [工程预检说明](../../../docs/architecture/gate-a/m1-ready-01.md)。其 runner 输出统一标记为 NON_EVIDENCE，候选扫描器不会静默排除 deliverables/ 子目录；两者均不能代替本节所需的 Privacy/Security 批准。

## 8. 状态转换与停止条件

| 状态          | 判定                                                              |
| ------------- | ----------------------------------------------------------------- |
| 未执行/无证据 | Owner/复核者/DLP 方法未批准，或正式运行尚未开始                   |
| 已执行-阻塞   | clean checkout、环境、附件、时间、hash、身份或补充 DLP 任一不完整 |
| 已执行-失败   | 命令 exit 非 0、计数不符、存在未获批 skip/todo、边界或 DLP 失败   |
| 已执行-待复核 | 命令和补充扫描通过，附件/hash/clean commit 齐全，只缺独立复核     |
| 已通过        | 复核者以实名组织身份复算并核对全部材料，签署范围和限制            |

遇到以下任一情况立即停止并保留真实失败材料：发现真实数据或秘密、被测 SHA 不符、工作树不干净、命令/预期在结果出现后被修改、扫描器哨兵未命中、附件丢失或执行/复核职责无法分离。

## 9. 完成定义与交接

本解阻包只有在第 2 节真实责任与授权均可核验、冻结契约获批、正式重跑材料齐全且独立复核完成后，才允许把新 Evidence 提交 Index 评审。完成后仍不得自动改变 51 个 P0、ADR、DEC、H3/H7、S1—S8 或 Gate A 状态；每个对象必须按自身验收标准另行决定。

立即交接顺序：

1. Sponsor 填写并核验第 2 节；
2. Evidence Owner、QA、Privacy/Security 冻结第 3—7 节；
3. 执行者在隔离 clean checkout 执行；
4. 独立复核者复算 hash、核对范围并给出结论；
5. 在 Evidence Index 创建新记录，以 Replaces for Gate 关联旧 EV，并保持旧 EV 的阻塞历史不变。
