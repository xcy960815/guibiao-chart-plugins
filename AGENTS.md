# Guibiao Chart Plugins AI 协作入口

本仓库是圭表（Guibiao BI）的官方扩展图表插件仓库与插件市场分发源（纯静态产物，经 jsDelivr CDN 分发，无需部署独立服务器）。

## 关联主仓库

- 主仓库本机路径：`/Users/opera/Documents/my-repositories/guibiao`
- 宿主插件协议与白名单真相源：`/Users/opera/Documents/my-repositories/guibiao/shared/analysis/chart-plugin-protocol.ts`
- 主仓库仅保留 5 个默认内置图表（`table`、`kpiCard`、`interval`、`line`、`pie`），严禁与这 5 个内置 ID 重名；其余扩展图表及未来新图表均在本仓库开发、签名并发布。

## 新增 / 修改图表插件标准流程

1. **在 `plugins/<id>/` 创建或编辑 3 个文件**（可参考 `plugins/funnel/` 或 `plugins/gantt/`）：
   - `pack.json`：
     - `protocol`: 固定 `1`。
     - `id`: 必须与目录名一致，满足 `/^[a-z][a-zA-Z0-9]{0,63}$/`（小写开头驼峰字母数字，**禁止短横线 `-`**）。
     - `version`: 语义化版本号；**升级已有插件时必须递增版本号**（如 `1.0.0` → `1.0.1`），用于穿透 jsDelivr CDN 缓存并让主站插件市场出现「升级」按钮。
     - `echartsModules`: 仅能填写主仓 `ALLOWED_ECHARTS_MODULE_NAMES` 白名单中的模块名；如需在通用配置抽屉中开放「参考线」，需声明 `MarkLineComponent`。
     - `geoMaps`: 可选，目前仅支持 `["china"]`（地图类插件声明后宿主自动按需加载离线中国省级底图并注入 `sdk.chinaGeo`）。
     - `fields`: 声明式私有配置表单，仅支持 `switch`、`select`、`slider`、`number`、`axis-range`、`measure-role-split` 6 种控件（支持 `when` / `disabledWhen` 联动）。**严禁携带 `.vue`、`.html` 或可执行界面文件**。
   - `plugin.ts`：
     - 零外部运行时依赖（仅允许 `import type` 引入类型）；导出 `validateFields(measureCount, dimensionCount, chartName)` 与 `render(config, chartConfig, sdk)`。
     - SDK 可用方法定义在 `src/sdk-types.ts`，与主仓 `shared/analysis/chart-plugin-protocol.ts` 的 `ChartPluginSdk` 保持一致。
   - `thumb.svg` 或 `thumb.webp`：16:9 预览缩略图，与 `pack.json` 中 `thumb` 字段一致。

2. **构建、官方签名与单测**：

```bash
pnpm typecheck
pnpm build
pnpm test
```

- `scripts/build-plugins.mjs` 会用 `esbuild` 编译零依赖 CJS `plugin.js`，自动读取本机私钥 `~/.guibiao/chart-plugin-signing-key.pem` 生成 Ed25519 官方签名，打包 `dist/packages/<id>-<version>.zip` 并更新 `dist/plugins-index.json`。
- **严禁将私钥 `chart-plugin-signing-key.pem` 写入仓库或任何 Git 跟踪文件**。

3. **本地调试**：
   - 在圭表主站打开 `/chart-plugins`，点击「本地导入 .zip」选择 `dist/packages/<id>-<version>.zip` 即可热加载验证，无需推送远端或重启主站。

4. **提交与推送上线（仅在用户明确授权后执行）**：
   - 提交身份固定为 `xcy960815 <18763006837@163.com>`，禁止任何 AI `Co-Authored-By` 或生成器尾注。
   - 远端仓库为 `git@github.com:xcy960815/guibiao-chart-plugins.git`，使用本仓库专用 deploy key 推送（不要修改或覆盖主仓使用的 `~/.ssh/id_ed25519`）：

```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519_guibiao_chart_plugins -o IdentitiesOnly=yes" git push origin main
```

- 推送后，jsDelivr CDN 自动托管 `https://cdn.jsdelivr.net/gh/xcy960815/guibiao-chart-plugins@main/dist/plugins-index.json`，线上圭表打开插件市场点「刷新」即可安装或升级。

## 何时需要同步改主仓 `guibiao`

仅当新插件需要用到以下能力时，才需先在主仓 `guibiao` 扩展底座：
- 当前 `ALLOWED_ECHARTS_MODULE_NAMES` 之外的 ECharts 系列/组件（同步更新 `shared/analysis/chart-plugin-protocol.ts` 与 `types/echarts-install.d.ts`）。
- 6 种声明式表单之外的新控件类型（同步更新 `shared/analysis/chart-plugin-protocol.ts` 与 `pages/analysis/components/chart-config/components/plugin-chart-config/index.vue`）。
- 新的离线地理底图（`ALLOWED_GEO_MAP_NAMES`）或非 ECharts 自定义渲染引擎。
