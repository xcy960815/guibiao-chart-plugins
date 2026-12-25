# 验证规则

验证按改动风险选择最小充分路径。

## 真实可用命令

以下命令均对应 `package.json` 实际 scripts：

```bash
pnpm typecheck   # tsc --noEmit：严格检查 src/**/*.ts、plugins/**/*.ts、test/**/*.ts
pnpm build       # node scripts/build-plugins.mjs：esbuild 编译 + Ed25519 签名 + 生成 dist/
pnpm test        # vitest run：校验 dist/ 产物完整性、大小(≤512KB)、SHA-256、签名与 CJS 契约
```

> `pnpm build` 依赖本机签名私钥 `~/.guibiao/chart-plugin-signing-key.pem`（或环境变量 `GUIBIAO_PLUGIN_SIGNING_KEY_PATH`）。私钥缺失时构建会显式报错，不得伪造签名或绕过验签。

## 按风险分级验证

- **纯文档改动**（`AGENTS.md` / `.agents/`）：核对相对链接有效性、`git status --short` 范围与无敏感信息泄露，不必跑 `pnpm build` 或重签插件。
- **插件源码 / `pack.json` / 缩略图改动**：
  1. 确认 `id` 不与 5 个内置禁用 ID（`table`、`kpiCard`、`interval`、`line`、`pie`）重名且不含 `-`。
  2. 若为升级已有插件，确认 `pack.json` 中 `version` 已递增。
  3. 依次运行 `pnpm typecheck && pnpm build && pnpm test`。
  4. 手工验证：在圭表主站打开 `/chart-plugins`，点击「本地导入 .zip」选择 `dist/packages/<id>-<version>-chart-plugin.zip`，确认热加载、配置表单联动与图形渲染正常。
- **`src/sdk-types.ts` 或 `scripts/build-plugins.mjs` 改动**：
  1. 核对与主仓 `/Users/opera/Documents/my-repositories/guibiao/shared/analysis/chart-plugin-protocol.ts` 一致性。
  2. 运行 `pnpm typecheck && pnpm build && pnpm test`。
  3. 至少抽检一个插件在主站 `/chart-plugins` 的本地导入结果。
- **新增或删除插件**：除上述步骤外，确认 `test/plugins.test.ts` 中的插件数量断言与 `scripts/build-plugins.mjs` 的 `PLUGIN_ORDER` 已同步确认。

## 交付清单

每次交付至少说明：

- 改了什么。
- 为什么这么改。
- 做了哪些验证（列出实际执行的命令与结果）。
- 没有验证什么或还依赖哪些外部环境（如签名私钥、本地主站 `/chart-plugins` 导入验证、jsDelivr CDN 刷新等）。
