# 部署、迁移和维护

[项目首页](../README.md) · [API 约定](API.md)

## 从旧版升级

1. 暂停上传和管理写入，记下当前提交、部署 ID、数据路径和环境变量的保存位置。不要把密码或 Bot Token 写进 Git。
2. 本地版先正常停止进程，再把 SQLite 数据库所在目录和上传目录一起复制到网盘目录以外。包含可能存在的 `-wal` 和 `-shm` 文件。若使用 D1，先确认绑定的数据库名称和账户，再按下文导出。D1 只包含元数据，不能恢复已从 Telegram 删除的文件。
3. 确认旧数据位置。部分旧版 Windows 启动脚本以仓库根目录为工作目录，实际数据可能是 `database/cloud-drive.db` 和 `uploads/`。旧版手动启动则可能在 `backend/` 下。如果有两套数据，先比较文件时间和记录数，明确选择同一套数据库和上传目录。用 `DB_PATH` 和 `UPLOAD_DIR` 的绝对路径指向它们。
4. 安装 Node.js 24，重新安装依赖并构建前端。本地启动时会补建缺少的表和索引。D1 原有五张表的结构不变，已有站点可以直接运行。新索引可在确认备份后用 `schema.sql` 补齐。脚本使用 `IF NOT EXISTS` 和 `INSERT OR IGNORE`，没有删除表的操作。
5. 使用原管理员密码重新登录。旧令牌不再有效，Cloudflare 旧版密码记录会在成功登录后升级。已有用户的密码以数据库为准，修改 `ADMIN_PASSWORD` 不会覆盖密码。升级后请检查旧版本遗留的弱密码，并在「用户管理」中修改。
6. 检查 `/api/health`、公开图库、私密目录和直链。用小文件测试上传、预览、下载，再确认日志和统计。若旧客户端曾缓存过公开原图，后续设为私密不能收回已下载或长期缓存的副本。

**回滚**：先停止写入并单独保留升级后数据。将应用切回上一部署或上一提交。若已经有账号升级密码格式，旧版可能无法验证这些密码，需在隔离环境验证升级前的备份。D1 建议先导入新数据库并切换绑定。还原旧快照将遗漏升级后的写入，核对差异后再恢复服务。旧版缺少部分私密访问检查，回滚期间应限制公网访问。

## 本地服务

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
npm start --prefix backend
```

`start.bat` 与 `start.sh` 每次都会按锁文件安装依赖并重建前端。日常重启可直接执行最后一条命令。若端口被占用，请修改 `PORT`，脚本不会结束其他程序。

| 环境变量 | 默认值 / 适用范围 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | 本地开发 | 本地生产设置为 `production` |
| `HOST`、`PORT` | `127.0.0.1`、`3000` | 仅本地服务。局域网访问需主动修改绑定地址并配置防火墙 |
| `PUBLIC_ORIGIN` | 由当前请求推断 | 本地反代时设为外部站点地址，如 `https://drive.example.com`，不要加末尾斜杠 |
| `JWT_SECRET` | 本地开发每次启动随机生成 | 生产和 Cloudflare 必须使用固定随机密钥。轮换后所有人重新登录 |
| `ADMIN_USERNAME` | `admin` | 初始化超级管理员的用户名 |
| `ADMIN_PASSWORD` | 本地开发首次随机生成 | 本地生产启动必须提供。Cloudflare 首次登录用于初始化。至少 8 个字符，最多 72 个 UTF-8 字节 |
| `DB_PATH` | `backend/database/cloud-drive.db` | 本地 SQLite 数据库，配置相对路径时以 `backend/` 为基准 |
| `UPLOAD_DIR` | `backend/uploads/` | 本地文件及缓存，相对路径也以 `backend/` 为基准。请勿映射为公开静态目录 |
| `TG_BOT_TOKEN`、`TG_CHAT_ID` | 可选 | 各字段优先采用环境变量，仍需在后台开启 Telegram 存储 |
| `HTTPS`、`HTTPS_PORT` | `false`、`3001` | 本地设为 `true` 时额外启动 HTTPS，证书为 `backend/config/cert.pem` 与 `key.pem`，HTTP 仍开启 |

用进程管理器或部署平台注入环境变量。程序不会自动读取 `.env`。如需使用本地环境文件，可运行 `node --env-file=backend/.env backend/src/index.js`。用下面的命令生成随机密钥，生成结果不要提交。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

公网部署建议用 HTTPS 反向代理，并保证同域 `/api/*` 被转发到后端。代理的请求体上限应略高于单文件上限。Express 默认按直连地址限速，位于代理后时多个访客可能共用额度，应在可信入口另设登录和上传限速。本地默认单实例运行，不要在网络共享盘上运行 SQLite WAL。

## Cloudflare Pages 和 D1

采用 [Pages Functions 根目录约定](https://developers.cloudflare.com/pages/functions/get-started/)。仓库中的 `functions/api/[[path]].js` 引用 `cf-worker/src`，两个目录都要保留。使用 Pages 时不必再部署独立 Worker。

1. 在 Cloudflare 创建 D1 数据库。以下示例使用 `cloud-drive-db`。已有数据库跳过创建。命令在仓库根目录运行，先检查 Wrangler 当前账户。

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create cloud-drive-db
npx wrangler d1 execute cloud-drive-db --remote --file=cf-worker/schema.sql
```

2. 新建或连接 Pages 项目。根目录留空，构建命令为 `npm ci --prefix frontend && npm run build --prefix frontend`，输出目录为 `frontend/dist`。推荐 Node.js 24，仓库提供 `.node-version`。生产分支为 `master`。
3. 在生产环境为 D1 创建名为 `DB` 的绑定，添加加密变量 `JWT_SECRET` 和 `ADMIN_PASSWORD`。预览环境应绑定独立的测试库和测试凭据，避免预览修改生产数据。
4. 保存设置并重新部署。访问 `/api/health`、`/api/settings`，确认返回 JSON。首次用配置的管理员账号和密码登录，完成 Telegram 设置。
5. 如果没有 Git 自动构建，也可在仓库根目录完成前端构建后执行 `npx wrangler pages deploy frontend/dist --project-name <你的项目名>`。只上传静态资源会缺少 API。保留独立 Worker 模式时，需要在 `cf-worker/wrangler.toml` 填写自己的数据库 ID 并单独配置密钥。

**D1 备份**：在仓库外的私有目录执行 `npx wrangler d1 export cloud-drive-db --remote --output=cloud-drive-backup.sql`。备份可能包含密码记录、IP 和 Telegram 凭据。限制文件权限，避免随发布包分发。更多操作见 [D1 导出与导入](https://developers.cloudflare.com/d1/best-practices/import-export-data/)。

## Telegram 配置

1. 通过 [BotFather](https://t.me/BotFather) 创建机器人，在目标私有频道或群组中授予必要的发送权限，记录 Token 和 Chat ID。
2. 将两项配置放进环境变量或由超级管理员在「系统设置」中填写。点击「测试连接」会查询机器人和频道信息，不能证明机器人有发送权限。启用存储并保存，再实际上传一张小图验证。
3. 设置页不会返回已有 Token 的明文。留空表示保留。换用另一个机器人前先确认历史文件仍可访问。对外部访问者分享网盘直链，不要分享 Telegram 文件 API 的 URL。
4. 本地服务始终保留原文件，Telegram 同步失败时上传结果会标记失败。Pages 只有 Telegram 存储可用，未配置时返回 503，上传失败时返回 502。Telegram 已接收文件但数据库写入失败时，频道可能有孤立消息。默认删除网盘记录不会清理这些消息。对于新版上传的云端文件，超级管理员可以[显式清理对应消息](API.md#清理-telegram-副本)。

[Telegram Bot API 的 getFile](https://core.telegram.org/bots/api#getfile) 限制下载大小为 20 MB，因此云端有效上限会被收紧至 20 MB。此限制不会自动压缩或迁移旧文件。本地上限为 50 MB。当前上传类型按请求声明的 MIME 判断，不包含病毒扫描。公开匿名上传时需配合流量限制和内容管理。

## 排障速查

| 现象 | 首先检查 |
| --- | --- |
| 网页可开，但 API 返回 HTML | Pages 构建是否从仓库根目录运行，Functions 是否一起发布 |
| 登录后又跳回登录页 | 是否仍在使用旧令牌，账号是否已被禁用，固定密钥是否变化 |
| 访客看到 404，管理员能打开 | 单个文件或任意上层目录是否私密 |
| 上传返回 413 或 415 | 检查系统设置、代理大小限制、文件是否为空及 MIME 类型 |
| 云端已有记录却无法打开 | 旧记录是否缺少 Telegram 文件 ID，Bot 是否更换，文件是否超过下载上限 |
| 统计与文件数不同 | 今日和七日按上传日志计数，以 UTC+8 分日。当前容量只统计仍存在的文件，删除不会抹去历史上传记录 |
| 本地旧日志时间偏移 | 旧版可能以本地时区写入无时区时间戳。新版按 UTC 读写并以 UTC+8 展示，未批量改写历史记录 |
| 删除后本地磁盘没有释放空间 | 检查服务日志、目录权限、占用文件的进程及独立备份 |

![上传队列](images/upload.png)
