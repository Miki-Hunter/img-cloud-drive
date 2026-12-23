# Cloud Drive · 图片网盘

[English](docs/English.md) · [部署与升级](docs/Operations.md) · [接口文档](docs/API.md) · [版本记录](CHANGELOG.md) · [下载发行包](https://github.com/Miki-Hunter/img-cloud-drive/releases/latest)

Cloud Drive 是一个自托管图库。你可以在本机保存图片、视频和文档，也可以使用 Cloudflare Pages、D1 和 Telegram 部署到公网。两种部署共用 Vue 界面和同一套权限规则。

![图库桌面截图，含目录、筛选和文件卡片](docs/images/gallery.png)

> 从旧版升级前，请先看[备份与回滚](docs/Operations.md#从旧版升级)。2.0 会让已有登录会话失效。旧的公开文件地址保留，私密文件需要管理员登录。

## 三分钟运行

安装 Node.js 24 和 npm。在仓库根目录运行以下命令。Windows 也可以双击 `start.bat`，Linux 和 macOS 可以执行 `sh start.sh`。

```sh
git clone https://github.com/Miki-Hunter/img-cloud-drive.git
cd img-cloud-drive
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
npm start --prefix backend
```

打开 [本机图库](http://127.0.0.1:3000/) 或 [管理员登录](http://127.0.0.1:3000/#/login)。默认账号是 `admin`。首次新建本地账号时，如果未设置 `ADMIN_PASSWORD`，终端会显示一次随机密码。请保存密码并在「用户管理」里修改。未设置固定 `JWT_SECRET` 时，重启后需要重新登录。

使用 Release 中的 `cloud-drive-v2.0.1.zip` 时，解压后已有编译好的前端。只需运行 `npm ci --prefix backend --omit=dev` 和 `npm start --prefix backend`。GitHub 自动生成的 Source code 压缩包需要自行构建前端。

## 从上传到分享

1. 登录后点击「上传文件」。在任意页面拖入文件或粘贴截图，也会进入上传队列。支持整批选择，最多同时上传 3 个文件。
2. 选择目标目录或新建子目录，按需勾选私密，然后开始上传。失败的条目可以单独重试。取消会停止浏览器请求，如果服务器已经接收完毕，可先在图库检查是否已有该文件。
3. 在图库按类型浏览或按文件名检索。`Ctrl / ⌘ + K` 聚焦搜索框。切换网格或列表，按时间、名称或大小排序。
4. 点击图片进入预览。用方向键或左右滑动切换，用 `Esc` 关闭。右上角的信息按钮可展开直链、下载地址、Markdown、HTML 和 BBCode。
5. 勾选多项可批量复制公开直链或下载。浏览器可能要求允许多文件下载。复制功能需要 HTTPS 或本机可信地址。

<table>
<tr><td width="70%"><img alt="图片预览与分享格式" src="docs/images/preview.png"></td><td width="30%"><img alt="手机图库" src="docs/images/mobile.png"></td></tr>
</table>

## 管理后台

![后台仪表盘](docs/images/dashboard.png)

| 页面 | 可以完成的操作 |
| --- | --- |
| 仪表盘 | 查看当前文件数和容量、今日新增、近七天上传量、类型分布和 Telegram 同步记录数 |
| 文件管理 | 组合搜索词、目录、类型和可见性筛选，批量移动、公开、设私密、删除，或单独重命名 |
| 文件夹管理 | 创建多级目录、改名、切换私密、删除空文件夹 |
| 用户管理 | 超级管理员创建管理员、禁用账号、重置密码。普通管理员可修改自己的密码 |
| 上传日志 | 通过用户名或 IP 过滤上传记录，查看文件大小和时间 |
| 系统设置 | 超级管理员修改站点信息、上传限制和 Telegram 配置，测试连接不会向频道发消息 |

**隐私规则**：访客只能看到公开文件。任何上级目录设为私密后，整棵子树对访客隐藏。把文件移出私密目录会保留私密状态。直接把目录改回公开时，原本只因目录而隐藏的内容会恢复公开。管理员共享同一个图库，私密文件对所有管理员可见。

**删除规则**：删除后，网盘记录和本地文件会被移除。默认保留 Telegram 频道消息和历史上传日志。云端超级管理员另可通过 [API 清理对应消息](docs/API.md#清理-telegram-副本)。删除不可通过界面撤销。

## 如何选择部署方式

| | 本地服务 | Cloudflare Pages |
| --- | --- | --- |
| 元数据 | Node.js 内置 SQLite，WAL 模式 | D1 绑定 `DB` |
| 文件 | 本地磁盘，可选 Telegram 同步 | Telegram，必须配置成功才能上传 |
| 单文件上限 | 50 MB | 20 MB，受 [Bot API 下载限制](https://core.telegram.org/bots/api#getfile) 约束 |
| 缩略图 | 支持的位图首次读取生成最长边 560 px 的 WebP | 优先使用 Telegram 返回的缩略图，缺少时读取原图 |
| 启动 | `npm start --prefix backend` | 仓库根目录构建，输出 `frontend/dist`，由 `functions/api` 处理 API |

[部署手册](docs/Operations.md) 包含环境变量、Pages 配置、旧数据路径、故障排查和回滚方法。生产环境请使用独立密钥，并保管好数据库备份。

## 开发和测试

前后端分开开发时，先启动后端，再用 `npm run dev --prefix frontend` 启动 Vite。开发服务器将 `/api` 代理到本机 3000 端口。

```sh
npm ci --prefix cf-worker
npm test --prefix backend
npm test --prefix cf-worker
npm run build --prefix frontend
npm run test:browser --prefix backend
```

浏览器测试使用本机 Chrome，自动创建和清理临时数据库。Worker 测试使用 Miniflare 和模拟 Telegram 响应。文档截图来自浏览器测试生成的临时图库。测试不会向你的 Telegram 频道上传文件。

| 目录 | 职责 |
| --- | --- |
| `frontend/src` | Vue 3、Pinia、Vue Router、i18n、Lucide 图标和样式 |
| `cf-worker/src` | 共用 API、权限、文件与目录操作、统计和 Telegram 代理 |
| `cf-worker/schema.sql` | SQLite 与 D1 共用的表和索引 |
| `backend/src` | Express 适配、本地文件流、缩略图和 SQLite 事务 |
| `functions/api` | Pages Functions 入口 |

## 设计参考

- [Immich](https://github.com/immich-app/immich) 的照片库浏览方式启发了连续预览、媒体分类和侧边详情。
- [Uppy](https://github.com/transloadit/uppy) 的逐文件上传状态启发了队列、取消和失败重试。
- [File Browser](https://github.com/filebrowser/filebrowser) 的目录操作启发了多选工具栏和批量文件管理。

这些交互均在项目中自行实现。项目沿用原仓库标注的 MIT 许可。
