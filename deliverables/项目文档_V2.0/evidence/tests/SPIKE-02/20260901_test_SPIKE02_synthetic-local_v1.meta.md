# EV-20260901-SPIKE02-001 元数据

> 登记性质：历史执行摘要导入
> 当前状态：**已执行-阻塞**
> 禁止用途：不得作为 Gate A、ADR、生产、合规、恢复、临床或 51 个 P0 需求“已通过”的证据

## 1. 最小元数据

| 字段                          | 记录                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| Evidence ID                   | EV-20260901-SPIKE02-001                                                                       |
| 关联对象                      | Gate A；ADR-A03/A04/A05 的候选工程输入；COL-05、COL-06、RGT-02、OPS-04、OPS-05 的候选部分关联 |
| 类型                          | test / historical-import                                                                      |
| 记录的执行日期                | 2026-09-01                                                                                    |
| 实际开始/结束时间与时区       | TBD-GATE-A；历史摘要未保留，不能从 commit 时间推定                                            |
| 执行者                        | TBD-GATE-A；不得把 Git 作者或 AI 团队视为执行者                                               |
| 复核者                        | TBD-GATE-A；尚无实名独立复核                                                                  |
| Tested commit（历史摘要记录） | 5795f5f51265242fdac60f6645620f205d516b63；尚未由原始附件独立核验                              |
| 独立核验的 Tested commit      | TBD-GATE-A；必须由重跑原始附件、工作树状态与 hash 建立                                        |
| 顾问评审来源                  | cc40eca274d4ce1a92327c85595d38e2b28baffe；仅为治理输入，不是签署                              |
| Evidence commit               | 由 Git 历史解析包含本文件的提交；不在文件内声明循环自引用 hash                                |
| 环境                          | synthetic-local；Windows；Node.js v22.22.1；pnpm 11.19.0                                      |
| 数据分类                      | 仅合成数据；使用 L5 形状的 consent/audit 安全字段，但不包含真实 L1—L5 个人或健康数据          |
| 访问与保留                    | 仓库内受控文本元数据；无原始日志附件；保留期和正式访问策略仍为 TBD-GATE-A                     |
| Supersedes                    | 无                                                                                            |

## 2. 已记录命令与结果摘要

以下内容来自 [Spike 02 证据页](../../../../../docs/architecture/gate-a/spike-02.md) 的历史摘要，不是本目录保存的原始执行输出：

| 命令/阶段                                              | 文档记录结果                     |
| ------------------------------------------------------ | -------------------------------- |
| pnpm exec vitest run tests/spike-02-relational.test.ts | exit 0；1 个文件、9/9 测试通过   |
| pnpm verify                                            | exit 0；8 个文件、58/58 测试通过 |
| format / typecheck / build / test                      | 文档记录为通过                   |
| dependency boundaries / DLP                            | 文档记录为通过                   |

文档还记录了 audit/outbox UPDATE / DELETE 被不可变触发器拒绝的一次性 QA 探针。该探针没有独立原始输出，因此不作为本 Evidence 的持续通过项。

## 3. 阻塞原因

历史执行缺少以下强制材料：

- 执行器直接捕获的完整 stdout/stderr 和机器可读结果；
- 精确开始/结束时间及时区；
- 执行时工作树 clean/dirty 状态和 patch hash；
- lockfile、测试配置、规则配置及原始附件 SHA-256；
- 实名执行者和职责分离的实名复核者；
- 原始附件的访问权限、保留期和 redaction manifest。

因为缺失项无法通过摘要追溯补造，本 Evidence 状态必须保持“已执行-阻塞”，不得改为“已执行-待复核”或“已通过”。

## 4. 能证明与不能证明

可以证明：

- 固定提交中存在可重跑的 Spike 02 工程实现、自动化测试和验证命令；
- Spike 02 文档在 2026-09-01 记录了上述 synthetic-local 结果摘要；
- 当前登记没有隐藏已知的原始材料缺口。

不能证明：

- 历史命令输出未经删改或所有测试无跳过；
- 生产数据库、真实身份、TLS、跨主机 Worker、容量、备份恢复或 RPO/RTO；
- 运行时全链路 DLP、安全、隐私、医学、临床或合规结论；
- COL-05/COL-06/RGT-02/OPS-04/OPS-05 或其他 P0 的正式五类场景已完成；
- Gate A、任何 ADR、专业决策或发布已经获得授权。

## 5. 解除阻塞的正确方式

1. 在固定、干净的被测 commit 上重新执行，而不是补造 2026-09-01 原始日志。
2. 按实际重跑日期创建新的 Evidence ID。
3. 由执行器直接保存 stdout/stderr、机器可读结果、exit code、起止时间和附件 hash。
4. 记录环境、lockfile/config hash、数据分类、访问与保留。
5. 由实名且职责分离的复核者核对原始结果。
6. 在 [Evidence Index](../../INDEX.md) 中用 Related evidence / Replaces for Gate 关联新旧运行；只有纠正本记录事实时才使用 Supersedes / Superseded by。

正式签署和状态变化仍以 [Gate A 决策登记与签署包](../../../12_养娃指南_GateA决策登记与签署包_V1.0.md) 为准。
