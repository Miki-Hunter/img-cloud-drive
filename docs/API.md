# HTTP API

同域前缀为 `/api`。普通请求与响应使用 JSON。上传使用 `multipart/form-data`，文件读取返回二进制流。管理接口需要 `Authorization: Bearer <token>`。令牌有效期七天。修改密码会使旧令牌失效，账号被禁用后也无法再访问。

## 从登录到上传

```sh
curl -X POST http://127.0.0.1:3000/api/auth/admin/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"替换为你的密码"}'

# 把登录响应的 token 存入当前终端的 TOKEN 变量
curl http://127.0.0.1:3000/api/files/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F 'files=@./example.png' -F 'is_private=0'

curl 'http://127.0.0.1:3000/api/files?type=image&sort=created_at&order=desc&page=1&page_size=24'
```

上传表单可传 `folder_id`，留空写入根目录。单请求最多 20 个文件，推荐每次上传一个。前端最多并行 3 个请求。匿名上传默认关闭，启用后按来源 IP 检查近一小时上传计数，上限 50 个。匿名用户不能向隐藏目录上传。

上传成功返回 `files` 数组、`count` 和 `sync_failed`。文件含 `id`、`original_name`、`size`、`mime_type`、`is_private`、`raw_url`、`url`、`thumbnail_url`、`markdown`、`html`、`bbcode` 等。`url` 是下载地址。私密文件的 URL 需要携带管理员授权，不能直接作为公开图床地址。

## 路由

| 方法与路径 | 权限与参数 |
| --- | --- |
| `GET /health`、`GET /settings` | 公开。健康检查会查询数据库，设置只返回公开字段 |
| `POST /auth/admin/login`、`GET /auth/me` | 账号密码登录，后者返回当前管理员信息 |
| `POST /auth/register` | 仅在允许注册时可用。保留旧版普通用户注册接口，普通用户没有后台登录权限 |
| `GET /files`、`GET /files/search` | 文件列表和搜索。筛选参数见下文，搜索接口要求 `q` |
| `POST /files/upload` | 管理员或已开放匿名上传的访客 |
| `GET /files/:id` | 文件元数据和分享链接 |
| `GET /files/:id/raw`、`/thumbnail`、`/download` | 预览、缩略图、附件。文件和祖先目录都经过权限检查 |
| `GET /folders`、`GET /folders/tree`、`GET /all-folders` | 指定 `parent_id` 的直接子目录、完整树、扁平列表 |
| `GET /folders/:id`、`GET /folders/:id/breadcrumb` | 目录详情、面包屑路径 |
| `POST /folders` | 管理员。`name` 必填，`parent_id`、`is_private`、`description` 可选 |
| `PUT /admin/folders/:id/rename`、`/private` | 分别提交 `name` 或布尔值 `is_private` |
| `DELETE /admin/folders/:id` | 仅允许删除空目录 |
| `GET /admin/dashboard` | 当前文件和容量、用户和文件夹数量、近七天上传、类型分布 |
| `GET /admin/files` | 管理员文件列表，含有效可见性和上传者 |
| `PUT /admin/files/:id/rename` | 提交 `name` 修改展示名称，原链接不变 |
| `POST /admin/files/batch-update` | 提交 `ids` 和 `folder_id` 或 `is_private`，示例见下文 |
| `DELETE /admin/files/:id`、`POST /admin/files/batch-delete` | 单个删除或提交 `ids` 批量删除 |
| `GET /admin/logs` | 按 `ip`、`username` 组合筛选 |
| `GET /admin/users` | 按 `keyword` 搜索账号和昵称 |
| `POST /admin/users` | 超级管理员创建账号，提交 `username`、`password` 和可选 `nickname`。默认角色为管理员 |
| `PUT /admin/users/:id/status`、`DELETE /admin/users/:id` | 超级管理员启用、禁用或删除非超级管理员账号。`status` 使用布尔值 |
| `PUT /admin/users/:id/password` | 提交 `password`。超级管理员可修改他人，管理员只能修改自己 |
| `GET /admin/settings`、`PUT /admin/settings` | 超级管理员读取或批量保存设置。开关值为字符串 `"1"` 或 `"0"` |
| `POST /admin/test-telegram` | 超级管理员测试 `tg_bot_token` 和 `tg_chat_id`，不持久化输入 |

### 清理 Telegram 副本

默认删除只移除网盘记录与本地文件。云端超级管理员可以显式调用 `DELETE /api/admin/files/:id?telegram=1`，先删除上传时对应的 Telegram 消息，再移除网盘记录。成功返回 `telegram_deleted: true`。此操作不可撤销，仅支持升级后保存了消息定位信息的单个云端文件，不能指定任意频道或消息。上传日志保留。

旧文件缺少定位信息时返回 409。若机器人没有权限、消息超过 [Telegram 删除时限](https://core.telegram.org/bots/api#deletemessage) 或 Telegram 未确认成功，网盘记录保留。Telegram 与 D1 无法跨服务原子提交，网络超时后应先核对两侧状态。

## 分页、筛选与批量变更

列表支持 `page` 和 `page_size`，默认 1 和 24，每页最多 80 项。返回的 `pagination` 包含 `page`、`page_size`、`total` 和 `total_pages`。文件排序以 `id` 作为次级排序条件。

- `q` 或 `keyword` 按名称子串搜索。`folder_id=root` 只选未分类文件，省略则跨目录查询。
- `type` 支持 `image`、`video`、`audio` 和 `other`。管理员可用 `visibility=public` 或 `private`。旧版 `admin=1` 查询参数不赋予权限。
- `sort` 支持 `created_at`、`name`、`size`。`order` 支持 `asc` 和 `desc`。
- 批量请求每次最多 80 个 ID，重复 ID 自动合并。返回 `count` 为实际匹配数量。删除返回的 `cleanup` 表示磁盘清理失败数。

```json
{ "ids": [3, 7], "folder_id": null }
```

这个请求会把文件移回根目录。移出隐藏目录时仍保留私密状态。下面的请求将指定文件标记为公开，但不会解除上级目录的隐藏状态。

```json
{ "ids": [3, 7], "is_private": 0 }
```

## 错误处理

错误响应形如 `{"error":"文件不存在"}`。400 表示参数错误，401 表示需要重新登录，403 表示权限不足，404 也用于对访客隐藏私密文件，409 表示命名冲突，413 和 415 分别是大小和类型限制，429 表示频率过高，502 和 503 需要检查存储配置和服务状态。上传没有幂等键，超时后请先核对文件列表。

![文件管理](images/files.png)
