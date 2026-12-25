# dsh-deepseek-web

在 DeepSeek Harness（DSH）左侧栏加一个鲸鱼小图标，点击后用系统 **Chrome / Edge 的独立窗口**打开 `chat.deepseek.com`。窗口不占中央对话区，登录态用专用浏览器配置持久保存，关掉再开通常不用重新登录。

A sidebar entry for DeepSeek Harness (DSH) that opens `chat.deepseek.com` in a **standalone Chrome / Edge app window** with a persistent login profile. It does not replace the conversation area.

---

## 为什么是独立窗口，不是 iframe / webview

`chat.deepseek.com` 返回 `Content-Security-Policy: frame-ancestors 'none'`，并带有 AWS WAF 与 `SameSite=Strict` 的登录 Cookie。普通 iframe 无法嵌入；在 Electron webview 里也可能被风控拦。独立浏览器窗口是正常的顶层浏览上下文，WAF 挑战、Cookie 和登录流程都能正常工作。

The site cannot be embedded in an iframe, and an Electron webview can still run into its WAF/Cookie restrictions. A standalone browser window is a normal top-level browsing context, so the site's own challenge and login flow work as intended.

---

## 环境要求

- **DSH Desktop**（仅桌面版；Web 版会提示不支持）
- Windows（浏览器路径探测按 Windows 的安装位置写）
- 系统装有 **Google Chrome** 或 **Microsoft Edge**（优先 Chrome，找不到则用 Edge）
- DSH 0.2.x（在 `0.2.1-rc.2` 上验证）

## 安装

从 GitHub 安装到桌面 profile：

```powershell
dsh plugin --profile desktop add github:sen5yal-zz/dsh-deepseek-web
```

也可以在 DSH 插件市场里搜索 `dsh-deepseek-web` 安装。

安装后**重启 DSH**，左侧栏会出现鲸鱼小图标。

> 如果你之前在 `cordis.patch.yml` 里手动挂过 `deepseek-web`，安装 bundle 版后请删掉那段手动挂载，避免同一个 id 被挂载两次。

## 使用

1. 点击左侧栏的鲸鱼图标。
2. 系统会打开一个 Chrome/Edge 的 `--app` 窗口，加载 `chat.deepseek.com`。
3. 在窗口里登录一次。之后关闭窗口再点图标，通常不需要重新登录。
4. 窗口是独立的系统窗口，可以单独移动、最小化，不占用 DSH 的中央对话区。

## 它是怎么工作的

- 左侧栏注册一个 `sidebar.panellist` 图标条目。
- 点击事件在按钮的捕获阶段被拦截，避免切换中央面板；客户端调用宿主的
  `POST /api/dsh-deepseek-web/open`。
- 宿主查找 Chrome/Edge，执行：
  ```
  chrome.exe / msedge.exe --app=https://chat.deepseek.com/
    --user-data-dir=<DSH home>\dsh-deepseek-web\browser-profile
  ```
- 专用 profile 目录保存 Cookie、localStorage 与缓存，因此登录态跨重启保留。

## 登录态与隐私

- 插件**不读取、不代理、不保存** DeepSeek 的账号密码或 token；登录完全发生在你本机的 Chrome/Edge 窗口里。
- 专用浏览器 profile 在：
  `<DSH home>\dsh-deepseek-web\browser-profile`
  它等同于一个浏览器用户数据目录，里面可能包含登录 Cookie。请按浏览器隐私数据处理，不要分享或提交到仓库。
- 插件只打开固定的 `https://chat.deepseek.com/`，不打开任意 URL。
- 在 Web profile 下宿主会拒绝开窗，避免远程访问者在本机弹出浏览器窗口。

## 已知限制

- 仅 Windows 桌面版；macOS/Linux 的浏览器路径探测未实现。
- 需要本机安装 Chrome 或 Edge；两者都没有时会提示安装。
- 这是独立浏览器窗口，不是 DSH 内嵌面板；不能像 webview 那样和 DSH 共享页面 DOM。
- 如果 DSH 大版本升级改动了插件 slot/服务接口，可能需要小幅适配。
- 若同时打开多个 DSH 窗口，它们共用同一个浏览器 profile 与窗口（Chromium 单实例行为）。

## 卸载

```powershell
dsh plugin --profile desktop remove dsh-deepseek-web
```

要同时清除登录态，删除：

```powershell
Remove-Item -Recurse "<DSH home>\dsh-deepseek-web\browser-profile"
```

## 许可

MIT
