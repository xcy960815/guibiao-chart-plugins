# 项目总览

## 定位与技术栈

- 仓库名称：`guibiao-chart-plugins`
- 作用：圭表（Guibiao BI）官方扩展图表插件仓库与插件市场分发源。
- 技术栈：TypeScript `5.9.3`、ECharts `6.1.0`（类型对齐）、esbuild `0.25.12`、JSZip `3.10.2`、Vitest `2.1.9`、Node.js（`@types/node 22.20.1`）、pnpm。
- 分发方式：纯静态产物（`dist/`），推送至 GitHub `main` 后由 jsDelivr CDN 自动托管：
  `https://cdn.jsdelivr.net/gh/xcy960815/guibiao-chart-plugins@main/dist/plugins-index.json`

## 关联主仓库与协议真相源

- 主仓库本机路径：`/Users/opera/Documents/my-repositories/guibiao`
- 宿主插件协议与白名单真相源：`/Users/opera/Documents/my-repositories/guibiao/shared/analysis/chart-plugin-protocol.ts`
- **5 个默认内置图表禁用 ID**：`table`、`kpiCard`、`interval`、`line`、`pie`。严禁在 `plugins/` 中创建与这 5 个 ID 重名的插件。

## 目录结构

- `plugins/<id>/`：单个扩展图表插件目录（当前共 15 个官方插件：`funnel`、`scatter`、`area`、`stacked`、`combo`、`heatmap`、`radar`、`treemap`、`sunburst`、`waterfall`、`sankey`、`gauge`、`boxplot`、`map`、`gantt`）。
  - `pack.json`：声明式清单。
  - `plugin.ts`：零运行时依赖的渲染与字段校验脚本。
  - `thumb.svg` 或 `thumb.webp`：16:9 预览缩略图，需与 `pack.json` 的 `thumb` 字段一致。
- `src/sdk-types.ts`：`ChartPluginSdk` 等 TypeScript 类型定义，必须与主仓 `shared/analysis/chart-plugin-protocol.ts` 保持一致。
- `scripts/build-plugins.mjs`：用 esbuild 编译零依赖 CJS `plugin.js`，计算规范化 `contentSha256` 并使用 Ed25519 私钥签名，打包生成 `dist/packages/<id>-<version>-chart-plugin.zip`、复制缩略图至 `dist/thumbs/`，并更新 `dist/plugins-index.json`。
- `public-key.pem`：与圭表主服务内置一致的官方验签公钥。
- `dist/`：构建生成的静态插件源目录（含 `plugins-index.json`、`packages/`、`thumbs/`），提交后供 CDN 分发。
- `test/plugins.test.ts`：Vitest 验收测试，校验 15 个官方插件的数量、包大小（≤ 512 KB）、SHA-256 摘要、Ed25519 签名、CJS `new Function` 加载契约与空字段校验行为。

## 插件清单与脚本规则

### `pack.json`

- `protocol`: 固定 `1`。
- `id`: 必须与目录名一致，满足 `/^[a-z][a-zA-Z0-9]{0,63}$/`（小写开头驼峰字母数字，**禁止短横线 `-`**）。
- `version`: 语义化版本号；**升级已有插件时必须递增版本号**（如 `1.0.0` → `1.0.1`），用于穿透 jsDelivr CDN 缓存并让主站插件市场出现「升级」按钮。
- `echartsModules`: 仅能填写主仓 `ALLOWED_ECHARTS_MODULE_NAMES` 白名单中的模块名；如需在通用配置抽屉中开放「参考线」，需声明 `MarkLineComponent`。
- `geoMaps`: 可选，目前仅支持 `["china"]`（地图类插件声明后宿主自动按需加载离线中国省级底图并注入 `sdk.chinaGeo`）。
- `fields`: 声明式私有配置表单，仅支持 `switch`、`select`、`slider`、`number`、`axis-range`、`measure-role-split` 6 种控件（支持 `when` / `disabledWhen` 联动）。**严禁携带 `.vue`、`.html` 或可执行界面文件**。

### `plugin.ts`

- 零外部运行时依赖（仅允许 `import type` 引入类型）。
- 导出 `validateFields(measureCount, dimensionCount, chartName)` 与 `render(config, chartConfig, sdk)`。
- SDK 可用方法定义在 `src/sdk-types.ts`。

## 何时需要同步修改主仓 `guibiao`

仅当新插件需要用到以下能力时，才需先在主仓 `guibiao` 扩展底座：

- 当前 `ALLOWED_ECHARTS_MODULE_NAMES` 之外的 ECharts 系列/组件（同步更新 `shared/analysis/chart-plugin-protocol.ts` 与 `types/echarts-install.d.ts`）。
- 6 种声明式表单之外的新控件类型（同步更新 `shared/analysis/chart-plugin-protocol.ts` 与 `pages/analysis/components/chart-config/components/plugin-chart-config/index.vue`）。
- 新的离线地理底图（`ALLOWED_GEO_MAP_NAMES`）或非 ECharts 自定义渲染引擎。
