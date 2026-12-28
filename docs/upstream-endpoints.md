# 上游接口资料（附录）

本文档汇总 `txv-api` 所依据的**上游接口信息**：已在线实测的接口、`vinfo_proxy` 播放信息解析、登录方式（扫码 / 手机号验证码 / QQ / 微信 OAuth）、非 tRPC 辅助接口，以及从腾讯视频 PC 客户端与网页端整理出的 **195 条 tRPC 路径**。

> 来源与时间：2026-12-26 ~ 2026-12-28 对公开网页端（v.qq.com / v.qq.com/client/win/login.html）与 PC 客户端 11.196.5391.0 安装包内公开资源（前端 bundle、字符串常量、DLL 元数据）的学习整理。
> 性质：第三方、非官方、非商业的个人研究记录。上游接口未公开承诺兼容，路径、参数、返回码都可能变化；**只有标注「已实测」的部分经过在线验证**，其余为静态线索。

---

## 目录

- [1. 已实测上游接口总表](#1-已实测上游接口总表)
- [2. 各接口请求说明](#2-各接口请求说明)
  - [2.1 PageService/getPage（channel 模式）](#21-pageservicegetpagechannel-模式)
  - [2.2 PageService/getPage（desk_detail 模式）](#22-pageservicegetpagedesk_detail-模式)
  - [2.3 MultiTerminalSearch/MbSearch](#23-multiterminalsearchmbsearch)
  - [2.4 HotRankServantHttp/HotRankHttp](#24-hotrankservanthttphotrankhttp)
  - [vinfo_proxy 播放信息解析](#vinfo_proxy-播放信息解析)
  - [getVideoDefinitionAuthInfo](#getvideodefinitionauthinfo)
  - [弹幕 barrage/base 与 barrage/segment](#弹幕-barragebase-与-barragesegment)
  - [二维码 QRCode/GenQRCode 与 QRCode/QRCodeStatus](#二维码-qrcodegenqrcode-与-qrcodestatus)
- [3. 登录方式](#登录方式)
  - [3.1 App 扫码登录流程](#31-app-扫码登录流程)
  - [3.2 手机号短信验证码登录](#32-手机号短信验证码登录)
  - [3.3 QQ OAuth / 微信 OAuth / 其他](#33-qq-oauth--微信-oauth--其他)
  - [3.4 登录相关接口表（10 条）](#34-登录相关接口表10-条)
- [4. 其他非 tRPC 辅助接口（19 条）](#4-其他非-trpc-辅助接口19-条)
- [5. 播放链路的其他接口（客户端逆向补遗）](#5-播放链路的其他接口客户端逆向补遗)
- [6. 上游主机（hosts）](#6-上游主机hosts)
- [7. tRPC 路径总表（195 条）](#7-trpc-路径总表195-条)

---

## 1. 已实测上游接口总表

2026-12-26 ~ 28 在线实测通过的原始接口（10 个场景，其中弹幕为 2 个端点）：

| # | 接口 | 方法与 URL | 认证 | 对应本地接口 | 实测摘要 |
|---|---|---|---|---|---|
| 1 | `PageService/getPage`（channel） | POST `https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010` | 匿名 | `GET /api/channels` | HTTP 200 `ret=0`；首页 6 个模块；用返回的 `page_context` 翻到第 2 页得到 12 张卡；提取出 `cid/vid/title/subtitle/pic/kind` |
| 2 | `PageService/getPage`（desk_detail） | POST `https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010&vversion_platform=2&vversion_name=8.5.96&vdevice_guid=<32hex>` | 匿名 | `GET /api/video/detail`、`GET /api/video/episodes` | HTTP 200 `ret=0`；返回 8 张卡（`pc_introduction`、`pc_detail_tabs`、`pc_web_episode_list`、`pc_paid_series` 等）；剧集在 `pc_web_episode_list` |
| 3 | `MultiTerminalSearch/MbSearch` | POST `https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vversion_platform=16` | 匿名 + `Origin`/`Referer: https://v.qq.com/` | `GET /api/search` | body `{"query":"三体"}` → 原始 `itemList` 32 条、`totalNum` 400；清洗后 30 条；缺 Referer → `ret=35013` |
| 4 | `HotRankServantHttp/HotRankHttp` | POST `https://pbaccess.video.qq.com/trpc.videosearch.hot_rank.HotRankServantHttp/HotRankHttp` | 匿名 | `GET /api/hotrank` | body `{"page_num":0,"page_size":10}` → `navItemList` 8 个 tab（热搜/电视剧/电影/综艺/动漫/少儿/纪录片/游戏）；热搜 `totalSize=147`、前 10 条 |
| 5 | `vd6.l.qq.com/vinfo_proxy` | POST `https://vd6.l.qq.com/vinfo_proxy`（host 取自详情页 `vinfoProxyDomain`） | 匿名可用；登录 Cookie 可达 `fhd` | `GET /api/play` | 匿名请求 `fhd` 实际选中 `shd` 720P；登录 Cookie → `fhd` 1080P；返回 `proxyhttp` 密文，解密后得 `m3u8` |
| 6 | `DefinitionService/getVideoDefinitionAuthInfo` | POST `https://vip.video.qq.com/rpc/com.tencent.qqlive.protocol.pb.DefinitionService/getVideoDefinitionAuthInfo` | 匿名/登录结果不同 | `GET /api/definition/auth` | 匿名 `pay_info_status=2`；登录且有权限 `1` |
| 7 | 弹幕基址 | GET `https://dm.video.qq.com/barrage/base/{vid}` | 匿名 | `GET /api/danmaku` | HTTP 200；`segment_index` 共 255 段（某 2 小时综艺），`segment_name` 形如 `t/v1/0/30000`，`segment_span=30000` |
| 8 | 弹幕分段 | GET `https://dm.video.qq.com/barrage/segment/{vid}/{segment_name}` | 匿名 | `GET /api/danmaku` | HTTP 200；`barrage_list` 前两段 489 / 186 条；单条含 `content`、`time_offset`、`nick`、`up_count` 等 |
| 9 | `QRCode/GenQRCode` | POST `https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/GenQRCode?video_appid=3000005&vversion_platform=16` | 需 v.qq.com 页面上下文 Cookie | `GET /api/login/qrcode` | body `{"qrcode_id_type":1,"last_qr_code_id":""}` → `ret=0` + `data.qr_code_id` + `expire_time`；空上下文 → `ret=0,msg:""` 无 `data` |
| 10 | `QRCode/QRCodeStatus` | POST `https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/QRCodeStatus?video_appid=3000005&vversion_platform=16` | 需页面上下文 Cookie | `GET /api/login/qrcode/status` | body `{"qr_code_id":"<uuid>"}` → `ret=0,data.status=1`（PENDING） |

**其它已在线验证的链路**：公开视频 `k31984rg590` 的搜索、详情、选集、播放、弹幕；登录账号的 `/api/history`（`GetList`，20 条）、`/api/following`（`GetAttentList`，12 条）、`/api/attent/status`（匿名可用）；登录态 `fhd` 播放（147063 字符 m3u8、777 段、首段 TS 200 `video/MP2T` 0x47）。

通用请求头（服务端已内置）：

```
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0
Origin: https://v.qq.com
Referer: https://v.qq.com/
Content-Type: application/json
Cookie: <可选；匿名请求不带或只带设备 Cookie>
```

---

## 2. 各接口请求说明

### 2.1 PageService/getPage（channel 模式）

- **URL**：`https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010`
  - 客户端参数：`video_appid=3000005&vversion_platform=16`，body 额外带 `app_version`
- **认证**：匿名
- **请求体（实测形状）**：

```json
{
  "page_context": null,
  "page_params": { "page_id": "100101", "page_type": "channel" },
  "page_bypass_params": {
    "params": {
      "caller_id": "3000010",
      "data_mode": "default",
      "page_id": "100101",
      "page_type": "channel",
      "platform_id": "2",
      "user_mode": "default"
    },
    "scene": "channel",
    "abtest_bypass_id": "<32位随机hex>"
  }
}
```

- **响应**：`data.CardList[]` 为飞流卡片树，`data.page_context` 翻页上下文，`data.has_next_page` 是否还有下一页。
- **`page_id` 预设**：`100101` 首页、`100113` 电视剧、`100173` 电影、`100109` 综艺、`100119` 动漫、`100150` 少儿、`100105` 纪录片、`100103` 体育、`100114` 生活、`100118` 音乐、`110507` 游戏。
- **本地整理逻辑**（`lib/tencent.mjs` 的 `channel()` / `collectPageVideos()`）：递归卡片 `params`，取 `vid || cut_vid` 且标题非空者；`title` 来自 `title || vid_title || video_titleX`；`subtitle` 来自 `second_title || rec_subtitle || vid_type_name`；`pic` 来自 `vid_image_url || image_url || cut_image_url || vid_pic_latest_hz || cut_pic_latest_hz || new_pic_hz`；`kind` 来自 `vid_type_name || video_type`；按 `vid` 去重。

### 2.2 PageService/getPage（desk_detail 模式）

同一个 `getPage`，换 `scene` 与参数即成为视频详情接口。

- **URL**：`https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010&vversion_platform=2&vversion_name=8.5.96&vdevice_guid=<32hex>`
- **认证**：匿名
- **请求体（实测形状，`cid` 可为空）**：

```json
{
  "page_params": {
    "ad_wechat_authorization_status": "0",
    "req_from": "web_vsite",
    "ad_exp_ids": "",
    "pc_sdk_version": "",
    "pc_oaid": "",
    "new_mark_label_enabled": "1",
    "pc_device_info": "",
    "support_pc_yyb_mobile_app_engine": "0",
    "pc_wegame_version": "",
    "cid": "<cid 可空>",
    "history_vid": "",
    "vid": "<vid>",
    "is_pc_new_detail_page": "0",
    "is_from_web_flyflow": "1",
    "lid": ""
  },
  "page_bypass_params": {
    "params": { "caller_id": "3000010", "platform_id": "2" },
    "scene": "desk_detail",
    "app_version": "",
    "abtest_bypass_id": "<32位随机hex>"
  },
  "page_context": {}
}
```

- **响应卡片（实测 8 张）**：`pc_introduction`、`detail_score_discussion_style`、`pad_star_introduction`、`pc_detail_tabs`、`pc_web_episode_list`、`pc_detail_ep_list`、`pc_paid_series`、`win_long_video_bottom_page_game_mod_style`。只用 `vid`（`cid=""`）请求单视频/预告也会返回 `pc_introduction` + `pc_web_episode_list`。
- **详情页 `<script>` 中的启动配置**：从 `https://v.qq.com/x/cover/{cid}/{vid}.html`（无 cid 用 `https://v.qq.com/x/page/{vid}.html`）的 HTML 提取 `window.__STARTUP_CONFIG__.vinfoConfig.xs`（解密 salt）与 `vinfoProxyDomain`（播放代理域名，实测 `vd6.l.qq.com`）。
- **`pc_introduction` 字段**（`children_list["0"].cards[0].params`）：`title`、`sub_title`、`cover_description`/`column_description`/`video_description`、`new_pic_hz`、`new_pic_vt`、`cover_year`、`area_name`、`main_genres`、`score_info`（JSON 字符串，含 `video_score`/`douban_score`）、`star_list`（JSON 字符串，演员 `[].name`）、`matrix_infos`（JSON 字符串，含 `updated_info`）、`episode_all`、`detail_info`、`hot_num`、`tag_list`/`poi_infos`。
- **`pc_web_episode_list` 解析**：`children_list` 形如 `{"0":{cards:[...]}, "1":{cards:[...]}}`，按 `params["card_render@item_type"]` 区分：

| item_type | 含义 | 关键字段 | 本地映射 |
|---|---|---|---|
| `"1"` | 正片/节目单集/预告 | `vid`、`cid`、`c_title_output`、`duration`（秒）、`image_url`、`c_full`（`"1"` 正片）、`card_render@item_idx` | `episodes[]`（按 `index` 排序；`full = c_full === "1"`） |
| `"28"` | 其他季/合集 | `title`、`page_context`、`selected` | `seasons[]` |
| `"60"` | 章节 tab（正片/纯享/陪看/花絮…） | `title`、`page_context`、`selected` | `sections[]` |

实测《喜人奇妙夜 第3季》→ 12 条正片/抢先看、3 个季、8 个章节；电影 → 1 条正片。卡片的 `type` 与 `params.mod_title` 映射为 `modules[]`。

### 2.3 MultiTerminalSearch/MbSearch

- **URL**：`https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vversion_platform=16`
- **认证**：匿名；**必须带 `Origin: https://v.qq.com` 与 `Referer: https://v.qq.com/`**，否则 `ret=35013`
- **请求体**：`{"query":"三体"}`
- **响应路径**：`data.normalList.totalNum`（总数）与 `data.normalList.itemList[]`
  - `itemList[].videoInfo.title`、`typeName`、`views`、`imgUrl`
  - `videoInfo.videoDoc.vid`（缺省时从 `videoDoc.dataKey` / `videoInfo.dataKey` 中正则 `[?&]vid=([^&]+)` 提取）
  - `videoDoc.cid`（常为空）、`timeLong`（秒）、`uploader`
- **清洗**：丢弃无 `vid` 的项并去重；`subtitle = typeName + " · " + views`。

### 2.4 HotRankServantHttp/HotRankHttp

- **URL**：`https://pbaccess.video.qq.com/trpc.videosearch.hot_rank.HotRankServantHttp/HotRankHttp`
- **认证**：匿名
- **请求体**：`{"page_num":0,"page_size":10}`
- **响应路径**：`data.navItemList[].tabName`、`tabId`、`hotRankResult.totalSize`、`hotRankResult.rankItemList[].title`
- 实测 8 个 tab，`page_size=10` 时通常只有「热搜」「电视剧」等有列表。

### vinfo_proxy 播放信息解析

- **URL**：`https://{vinfoProxyDomain}/vinfo_proxy`（从详情页启动配置取，实测 `vd6.l.qq.com`）
- **方法 / Content-Type**：`POST`，`text/plain`（body 是 JSON 字符串）
- **认证**：匿名可用；带有效登录 Cookie 可达 `fhd`
- **请求体**：

```json
{
  "cid": "<cid 可空>",
  "vid": "<vid>",
  "vqqcookie": "vqq_vusession=<32位随机hex> 或 完整登录 Cookie",
  "playParams": {},
  "vinfoParams": {
    "playerVersion": "1.80.0",
    "adVersion": "4.4.8",
    "href": "https://v.qq.com/x/cover/<cid>/<vid>.html",
    "vinfoProtoVer": "9",
    "adProtoVer": "2026091701",
    "dynamicConfig": {},
    "defn": "fhd"
  }
}
```

- 匿名时 `vqqcookie` 只需一个名为 `vqq_vusession` 的占位 Cookie（值为随机 32 位 hex）；`defn` 仅在调用方传入时出现，可选 `sd|hd|shd|fhd`；`href` 用实际抓到的详情页 URL。
- **响应**：

```json
{
  "ret": 0,
  "message": "success",
  "data": {
    "proxyhttp": { "enc": 1, "vinfo": "<enc=1 的密文>" },
    "flowid": "<flowid>",
    "videoInfo": { "c_title_output": "<标题>" },
    "coverInfo": { "new_pic_hz": "<封面>" },
    "…": "…"
  }
}
```

- **解密参数**（`lib/vinfo.mjs` 是网页播放器解密例程 `wQ → EQ → bQ` 的 Node 移植，`api_research/vinfo_decrypt.py` 为等价 Python 实现）：

| 名称 | 来源 |
|---|---|
| `cipher` | `data.proxyhttp.vinfo`（当 `enc === 1`；不是标准 AES） |
| `key` | `(vuid \|\| 'guest') + video_guid + cid + vid + flowid` |
| `salt`（`xs`） | 详情页 HTML `window.__STARTUP_CONFIG__.vinfoConfig.xs` |

  算法内部使用 `hash(key + ':salt:' + xs)` 的 FNV 风格哈希 + 每 64 字节分块生成置换表，对可打印 ASCII（32..126）做字形替换并累加校验字节，最终还原出标准 vinfo JSON 字符串。
- **解密后的 vinfo 字段**（`parseVinfo` 用到）：
  - `fl[]`：清晰度/格式列表，每项含 `id`、`name`、`cname`、`resolution`、`width`、`height`、`bandwidth`、`vfps`、`drm`、`sl`（`1` 表示选中）
  - `vl.vi[0]`：当前视频，含 `vid`、`cid`、`td`（时长秒）、`fs`（文件大小）、`drm`、`enc`
  - `vl.vi[0].ul.m3u8`：可选的内嵌 m3u8 文本（实测登录态 1080P 为 147063 字符、777 段，无 `#EXT-X-KEY`/`#EXT-X-MAP`）
  - `vl.vi[0].ul.ui[]`：播放线路，`url`、`vt`、`hls`（如 `pt` 相对路径）；若有内嵌 m3u8，线路 `hlsUrl = url`
  - `login`：登录标记（实测登录态 `6`）
- **实测播放结果**：匿名带登录 Cookie 见 [docs/README.md 的 `/api/play` 实测表](README.md#get-apiplay)；首段 TS 为 HTTP 200、`video/MP2T`、首字节 `0x47`。

### getVideoDefinitionAuthInfo

- **URL**：`https://vip.video.qq.com/rpc/com.tencent.qqlive.protocol.pb.DefinitionService/getVideoDefinitionAuthInfo`
- **认证**：匿名可调（结果不同）
- **请求体**：

```json
{
  "action_type": "0",
  "video_info": { "vid": "<vid>", "definitionKey": "fhd" },
  "platform": "16"
}
```

- **响应**：顶层 `pay_info_status`（`1` 可播、`2` 不可播）及 `video_info`、`player_toast`、`pay_operation`、`pc_window_url`、`open_vip_url`、`pay_toast`、`env`、`fail_action`、`suc_action`、`vip_definition_toast`、`vip_privilege_tips`、`vv_bot_auth_info` 等。
- 实测匿名 `fhd` → `2`；登录且有权益 → `1`。

### 弹幕 barrage/base 与 barrage/segment

- 基址：`GET https://dm.video.qq.com/barrage/base/{vid}` → `{ total, segment_span, segment_index: { "<i>": { segment_start, segment_name } }, ... }`
  - `segment_start` 为毫秒，`segment_span` 实测 `30000`
  - `total` 实测常为 `"0"` 或 `0`，**不等于弹幕条数**
- 分段：`GET https://dm.video.qq.com/barrage/segment/{vid}/{segment_name}` → `{ barrage_list: [ { content, time_offset, nick, up_count, ... } ] }`
- 本地 `danmaku()` 按 `segment_start` 升序取前 `max_segments`（默认 2）段；单段失败记录 `error` 字段而不使整个请求失败。

### 二维码 QRCode/GenQRCode 与 QRCode/QRCodeStatus

见 [3.1 App 扫码登录流程](#31-app-扫码登录流程)。

---

## 3. 登录方式

从 `https://v.qq.com/client/win/login.html` 引用的登录脚本（`https://vfiles.gtimg.cn/tvideo/client/win/assets/login-DwK1ABdM.js`，2026-12-26 抓取，约 620 KB）中整理。

| 方式 | 说明 | txv-api 现状 |
|---|---|---|
| App 扫码登录 | `QRCode/GenQRCode` → 轮询 `QRCodeStatus` → `WebAccount/Login`（`login_type=4`） | ✅ 已封装三个本地接口；**exchange 未完成端到端实际扫码验证** |
| 手机号短信验证码登录 | 先过防水墙发码，再 `phone_login_request` 登录（`login_type=2`） | ❌ 未封装（依赖图形验证码/qimei 风控，不宜自动化） |
| QQ OAuth | iframe 跳转 `graph.qq.com/oauth2.0/show` | ❌ 未封装 |
| 微信 OAuth | iframe 跳转 `open.weixin.qq.com/connect/qrconnect` | ❌ 未封装 |
| 一键登录（手机） | 枚举 `PHONE_LOGIN_TYPE ONE_CLICK=1`，主要移动端 | ❌ 未封装 |

**平台与 appid 对应关系**（登录脚本）：web = `video_appid=3000010` / platform `2`；Windows = `3000005` / `16`；Mac = `3000003` / `18`。

**最省事的登录态获取方式仍然是浏览器登录后导出 Cookie**（见根目录 README「登录 Cookie」）。

### 3.1 App 扫码登录流程

```
① GET  /api/login/qrcode                    → 服务端 POST QRCode/GenQRCode
        body {"qrcode_id_type":1,"last_qr_code_id":""}
        → ret=0 + { qr_code_id, expire_time }
② 前端把 qr_code_id 拼进登录页 URL 并渲染成二维码（见下）
③ 腾讯视频 App 扫码 → 手机确认
④ 轮询 GET /api/login/qrcode/status?qr_code_id=...
        服务端 POST QRCode/QRCodeStatus body {"qr_code_id":"<uuid>"}
        → data.status = 0..6（3 = CONFIRMED 后进入下一步）
⑤ POST /api/login/qrcode/exchange {"qr_code_id":"<uuid>"}
        服务端 POST WebAccount/Login?video_appid=3000005，login_type=4、qr_code_login_request
        → 返回 vusession/vuid → 合并写入本机 Cookie 与 profile.json
```

**二维码内容（登录脚本原文的构造方式）**：

```
https://m.v.qq.com/z/app/auth-page/index.html?qr_code_id=<qr_code_id>&qr_expire_at=<expire_time>&ovscroll=1&hideLoading=1&hideMoreButton=1
```

登录页还会附加 `_pc`（平台标识）与 `_env` 参数。二维码只是该 URL 的图片形式；换取会话时只需 `qr_code_id`。本仓库**不包含二维码图片渲染**，`GET /api/login/qrcode` 只返回 ID 与过期时间。

**`QRCodeStatus` 状态枚举**：

| status | 名称 | 含义 |
|---|---|---|
| 0 | WAITING | 等待（初始） |
| 1 | PENDING | 等待扫码（实测新建二维码为 1） |
| 2 | SCANNED | 已扫码待确认 |
| 3 | CONFIRMED | 已确认，可换取会话 |
| 4 | CANCELED | 已取消 |
| 5 | USED | 已使用 |
| 6 | EXPIRED | 已过期 |

**二维码上下文要求**：`GenQRCode` 在 `credentials:'omit'` 或空 Cookie 时返回 `{"ret":0,"msg":""}` 无 `data`；需带 v.qq.com 页面上下文 Cookie（`video_guid`、qimei 系设备指纹等）。本地 `lib/tencent.mjs` 的兜底：先请求一次 `https://v.qq.com/` 收集 `Set-Cookie`、补齐随机 `video_guid` 后重试。

**WebAccount/Login 换取会话（`lib/tencent.mjs` 的 `qrCodeLoginById`，未端到端实测）**：

```json
{
  "main_login": "",
  "device_info": {
    "platform": "16",
    "guid": "<video_guid>",
    "appid": "3000005",
    "version": "8.5.96",
    "dev_brand": "",
    "dev_model": ""
  },
  "login_request": {
    "login_type": 4,
    "sign_info": {
      "sign": "",
      "original_data": "",
      "h38": "<Cookie 中 h38/qimei 指纹>",
      "qimei36": "<Cookie 中 qimei36>"
    },
    "qr_code_login_request": {
      "qr_code_id": "<qr_code_id>",
      "qq_app_id": "101716155",
      "wx_app_id": "wx48a35671e49b6b57"
    }
  }
}
```

- 期望响应：`{ret:0, data:{error_code:0, login_response:{ vusession, vuid, vurefresh, user_info:{user_nick,user_head}, third_info:{third_type,app_id,open_id,access_token} }}}`。
- `third_info.third_type === 2` 视为微信登录（写 `v_vusession`/`v_vuserid` 并清 `vqq_*`，写 `v_t_access_token`/`v_t_openid` 等）；否则视为 QQ 登录（额外写 `vqq_vuserid`、`vqq_vusession`、`vqq_appid`、`vqq_openid`、`vqq_access_token`）。
- `login_type` 枚举：`THIRD=1`、`PHONE=2`、`FVIP=3`、`APP_QRCODE=4`。
- `qq_app_id` / `wx_app_id` 是登录页公开的客户端常量，不是个人凭证。

### 3.2 手机号短信验证码登录

**结论**：存在手机号登录，但**未封装、未实测**。原因是发码前必须先过防水墙（VftShield 图形验证码 / qimei SDK），请求头不是普通 HTTP 参数能绕开的；而且会真实发送短信。下面仅记录从登录脚本读到的请求结构，供研究参考。

**步骤 1：发送验证码**

```
POST https://vip.video.qq.com/fcgi-bin/comm_cgi?name=spp_hlw_phone_login&cmd=25460&otype=xjson
Content-Type: application/json
```

请求体：

```json
{ "area_code": "86", "phone": "<手机号>", "from": "direct_phone_login" }
```

还需要三个请求头（由登录脚本 `Ms.getQimeiAuthInfo()` 在通过防水墙/加载 qimei SDK 后生成）：

| 请求头 | 来源 |
|---|---|
| `Uk` | `uskey`（`getQimeiAuthInfo` / `getLiteKey`） |
| `Uniqueid` | 随机 `g=<guid>&t=<ts>&r=<rand>` 的摘要 |
| `Lk` | `litekey` |

缺少它们大概率被风控拒绝（`-1005` / `-1006` / `-1035` 一类错误）。

**步骤 2：手机号 + 验证码登录**

```
POST https://pbaccess.video.qq.com/trpc.anywhere_door.account.WebAccount/Login?video_appid=3000005
Content-Type: application/json
```

请求体（`loginNew` 形状，字段来自登录脚本）：

```json
{
  "main_login": "",
  "device_info": {
    "platform": "16",
    "guid": "<video_guid>",
    "appid": "3000005",
    "version": "8.5.96",
    "dev_brand": "",
    "dev_model": ""
  },
  "login_request": {
    "login_type": 2,
    "sign_info": { "sign": "", "original_data": "", "h38": "", "qimei36": "" },
    "phone_login_request": {
      "phone_login_type": 2,
      "code_login_info": {
        "phone_number": "<手机号>",
        "verification_code": "<短信验证码>",
        "area_code": "86"
      },
      "extra_info": { "qq_app_id": "<按平台取值>", "wx_app_id": "<按平台取值>" }
    }
  }
}
```

- `login_type=2` 表示 PHONE；`phone_login_type`：`ONE_CLICK=1`、`CODE=2`。
- `sign_info` 由登录页 `getSignInfo()` 生成，并非手填；`extra_info` 的两个 appid 按平台取自登录页常量。
- 登录脚本中的另一个通用入口是 `WebLoginTrpc/NewLogin`（`https://pbaccess.video.qq.com/trpc.video_account_login.web_login_trpc.WebLoginTrpc/NewLogin`），其字段与上面类似；旧 `login()` 走 `WebAccount/Login`，`loginNew()` 走 `NewLogin`。
- 返回结构与扫码登录的 `login_response` 类似（含 `vusession`、`vuid` 等），**未实测**。

**合规提醒**：请只在官方登录页手动完成手机号登录；不要批量发码、不要绕过图形验证码或风控。

### 3.3 QQ OAuth / 微信 OAuth / 其他

- **QQ OAuth**：`https://graph.qq.com/oauth2.0/show?which=Login&display=pc&response_type=code&client_id=<appid>&redirect_uri=<...>`
- **微信 OAuth**：`https://open.weixin.qq.com/connect/qrconnect?appid=<wxappid>&lang=zh_CN&response_type=code&scope=snsapi_login`
- **微信登录码**：`AccountSwap/GetWxLoginCode`（客户端配置 `pc_get_login_code_url` 指向）
- 平台其他 PC 登录页入口：`https://v.qq.com/client/win/login.html`（其 JS 即上述接口来源）
- 这些 OAuth 流程涉及 iframe 回调与跨域 Cookie，本项目未封装。

### 3.4 登录相关接口表（10 条）

| 名称 | 方法 | URL | 状态 / 说明 | 来源 |
|---|---|---|---|---|
| `QRCode/GenQRCode` | POST | `https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/GenQRCode?video_appid=3000005&vversion_platform=16` | ✅ 实测：body `{"qrcode_id_type":1,"last_qr_code_id":""}` → `ret=0 + {qr_code_id,expire_time}`（需页面 Cookie） | login JS |
| `QRCode/QRCodeStatus` | POST | `https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/QRCodeStatus?video_appid=3000005&vversion_platform=16` | ✅ 实测：body `{"qr_code_id":"<uuid>"}` → `ret=0,data:{status:1}` | login JS |
| `WebAccount/Login` | POST | `https://pbaccess.video.qq.com/trpc.anywhere_door.account.WebAccount/Login?video_appid=3000010`（扫码/手机号用 `3000005`） | 登录入口；已实现扫码换取逻辑，未端到端实测 | login JS |
| `WebLoginTrpc/NewLogin` | POST | `https://pbaccess.video.qq.com/trpc.video_account_login.web_login_trpc.WebLoginTrpc/NewLogin` | 登录入口（新），未实测 | login JS |
| `WebLoginTrpc/NewRefresh` | POST | `.../WebLoginTrpc/NewRefresh?video_appid=3000010` | 刷新会话入口，未实测 | login JS |
| `WebLoginTrpc/NewLogout` | POST | `.../WebLoginTrpc/NewLogout?video_appid=3000010` | 登出入口，未实测 | login JS |
| `AccountSwap/GetWxLoginCode` | POST | `https://pbaccess.video.qq.com/trpc.qvideo.video_ucenter_prod.AccountSwap/GetWxLoginCode` | 客户端配置 `pc_get_login_code_url` 指向 | config2.json |
| PC 登录页 | GET | `https://v.qq.com/client/win/login.html` | 上述登录接口来源 | config2.json |
| QQ OAuth | GET | `https://graph.qq.com/oauth2.0/show?...` | iframe 跳转 | login JS |
| 微信 OAuth | GET | `https://open.weixin.qq.com/connect/qrconnect?...` | iframe 跳转 | login JS |

---

## 4. 其他非 tRPC 辅助接口（19 条）

来源为 PC 客户端字符串/日志与网页端接口；**除弹幕与 `vinfo_proxy` 外均未在线验证**，且多为客户端内部用途、配置下发、埋点或广告，第三方服务一般用不到。写操作（发弹幕、评论、关注、进度上报）未封装。

| 名称 | 方法 | URL / 标识 | 来源 |
|---|---|---|---|
| 弹幕基址 | GET | `https://dm.video.qq.com/barrage/base/{vid}` | 客户端字符串（✅ 已实测） |
| 弹幕分段 | GET | `https://dm.video.qq.com/barrage/segment/{vid}/{segment_name}` | 客户端字符串（✅ 已实测） |
| 发弹幕（写） | POST | `https://bullet.video.qq.com/fcgi-bin/comment/cli_post` | 客户端字符串 |
| 弹幕目标注册 | POST | `https://bullet.video.qq.com/fcgi-bin/target/regist` | 客户端字符串 |
| 直播弹幕 | GET | `https://mfm.video.qq.com/live_danmu` | 客户端字符串 |
| AB 实验 | GET | `https://data.ab.qq.com/tab/get_experiments` | 日志（87 次命中） |
| TabRemoteConfig | POST | `https://directconfig.ab.qq.com/tab/GetTabRemoteConfig` | 日志（92 次命中） |
| TabToggle | POST | `https://directconfig.ab.qq.com/tab/GetTabToggle` | 日志（77 次命中） |
| 配置拉取 | GET | `https://appcfg.v.qq.com/getconf` | 日志 |
| 配置下发 | POST | `https://rdelivery.qq.com/v1/config/pull` | 日志 |
| 旧版配置 | GET | `https://dldir1.qq.com/qqtv/appdata/config.ini` | 日志 |
| wuji_cache（node） | GET | `https://node.video.qq.com/x/api/wuji_cache/object?appid=...&schemaid=...&schemakey=...` | 客户端字符串 |
| wuji_cache（cache） | GET | `https://cache.wuji.qq.com/x/api/wuji_cache/object?...` | 客户端字符串 |
| wuji_cache（vqq） | GET | `https://v.qq.com/cache/wuji/object?...` | 客户端字符串 |
| union 老数据 | GET | `https://union.video.qq.com/fcgi-bin/data?...` | 客户端字符串（旧） |
| getextinfo | GET | `https://h5vv.video.qq.com/getextinfo?vid=%s&platform=%s&srcappid=QQliveWindows&h5flag=4&otype=ojson` | 客户端字符串 |
| h5 aisee | GET | `https://h5.aisee.qq.com/pc/index` | 客户端字符串 |
| 字体信息 | POST | `https://playproxy.video.qq.com/get_font_info` | 日志 |
| 时间校验 | GET | `https://av.video.qq.com/checktime` | 日志 |

---

## 5. 播放链路的其他接口（客户端逆向补遗）

### 5.1 核心缺口（4 项）

| id | 名称 | 方法 / URL | 状态 |
|---|---|---|---|
| `vinfo_proxy` | VInfo 播放信息代理（网页版新路） | POST `https://vd6.l.qq.com/vinfo_proxy` | ✅ 已验证匿名可用，无需 cKey；详见上文 |
| `vinfo`（旧） | VInfo 播放信息（旧 PC TVKPlayer 路） | POST `https://vd.l.qq.com/proxyhttp` | 未用 cKey 时返回 `vinfo: type=-12 code=85.-12`（PC 客户端旧路，未采用） |
| `ckey` | cKey 签名 | 非 HTTP（播放器 JS/WASM `getckey(...)` 生成） | 仅旧 `vd.l.qq.com/proxyhttp` 路需要；`vinfo_proxy` 不需要 |
| `vkey` | 分片密钥请求 | 推测同 `vd.l.qq.com/proxyhttp`（社区旧实现 `buid=onlyvkey + vkeyparam`） | 仅确认符号，未实测；当前实测 m3u8 无 KEY，用不到 |

### 5.2 可选/辅助（8 项）

| id | URL / 标识 | 证据 |
|---|---|---|
| `video_mark_all` | `https://mark.l.qq.com/fcgi-bin/get_video_mark_all?` | `PCMPlayer/ViewsMainPlayer` 字符串 |
| `getextinfo` | `https://h5vv.video.qq.com/getextinfo?vid=%s&platform=%s&srcappid=QQliveWindows&h5flag=4&otype=ojson` | 客户端字符串 |
| `play_perf_kv` | `https://mkvcollect.video.qq.com/kvcollect` | `config.ini` `URL_PLAY_PERF_BOSS_STAT` |
| `play_perf_ckv` | `https://mkvcollect.video.qq.com/ckvcollect` | `config.ini` `CGI_BOSS_STAT_WITH_ENCRYPT` |
| `adplayer_1.2` | `https://cache.tv.qq.com/gg/creative/ggadapter1.2.html` | `URL_H5_AD_PLAYER`（广告播放器） |
| `adplayer_3.0` | `https://cache.tv.qq.com/gg/creative/ggadapter3.0.html` | `URL_H5_AD_PLAYER_NEW3_0` |
| `subtitle_font` | `https://cache.wuji.qq.com/x/api/wuji_cache/object?appid=thumbplayer_subtitle&schemaid=rare_fonts&schemakey=0d1d1d4aba2c45a390141e9e2510f263` | `TVKPlayer.dll` |
| `qlv_keygen` | `TVKKeyGenerator.dll` 导出函数 `GetQlvKeyByInfo` | 用于离线 `.qlv` 文件，不是 cKey；非 HTTP 接口 |

---

## 6. 上游主机（hosts）

| 主机 | 用途 |
|---|---|
| `pbaccess.video.qq.com` | 主 API 网关（tRPC over HTTP JSON） |
| `tpbaccess.video.qq.com` | 测试环境网关 |
| `acc.qq.com` | 聚合网关（部分服务走这里，URL 常写成 `https://acc.qq.com//trpc...`） |
| `vip.video.qq.com` / `testvip.video.qq.com` | VIP / 清晰度权限 / 付费（及测试环境） |
| `vd6.l.qq.com` / `vd.l.qq.com` | 网页版 `vinfo_proxy` / 旧版 `proxyhttp` |
| `dm.video.qq.com` / `bullet.video.qq.com` / `mfm.video.qq.com` | 弹幕拉取 / 发送 / 直播弹幕 |
| `h5vv.video.qq.com` / `playproxy.video.qq.com` | 播放辅助 / 字体信息 |
| `node.video.qq.com` / `cache.wuji.qq.com` / `api.wuji.qq.com` / `v.qq.com/cache/wuji/object` | wuji_cache 配置对象 |
| `directconfig.ab.qq.com` / `data.ab.qq.com` / `appcfg.v.qq.com` / `rdelivery.qq.com` | 远程配置 / AB 实验 |
| `union.video.qq.com` / `data.video.qq.com` / `wuji.video.qq.com` | 老 CGI 数据接口 |
| `otheve.beacon.qq.com` / `galileotelemetry.tencent.com` / `vr.gdt.qq.com` / `c.l.qq.com` / `p.l.qq.com` | 埋点上报 / 广告点击（第三方客户端可忽略） |
| `v.qq.com` | 详情页 HTML（`xs` / `vinfoProxyDomain`）、登录页、Cookie 上下文 |

---

## 7. tRPC 路径总表（195 条）

**如何阅读这张表**

- 共 **195** 条，来自对 PC 客户端 11.196.5391.0 二进制字符串、`vnapp` 页面 bundle、运行日志与网页端脚本的合并整理；**仅 4 条标注 ✅ 的经过在线实测**，其余是静态发现的可用线索，参数与协议（JSON 或 protobuf）需自行验证。
- 绝大多数属于 `pbaccess.video.qq.com`，常规调用形式为：
  `POST https://pbaccess.video.qq.com/{path}?video_appid=<3000005|3000010>&vversion_platform=<16|2>`，`Content-Type: application/json`，body 为 JSON；带有 `com.tencent.qqlive.protocol.pb.` 前缀的条目位于 `vip.video.qq.com/rpc/`。
- 分类为整理时的人为归类，仅便于检索；`sources`（binary_strings / vnapp_pages / log）与完整备注保留在原始调研数据中，本仓库只收录路径、分类与实测标记，避免把客户端逆向日志一并公开。
- **写操作（登录、关注/取消关注、发弹幕、评论、点赞、上报观看进度等）仅作为接口清单列出，本项目未封装也不建议批量调用**；涉及账号的写接口需用户 Session，请遵守平台规则与法律。

### 分类统计

| 分类 | 路径数 | 其中已实测 |
|---|---:|---:|
| 账号/登录 | 39 | 0 |
| 搜索/热榜 | 19 | 2 |
| 频道/页面数据 | 17 | 1 |
| 会员/清晰度/付费 | 16 | 1 |
| 观看历史 | 15 | 0 |
| 关注/订阅 | 13 | 0 |
| 弹幕 | 9 | 0 |
| 直播 | 9 | 0 |
| 创作者中心 | 8 | 0 |
| 游戏中心 | 8 | 0 |
| 专辑/剧集 | 7 | 0 |
| 本地资源管理 | 4 | 0 |
| 广告/推广 | 3 | 0 |
| 开关/实验 | 3 | 0 |
| 消息中心 | 3 | 0 |
| 评价 | 3 | 0 |
| 评论/发布 | 3 | 0 |
| 下载/缓存 | 2 | 0 |
| 其他 | 2 | 0 |
| 点赞 | 2 | 0 |
| 配置/实验 | 2 | 0 |
| 青少年模式 | 2 | 0 |
| 字体/上报 | 1 | 0 |
| 导航 | 1 | 0 |
| 播放 | 1 | 0 |
| 日程/预约 | 1 | 0 |
| 监控上报 | 1 | 0 |
| 视频详情 | 1 | 0 |
| **合计** | **195** | **4** |

### 账号/登录（39 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 1 | `trpc.anywhere_door.account.Account/Login` | — |
| 2 | `trpc.anywhere_door.account.Account/Logout` | — |
| 3 | `trpc.anywhere_door.account.Account/Refresh` | — |
| 4 | `trpc.anywhere_door.account.Account/RefreshForAccess` | — |
| 5 | `trpc.matrix_channel.content.Content/ChaseUpdatePush` | — |
| 6 | `trpc.matrix_channel.content.Content/GetUserProfile` | — |
| 7 | `trpc.matrix_channel.misc.PcWxProgram/GetEncryptedData` | — |
| 8 | `trpc.qvideo.video_ucenter_prod.AccountSwap/GetWxLoginCode` | — |
| 9 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/GetSubVuidExtInfo` | — |
| 10 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/ReadBaseUserInfo` | — |
| 11 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/ReadUserInfo` | — |
| 12 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/ReadUserInfoDirect` | — |
| 13 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/RefreshUserInfo` | — |
| 14 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/UpdateSubVuidInfo` | — |
| 15 | `trpc.user_data.userinfo_apater.AccountUserInfoWrite.AccountUserInfoWriteSvr/UpdateUserinfo` | — |
| 16 | `trpc.video_ucenter.auth_center.AuthCenter/CheckOldSession` | — |
| 17 | `trpc.video_ucenter.auth_center.AuthCenter/GetTicket` | — |
| 18 | `trpc.video_ucenter.auth_center.AuthCenter/Login` | — |
| 19 | `trpc.video_ucenter.auth_center.AuthCenter/Logout` | — |
| 20 | `trpc.video_ucenter.auth_center.AuthCenter/RefreshToken` | — |
| 21 | `trpc.video_ucenter.fvip.SubAccountManager/ClearSpecifyDevice` | — |
| 22 | `trpc.video_ucenter.fvip.SubAccountManager/GetRecommendAlbum` | — |
| 23 | `trpc.video_ucenter.fvip.SubAccountManager/GetSpecifyAccount` | — |
| 24 | `trpc.video_ucenter.fvip.SubAccountManager/SetSpecifyDevice` | — |
| 25 | `trpc.video_ucenter.fvip.SubAccountManager/UpdateRecommendAlbum` | — |
| 26 | `trpc.video_ucenter.fvip.SubAccountPage/GetBaseData` | — |
| 27 | `trpc.video_ucenter.fvip.SubAccountPage/GetDeviceInfo` | — |
| 28 | `trpc.video_ucenter.fvip.SubAccountPage/GetNavigationInfo` | — |
| 29 | `trpc.video_ucenter.fvip.SubAccountPage/GetRecommendVideos` | — |
| 30 | `trpc.video_ucenter.fvip.SubAccountPage/GetSpecifyButtonInfo` | — |
| 31 | `trpc.video_ucenter.fvip.SubAccountPage/GetWatchHistory` | — |
| 32 | `trpc.video_ucenter.fvip.SubAccountPage/GetWatchTime` | — |
| 33 | `trpc.video_ucenter.fvip_account.FVipAccount/DeleteAccount` | — |
| 34 | `trpc.video_ucenter.fvip_account.FVipAccount/GenSubAccount` | — |
| 35 | `trpc.video_ucenter.fvip_account.FVipAccount/GetAccountRole` | — |
| 36 | `trpc.video_ucenter.fvip_account.FVipAccount/GetFVipMembers` | — |
| 37 | `trpc.video_ucenter.fvip_page.FvipPage/DelSubVuid` | — |
| 38 | `trpc.video_ucenter.fvip_page.FvipPage/GetFVipPage` | — |
| 39 | `trpc.vsecurity.sec_device.SecDevice/GetDeviceList` | — |

### 搜索/热榜（19 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 40 | `trpc.matrix_channel.content.HotWordRecall/GetHotWords` | — |
| 41 | `trpc.tencentvideohotlistdata.hotlistdata.DoSearchHotListHttp/getSearchHotListHttp` | — |
| 42 | `trpc.tencentvideohotlistdata.hotlistdata.HotListHttp/GetHotListHttp` | — |
| 43 | `trpc.universal_backend_service.hot_word_info.HttpHotWordRecall/GetHotWords` | — |
| 44 | `trpc.video_channel_search.film_layer.Layer/GetLayer` | — |
| 45 | `trpc.video_channel_search.film_layer.Live/GetPlayingStatus` | — |
| 46 | `trpc.video_channel_search.film_layer.YuanbaoAi/GetSubneedRecommendTags` | — |
| 47 | `trpc.video_channel_search.film_layer.YuanbaoAi/GetUserRecommendText` | — |
| 48 | `trpc.video_channel_search.related_content.Recall/GetRelatedContent` | — |
| 49 | `trpc.videosearch.client_search_report.ClientReportHttp/ReportHttp` | — |
| 50 | `trpc.videosearch.hot_rank.FindFilm/GetFilms` | — |
| 51 | `trpc.videosearch.hot_rank.HotRankServant/HotRank` | — |
| 52 | `trpc.videosearch.hot_rank.HotRankServantHttp/HotRankHttp` | ✅ |
| 53 | `trpc.videosearch.hot_rank.ViewHistory/GetViewHistories` | — |
| 54 | `trpc.videosearch.mobile_search.HttpMobileRecall/MbSearchHttp` | — |
| 55 | `trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch` | ✅ |
| 56 | `trpc.videosearch.search_cgi.http/load_playsource_list_info` | — |
| 57 | `trpc.videosearch.smartboxServer.HttpRountRecall/Smartbox` | — |
| 58 | `trpc.videosearch.smartboxServer.SugRecallHttp/GetSugHttp` | — |

### 频道/页面数据（17 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 59 | `trpc.iwan.game_center_page_server.GameCenterPageServer/GetPageData` | — |
| 60 | `trpc.multi_vector_layout.mvl_controller.MVLPageHTTPService/getMVLPage` | — |
| 61 | `trpc.multi_vector_layout.mvl_recaller.MVLRecallService/RecallData` | — |
| 62 | `trpc.multi_vector_layout.mvl_recaller.MVLRecallService/RecallDetailPageData` | — |
| 63 | `trpc.multi_vector_layout.mvl_recaller.MVLRecallService/RecallPersonalData` | — |
| 64 | `trpc.universal_backend_service.page_server_rpc.PageServer/GetModuleData` | — |
| 65 | `trpc.universal_backend_service.page_server_rpc.PageServer/GetPageData` | — |
| 66 | `trpc.universal_backend_service.sport_match.SportMatchHTTPService/GetSportMatch` | — |
| 67 | `trpc.universal_backend_service.union_extra_data.UnionExtraData/FillUnionInfo` | — |
| 68 | `trpc.universal_backend_service.video_list.VideoListService/getAlbumList` | — |
| 69 | `trpc.universal_backend_service.video_list.VideoListService/getRecallItem` | — |
| 70 | `trpc.vector_layout.page_view.PageService/getCard` | — |
| 71 | `trpc.vector_layout.page_view.PageService/getNaviPage` | — |
| 72 | `trpc.vector_layout.page_view.PageService/getPage` | ✅ |
| 73 | `trpc.vector_layout.page_view.PageService/getPageRealtime` | — |
| 74 | `trpc.vector_layout.page_view.PageService/getPageRealtimeDuplicate` | — |
| 75 | `trpc.vector_layout.page_view.PageService/getRecallCards` | — |

### 会员/清晰度/付费（16 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 76 | `com.tencent.qqlive.protocol.pb.CachePayInfoService/GetCachePayInfo` | — |
| 77 | `com.tencent.qqlive.protocol.pb.DefinitionService/getVideoDefinitionAuthInfo` | ✅ |
| 78 | `com.tencent.qqlive.protocol.pb.DownloadDefinitionAuthService/CheckDownloadDefinitionAuth` | — |
| 79 | `trpc.definition_qualification.definition_qualification_send.DefinitionQualificationSend/GetVipDefinitionInfo` | — |
| 80 | `trpc.definition_qualification.definition_qualification_send.DefinitionQualificationSend/GetVipDefinitionTryUse` | — |
| 81 | `trpc.query_vipinfo.vipinfo.QueryVipInfo/GetVipUserInfo` | — |
| 82 | `trpc.query_vipinfo.vipinfo.QueryVipInfo/GetVipUserInfoH5` | — |
| 83 | `trpc.svip_proj.trpc_vip_update.GetVipUpdateInfos/GetVipUpdateInfos` | — |
| 84 | `trpc.video_pay_ffgn.knowledge_detail.KnowledgeDetail/GetPayBarCoupon` | — |
| 85 | `trpc.video_pay_ffgn.personal_center_list.Service/GetModules` | — |
| 86 | `trpc.video_pay_ffgn.property_service.PropertyService/GetNotice` | — |
| 87 | `trpc.vip_ad_promotion.accessor.Accessor/Access` | — |
| 88 | `trpc.vip_ad_promotion.promotion_limit_svr.Limit/LimitWrite` | — |
| 89 | `trpc.vip_price_group.hvip_price_logic.HvipPriceLogic/GetHvipPrices` | — |
| 90 | `trpc.vip_price_group.svip_price_logic.SvipPriceLogic/GetSvipPrices` | — |
| 91 | `trpc.vipcontent.promotional_slot.PromotionalSlotRPC/InPlayTouchpoints` | — |

### 观看历史（15 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 92 | `trpc.video_history.interface_server.InterfaceService/AddOrUpdate` | — |
| 93 | `trpc.video_history.interface_server.InterfaceService/Del` | — |
| 94 | `trpc.video_history.interface_server.InterfaceService/DelAll` | — |
| 95 | `trpc.video_history.interface_server.InterfaceService/Diff` | — |
| 96 | `trpc.video_history.interface_server.InterfaceService/DiffReport` | — |
| 97 | `trpc.video_history.interface_server.InterfaceService/GetBatch` | — |
| 98 | `trpc.video_history.interface_server.InterfaceService/GetCount` | — |
| 99 | `trpc.video_history.interface_server.InterfaceService/GetDataVersion` | — |
| 100 | `trpc.video_history.interface_server.InterfaceService/GetDataWork` | — |
| 101 | `trpc.video_history.interface_server.InterfaceService/GetList` | — |
| 102 | `trpc.video_history.interface_server.InterfaceService/GetSimpleList` | — |
| 103 | `trpc.video_history.interface_server.InterfaceService/GetUI` | — |
| 104 | `trpc.video_history.interface_server.InterfaceService/GetVPlayList` | — |
| 105 | `trpc.video_history.interface_server.InterfaceService/GetViewerCount` | — |
| 106 | `trpc.video_history.interface_server.InterfaceService/ListByCache` | — |

### 关注/订阅（13 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 107 | `trpc.matrix_channel.content.Content/SubscribePush` | — |
| 108 | `trpc.reward_ad_ssp.reward_ad_ssp_service.adService/GetFollowHeartRewardAdInfo` | — |
| 109 | `trpc.universal_backend_service.video_attent.AttentService/Attent` | — |
| 110 | `trpc.universal_backend_service.video_attent.AttentService/DisAttent` | — |
| 111 | `trpc.universal_backend_service.video_attent.AttentService/GetAllBlacks` | — |
| 112 | `trpc.universal_backend_service.video_attent.AttentService/GetAttentList` | — |
| 113 | `trpc.universal_backend_service.video_attent.AttentService/GetAttentStatus` | — |
| 114 | `trpc.video_app_short_video.trpc_user_subscribe_service.UserSubscribe/checkSubscribe` | — |
| 115 | `trpc.video_app_short_video.trpc_user_subscribe_service.UserSubscribe/executeSubscribe` | — |
| 116 | `trpc.video_app_short_video.trpc_user_subscribe_service.UserSubscribe/getSubscribeList` | — |
| 117 | `trpc.video_shortinfra.user_follow_page.UserFollowPageService/GetUserFollowPage` | — |
| 118 | `trpc.video_snsinfra.fusion_follow_read.FusionFollowReadClient/CheckFollow` | — |
| 119 | `trpc.video_snsinfra.fusion_follow_write.FusionFollowWriteClient/Follow` | — |

### 弹幕（9 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 120 | `trpc.barrage.custom_barrage.CustomBarrage/GetDMEffectConfig` | — |
| 121 | `trpc.barrage.custom_barrage.CustomBarrage/GetDMStartUpConfig` | — |
| 122 | `trpc.barrage.custom_barrage.CustomBarrage/VoteAndGetVoteInfo` | — |
| 123 | `trpc.barrage.person_barrage.PersonBarrageService/GetUserBarrage` | — |
| 124 | `trpc.danmu.danmu_switch_comm.DanmuSwitch/getVideoDanmuSwitch` | — |
| 125 | `trpc.live_main_logic.live_danmu_read.LiveDanmuRead/PullMsgH5` | — |
| 126 | `trpc.live_main_logic.live_danmu_write.LiveDanmuWrite/publishMsg` | — |
| 127 | `trpc.message.danmu_richdata.Richdata/GetRichData` | — |
| 128 | `trpc.msg_center.barrage_view_access.BarrageViewAccess/GetDMSegmentInfo` | — |

### 直播（9 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 129 | `trpc.live_main_logic.live_notice.AttentService/Attent` | — |
| 130 | `trpc.live_main_logic.live_notice.AttentService/DisAttent` | — |
| 131 | `trpc.live_main_logic.live_video_server.LiveVideoServer/GetVidInfo` | — |
| 132 | `trpc.live_main_logic.live_video_server.LiveVideoServer/GetVidList` | — |
| 133 | `trpc.live_pre_auth.live_pre_auth_desktop.TrpcLivePreAuthDesktop/GetPayTips` | — |
| 134 | `trpc.ten_video_live.trpc_live_detail.LiveDetailService/getLiveDetailInfo` | — |
| 135 | `trpc.ten_video_live.trpc_live_detail.LiveDetailService/pollLiveInfo` | — |
| 136 | `trpc.ten_video_live.trpc_live_poll.LiveDetailService/pollLiveInfo` | — |
| 137 | `trpc.ten_video_live.trpc_live_poll.LiveInfoService/refreshLiveData` | — |

### 创作者中心（8 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 138 | `trpc.creator_center.backend.VideoFusion/OperateVideo` | — |
| 139 | `trpc.creator_center.header_page.personal_page/GetCoverList` | — |
| 140 | `trpc.creator_center.header_page.personal_page/GetFolderInfo` | — |
| 141 | `trpc.creator_center.header_page.personal_page/GetUserFolderList` | — |
| 142 | `trpc.creator_center.header_page.personal_page/GetUserMediaList` | — |
| 143 | `trpc.creator_center.header_page.personal_page/GetUserMeta` | — |
| 144 | `trpc.creator_center.header_page.personal_page/GetUserVideoList` | — |
| 145 | `trpc.creator_center_backend.header_page.HeaderPageService/GetHeaderPageData` | — |

### 游戏中心（8 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 146 | `trpc.business_feeds.dsp_feeds_pc.RecentPlayWrite/SaveGame` | — |
| 147 | `trpc.iwan.pc_channel_page_pendant_svr.PcChannelPagePendantSvr/GetChannelPendant` | — |
| 148 | `trpc.iwan.play_pendant_page.PlayPendantPage/GetBubble` | — |
| 149 | `trpc.iwan.play_pendant_page.PlayPendantPage/GetGameInfo` | — |
| 150 | `trpc.iwan.play_pendant_page.PlayPendantPage/GetPlayGame` | — |
| 151 | `trpc.iwan.play_pendant_page.PlayPendantPage/IsInGameCrowd` | — |
| 152 | `trpc.iwan.recent_play_game.RecentPlayGame/RecentReport` | — |
| 153 | `trpc.vgopen.vgopen_data_report.VgopenDataReport/GameOpenFlowDataReport` | — |

### 专辑/剧集（7 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 154 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/CreateAlbum` | — |
| 155 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/batchQueryAlbumState` | — |
| 156 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/queryAlbum` | — |
| 157 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/queryAlbumList` | — |
| 158 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/updateAlbum` | — |
| 159 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/whetherVideoInAlbum` | — |
| 160 | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/whetherVideosInAlbumByScene` | — |

### 本地资源管理（4 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 161 | `trpc.matrix_channel.localresourcemanagesystem.LocalResourceManage/GetRecommend` | — |
| 162 | `trpc.matrix_channel.localresourcemanagesystem.LocalResourceManage/GetResourceInfo` | — |
| 163 | `trpc.matrix_channel.localresourcemanagesystem.LocalResourceManage/HotRankNavi` | — |
| 164 | `trpc.matrix_channel.localresourcemanagesystem.LocalResourceManage/ReportSearchResult` | — |

### 广告/推广（3 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 165 | `trpc.business_feeds.dsp_feeds_pc.IndependentPCFeeds/GetAdCards` | — |
| 166 | `trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll` | — |
| 167 | `trpc.reward_ad_ssp.reward_judgment.reward_entrance/GetRewardEntranceInfo` | — |

### 开关/实验（3 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 168 | `trpc.video_app_doki.extra_info.ExtraInfo/GetExtraInfo` | — |
| 169 | `trpc.video_app_doki.switch_manager.SwitchManager/GetSwitchWithQimei` | — |
| 170 | `trpc.video_app_doki.switch_manager.SwitchManager/SetSwitchWithQimei` | — |

### 消息中心（3 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 171 | `trpc.hongji_group.web_message.WebMessageService/GetNewMsgCount` | — |
| 172 | `trpc.vsecurity.sec_msg_adapter.SecMsgAdapter/PausePermissionMsg` | — |
| 173 | `trpc.vsecurity.sec_msg_adapter.SecMsgAdapter/PlayToastMsg` | — |

### 评价（3 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 174 | `trpc.message.grade_adapter.GradeService/GetGradeHeadNavInfo` | — |
| 175 | `trpc.message.grade_adapter.GradeService/GetGradeInfo` | — |
| 176 | `trpc.message.publish_tag.PublishTagService/GetPublishTagInfo` | — |

### 评论/发布（3 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 177 | `com.tencent.qqlive.protocol.pb.PublishService/doDeleteAction` | — |
| 178 | `com.tencent.qqlive.protocol.pb.PublishService/doPostCommentAction` | — |
| 179 | `com.tencent.qqlive.protocol.pb.PublishService/doPublishAction` | — |

### 下载/缓存（2 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 180 | `trpc.universal_backend_service.cache_list.CacheListService/GetCacheListV2` | — |
| 181 | `trpc.universal_backend_service.cache_right_check.CheckDownloadCopyrightService/checkDownloadCopyrightList` | — |

### 其他（2 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 182 | `trpc.netbar_proj.token_adapter.TokenAdapter/Check` | — |
| 183 | `trpc.netbar_proj.token_adapter.TokenAdapter/Generate` | — |

### 点赞（2 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 184 | `com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction` | — |
| 185 | `com.tencent.qqlive.protocol.pb.PraiseService/getPraiseList` | — |

### 配置/实验（2 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 186 | `trpc.beacon.configserver.BeaconConfigService/QueryConfig` | — |
| 187 | `trpc.matrix_channel.widget.Widget/GetTabList` | — |

### 青少年模式（2 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 188 | `trpc.matrix_channel.mvl_child_center.RecallChildGuardCenter/GetChildGuardCenterPage` | — |
| 189 | `trpc.matrix_channel.mvl_child_center.RecallChildGuardCenter/ReportChildPlayDuration` | — |

### 字体/上报（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 190 | `trpc.vplay_upload.video_font.VideoFont/GetFontInfo` | — |

### 导航（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 191 | `com.tencent.qqlive.protocol.pb.NavOperateService/getNavOperate` | — |

### 播放（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 192 | `trpc.sec_group.last_playback.PauseCmdService/WritePauseCmdLog` | — |

### 日程/预约（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 193 | `trpc.matrix_channel.widget.Widget/GetCalendar` | — |

### 监控上报（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 194 | `trpc.rmonitor.entrance.PrepareUpload/GetUploadURL` | — |

### 视频详情（1 条）

| # | tRPC 路径 | 实测 |
|---:|---|---|
| 195 | `trpc.video_detail.page_check.PageCheckService/PreCheck` | — |


---

*文档完 · 返回 [项目 README](../README.md) 或 [本地接口文档](README.md) / [错误码速查](ERRORCODES.md) / [写接口线索](WRITE-ENDPOINTS.md)。*
