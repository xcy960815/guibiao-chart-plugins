# 命令

## 包管理

- 使用 `pnpm` 管理依赖：`pnpm install`。
- 依赖脚本白名单仅包含 `esbuild`（见 `package.json` 的 `pnpm.onlyBuiltDependencies`）。

## 真实可用命令

以下命令均来自 `package.json` 实际 scripts：

- `pnpm typecheck`：运行 `tsc --noEmit`，检查 `src/**/*.ts`、`plugins/**/*.ts` 与 `test/**/*.ts` 的严格类型。
- `pnpm build`：运行 `node scripts/build-plugins.mjs`，使用 esbuild 编译零依赖 CJS `plugin.js`，读取本机 Ed25519 私钥签名，生成 `dist/packages/<id>-<version>-chart-plugin.zip`、`dist/thumbs/` 与 `dist/plugins-index.json`。
- `pnpm test`：运行 `vitest run`，执行 `test/plugins.test.ts` 校验所有插件包完整性、摘要、Ed25519 签名、CJS 加载契约与基础字段校验。

## 签名私钥环境变量

- 默认私钥路径：`~/.guibiao/chart-plugin-signing-key.pem`。
- 可通过环境变量覆盖：`GUIBIAO_PLUGIN_SIGNING_KEY_PATH=/path/to/key.pem pnpm build`。
- **严禁**将任何签名私钥写入仓库或任何 Git 跟踪文件。

## 本地调试流程

1. 运行 `pnpm typecheck && pnpm build && pnpm test`。
2. 在圭表主站打开 `/chart-plugins`。
3. 点击「本地导入 .zip」，选择 `dist/packages/<id>-<version>-chart-plugin.zip`。
4. 即可在主站热加载验证，无需推送远端或重启主站。

## 推送与 CDN 生效

- 推送必须使用本仓库专用 SSH deploy key（仅在用户明确授权后执行）：

  ```bash
  GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519_guibiao_chart_plugins -o IdentitiesOnly=yes" git push origin main
  ```

- 推送后，jsDelivr CDN 自动托管 `https://cdn.jsdelivr.net/gh/xcy960815/guibiao-chart-plugins@main/dist/plugins-index.json`。
- 在线上圭表打开插件市场点击「刷新」即可看到新插件或升级按钮。
