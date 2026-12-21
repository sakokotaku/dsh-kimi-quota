# @local/kimi-quota — DeepSeek 余额 + Kimi Code 额度

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

DeepSeek Harness Web GUI 插件：在输入框下方的状态行（`83 tok/s`、`缓存命中 99%`、`49%` 那一行）
左侧显示两个胶囊，字体、字号、颜色、间距与宿主自带的统计胶囊完全一致：

```
[DeepSeek 鲸鱼] ¥398.65   ·   [Kimi 月迹] 5h 100% ⧗49分 · 周 22% ⧗6天5小时   |   83 tok/s   缓存命中 99%   49%
```

- 两个品牌 logo 都用 `currentColor` 着色，因此和底栏文字同为中性灰（不带品牌色）
- 左侧 `¥398.65` = DeepSeek Platform 账号余额（CNY 钱包；USD 钱包显示 `$`）
- `5h` = 5 小时滚动窗口已用百分比，`周` = 每周窗口已用百分比（与 Kimi Code 官方客户端口径一致：`used_ratio × 100%`）
- `⧗` 后是距离该窗口重置的倒计时，每 30 秒刷新一次（每次轮询 60 秒；页面重新获得焦点时也会立即拉取）
- 悬停显示完整说明：`5 小时限额已用 100%，49分后重置 · 每周限额已用 22%，6天5小时后重置`
- 取不到数据（未登录 / 未配置 Key / 网络失败）时显示 `—`、`5h — · 周 —`，不占额外高度
- 阈值变色默认**关闭**（保持和底栏一致的灰色）；需要时 `CONFIG.tone: true` 打开

## 数据来源

**Kimi Code 额度** — 官方 Kimi Code 桌面客户端同款接口（逆向 + 实机验证）：

```http
GET https://api.kimi.com/coding/v1/usages
Authorization: Bearer <KIMI_CODING_API_KEY>
Accept: application/json
```

响应中 `usages.limit_5h` / `usages.limit_7d` 各为 `{ used_ratio, reset_time }`。
Key 由宿主侧插件从 `KIMI_CODING_API_KEY` 环境变量或 `~/.dsh/.credentials.yaml` 读取，**不会下发到浏览器**。

**DeepSeek 余额** — 走宿主账号服务 `ctx.deepseekAccount.getBalance({version, locale, timezoneOffsetSeconds})`，
由 `@deepseek-ai/dsh-deepseek-account-platform` 用它自己的登录凭证请求 Platform
`GET /api/v0/users/get_user_summary`，只把 `normal_wallets` / `bonus_wallets` 的币种与余额字符串投影给插件。
本插件**不读取、不接触**账号 token，也不需要 `DEEPSEEK_API_KEY`。

## 架构

| 半 | 文件 | 作用 |
|---|---|---|
| Host | `index.js` | `export function apply(ctx, config)`；注册 `GET /kimi-quota/status`（带宿主同款 cookie/Host 鉴权闸门），聚合 Kimi 额度 + DeepSeek 余额，服务端缓存 30s |
| Host | `quota-api.mjs` | `fetchQuota({ apiKey, baseUrl, timeoutMs })`，纯函数：一次 GET，返回 `{ windows, fetchedAt, raw }` |
| Client | `client.js` | `window.__ModuleLoader__.load({ id, factory })`；向 `conversation.composer.dock` 注册两个胶囊：`deepseek-balance`（order -2）与 `quota`（order -1）；样式逐条复制宿主 `StatsPills.module.css`。两个品牌 mark 都用 `currentColor` 着成同一灰：Kimi 用官方 "K" logo（lobehub/icons，MIT，内联路径），DeepSeek 用用户指定的"鲸鱼尾巴"线稿（`DEEPSEEK_TAIL_MASK`，按参考图抠出的 alpha mask，CSS `mask` 上色） |
| 资源 | `icon.svg`、`locale/{en,zh}.json` | 插件管理器的图标与标题/描述（`meta.title` / `meta.description`） |

## 配置（`cordis.patch.yml` 的 `kimi-quota` 行）

```yaml
- id: kimi-quota
  name: '@local/kimi-quota'
  config:
    apiKeyEnv: KIMI_CODING_API_KEY   # 凭证名（环境变量优先，其次 ~/.dsh/.credentials.yaml）
    baseUrl: https://api.kimi.com/coding/v1
    cacheTtlMs: 30000                # 服务端缓存
    timeoutMs: 8000                  # 上游超时
```

前端可调项在 `client.js` 顶部 `CONFIG`：

| 键 | 默认 | 说明 |
|---|---|---|
| `countdown` | `'both'` | `'both'` 两个窗口都显示沙漏倒计时；`'fiveh'` 只给 5 小时窗口；`'off'` 关闭 |
| `showLabels` | `true` | `false` → 只显示 `100% · 22%` |
| `tone` / `warnAt` / `dangerAt` | `false` / `50` / `85` | 默认灰色；`tone: true` 后按已用比例变色（官方阈值：≥50% 琥珀、≥85% 红） |
| `tonePalette` | `'soft'` | 变色强度：`'soft'` 主题 secondary 状态色（淡）、`'strong'` primary（浓，同官方 App）、`'muted'` 与中性色混 55% |
| `pollMs` / `tickMs` | `60000` / `30000` | 拉取间隔 / 倒计时重绘间隔 |
| `order` / `balanceOrder` | `-1` / `-2` | 两个胶囊在状态行内的排序（负值即排在 `83 tok/s` 左边，余额在最外侧） |

## 安装 / 更新

```powershell
# 本机已安装（profile: desktop）：
# 插件管理器 install_bundle 指向本目录，profile 里是 link: 引用，改文件即生效。
# 如从零安装：plugin_manager install_bundle -> target = 本目录绝对路径
```

- Host 半改动：重载插件行（插件管理器里关→开）后生效；已实测 `include:kimi-quota` 重启即加载新代码。
- Client 半改动：宿主 dsh-hmr 监听 `client.js`，保存后已打开的页面会热替换该胶囊，无需刷新（实测生效）；若没变，`Ctrl+R` 一次即可。

## 分发给别人（导出）

插件就是一个普通 npm 包（`dsh.bundle.patch` + `dsh.client`），可以整包导出。三种 spec 形式安装端都支持
（插件页「添加插件」接受包名 / Git 地址 / 压缩包 / 本地绝对路径）：

| 形式 | 怎么给对方 | 对方 spec | 更新方式 |
|---|---|---|---|
| 压缩包（推荐） | 发 `dist/kimi-quota/local-kimi-quota-0.1.0.tgz` | tgz 的绝对路径，或 https 直链 | 卸载后重装 |
| 本地目录 | 发目录 / 让对方解压 | 目录绝对路径（`link:` 安装，改文件即生效） | 换文件即可 |
| Git 仓库 | 推到 GitHub（已发布，见下） | `git+https://github.com/sakokotaku/dsh-kimi-quota.git#v0.1.0` | 卸载后重装 |
| npm | `npm publish`（需换成自己可发布的 scope 名） | `包名@版本` | 卸载后重装 |

已发布（v0.1.0）：

- 仓库：<https://github.com/sakokotaku/dsh-kimi-quota>
- **给对方的 spec（推荐）**：`git+https://github.com/sakokotaku/dsh-kimi-quota.git#v0.1.0`
- 对方机器没有 git 时用 Release 里的 tgz 直链：
  `https://github.com/sakokotaku/dsh-kimi-quota/releases/download/v0.1.0/local-kimi-quota-0.1.0.tgz`
- 升级：改完代码 → 改 `package.json` 版本 → `git commit` + `git tag vX.Y.Z` + `git push --tags` →
  `gh release create vX.Y.Z <tgz>`；对方卸载后重装新 tag。

`@local/` 是本地作用域名，不能发到公共 npm；要发布就同步改 4 处名字：`package.json` 的 `name`、
`cordis.patch.yml` 行的 `name`、`client.js` 里 `__ModuleLoader__.load({ id })`、`tests/*.mjs` 的断言。

打包与验收：

```powershell
npm pack . --pack-destination dist\kimi-quota --cache .npm-cache
tar -tzf dist\kimi-quota\local-kimi-quota-0.1.0.tgz   # 应只有 files 列出的 9 个文件
```

对方侧前提：DSH 版本接近 44.7.0（插槽/样式/鉴权按该版本抄写）、有 Kimi Code 订阅的 `KIMI_CODING_API_KEY`、
profile 里有 `deepseek-account` 账号服务（没有则余额显示 `—`，Kimi 部分照常）。完整收件人说明见
`dist/kimi-quota/安装说明.md`。

## 自检

脚本在作者工作区 `tests/`，不随包/仓库发布（仓库根就是本目录）。在工作区根执行：

```powershell
node tests/test-host.mjs     # 路由、鉴权闸门、缺 Key 降级（会真实请求一次 /usages）
node tests/test-client.mjs   # 用假 React/DOM/fetch 跑 factory，校验注册参数与渲染文本
node tests/probe-client-bundle.mjs <client.js 绝对路径> '@local/kimi-quota'  # 校验宿主 /plugins 已发布本包
```

## 已验证 / 未验证

- ✅ 宿主路由 200 返回真实额度；未带 cookie 的请求被 401 拒绝（鉴权闸门已生效）
- ✅ Client 包已进入宿主模块图并被 `/plugins` 正常发布（脚本内容与本地文件一致）
- ✅ 页面实拍：胶囊出现在 `168 tok/s` 左侧，字体/字号/颜色与相邻项一致；倒计时随分钟递减
- ⚠️ 仅在本机 desktop profile + Chromium 页面验证；其它 DSH 版本 / 手机 WebView 未验证
- ⚠️ 额度语义以官方接口为准：`used_ratio` 为**已用**比例（100% = 用满），与 Kimi Code 客户端一致

## 上游事实（2026-11-11 实测）

- `used_ratio` ∈ [0,1]，官方 UI 渲染为 `Math.round(clamp01(ratio)*100)%`，≥85% 标红、≥50% 标黄
- 5 小时窗口 300 分钟；旧套餐另有 7 天窗口，新套餐可能只有 5 小时 + 月度总量（此时 `limit_7d` 缺失，本插件自动只显示 5h）
- 聊天接口被限流时返回 429 `exceeded_current_quota_error`，响应头无 `x-ratelimit-*`，额度只能走 `/usages`

## License

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) — permissive MIT-style terms for everyone except Anthropic, PBC.
