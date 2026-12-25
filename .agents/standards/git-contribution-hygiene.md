# Git 贡献与合并规则

本文件约束 AI 和开发者在本仓库中的提交身份、commit message、分支合并方式与专用 SSH 推送通道。

未获用户明确授权，不主动执行提交、推送、合并、打 tag 或历史重写；授权提交不等于授权推送或合并。

## 固定提交身份

本仓库提交身份统一固定为：

```text
xcy960815 <18763006837@163.com>
```

提交前核查：

```bash
git config user.name
git config user.email
git var GIT_AUTHOR_IDENT
git var GIT_COMMITTER_IDENT
```

若发现非维护者身份，先修正本仓库配置：

```bash
git config user.name xcy960815
git config user.email 18763006837@163.com
```

## 禁止 AI 协作者尾注

commit 只能归属于项目维护者本人。严禁在 commit message 中出现任何 AI 协作者或生成器尾注，包括但不限于：

```text
Co-Authored-By: Claude ...
Co-authored-by: Cursor <cursoragent@cursor.com>
Generated with [Claude Code]...
noreply@anthropic.com
cursoragent@cursor.com
```

## 分支与 PR 合并

- 本仓库默认主分支为 `main`。
- 后续分支合入 `main` 统一使用 **Merge commit**：
  - GitHub PR 选择 **Create a merge commit**（或 `gh pr merge --merge`），不使用 Squash 或 Rebase。
  - 本地合并使用 `git merge --no-ff <分支名>`，保留合并节点与分支历史。
- 已发布历史与 tag 不做随意重写或移动，避免破坏 jsDelivr CDN 缓存与历史引用。

## 本地 Hook

本仓库当前未配置 `.husky/` 钩子，需在提交前自行核查提交身份与 commit message 不含 AI 协作者尾注，并按 [../core/verification.md](../core/verification.md) 完成验证。

推送前可先检查即将推送的提交：

```bash
git log origin/main..HEAD --format='%an <%ae>%n%cn <%ce>%n%B' \
  | rg -n 'Claude|claude|anthropic|Cursor|cursoragent|Co-Authored-By|Co-authored-by|Generated with'
```

## 推送通道：专用 SSH Deploy Key

当前 `origin` 为 SSH 地址：`git@github.com:xcy960815/guibiao-chart-plugins.git`。

本仓库使用专用 deploy key `~/.ssh/id_ed25519_guibiao_chart_plugins`，**严禁修改或覆盖主仓使用的 `~/.ssh/id_ed25519`**，也严禁将任何私钥或签名密钥（`~/.guibiao/chart-plugin-signing-key.pem`）写入仓库。

1. **默认推送指令（必须使用专用私钥）**：

   ```bash
   GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519_guibiao_chart_plugins -o IdentitiesOnly=yes" git push origin main
   ```

2. **SSH 22 端口被代理拦截时的 443 回退**：

   ```bash
   GIT_SSH_COMMAND="ssh -i ~/.ssh/id_ed25519_guibiao_chart_plugins -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -o HostName=ssh.github.com -o Port=443" git push origin main
   ```

3. **若在其他环境临时改用 HTTPS 且遇 HTTP/2 错误**：

   ```bash
   git -c http.version=HTTP/1.1 push origin main
   ```
