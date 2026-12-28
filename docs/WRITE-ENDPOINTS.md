# 写接口线索（观看进度 / 弹幕 / 评论 / 追剧）

> **状态：仅资料、未封装。2026-12-28 用当前登录态对 `AddOrUpdate` 做过一次可逆实测（已用 `Del` 清理）；`Attent` 试过但返回 35014 未成功。详见 [§9](#9-登录态实测记录2026-12-28)。**
> 这些接口会修改账号数据（观看记录、关注状态、发弹幕、发评论等），所以 `txv-api` 不提供对应的本地接口。
> 本文只记录从 **v.qq.com 网页端脚本** 与 **腾讯视频 PC 客户端 11.196.5391.0**（`vnapp` 页面 bundle、`UNDataModel.dll` 的 proto 文本、`LiveLog.dll` 字符串）中读到的接口线索和请求结构，供研究参考。
> 若要自己验证：请用你自己的账号、在官方客户端/网页端操作并对照 DevTools → Network 抓包。

---

## 0. 一览

| 动作 | 上游接口（`pbaccess.video.qq.com` 前缀除注明外） | 证据等级 |
|---|---|---|
| 观看进度上报 | `trpc.video_history.interface_server.InterfaceService/AddOrUpdate` | ✅ 网页端请求体代码 + proto 字段；**2026-12-28 登录态实测成功**（见 §9） |
| 删除观看记录 | `.../InterfaceService/Del`、`.../InterfaceService/DelAll` | proto 字段；**`Del?video_appid=1200022` 登录态实测成功**（见 §9） |
| 追剧 / 取消追剧 | `trpc.universal_backend_service.video_attent.AttentService/Attent`、`/DisAttent` | ✅ proto 字段；匿名 `35014`/`15006`；登录态 `Attent` 仍 35014、未验证成功（见 §9） |
| 收藏到片单（加入/移出） | `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/updateAlbum` | ✅ 网页端 JS 原样请求体 |
| 直播预约（取消） | `trpc.live_main_logic.live_notice.AttentService/Attent\|DisAttent`（GET）或 `LiveNotice/SubLivePre\|UnSubLivePre` | ✅ 网页端 JS 原样 |
| 关注用户 | `trpc.video_snsinfra.fusion_follow_write.FusionFollowWriteClient/Follow` | 仅路径 |
| 发弹幕（网页端） | `v.qq.com` 播放器走 native bridge `sendDanmuVod(...)`，不是直接 HTTP | 网页端调用点 |
| 发弹幕（客户端旧 CGI） | `https://bullet.video.qq.com/fcgi-bin/comment/cli_post` | ⚠️ 仅 URL，**请求字段未找到** |
| 弹幕目标注册 | `https://bullet.video.qq.com/fcgi-bin/target/regist`（GET）；`https://access.video.qq.com/danmu_manage/regist`（POST） | ✅ 网页端 JS 原样 |
| 弹幕点赞 | `https://bullet.video.qq.com/fcgi-bin/comment/up`（GET）；或 `PraiseService/doPraiseAction`（`praise_type_barrage`） | ✅ 网页端 JS 原样 |
| 弹幕举报 | `https://access.video.qq.com/danmu_manage/msg_report` | ✅ 网页端 JS 原样 |
| 发评论（影评） | `com.tencent.qqlive.protocol.pb.PublishService/doPostCommentAction` | ✅ 网页端 JS 原样请求体 + proto |
| 发评分 / 影评帖 | `.../PublishService/doPublishAction` | ✅ 网页端 JS 原样请求体 + proto |
| 删除评论 | `.../PublishService/doDeleteAction` | ✅ 网页端 JS 原样请求体 |
| 评论/视频/弹幕点赞 | `com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction` | ✅ 网页端 JS 原样请求体 |
| 直播弹幕发送 | `trpc.live_main_logic.live_danmu_write.LiveDanmuWrite/publishMsg` | 仅路径 |

> 证据等级说明：**✅ 网页端 JS 原样** = 从线上 bundle 中读到的、可直接照抄的请求体构造；**proto 字段** = 从 `UNDataModel.dll` 内嵌的 `.proto` 文本读出的字段号和类型（字段名可信，字段组合方式仍需确认）；**仅路径** = 只在接口清单中出现，没有请求结构。

---

## 1. 观看进度上报（观看历史 AddOrUpdate）

### 1.1 接口

```
POST https://pbaccess.video.qq.com/trpc.video_history.interface_server.InterfaceService/AddOrUpdate
     ?video_appid=3000010&vversion_platform=2&vversion_name=8.2.95
Content-Type: application/json
Trpc-Trans-Info: {"history_head":"appid=web_attent&appkey=<TXV_HISTORY_APPKEY>"}
Cookie: <登录 Cookie —— 必须有 v_vusession>
```

与已封装在看记录 `GetList` 完全同一个 service、同一套 query 和 `Trpc-Trans-Info` 请求头（`TXV_HISTORY_APPKEY` 同样适用于这里）。
来源：v.qq.com 网页播放器内置的 `PbHistoryRequestApi.addOrUpdate(msgs, {dataVersion, operationScene})` 方法。

### 1.2 请求体（网页端 JS 原样构造）

```js
// 源码（去混淆后）的关键几行：
const { dataVersion: o, operationScene: r } = t;
const n = {
  ...(o ? { data_version: o } : {}),
  ...(r ? { operation_scene: r } : {}),
  msgs: e.map(e => {
    const { time: t, viewDate: o, cid: r, vid: n } = e;
    return { scene: this.scene, cid: r, vid: n, view_date: o, video_time: t, play_from: this.playFrom };
  }),
};
```

对应的 JSON 示例：

```json
{
  "data_version": 0,
  "operation_scene": 1,
  "msgs": [
    {
      "scene": 0,
      "cid": "<cid>",
      "vid": "<vid>",
      "view_date": 1798449921,
      "video_time": 1306,
      "play_from": 2
    }
  ]
}
```

字段含义：

| 字段 | 类型 | 说明 |
|---|---|---|
| `data_version` | int64 | 可省略；上次 `GetList` 返回的 `data_version`（19 位字符串，注意 JS Number 精度） |
| `operation_scene` | int32 | 可省略；操作场景枚举：`UNKNOWN=0`、`SEEK=1`、`PAUSE=2`、`END=3`、`EXIT_PAGE=4`、`TIMER_UPDATE=11`、`APP_LAUNCH=14` |
| `msgs[].scene` | 枚举 | 写入场景 `WriteScene`：`LONG=0`、`SHORT=1`；网页播放器默认 `this.scene = 0` |
| `msgs[].cid` | string | 专辑 ID（可空） |
| `msgs[].vid` | string | 视频 ID |
| `msgs[].view_date` | int64 | 观看时间（Unix 秒） |
| `msgs[].video_time` | int32 | 观看进度（秒）—— **“看到第几秒”** |
| `msgs[].play_from` | int32 | 播放来源。网页播放器 `this.playFrom` 默认 `2` |
| `page_context` | map<string,string> | 可选，翻页/上下文 |
| `appid` | string | 可选，appid（网页端 `web_attent` 相关，非必填） |

### 1.3 proto 字段（`UNDataModel.dll`）

```
AddOrUpdateRequest:
  1 data_version     int64
  2 msgs             repeated RecordMsg
  3 appid            string
  4 page_context     map<string,string>
  5 operation_scene  int32

AddOrUpdateResponse:
  1 data_version  int64
  2 results       repeated RecordWriteResult   { record_id, err_code, err_msg, msg }
  3 write_frequency int32
  4 report_conf   ReportConf
  5 storage_limit_by_scene map<int32,int32>
  6 sub_record_limit int32
```

`RecordMsg`（`GetList` 的 `msgs[].msg` 同结构）字段号：1 appid、2 record_id、3 data_version、4 lid、5 cid、6 vid、7 pid、8 plid、9 view_date、10 video_time、11 from_context、12 record_type、13 ihd、14 play_from、15 total_watch_time、16 scene、17 schedule_id、18 season_id、19 video_category、20 device_manufacturer、21 device_model、22 device_id、23 sub_records、27 view_date_ms。

### 1.4 匿名探测（未带 Cookie，未产生写入）

`POST .../InterfaceService/AddOrUpdate?...`，body `{"msgs":[{"scene":0,"cid":"...","vid":"...","view_date":1798449921,"video_time":1,"play_from":2}]}`
→ HTTP 200 `{"ret":15006,"msg":"unknow error."}` —— 和 `GetList` 未登录时同一个返回码，说明路由存在且要登录。

### 1.5 同族写接口（proto 有定义）

| 接口 | 请求字段（proto） |
|---|---|
| `.../InterfaceService/Del` | `DelRequest { data_version:int64; record_ids:repeated string; msgs:repeated RecordMsg; appid:string; operation_scene:int32 }`。⚠️ 网页端实际用 **`video_appid=1200022`** + `{record_ids, data_version}`（`video_appid=3000010` 会 `ret=10401`）；`data_version` 取自 `GetDataVersionV2`。见 §9 |
| `.../InterfaceService/DelAll` | `DelAllRequest { scene:SceneType; appid:string; operation_scene:int32 }` |
| `.../InterfaceService/Diff`、`DiffReport` | 同上族（只有路径） |
| `.../InterfaceService/GetDataVersionV2` | 读接口（网页 `PbHistoryRequestApi.getDataVersion()` 用） |

---

## 2. 追剧 / 取消追剧（关注）

### 2.1 主接口：AttentService/Attent、DisAttent

```
POST https://pbaccess.video.qq.com/trpc.universal_backend_service.video_attent.AttentService/Attent?video_appid=3000005&vversion_platform=16
POST https://pbaccess.video.qq.com/trpc.universal_backend_service.video_attent.AttentService/DisAttent?video_appid=3000005&vversion_platform=16
Content-Type: application/json
Cookie: <登录 Cookie>
```

请求体（proto `AttentRequest` / `DisAttentRequest` 都是同一个）：

```json
{ "attent_key": ["attent_type=2&rid=<cid>"] }
```

```
message AttentRequest  { repeated string attent_key = 1; }
message AttentResponse { int32 err_code = 1; string err_msg = 2; }
message DisAttentRequest  { repeated string attent_key = 1; }
message DisAttentResponse { int32 err_code = 1; string err_msg = 2; }
```

- `attent_key` 的格式：**`attent_type=<类型>&rid=<专辑cid>`**（v.qq.com 网页端 `attentDatakey` 的拼法）。
  - `attent_type=2`：专辑/剧集“追剧”（网页端预约/追剧均用这个）
  - `attent_type=4`：直播预约（`rid=<pid>`）
- 与已实测的 `GetAttentStatus` 同 service；`GetAttentStatus` 的 `status_map` 里也能看到这种 key 形态。
- 网页端叫这两个动作的方式是客户端 native bridge `vn.external.attentDatakey(type, id, isTrue, cb, scene, fromScene)` / `videoAlbumChasing(cid, isTrue, cb, fromScene)`（不是直接 HTTP）——**HTTP 入口就是上面的 AttentService/Attent|DisAttent**（网页端也会有部分请求直连）。

### 2.2 匿名探测

- `Attent` + body → `{"ret":35014,"msg":"unknow error."}`
- `DisAttent` + body → `{"ret":15006,"msg":"unknow error."}`
两者都不是 0，说明需要登录/权限；不代表登录态的实际结果。

### 2.3 同族：收藏到片单（updateAlbum）

v.qq.com 剧集列表页（`tv-series-list`）的“收藏”走：

```
POST .../trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/updateAlbum?<g_tk 系列 query>
body: { "operation": [ { "option": 1001, "albumIds": [ { "id": "<cid>", "type": 3 } ] } ] }
```

- `option`：`1001` = 加入，`1002` = 移除（网页端 `isAdd ? 1001 : 1002`）
- `albumIds[].type`：网页端固定 `3`
- query 是 cookie 派生的 `g_vstk` / `g_actk` / `g_tk`（或 `g_wxtk`），见 [§5](#5-g_tk-系列-query-参数怎么拼)

### 2.4 其它相关问题（仅路径，未验证）

| 接口 | 说明 |
|---|---|
| `trpc.video_album_list.video_album_list_operation.VideoAlbumListOperationService/batchQueryAlbumState` | 读：body `{"attent_key_list":["attent_type=2&rid=<cid>"]}` → `data.state_info_list[]`（网页端“预约状态”） |
| `trpc.live_main_logic.live_notice.AttentService/Attent\|DisAttent` | 直播预约（**GET**，`?attent_key=<urlencoded>`，无 body） |
| `trpc.live_main_logic.live_notice.LiveNotice/SubLivePre\|UnSubLivePre` | 直播预约：POST `{ "program_id": ..., "from_scene": ... }` |
| `trpc.video_snsinfra.fusion_follow_write.FusionFollowWriteClient/Follow` | 关注用户（only path） |
| `trpc.video_short_video.trpc_user_subscribe_service.UserSubscribe/executeSubscribe` | 短视频订阅（only path） |
| `trpc.matrix_channel.content.Content/SubscribePush` | 订阅推送（only path） |
| `trpc.universal_backend_service.video_attent.AttentService/GetAllBlacks` | 只探测过：匿名 `ret=35014` |

---

## 3. 发送弹幕

### 3.1 网页端的实际调用

v.qq.com 网页播放器发送弹幕时（`startup_snapshot.bin` 里的 `danmuEdit` 逻辑）：

```js
n.native.sendDanmuVod(roleData, colorData, pos, content, playPos)   // 点播
n.native.sendDanmuLive(roleData, colorData, pos, content, playPos)  // 直播
```

也就是交给客户端/native bridge，不是网页直接 HTTP。网页端的限制：内容不能为空、**最长 30 字**、最多 5 个表情。
所以“网页 HTTP 发送弹幕”的请求体**没有在网页 bundle 里找到**。

### 3.2 弹幕目标注册（发送前必须先拿到 targetid / danmukey）

网页端弹幕 SDK（`vm.gtimg.cn/tencentvideo/script/txbarrage/js/vodbarrage.js`）：

**旧版（JSONP）**

```
GET https://bullet.video.qq.com/fcgi-bin/target/regist?otype=json&callback=_&type=1&programid=<vid>
→ { returncode:0, returnmsg:"OK", targetid:"<number>", danmukey:"<string>" }
```

**新版（推荐，v.qq.com 现在用这个）**

```
POST https://access.video.qq.com/danmu_manage/regist?vappid=97767206&vsecret=<前端常量>
Content-Type: text/plain
{ "wRegistType": 2, "vecIdList": ["<vid>"], "wSpeSource": 0, "bIsGetUserCfg": 1,
  "mapExtData": { "<vid>": { "strCid": "<cid>", "strLid": "" } } }
→ data.stMap["<vid>"].strDanMuKey   // 形如 "targetid=<id>&..." 的 key 串
   registid = strDanMuKey 中 targetid= 到 & 之间那段
   bulletkey = strDanMuKey 整串
   data.stMap["<vid>"].wOpened / iIsBubbleFlg
```

### 3.3 发送弹幕的接口（旧 CGI，字段未确认）

```
POST https://bullet.video.qq.com/fcgi-bin/comment/cli_post
```

- 仅从 `LiveLog.dll` / `NotificationAPI.dll` 的字符串表里看到 URL，**没有找到参数清单**（字段、编码、是否有签名都未知）。
- 推测需带上 `targetid`、`danmukey`、`content`、`time` 等，但**未确认，不要当准**。需登录态抓包后才可信。

### 3.4 弹幕点赞 / 举报 / 计数

| 动作 | 请求 |
|---|---|
| 弹幕点赞（旧 JSONP） | GET `https://bullet.video.qq.com/fcgi-bin/comment/up` · data：`otype=json, targetid, commentid, vid, ran=<随机0-9999>, platform=101, g_tk, g_wxtk, g_vstk, head=<头像>, nick=<昵称>`（`g_tk` 等见 §5） |
| 弹幕点赞（trpc） | POST `.../com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction` · `{ "praise_action_type": 1, "praise_data": { "praise_type": "praise_type_barrage", "praise_data_key": "id=<danmuId>&vid=<vid>&cid=<cid>", "praise_match_key": "<danmuId>" } }` |
| 弹幕举报 | GET/POST `https://access.video.qq.com/danmu_manage/msg_report?vappid=90355472&vsecret=<前端常量>` · data `commentId, type, targetId, desc` |
| 弹幕数 | GET `https://tunnel.video.qq.com/fcgi/danmu_read_count` · `ddwTargetId, ddwUin=0, dwGetTotal=1, wOnlyTotalCount=0, strSessionKey="", dwGetPubCount=1, raw=1, vappid, vsecret` |
| 直播弹幕发送（trpc） | `trpc.live_main_logic.live_danmu_write.LiveDanmuWrite/publishMsg`（仅路径） |
| 弹幕开关（读） | `trpc.danmu.danmu_switch_comm.DanmuSwitch/getVideoDanmuSwitch`（only path） |

---

## 4. 评论（影评）、评分、点赞、删除

v.qq.com 的“影评/评论”走 `com.tencent.qqlive.protocol.pb.PublishService`（不在 195 条 tRPC 列表里，但客户端字符串有完整 proto）。

### 4.1 发评论 — doPostCommentAction

```
POST https://pbaccess.video.qq.com/com.tencent.qqlive.protocol.pb.PublishService/doPostCommentAction
     ?vappid=70930403&vsecret=<前端常量>&<g_tk 系列 query>
Content-Type: application/json
Cookie: <登录 Cookie>
```

请求体（网页端 `video-evaluation` 的 `reply` 组件原样）：

```json
{
  "base_info": {
    "data_key": "<被评论 feed 的 dataKey>",
    "content": "<评论正文>",
    "from": 159,
    "seq": "video_detail_<毫秒时间戳>"
  },
  "parent_id": "<被回复的 feedId，可为空>"
}
```

- `from`：`159` = 评论（`158` = 评分发布，见下）。
- `seq`：`video_detail_${Date.now()}` 形式的防重/幂等串。
- 可选 `images: []`（`PublishImageInfo[]`）、`star_info`（`StarInfo`）对应 proto `PostCommentRequest` 字段 3、4。
- 回复输入框 UI 限 200 字（`i.value>200` 禁用发送）。

响应（`PostCommentResponse`）：`{ error_msg, comment_feed: PrimaryFeed, suc_msg, operation_map }`；
网页端成功后会读 `comment_feed.base_info.feed_id`、`comment_feed.content.title.sub_title` 等渲染。

### 4.2 发评分/影评帖 — doPublishAction

```
POST .../com.tencent.qqlive.protocol.pb.PublishService/doPublishAction?vappid=70930403&vsecret=<前端常量>&<g_tk 系列 query>
```

网页端调用时把已有对象 `e` 展开后补：

```js
{
  ...e,
  base_info: { ...e.base_info, seq: "video_detail_<ms>", from: 158 },
  related_info: {},
  publish_type: 2
}
```

→ 返 `data.feed`（`related_info.grade_info.grade_detail_list[0]` 里带 `grade_value` / `index` 星级）。对应“打分”。

### 4.3 删除评论 — doDeleteAction

```json
{ "delete_type": 2, "delete_id": "<feedId>" }
```

POST `.../PublishService/doDeleteAction?vappid=70930403&vsecret=<前端常量>&<g_tk 系列 query>`。

### 4.4 点赞 — PraiseService/doPraiseAction

```
POST https://pbaccess.video.qq.com/com.tencent.qqlive.protocol.pb.PraiseService/doPraiseAction
```

| 对象 | 请求体 |
|---|---|
| 评论/影评 feed | `{ "praise_data": { "praise_type": "praise_type_feed", "praise_data_key": "<feedInfo.dataKey>", "praise_match_key": "<feedId>" }, "praise_action_type": 1 }` |
| 视频 | `{ "praise_data": { "praise_type": "praise_type_video", "praise_data_key": "vid=<vid>", "praise_match_key": "<vid>" }, "praise_action_type": 1 }` |
| 弹幕 | `{ "praise_data": { "praise_type": "praise_type_barrage", "praise_data_key": "id=<danmuId>&vid=<vid>&cid=<cid>", "praise_match_key": "<danmuId>" }, "praise_action_type": 1 }` |

- `praise_action_type`：网页端 `1` = 点赞，`2` = 取消（代码里 `n ? 2 : 1` 切换）。
- 相关读接口：`com.tencent.qqlive.protocol.pb.PraiseService/getPraiseList`（仅路径）。
- 更多：`PublishService/doPublishPageConfigAction`（发布页配置）。

### 4.5 评论列表（附）

网页端评论列表走 `trpc.universal_backend_service.page_server_rpc.PageServer/GetPageData?video_appid=1000005&vplatform=2`，body `{ page_params: { page_id: "page_msg_detail_h5", dataKey: "id=<feedId>", page_type: "channel_operation" }, page_context: {} }`（只读到这一处调用）。不属于本仓库已封装范围。

---

## 5. `g_tk` 系列 query 参数怎么拼

v.qq.com 网页端（`video-evaluation`、`tv-series-list`）在调用 `PublishService/*`、`updateAlbum`、`comment/up` 时，从 Cookie 派生并拼在 URL 上：

```js
// 伪代码（来自 mc()）：
const isQQ = main_login === 'qq';                      // cookie main_login
const vus = cookie('vusession') || cookie('vqq_vusession');
const q = { g_vstk: vus, g_actk: cookie('access_token') || cookie('vqq_access_token') };
if (isQQ) q.g_tk  = cookie('skey') || cookie('lskey');
else      q.g_wxtk = vus;
// 拼成 g_vstk=...&g_actk=...&g_tk=... （Object.keys 顺序）
```

也就是一个 GET 风格的签名 query 串，**由登录 Cookie 派生**；没有它这些写接口会 15006/35014。

---

## 6. 匿名探测记录（未带 Cookie，未产生写入）

| 接口 | body | 返回 |
|---|---|---|
| `.../AttentService/Attent?video_appid=3000005&vversion_platform=16` | `{"attent_key":["attent_type=2&rid=mzc00200aaogpgh"]}` | `{"ret":35014,"msg":"unknow error."}` |
| `.../AttentService/DisAttent?video_appid=3000005&vversion_platform=16` | 同上 | `{"ret":15006,"msg":"unknow error."}` |
| `.../AttentService/Attent?video_appid=3000010&vversion_platform=2` | 同上 | `{"ret":35014,"msg":"unknow error."}` |
| `.../InterfaceService/AddOrUpdate?video_appid=3000010&vversion_platform=2&vversion_name=8.2.95` | `{"msgs":[{"scene":0,"cid":"...","vid":"...","view_date":1798449921,"video_time":1,"play_from":2}]}` | `{"ret":15006,"msg":"unknow error."}` |

> 只说明“路由存在、匿名被拒”，不能当作登录态下的实际响应。登录态实测见 [§9](#9-登录态实测记录2026-12-28)。

---

## 7. 未解决 / 缺口

1. **`bullet.video.qq.com/fcgi-bin/comment/cli_post` 的请求字段没有找到**（只有 URL 来自客户端 DLL 字符串表）。要确认必须在已登录的网页/客户端里抓一次“发弹幕”请求；目前只有“先注册拿 targetid / danmukey”的步骤是确定的。
2. 评论接口的 `vsecret` / `vappid` 是网页前端公开常量（在 bundle 里明文），本仓库不抄录其值；需自己去 v.qq.com 的 JS 里找。
3. `PublishService` 的 `PublishBaseInfo` 还有 `doki_extinfo`、`star_info` 等可选字段（proto 有，用法未看）。
4. 除 [§9](#9-登录态实测记录2026-12-28) 的 `AddOrUpdate`、`Del` 外，其余写接口未在登录态验证；`ret` 枚举只见过 15006/35014。
5. 喜欢/关注等其它写操作（`FusionFollowWriteClient/Follow` 等）只有路径，无字段。

---

## 9. 登录态实测记录（2026-12-28）

用当前浏览器登录 Cookie（`/api/me` → `loggedIn:true`）直接打的两次可逆测试。

### 9.1 观看进度上报 AddOrUpdate：✅ 成功

基线 `GetList`：`ret=0`、`data_version=1798449977132137000`、`msgs` 20 条（原记录不变）。

请求（`POST .../InterfaceService/AddOrUpdate?video_appid=3000010&vversion_platform=2&vversion_name=8.2.95`，头同 §1.1）：

```json
{
  "data_version": "1798449977132137000",
  "operation_scene": 1,
  "msgs": [
    { "scene": 0, "cid": "mzc003vderbsirf", "vid": "k31984rg590", "view_date": 1798459777, "video_time": 123, "play_from": 2 }
  ]
}
```

响应 HTTP 200：

- `ret: 0`
- `data.data_version: "1798459784056458000"`；`data.write_frequency: 60`；`data.storage_limit_by_scene: {"0":1000,"1":50}`
- `data.results[0]`: `err_code:0`、`err_msg:"success"`、`record_id:"cid_mzc003vderbsirf"`
- `results[0].msg`: `appid:"web_attent"`, `cid:"mzc003vderbsirf"`, `vid:"k31984rg590"`, `video_time:123`, `view_date:"1798459777"`, `view_date_ms:"1798459777000"`, `play_from:2`, `scene:0`, `sub_records:[{vid:"k31984rg590",video_time:123,view_date:"1798459777",view_date_ms:"1798459777000"}]`

随后 `GetList`（`data_version:0`）：`data_version` 变为 `1798459784056458000`，**`msgs[0]` 就是刚写入的记录**（`cid_mzc003vderbsirf | k31984rg590 | video_time 123 | view_date 1798459777 | play_from 2 | appid web_attent`）→ 写入生效。

### 9.2 清理：Del 成功（注意 `video_appid=1200022`）

- ❌ 先试 `.../Del?video_appid=3000010` + `{"data_version":"1798459784056458000","record_ids":["cid_mzc003vderbsirf"]}` → `{"ret":10401}`。
- ✅ 抄网页端「观看历史」页（`data/history/web`）的代码：它用 **`video_appid=1200022`**，`data_version` 从 `GetDataVersionV2?video_appid=3000010` 取（`{"data":{"data_version":"1798459784056458000"},"ret":0}`）。
  `POST .../Del?video_appid=1200022`（同一 `Trpc-Trans-Info` 头） body `{"record_ids":["cid_mzc003vderbsirf"],"data_version":"1798459784056458000"}`
  → HTTP 200：`ret:0`，`data.data_version:"1798459809120215000"`，`results[0].err_code:0`，`record_id:"cid_mzc003vderbsirf"`。
- 之后 `GetList`：该 vid 命中 0，回到原始 20 条（top3 恢复为原来的 仙逆 等记录）→ 账号观看历史恢复原状。
- 附带发现：网页端历史页的 `GetList` 也用 `video_appid=1200022` + `scene:2` + `union_req:[…table_id…]`；`GetDataVersionV2` 返回值在 `data.data_version`（不是顶层）。

### 9.3 追剧 Attent：❌ 返回 35014，未验证成功

- 候选 cid 的 `GetAttentStatus`（`attent_key="attent_type=2&rid=<cid>"`）→ `status_map` 值 `2`（`NO_ATTENT`，未关注）。
- 依次试 `POST .../Attent?video_appid={3000005|3000010}&vversion_platform={16|2}`，body `{"attent_key":["attent_type=2&rid=<cid>"]}` → 4 种组合全部 `{"ret":35014,"msg":"unknow error."}`；`GetAttentStatus` 仍为 2（没写进）。
- 再试 `DisAttent?video_appid=3000005&vversion_platform=16` → `{"ret":0,"data":{"err_code":0,"err_msg":""}}`；状态仍为 2（原本就未关注，无可观察变化）。
- 结论：**追剧写接口未验证成功**；`35014` 疑似“对象/参数不符”或接口受限（原因待确认）。账号关注状态未被改动。
- 未测：`updateAlbum`、发弹幕、评论、点赞。

---

## 10. 参考

- [本地接口文档](README.md) · [上游接口资料](upstream-endpoints.md) · [错误码速查](ERRORCODES.md)
- 数据来源：`v.qq.com` 网页端 `startup_snapshot.bin`（`PbHistoryRequestApi` 等）；`vnapp/video-evaluation`、`vnapp/tv-series-list`、`vnapp/tj-search`、`vnapp/danmuku` 页面 bundle；`UNDataModel.dll` 内嵌 proto 文本；`LiveLog.dll` / `NotificationAPI.dll` 字符串表；`vm.gtimg.cn/tencentvideo/script/txbarrage/js/vodbarrage.js`。
