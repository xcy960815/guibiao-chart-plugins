# Guibiao Chart Plugins

圭表（Guibiao BI）官方扩展图表插件仓库与插件市场分发索引。

## 目录结构

- `plugins/<id>/`：各扩展图表的声明式清单 `pack.json`、渲染脚本 `plugin.ts` 与缩略图
- `scripts/build-plugins.mjs`：使用 esbuild 编译零依赖 `plugin.js`，计算内容摘要并执行 Ed25519 私钥签名，打包生成 `.zip` 与 `dist/plugins-index.json`
- `public-key.pem`：与圭表主服务内置一致的官方验签公钥
- `dist/`：可直接通过 GitHub / jsDelivr CDN 托管的静态插件源目录

## 默认插件源地址

```text
https://cdn.jsdelivr.net/gh/xcy960815/guibiao-chart-plugins@main/dist/plugins-index.json
```

## 构建与测试

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```
