# 返回码与枚举速查

本文档汇总 `txv-api` 本地服务的 HTTP 状态码，以及上游接口中出现过的 `ret` / 错误码与各类枚举。上游未公开完整错误码表，这里只列**实测遇到或从客户端/网页端代码中确认**的取值；未列出的值请以 `error` 文本与上游原始 `raw` 为准。

---

## 1. 本地 HTTP 状态码与错误信息

统一失败结构：`{"ok": false, "error": "..."}`。

| HTTP | 触发场景 | `error` 示例 / 说明 |
|---|---|---|
| `200` | 业务成功 | `{"ok":true,"data":...}`；注意二维码 exchange 的业务失败也是 200，需看 `data.success` |
| `204` | `OPTIONS` 预检 | 空响应体 |
| `400` | 缺少必填参数 | `/api/video/detail`、`/api/video/episodes`、`/api/play`、`/api/definition/auth`、`/api/danmaku` 缺 `vid` → `vid required`；`/api/login/qrcode/status` 缺 `qr_code_id` → `qr_code_id required`；`POST /api/login/qrcode/exchange` 缺 `qr_code_id` → `qr_code_id required`；`/api/attent/status` 无 `keys` → `keys required (e.g. cid_...)` |
| `400` | JSON 参数无法解析 | `page_context must be JSON`、`page_params must be JSON`（`/api/channels`、`/api/history`、`/api/following`） |
| `400` | Cookie 请求体缺失或格式无效 | `body JSON {"cookie":"..."} required`；`cookie 格式无效：应是在 v.qq.com 页面执行 copy(document.cookie) 得到的 name=value 字符串（当前内容看起来像命令文本 / 剪贴板不是 Cookie）` |
| `401` | `/api/history` 本地未登录 | `未登录：本地没有 v_vusession（请先 POST /api/cookie 导入登录后的 document.cookie）` |
| `401` | `/api/history` 上游 `ret=15006` | `GetList ret=15006 unknow error.（需要有效的 v.qq.com 登录 Cookie；若已设置请检查是否过期 / 是否包含 v_vusession、v_vuserid、video_guid）` |
| `401` | `/api/following` 上游 `ret=15006` | `GetAttentList ret=15006 unknow error.（…同上提示…）` |
| `404` | 未知路径 | `not found`；`web/index.html` 缺失时 `web/index.html not found` |
| `405` | 方法不允许 | 对非 GET 路径使用了非 POST 方法等 → `method not allowed` |
| `502` | 上游返回非 0 `ret` / 网络失败 / 解析失败 / 未捕获异常 | 如 `getPage ret=10401 unknow error.`、`MbSearch ret=35013 unknow error.`、`keyword required`、`xs not found in https://v.qq.com/...`、`vinfo_proxy ret=... msg=...`、`vinfo_proxy errCode=...` |

> `/api/search` 的空关键词虽然在库函数里做了检查，但它是抛出异常后由顶层捕获，所以返回的是 **502**（`error: "keyword required"`）而非 400；其余显式校验的接口返回 400。调用方最好同时判断 `ok` 与 `error` 文本。

### 1.1 常见问题排查

| 现象 | 可能原因 | 处理 |
|---|---|---|
| `/api/me` 的 `loggedIn:false` | Cookie 未包含 `v_vusession` / `vqq_vusession`；或误把命令文本/空内容当 Cookie 保存 | 重新按 README 的「登录 Cookie」步骤导入；检查 `/api/me` 的 `cookieLength` 与 `vuid` |
| `/api/cookie` 返回 400 `cookie 格式无效` | 剪贴板不是 Cookie（例如误在 PowerShell 里输入了 `copy(...)`、或剪贴板被覆盖） | 在已登录的 v.qq.com 标签页 Console 执行 `copy(document.cookie)`，再整行执行导入命令 |
| `/api/history` 返回 401 且 `error` 含 `未登录：本地没有 v_vusession` | 本地没有会话 Cookie | 导入登录 Cookie |
| `/api/history` 返回 502 / 401（已登录） | 启动时未设置 `TXV_HISTORY_APPKEY`，或 Cookie 已过期 | 设置正确的 `TXV_HISTORY_APPKEY` 后重启服务；重新导入 Cookie |
| `/api/following` 返回 401 `ret=15006` | Cookie 过期 / 登录态无效 / 账号不支持该接口 | 用浏览器重新确认登录态并导入；换网络重试 |
| `/api/play?defn=fhd` 只返回 `shd` | 匿名请求，或登录账号无对应清晰度权益，或 Cookie 过期 | 查看 `/api/definition/auth?defn=fhd` 的 `pay_info_status`；确认 `/api/me` 与账号权益 |
| `/api/play` 返回 `xs not found` | 详情页结构变化 / 视频不存在 / 地区限制 | 用浏览器打开对应 v.qq.com 页面确认；检查 `vid` 是否正确 |
| `/api/play` 返回 `vinfo_proxy ret=...` 或解密失败 | 上游调整了 `vinfoProxyDomain`、请求字段或加密方式 | 重新抓包核对；见 [upstream-endpoints.md](upstream-endpoints.md#vinfo_proxy-播放信息解析) |
| `/api/login/qrcode` 返回 `data:null` 且带 `note` | 页面上下文 Cookie 不足（缺 `video_guid` / qimei 等） | 先导入浏览器访问过 v.qq.com 的 Cookie，或在浏览器页面上下文调用 |
| `test/account.mjs` / `test/vip.mjs` 失败 | 未登录或 Cookie 过期 | 导入有效 Cookie 后重跑 |
| 端口被占用 | 已有进程监听 8792 | `PORT=8793 node server.mjs` |

---

## 2. 上游 `ret` / 错误码（实测或代码确认）

| 码 / 位置 | 含义 | 出现场景 |
|---|---|---|
| `ret = 0` | 成功 | 所有 tRPC JSON 响应 |
| `ret = 15006` | 未登录 / 会话无效 / 缺少有效登录态 | 观看历史 `InterfaceService/GetList`、`GetDataVersionV2`；关注列表 `AttentService/GetAttentList` 匿名或过期 Cookie 时返回 `{"ret":15006,"msg":"unknow error."}` |
| `ret = 10401` | 请求上下文 / 参数不符合接口要求（笼统错误） | `AttentService/GetAttentList` 使用 `video_appid=3000010&vversion_platform=16` 时；观看历史 `GetSimpleList` 空 body；`getPage` 参数不正确时也会出现 |
| `ret = 35013` | 搜索请求缺少来源上下文 | `MbSearch` 未带 `Referer: https://v.qq.com/`（或 Origin）时 |
| `ret = 35014` | 接口参数/权限不符（实测于未使用的 `GetAllBlacks {}`） | 仅探测时出现，未在本地接口中使用 |
| `proxyhttp.errCode != 0` | `vinfo_proxy` 播放信息获取失败 | 本地转成 `error: "vinfo_proxy errCode=..."`（随后返回 502） |
| 旧 `vd.l.qq.com/proxyhttp`：`vinfo.type=-12, code=85.-12` | 旧 PC TVKPlayer 路线未携带有效 `cKey` | 未采用该路；`vinfo_proxy` 不需要 cKey |
| `pay_info_status` | 清晰度权限状态，见下 | `getVideoDefinitionAuthInfo` |
| 登录风控错误 `-1005` / `-1006` / `-1035`（未实测） | 手机号发码缺少防水墙 `Uk`/`Uniqueid`/`Lk` 或验证码/上下文无效时可能的返回 | 手机号登录未封装，仅记录 |

> 上游 `msg` 常为笼统的 `"unknow error."`（原文拼写如此），定位问题主要依赖返回码与请求上下文。

---

## 3. 枚举速查

### 3.1 清晰度 `defn` / `qualities[].name`

| 值 | 典型 `cname` | 实测分辨率（某样片） | 权限 |
|---|---|---|---|
| `sd` | 标清（SD） | 请求 `sd` 时上游选中 `hd`，以实际返回为准 | 匿名 |
| `hd` | `标清;(480P)` | 864×486 | 匿名 |
| `shd` | `准高清;(720P)` | 1280×720 | 匿名最高档 |
| `fhd` | `高清SDR;(1080P)` | 1920×1080 | 需登录 + 账号权益 |
| 4K / HDR / 杜比等 | — | 未验证 | 未验证 |

- `qualities[].selected` 为 `true` 的项与 `selectedQuality` 对应。
- `qualities[].drm` 实测为 `0`；播放结果顶层 `drm` 实测正片为 `1`、预告为 `0`，但 m3u8 仍为明文、无 `#EXT-X-KEY`。
- `enc` 实测 `"0"`；`loginFlag` 实测登录态为 `6`，其完整取值含义未逆向。
- `pay_info_status`（`getVideoDefinitionAuthInfo`）：

| 值 | 本地 `canPlay` | 含义 |
|---|---|---|
| `1` | `true` | 当前账号在当前 Cookie 下可播放该清晰度 |
| `2` | `false` | 不可播放（匿名或无权益/未登录） |
| 其他 | `false` | 未遇到；`canPlay` 只认 `1` |

### 3.2 二维码登录状态（`QRCode/QRCodeStatus` → `data.status`）

| 值 | 枚举名 | 含义 |
|---|---|---|
| `0` | WAITING | 等待 |
| `1` | PENDING | 等待扫码（实测新码为 1） |
| `2` | SCANNED | 已扫码，等待确认 |
| `3` | CONFIRMED | 已确认，可调用 exchange |
| `4` | CANCELED | 已取消 |
| `5` | USED | 已使用 |
| `6` | EXPIRED | 已过期 |

### 3.3 登录协议枚举（`WebAccount/Login` / `WebLoginTrpc/NewLogin`）

| 字段 | 取值 |
|---|---|
| `login_request.login_type` | `THIRD=1`、`PHONE=2`、`FVIP=3`、`APP_QRCODE=4` |
| `phone_login_request.phone_login_type` | `ONE_CLICK=1`、`CODE=2` |
| `third_info.third_type` | `QQ=1`、`WX=2`（本地实现：`=== 2` 判为 `wx`，否则 `qq`） |
| `device_info.platform` | web `2` / Windows `16` / Mac `18` |
| `video_appid` | web `3000010` / Windows `3000005` / Mac `3000003` |
| `sign_info` 字段 | `sign`、`original_data`、`h38`、`qimei36`（来自页面 `getSignInfo()` / qimei SDK） |

### 3.4 关注状态（`AttentService/GetAttentStatus` → `data.status[key].value`）

| 值 | 标签 | 含义 |
|---|---|---|
| `0` | `HOLDER` | 持有相应关系（上游枚举名） |
| `1` | `ATTENTED` | 已关注 |
| `2` | `NO_ATTENT` | 未关注 |

> 匿名实测每个 key 都有返回（一般全为 2）；登录态实测未命中的 key 不出现在 `status` 中（可能为 `{}`）。

### 3.5 观看历史相关枚举（`trpc.video_history.interface_server.InterfaceService`）

| 枚举 | 取值 |
|---|---|
| `ReadScene`（读取场景） | `LONG=0`、`SHORT=1`、`ALL=2` |
| `WriteScene`（写入场景） | `LONG=0`、`SHORT=1` |
| `OperateScene`（上报操作） | `UNKNOWN=0`、`SEEK=1`、`PAUSE=2`、`END=3`、`EXIT_PAGE=4`、`TIMER_UPDATE=11`、`APP_LAUNCH=14` |
| 请求头 `appid`（`history_head`） | `web_attent`（网页端观看历史固定使用） |
| 单条记录 `record_type` | 实测 `0`；其他值未确认 |
| 单条记录 `play_from` | 实测 `4`（客户端来源）；其他值未确认 |
| 单条记录 `scene` / `video_category` / `ihd` | 实测 `0`；其他值未确认 |
| `msgs[].msg.appid` | 记录来源端标识，实测如 `ios` |

- `InterfaceService` 还有 `GetUI`、`GetBatch`、`GetList`、`GetDataVersionV2`、`GetSimpleList` 等入口（来自网页播放器内置代码）；本地只封装了 `GetList`。
- `GetList` 实测返回 `msgs` 20 条、`has_next:true`、`total:0`、`data_version:"1798449977132137000"`（19 位字符串，超过 JS 安全整数范围）。

### 3.6 观看历史 `data_version` 精度提示

- `data_version` 是 19 位十进制字符串（如 `1798449977132137000`），而 JS `Number.MAX_SAFE_INTEGER = 9007199254740991`（16 位）。
- 上游网页端 `PbHistoryRequestApi.getList` 初始也传 `data_version: 0`；本地实现 `Number(dataVersion) || 0` 可能在传回非零版本时丢失末位精度。
- 若翻页出现重复或异常：优先仅透传 `page_context`；或等待后续版本改为字符串透传（上游 protobuf JSON 通常接受 int64 字符串，但未实测）。

### 3.7 弹幕分段字段

| 字段 | 说明 |
|---|---|
| `segment_span` | 每段毫秒数，实测 `30000` |
| `segment_index[*].segment_start` | 段起始毫秒，升序排序依据 |
| `segment_index[*].segment_name` | 段名，如 `t/v1/0/30000` |
| `barrage_list[].content` | 弹幕文本 |
| `barrage_list[].time_offset` | 相对偏移（上游字符串） |
| `barrage_list[].nick` | 发送者昵称 |
| `barrage_list[].up_count` | 点赞数 |

---

## 4. 上游 `vinfo_proxy` 相关字段

| 字段 | 观测值 / 说明 |
|---|---|
| 顶层 `ret` | `0` 成功 |
| `data.proxyhttp.errCode` | `0` 成功；非 0 本地抛错 |
| `data.proxyhttp.enc` | `1` 表示 `vinfo` 为自定义算法密文（`lib/vinfo.mjs` 解密）；其他值本地报 `unsupported vinfo enc` |
| `data.flowid` | 参与解密 key 派生：`(vuid \|\| 'guest') + guid + cid + vid + flowid` |
| 解密后 `login` | 实测登录态为 `6`，透传为 `loginFlag` |
| 解密后 `vl.vi[0].drm` | 正片实测 `1`，预告实测 `0` |
| 解密后 `vl.vi[0].enc` | 实测 `"0"` |
| 解密后 `vl.vi[0].ul.m3u8` | 可选；存在时作为 `m3u8Inline` 返回 |
| `#EXT-X-KEY` / `#EXT-X-MAP` | 实测 1080P 与匿名样片的 m3u8 均**不存在** |
| TS 首字节 | `0x47`（MPEG-TS 同步字节），Content-Type `video/MP2T` |

---

## 5. 参考

- [本地接口文档](README.md)
- [上游接口资料](upstream-endpoints.md)
- [项目 README](../README.md)

> 说明：上游错误码与枚举可能随版本变化；欢迎在 issue 中补充新的实测取值。
