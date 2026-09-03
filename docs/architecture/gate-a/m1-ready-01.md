# M1-READY-01：证据工具预检

> 状态：Engineering preflight / NON_EVIDENCE
> 数据边界：synthetic-only；不得输入真实个人、健康、临床或生产数据
> 治理边界：不创建 Evidence ID，不改变 Index、51 个 P0、ADR、DEC、H3/H7、S1—S8 或 Gate A 状态

## 目标

M1-READY-01 只验证未来正式执行所需的捕获、索引校验和候选 DLP 工具能否工作。它不满足实名授权、独立复核、规则批准或证据保留要求，任何输出都不得登记为正式 Evidence。

## 工具

- pnpm verify:evidence-index：只读检查 Evidence ID 格式和唯一性、Index/meta 一对一、状态与 Tested commit 一致、已通过记录的必填项及本地链接。
- pnpm verify:dlp:deliverables:candidate：递归枚举固定 deliverables/ 的全部普通文件；扫描受控文本和 DOCX 内 XML，对其他不支持类型列出相对路径并 fail closed，不静默排除子目录或文件。报告规则版本、总文件数、已扫描数和命中类别，不输出敏感值。该规则尚未获 Privacy/Security 正式批准。
- pnpm verify:m1-ready：执行上述两项和工具定向测试，不捕获正式材料。
- pnpm evidence:rehearse -- --output-root ABSOLUTE_PATH -- NATIVE_EXECUTABLE ARG...：将一次 NON_EVIDENCE 预演写到 worktree 外的新目录。

runner 要求 output root 已存在、为绝对路径且 realpath 位于 Git worktree 外。每次运行使用 exclusive-create 目录，保存 pre/post Git 状态与 diff、stdout/stderr、时间及时区、duration、exit/signal、Node/pnpm/HEAD、输入配置 hash、manifest 和排除 sha256.txt 自身的附件 hash。命令使用参数数组与 shell:false；Windows 上不得传 .cmd/.bat，应传原生可执行文件及参数。失败或 dirty worktree 仍保留材料并返回非零。

为避免递归，runner 明确拒绝 pnpm verify。正式执行命令、身份、预期计数、DLP 规则、保留和访问边界仍须先按 [17 号重跑包](../../../deliverables/项目文档_V2.0/17_养娃指南_GateA_M1责任确认与证据重跑包_V1.0.md) 冻结。

## 与历史基线的差异

历史 EV-20260901-SPIKE02-001 记录的是固定提交上的 8 个文件、58 项测试摘要；它继续保持“已执行-阻塞”。M1-READY-01 新增工具测试会改变当前工程测试计数，因此未来正式执行不得沿用 8/58，必须在执行前由真实 Owner 与 QA 从获批 Tested commit 冻结当时的文件数、用例数和命令。

## H3/H7 反链

稳定编号只用于追踪待签署条目，不代表预注册或签署完成：

- H3-01 至 H3-04、H7-01 至 H7-03：[12 号签署包第 4 节](../../../deliverables/项目文档_V2.0/12_养娃指南_GateA决策登记与签署包_V1.0.md#4-h3h7-预注册签署页结果不得预填)
- 治理汇总：[16 号 M1 台账](../../../deliverables/项目文档_V2.0/16_养娃指南_GateA_M1证据与治理台账_V1.0.md)

## 限制

- 候选扫描器不是获批 DLP/PII 方法，成功结果不是合规结论。
- rehearsal 输出明确为 NON_EVIDENCE，可丢弃，不能进入 Evidence Index。
- Index 校验器检查结构一致性，不验证实名、组织授权或附件真实性。
- 工具不能关闭 M1 的 Sponsor、Owner、执行者、独立复核者、Privacy/Security 或签署阻塞项。
