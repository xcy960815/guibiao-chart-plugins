# Guibiao Chart Plugins AI 协作入口

本文件是后续 AI 进入本项目时的薄入口与规则索引。长期执行规则和稳定事实放在 `.agents/`（详见 [.agents/core/documentation-policy.md](.agents/core/documentation-policy.md)）。

本仓库所有协作规则默认使用简体中文；代码、命令、标识符、路径保留原文。

本仓库是圭表（Guibiao BI）的官方扩展图表插件仓库与插件市场分发源（TypeScript 5.9 + ECharts 6.1 + esbuild + JSZip + Vitest），产物为纯静态文件，经 jsDelivr CDN 分发，无需部署独立服务器。

## 关联主仓库（协议真相源）

- 主仓库本机路径：`/Users/opera/Documents/my-repositories/guibiao`
- 宿主插件协议与白名单真相源：`/Users/opera/Documents/my-repositories/guibiao/shared/analysis/chart-plugin-protocol.ts`
- **5 个默认内置图表禁用 ID**：主仓仅保留 `table`、`kpiCard`、`interval`、`line`、`pie` 5 个内置图表，**严禁与这 5 个 ID 重名**；其余扩展图表及未来新图表均在本仓库开发、签名并发布。

## 核心红线（100% 保留）

- **`pack.json` 规则**：`protocol` 固定 `1`；`id` 与目录名一致且满足 `/^[a-z][a-zA-Z0-9]{0,63}$/`（**禁止短横线 `-`**）；升级已有插件**必须递增 `version`** 以穿透 jsDelivr CDN 缓存并触发主站升级按钮；`echartsModules` 仅限主仓 `ALLOWED_ECHARTS_MODULE_NAMES` 白名单；`geoMaps` 仅支持 `["china"]`；`fields` 仅支持 `switch`、`select`、`slider`、`number`、`axis-range`、`measure-role-split` 6 种声明式控件；**严禁携带 `.vue`、`.html` 或可执行界面文件**。
- **`plugin.ts` 规则**：零外部运行时依赖（仅允许 `import type`），导出 `validateFields(measureCount, dimensionCount, chartName)` 与 `render(config, chartConfig, sdk)`；SDK 类型在 `src/sdk-types.ts`，与主仓 `ChartPluginSdk` 保持一致。
- **Ed25519 私钥保护**：`scripts/build-plugins.mjs` 读取 `~/.guibiao/chart-plugin-signing-key.pem`（或 `GUIBIAO_PLUGIN_SIGNING_KEY_PATH`）执行官方签名；**严禁将私钥写入仓库或任何 Git 跟踪文件**。
- **本地调试流程**：在圭表主站打开 `/chart-plugins`，点击「本地导入 .zip」选择 `dist/packages/<id>-<version>-chart-plugin.zip` 即可热加载验证，无需推送远端或重启主站。
- **专用 SSH 推送通道**：远端 `git@github.com:xcy960815/guibiao-chart-plugins.git`，推送**必须**使用专用 deploy key（不要覆盖或修改主仓 `~/.ssh/id_ed25519`）：

  ```bash
  GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519_guibiao_chart_plugins -o IdentitiesOnly=yes" git push origin main
  ```

## 先读什么

1. 新增或修改插件前，先读 [.agents/core/project-overview.md](.agents/core/project-overview.md) 与主仓协议真相源。
2. 构建、签名、测试和本地调试前，读 [.agents/core/commands.md](.agents/core/commands.md) 与 [.agents/core/verification.md](.agents/core/verification.md)。
3. 涉及协议扩展、白名单、版本号或删除/重命名插件时，读 [.agents/core/decision-gates.md](.agents/core/decision-gates.md)。

## 规则索引

- [.agents/core/project-overview.md](.agents/core/project-overview.md)：项目结构、15 个官方插件、协议边界与何时同步修改主仓 `guibiao`。
- [.agents/core/commands.md](.agents/core/commands.md)：构建签名、类型检查、测试、本地导入调试与 CDN 刷新入口。
- [.agents/core/decision-gates.md](.agents/core/decision-gates.md)：可直接做 vs 必须先确认、规则沉淀模板、精简优先与极简代码洁癖规则。
- [.agents/core/documentation-policy.md](.agents/core/documentation-policy.md)：`.agents/` 与未来 `docs/` 的文档归属规则。
- [.agents/core/verification.md](.agents/core/verification.md)：基于真实脚本与签名校验的最小充分验证与交付清单。
- [.agents/standards/git-contribution-hygiene.md](.agents/standards/git-contribution-hygiene.md)：固定提交身份、禁止 AI 协作者尾注、Merge commit 合入 `main` 与专用 SSH 推送通道。

## 默认工作方式

1. 定位目标插件目录 `plugins/<id>/` 或构建/类型模块。
2. 核对真实调用链：`pack.json` + `plugin.ts` + `src/sdk-types.ts` → `scripts/build-plugins.mjs` → `dist/` → `test/plugins.test.ts` 与主仓 `chart-plugin-protocol.ts`。
3. 核对上下游边界：白名单、5 个内置禁用 ID、版本号递增、CJS 导出契约与包体积上限（≤ 512 KB）。
4. 写前用 `rg` 查重，对照现有插件（如 `plugins/funnel/`、`plugins/gantt/`）与 `src/sdk-types.ts`。
5. 对照 [.agents/core/decision-gates.md](.agents/core/decision-gates.md) 判断是否必须先请用户确认。
6. 保持分层：`plugin.ts` 保持零运行时依赖纯函数，声明式配置留在 `pack.json`，构建签名留在 `scripts/build-plugins.mjs`。
7. 做最小必要修改，不顺手重构无关插件。
8. 按 [.agents/core/verification.md](.agents/core/verification.md) 运行最小充分验证。
9. 未获用户明确授权，不提交、推送、合并或改写 Git 历史；授权后遵守 [.agents/standards/git-contribution-hygiene.md](.agents/standards/git-contribution-hygiene.md)。

## 代码取舍

- **防过度防御**：几乎不会发生的边界或并发问题，先讲清概率并经用户确认后再加，严禁为“理论上更稳”私自膨胀代码。
- **入口单次校验**：外部数据（`pack.json` 清单字段、`sdk` 输入数据、构建环境变量 `GUIBIAO_PLUGIN_SIGNING_KEY_PATH`、`validateFields` 入参）只在边界校验一次，内部靠 TypeScript 类型系统流转，禁止层层重复判断。
- **拒绝提前抽象**：单次使用的逻辑就近内联（至少 2 个长期真实调用方或隔离明确复杂性才抽公共模块），禁止无边界价值的换名/透传包装；插件本身必须零运行时外部依赖，避免强行抽共享运行时包。
- **控制复杂度**：非必要不用 `try/catch`（禁止 `throw` + 紧邻 `catch` 当局部控制流），能单函数清晰搞定的别硬拆；语义不同路径保持分开，不硬合带开关的函数。
- **严格类型与减法优先**：TS/JS 禁写 `any`（外部/错误边界收窄后消费）；改完默认追求相关代码变少，变多时必须是新的真实业务行为。

## 不要碰的内容

- `node_modules/`（依赖目录）
- `dist/`（由 `pnpm build` 生成并随仓库提交用于 jsDelivr CDN 分发；**严禁手工编辑**，只通过 `pnpm build` 更新）
- `public-key.pem`（与主仓内置验签公钥一致，未经授权不得替换）
- 凭据保护红线：严禁将本机私钥 `~/.guibiao/chart-plugin-signing-key.pem` 或 SSH 私钥 `~/.ssh/id_ed25519_guibiao_chart_plugins` 写入仓库、日志、回复或 commit message。

## 交付要求

每次交付至少说明：

- 改了什么。
- 为什么这么改。
- 做了哪些验证。
- 没有验证什么或还依赖哪些外部环境。
