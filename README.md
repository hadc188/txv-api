# txv-api

> 腾讯视频 Web API 的第三方本地封装与接口资料库（**非官方**，与腾讯公司无关）

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933)
![License](https://img.shields.io/badge/License-MIT-blue)
![Endpoints](https://img.shields.io/badge/%E6%9C%AC%E5%9C%B0%E6%8E%A5%E5%8F%A3-17-informational)

`txv-api` 把 [v.qq.com](https://v.qq.com/) 网页端与腾讯视频客户端中可观察到的接口，整理成一个**零依赖、可本地运行**的 REST 服务，并附带完整的接口文档与上游接口清单（含 195 条 tRPC 路径索引）。仅使用 Node.js 内置模块（`fetch` / `crypto` / `fs` / `http`），无需 `npm install`。

---

## 目录

- [功能特性](#功能特性)
- [工作原理](#工作原理)
- [环境要求](#环境要求)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [登录 Cookie](#登录-cookie)
- [接口导航](#接口导航)
- [接口文档](#接口文档)
- [实测状态](#实测状态)
- [测试](#测试)
- [目录结构](#目录结构)
- [脱敏说明](#脱敏说明)
- [已知限制](#已知限制)
- [免责声明](#免责声明)
- [License](#license)

---

## 功能特性

- **匿名可用**：频道页、搜索、热搜、视频详情/选集、清晰度鉴权、弹幕、关注状态，以及播放地址解析（匿名最高 **720P / shd**）。
- **登录态增强**：导入自己在浏览器登录 v.qq.com 后的 Cookie，即可解锁 **1080P / fhd**、**观看历史**、**关注/订阅列表**。
- **播放地址解析**：`vinfo_proxy → proxyhttp 解密 → HLS m3u8`，返回首选线路、多条 CDN 备用线与清晰度列表；实测 m3u8 为明文 HLS（无 `#EXT-X-KEY`），TS 可直接拉取。
- **信息提取**：详情接口把 `getPage` 返回的飞流卡片整理为标题、简介、评分、演员、剧集、季/章节等字段，不必自己解析 `children_list`。
- **登录辅助**：二维码生成/轮询/换取会话、Cookie 格式校验与持久化（仅本机 `.data/`）、登出。
- **单文件体验站**：`GET /` 提供一个网页版调试站（频道、搜索、详情、选集、播放弹层、清晰度切换、Cookie 管理）。
- **完整资料**：[`docs/upstream-endpoints.md`](docs/upstream-endpoints.md) 收录已实测的上游接口、`vinfo_proxy` 解密参数、登录流程（含手机号验证码登录的请求结构）以及按分类整理的 **195 条 tRPC 路径**；[`docs/ERRORCODES.md`](docs/ERRORCODES.md) 汇总上游返回码与枚举；[`docs/WRITE-ENDPOINTS.md`](docs/WRITE-ENDPOINTS.md) 收录**未封装**的写接口线索（观看进度上报 / 发弹幕 / 评论 / 追剧）。
- **内置测试**：`test/smoke.mjs`（匿名全链路）、`test/account.mjs`（登录态账号接口）、`test/vip.mjs`（VIP 账号 1080P 播放验证）。

## 工作原理

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│ 本地调用方                │        │ 本机 .data/cookie.txt         │
│  curl / fetch / 网页体验站 │        │  （可选，.gitignore 已忽略）    │
└────────────┬─────────────┘        └───────────────┬──────────────┘
             │ HTTP JSON  http://127.0.0.1:8792     │
             ▼                                       ▼
┌───────────────────────────────────────────────────────────────────┐
│ server.mjs        路由、参数校验、统一 JSON 包裹、CORS              │
│   └─ lib/tencent.mjs   上游请求封装 + 字段整理（getPage/MbSearch/…） │
│        └─ lib/vinfo.mjs  vinfo proxyhttp 解密（网页端解密算法移植）   │
└────────────┬──────────────────────────────────────────────────────┘
             ▼  匿名或带登录 Cookie（Origin/Referer: https://v.qq.com）
┌───────────────────────────────────────────────────────────────────┐
│ 上游：pbaccess.video.qq.com（tRPC JSON）                            │
│       vd6.l.qq.com/vinfo_proxy（播放信息）                          │
│       vip.video.qq.com（清晰度鉴权）                                 │
│       dm.video.qq.com（弹幕）     v.qq.com（详情页 xs / 登录）       │
└───────────────────────────────────────────────────────────────────┘
```

所有接口均只监听 `127.0.0.1`，不会对外网开放。

## 环境要求

- **Node.js >= 18**（需要全局 `fetch`、`AbortSignal.timeout`、`crypto.randomUUID` 等；本项目在 Node 24.11 上验证）
- 一个可访问 `v.qq.com` 的网络环境
- git（仅克隆/提交时需要）

## 快速开始

```bash
git clone https://github.com/hadc188/txv-api.git
cd txv-api
node server.mjs
# 或者
npm start
```

启动后：

| 地址 | 说明 |
|---|---|
| <http://127.0.0.1:8792/> | 网页版体验站（频道 / 搜索 / 详情 / 选集 / 播放） |
| <http://127.0.0.1:8792/api> | JSON 格式的接口清单（方法、路径、参数说明） |
| <http://127.0.0.1:8792/api/me> | 查看当前本地 Cookie 登录状态 |

第一次调用示例（匿名）：

```bash
curl "http://127.0.0.1:8792/api/search?keyword=%E4%B8%89%E4%BD%93"
curl "http://127.0.0.1:8792/api/video/detail?vid=k31984rg590"
curl "http://127.0.0.1:8792/api/play?vid=k31984rg590&defn=shd"
```

播放地址解析成功后，把返回的 `hlsUrl` 交给任意 HLS 播放器即可，例如：

```bash
ffplay -headers "Referer: https://v.qq.com/\r\n" "<hlsUrl>"
```

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8792` | 本地监听端口（只绑定 `127.0.0.1`） |
| `TXV_COOKIE` | 空 | 直接传入 Cookie 字符串；**优先级高于** `.data/cookie.txt` |
| `TXV_ANON` | 未设置 | 设为 `1` 时强制匿名模式（忽略所有本地 Cookie，便于测试匿名链路） |
| `TXV_HISTORY_APPKEY` | 无 | `/api/history`（观看历史）所需。值为 v.qq.com 网页端 `Trpc-Trans-Info` 中 `history_head` 的 appkey。它属于网页端公开常量而非个人凭证，但本仓库**不直接分发**，请自行从 v.qq.com 的播放器/登录脚本中找到后，在启动服务前设置 |

> 环境变量在进程启动时读取，修改后需要重启 `node server.mjs`。

```powershell
# PowerShell 示例
$env:TXV_HISTORY_APPKEY = "<从 v.qq.com 网页端 bundle 中找到的 appkey>"
$env:PORT = 8793
node server.mjs
```

```bash
# bash 示例
TXV_HISTORY_APPKEY="<appkey>" PORT=8793 node server.mjs
```

## 登录 Cookie

匿名即可使用大部分接口；若要 **fhd 1080P**、**观看历史**、**关注列表**，需要导入你自己账号的 v.qq.com 登录 Cookie。

### 方式一：从浏览器复制（推荐）

1. 在浏览器打开 <https://v.qq.com/> 并登录。
2. 在该标签页按 `F12` → `Console`，先确认：
   ```js
   document.cookie.includes('v_vusession')   // 应为 true
   document.cookie.length                    // 通常 > 2000
   ```
3. 执行 `copy(document.cookie)`（控制台显示 `undefined` 是正常的，Cookie 已进入剪贴板）。
4. 在 PowerShell 中整行粘贴执行（**不要拆成两行**）：
   ```powershell
   Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8792/api/cookie -ContentType 'application/json' -Body (@{cookie = (Get-Clipboard -Raw)} | ConvertTo-Json) | ConvertTo-Json -Depth 5
   ```
   成功时返回 `loggedIn: true`、`cookieLength`（通常 > 2000）。
5. 验证：`Invoke-RestMethod http://127.0.0.1:8792/api/me`

> 注意：必须在**已登录的 v.qq.com 标签页**执行 `copy(document.cookie)`；在本机 `127.0.0.1:8792` 页面执行拿不到 Cookie。`POST /api/cookie` 会校验内容是否为 `name=value; name=value` 形式，不像 Cookie 的内容会返回 **HTTP 400** `cookie 格式无效…`，不会再被误存。

### 方式二：cookie-bridge 辅助工具

```bash
node tools/cookie-bridge.mjs
```

然后在已登录的 v.qq.com 页面控制台执行：

```js
fetch('http://127.0.0.1:8790/cookie', { method: 'POST', body: document.cookie })
```

### 方式三：手动写入文件

把 Cookie 单行文本写入 `txv-api/.data/cookie.txt`，重启服务即可（服务启动时读取）。

### 登录会话的存储与安全

- Cookie 只保存在本机 `.data/cookie.txt`（写入权限 0600）和进程内存中，**不写日志、不上传、不入库**（`.gitignore` 已忽略 `.data/`）。
- 扫码登录成功后，昵称/头像等会缓存在 `.data/profile.json`，同样不入库。
- Cookie 等同账号凭证，请勿提交到 git、贴到 issue 或分享给他人；泄漏后请到腾讯视频官网退出登录/修改密码使会话失效。
- 登出：`POST /api/logout`，只清除账号会话键，保留 `video_guid` 等设备上下文。

## 接口导航

Base URL：`http://127.0.0.1:8792`。所有 `/api/*` 接口返回统一包裹：成功 `{"ok":true,"data":…}`，失败 `{"ok":false,"error":"…"}`。完整参数、示例与字段说明见 **[docs/README.md](docs/README.md)**。

| # | 方法 | 路径 | 说明 | 登录 |
|---|---|---|---|---|
| 0 | GET | [`/`](docs/README.md#get-) | 网页版体验站（单文件 HTML） | 否 |
| 0 | GET | [`/api`](docs/README.md#get-api) | JSON 接口清单 | 否 |
| 1 | GET | [`/api/channels`](docs/README.md#get-apichannels) | 频道页列表（getPage 飞流卡片） | 否 |
| 2 | GET | [`/api/search`](docs/README.md#get-apisearch) | 关键词搜索（MbSearch） | 否 |
| 3 | GET | [`/api/hotrank`](docs/README.md#get-apihotrank) | 热搜榜（HotRankHttp） | 否 |
| 4 | GET | [`/api/video/detail`](docs/README.md#get-apivideodetail) | 视频详情：简介、评分、演员、剧集、季/章节 | 否 |
| 5 | GET | [`/api/video/episodes`](docs/README.md#get-apivideoepisodes) | 只取剧集/季/章节 | 否 |
| 6 | GET | [`/api/play`](docs/README.md#get-apiplay) | 播放地址：vinfo_proxy → 解密 → HLS m3u8 | 匿名最高 shd；登录可达 fhd |
| 7 | GET | [`/api/definition/auth`](docs/README.md#get-apidefinitionauth) | 清晰度权限（pay_info_status） | 匿名可调，结果不同 |
| 8 | GET | [`/api/danmaku`](docs/README.md#get-apidanmaku) | 弹幕：基址 + 分段 | 否 |
| 9 | GET | [`/api/history`](docs/README.md#get-apihistory) | 观看历史（GetList） | **需要** Cookie + `TXV_HISTORY_APPKEY` |
| 10 | GET | [`/api/attent/status`](docs/README.md#get-apiattentstatus) | 关注状态查询 | 否（匿名一般全为 NO_ATTENT） |
| 11 | GET | [`/api/following`](docs/README.md#get-apifollowing) | 关注/订阅列表（GetAttentList） | **需要** Cookie |
| 12 | GET | [`/api/login/qrcode`](docs/README.md#get-apiloginqrcode) | 生成登录二维码（需页面上下文 Cookie） | — |
| 13 | GET | [`/api/login/qrcode/status`](docs/README.md#get-apiloginqrcodestatus) | 轮询二维码状态 | — |
| 14 | POST | [`/api/login/qrcode/exchange`](docs/README.md#post-apiloginqrcodeexchange) | 扫码确认后换取会话并合并保存 | — |
| 15 | POST | [`/api/logout`](docs/README.md#post-apilogout) | 登出（清除会话 Cookie） | — |
| 16 | GET | [`/api/me`](docs/README.md#get-apime) | 当前本地 Cookie 登录状态 | — |
| 17 | POST | [`/api/cookie`](docs/README.md#post-apicookie) | 设置本机 Cookie | — |

## 接口文档

| 文档 | 内容 |
|---|---|
| [docs/README.md](docs/README.md) | **本地 REST API 完整文档**：通用约定、状态码、17 个接口的参数表 / 请求示例 / 返回示例 / 字段说明、枚举值 |
| [docs/upstream-endpoints.md](docs/upstream-endpoints.md) | **上游接口资料**：10 个已实测上游接口、`vinfo_proxy` 请求/解密参数、登录方式（扫码/手机号验证码/QQ/微信 OAuth）、登录相关接口表、19 个非 tRPC 辅助接口、**195 条 tRPC 路径分类清单** |
| [docs/ERRORCODES.md](docs/ERRORCODES.md) | 上游返回码（如 `15006`、`10401`、`35013`）、清晰度鉴权状态、二维码状态、关注状态、播放字段速查 |
| [docs/WRITE-ENDPOINTS.md](docs/WRITE-ENDPOINTS.md) | **写接口线索（未封装）**：观看进度上报 `AddOrUpdate`、追剧 `Attent/DisAttent`、发弹幕、评论/评分/点赞等的请求结构、proto 字段与匿名探测记录 |

## 实测状态

以下为 2026-12-28 在本机的实测结论（公共示例视频；结果会随视频、账号权益与腾讯侧接口调整而变化）：

| 能力 | 匿名 | 已登录 Cookie（有对应权益的账号） |
|---|---|---|
| 频道 / 搜索 / 热榜 / 详情 / 选集 | ✅ | ✅ |
| `/api/play?defn=fhd` 选中清晰度 | 被降为 `shd` 1280×720 | ✅ `fhd` 1920×1080（SDR） |
| `/api/definition/auth?defn=fhd` | `pay_info_status: 2`（不可播） | `pay_info_status: 1`（可播） |
| m3u8 / TS | ✅ 明文 HLS、无 `#EXT-X-KEY`、首段 TS 200 `video/MP2T` | ✅ 同左 |
| 弹幕 `/api/danmaku` | ✅ | ✅ |
| 关注状态 `/api/attent/status` | ✅ | ✅ |
| 观看历史 `/api/history` | ❌ 本地 401 / 上游 `ret=15006` | ✅ 返回 `msgs[]`、`page_context` 等 |
| 关注列表 `/api/following` | ❌ 本地 401 / 上游 `ret=15006` | ✅ 返回 `attent_items[]`、`total`、`has_next` 等 |
| 二维码生成/轮询 | ✅（需页面上下文 Cookie） | — |
| 二维码 exchange（换取会话） | — | ⚠️ 已实现，**未完成端到端实际扫码验证** |
| 4K / HDR / 杜比 / 会员 4K 清晰度 | 未验证 | 未验证 |

VIP 登录态实测输出：`node test/vip.mjs` → **`VIP PLAY OK: 8 passed, 0 failed`**。

## 测试

先启动服务（`node server.mjs`），再在另一个终端运行：

```bash
# 1) 匿名全链路：搜索 → 详情 → 播放 → m3u8 无 KEY → 首段 TS
node test/smoke.mjs        # 或 npm test

# 2) 登录态账号接口：/api/me → /api/attent/status → /api/history → /api/following
node test/account.mjs      # 或 npm run test:account

# 3) VIP 登录态播放验证：鉴权 → fhd → m3u8 → TS
node test/vip.mjs          # 或 npm run test:vip
# 可指定其他视频：
node test/vip.mjs --vid=<vid> --cid=<cid> --defn=fhd
```

- 测试脚本通过 `TXV_API_BASE` 环境变量指定服务地址（默认 `http://127.0.0.1:8792`）。
- `test/account.mjs` 与 `test/vip.mjs` 需要先导入有效登录 Cookie；未登录时脚本会给出提示并按失败退出。
- `/api/history` 还需要启动服务时设置了 `TXV_HISTORY_APPKEY`，否则观看历史会失败（返回上游错误）。
- `test/smoke.mjs` 在 `TXV_ANON=1` 的服务实例上也能通过，适合验证匿名链路。

## 目录结构

```
txv-api/
├─ server.mjs                 # 本地 HTTP 服务：路由、参数校验、统一 JSON 包裹、CORS
├─ lib/
│  ├─ tencent.mjs             # 上游接口客户端：频道/搜索/热榜/详情/播放/鉴权/弹幕/历史/关注/登录/Cookie
│  └─ vinfo.mjs               # vinfo proxyhttp 解密（网页播放器解密算法的 Node 移植）
├─ web/
│  └─ index.html              # 单文件网页体验站（GET /）
├─ test/
│  ├─ smoke.mjs               # 匿名全链路测试
│  ├─ account.mjs             # 登录态账号接口测试
│  └─ vip.mjs                 # VIP 登录态 1080P 播放验证
├─ tools/
│  └─ cookie-bridge.mjs       # 可选的本地 Cookie 回传小工具（127.0.0.1:8790/cookie）
├─ docs/
│  ├─ README.md               # 本地 REST API 完整文档
│  ├─ upstream-endpoints.md   # 上游接口清单（已实测接口 / 登录流程 / 195 条 tRPC）
│  ├─ ERRORCODES.md           # 返回码与枚举速查
│  └─ WRITE-ENDPOINTS.md      # 写接口线索（观看进度 / 弹幕 / 评论 / 追剧；未封装）
├─ package.json
├─ LICENSE
├─ .gitignore                 # 忽略 .data/、日志等
└─ README.md
```

运行后本地会生成（**不会入库**）：

```
txv-api/
└─ .data/
   ├─ cookie.txt              # 你的 Cookie（权限 600）
   └─ profile.json            # 登录后的昵称/头像缓存（如已扫码登录）
```

## 脱敏说明

本仓库在整理时做了以下脱敏处理：

- **不包含任何真实 Cookie、会话令牌、播放地址签名、二维码 ID、账号 UID、昵称或头像 URL**；`.data/` 整体加入 `.gitignore`。
- 观看历史所需请求头中的 `appkey` 不写死，改为运行环境变量 `TXV_HISTORY_APPKEY` 注入；未设置时 `/api/history` 会返回上游错误（不影响其他接口）。
- 文档中的示例均为示意值：`vid`/`cid` 仅使用公开视频的标识，Cookie、`vuid`、昵称、`hlsUrl`、播放 token、`qr_code_id` 等一律以 `<...>` 占位。
- 测试脚本只打印运行时返回的必要字段，不在源码中嵌入任何个人数据。
- 移除了本地备份文件（`*.bak-*`）与含登录态界面的截图。
- 登录二维码换取接口中使用的 `qq_app_id` / `wx_app_id` 是登录页前端公开的客户端常量，不属于个人凭证。

如果你 fork 或二次分发，请同样不要提交 `.data/` 目录或任何个人 Cookie。

## 已知限制

- **非官方接口**：上游路径、字段与鉴权策略可能随时调整，接口失效属正常现象，欢迎提 issue 补充实测结果。
- **清晰度受账号权益限制**：`fhd` 需要有效登录 Cookie 且账号具有对应会员权益；无权益账号可能被降级或只返回试看。本项目**不绕过**会员/DRM 鉴权。
- 仅验证到 **1080P SDR（fhd）**；4K、HDR、杜比、臻彩视听等未验证。
- **手机号验证码登录、QQ OAuth、微信 OAuth 未封装**：手机号发码需要先通过防水墙（图形验证码 / qimei SDK）取得 `Uk`、`Uniqueid`、`Lk` 等请求头，属于风控环节，本项目不实现；相关请求结构见 [docs/upstream-endpoints.md](docs/upstream-endpoints.md#登录方式)。
- **二维码登录 exchange 未端到端验证**：`GET /api/login/qrcode` 的二维码内容需要把 `qr_code_id` 拼成 `https://m.v.qq.com/z/app/auth-page/index.html?qr_code_id=...` 后再渲染成二维码供腾讯视频 App 扫描；接口已实现，但实际扫码换会话流程未在本次整理中完成端到端测试。更稳妥的方式仍是[从浏览器导入 Cookie](#登录-cookie)。
- **写操作未封装**：观看进度上报、发送弹幕、评论、追剧/取消追剧等写接口未提供；已整理接口线索/请求结构见 [docs/WRITE-ENDPOINTS.md](docs/WRITE-ENDPOINTS.md)（未在登录态实测）。
- `GET /api/video/detail` 返回的 `seasons[].pageContext`、`sections[].pageContext` 为上游字符串，当前版本未封装按季/章节切换。
- 历史 `data_version` 是 19 位字符串，JS `Number` 会丢失精度；本实现按上游网页端行为以数字传入，翻页时建议原样透传 `page_context`，并留意 `data_version` 精度问题（详见错误码文档）。
- `api/history` 依赖网页端 `Trpc-Trans-Info` 中的 appkey；腾讯调整后需自行更新 `TXV_HISTORY_APPKEY`。
- 仅监听 IPv4 `127.0.0.1`，不提供鉴权与限流，请勿直接暴露到公网或局域网。

## 免责声明

- 本项目为**第三方、非官方**项目，与腾讯公司及腾讯视频无关，未获其授权或认可。
- 所有接口信息均来自对公开网页端与客户端安装包的**学习研究**，仅用于技术交流、接口分析与个人学习。
- 本项目不提供任何内容下载/存储/分发能力，不绕过付费、会员或 DRM 保护；播放地址由腾讯视频服务端按其自身策略返回。
- 使用本项目所获取的数据与内容，其版权归腾讯公司及相关权利人所有；请遵守腾讯视频用户协议、robots 规则及你所在地区的法律法规，不得用于商业用途、批量抓取、盗版传播或其他侵权场景。
- 使用本项目产生的一切风险与责任由使用者自行承担。如果权利人认为本项目内容不妥，请通过 issue 联系，我们会及时处理。

## License

[MIT](LICENSE) © 2026 txv-api contributors
