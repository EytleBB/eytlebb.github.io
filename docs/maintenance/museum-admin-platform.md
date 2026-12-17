# 网站管理后台（Ember Obsidian）

本功能在 `/museum-admin` 提供浏览器管理页面，采用 Ember Obsidian 暗色控制台风格，使用展馆 Python/SQLite 服务的私有管理 API。访客取名、投票和评论仍使用原公开接口。后台页面的 HTML/CSS/JS 可被读取，但任何账号、内容管理、图片/日志操作和审计数据都要求登录；生产数据库、会话和密钥仍放在网站根目录之外。

## 功能与规则

- **概览仪表盘**：统计展馆画作总数、已定名比例、公开/隐藏条目、斑驳日志篇数与月度更新走势，以及最近审计动态，支持 `⌘K` / `Ctrl+K` 全局命令面板快速跳转。
- **取名与评论管理**：按画作编号或当前名字查找，查看缩略图（点击可查看大图原图）、全部候选名、真实访客票数、展示票数、评论和隐藏状态。每次加载各最多 100 条，可继续分页。
- 名字和评论可以编辑、隐藏、恢复、永久删除。编辑沿用访客文本校验和同画去重。隐藏名不参与获选；永久删除名字时，其访客投票随外键一起删除。
- 管理员可直接设置某名字的**当前展示票数**，或手动选定当前获选名（下一次访客投票、撤票或改投后清除手动选择，也可随时“恢复按票数选名”）。
- **展馆图片与排序管理**：支持拖拽或批量选择上传 JPG/PNG/GIF/WebP 图片（单张最大 32 MiB），自动分配 `0xXXXX` 十六进制编号并生成 2048px WebP 预览图，更新 `images/gallery/index.json` 与 `images/gallery-preview/index.json`；支持卡片拖拽或 `↑`/`↓` 调整画作在 3D 展馆中的排列顺序并保存；支持删除画作及其对应预览和库内名字/评论记录（至少保留 1 幅画作）。
- **斑驳日志添加与编辑器**：支持新建日志、按日期/月份/首行摘要检索历史日志、分屏/纯编辑/阅读器预览切换、8 空格段首缩进快捷工具、`Tab` 缩进、`Ctrl/Cmd+S` 保存、变更日志日期和删除日志。每次保存/改名/删除都会自动重写按最新日期倒序排列的 `logs/index.json`。
- **访问 IP 记录**：数据库 schema v3 新增 `access_logs` 表，永久记录全站页面访问（`POST /api/museum/v1/visit`）、展馆会话/取名/评论/投票 API 与管理员登录（含成功/失败）及退出 IP、路径、User-Agent。后台“访问 IP”页面支持类型筛选、关键词搜索、高频 IP 快捷筛选、分页与导出 CSV；`prune` 仅清理过期限流计数与过期会话，不删除访问记录。
- 删除操作记录保存账号、动作、目标编号/日期和时间，不保存被删除的正文；编辑日志只保存修改前后长度。当前数据库中已删除的正文不能在网页后台撤销。需要从删除前的数据库备份恢复；**整库恢复会回退备份之后的其他内容**，应先保存当前数据库并制定合并方案。
- 第一个账号是所有者，通过服务器本机 CLI 创建。所有者可在网页中新建、停用、启用管理员和重置其密码；普通管理员可管理展馆与日志内容，但不可管理账号。停用或重置密码会立即撤销该账号的现有会话。忘记所有者密码时，可在服务器本机用 CLI 恢复。

## 登录与安全

密码至少 12 字符，最多 128 字符，使用随机盐 `scrypt` 存储。登录按 IP 和账号限速；会话使用随机令牌，数据库只存其 SHA-256，Cookie 为 HttpOnly、SameSite=Strict、API 管理路径作用域，生产环境还带 Secure。会话最长 12 小时，闲置 30 分钟后失效。修改请求要求同源 Origin 和会话 CSRF 令牌。前端用 `textContent` 显示访客与日志内容。生产 `/museum-admin` 路由带独立严格 CSP（零外链脚本/样式）和 `no-store`；没有公开注册或重置密码接口。

## 本地验证

由于主站仓库不再跟踪个人内容，开发启动时可通过 `--gallery-index`、`--preview-dir`、`--logs-dir` 和 `--audio-file` 指向外部内容副本目录（数据库和开发密钥必须在源码与网站根目录之外）：

```sh
python3 server/museum_guest_api.py serve \
  --db /tmp/eytle-admin-preview/guestbook.sqlite3 \
  --gallery-index /tmp/eytle-admin-preview/content/images/gallery/index.json \
  --preview-dir /tmp/eytle-admin-preview/content/images/gallery-preview \
  --logs-dir /tmp/eytle-admin-preview/content/logs \
  --audio-file /tmp/eytle-admin-preview/content/audio/museum.mp3 \
  --dev-static --port 8001
```

在另一终端创建初始所有者；服务已启动也可运行，密码由终端隐藏输入：

```sh
python3 server/museum_guest_api.py admin-bootstrap \
  --db /tmp/eytle-admin-preview/guestbook.sqlite3 \
  --gallery-index /tmp/eytle-admin-preview/content/images/gallery/index.json \
  --dev-static --port 8001 --username owner
```

打开 `http://127.0.0.1:8001/museum-admin`（或 `/museum-admin.html`）。

测试命令：

```sh
python3 -m unittest discover -s tests -p 'test_*.py' -v
node --test tests/*.test.js
node --check js/museum-admin.js
```

## 发布交接

本功能分支不推送 `origin` 或 `tencent`。由 **“Eytle 网站发布会话”** 审查提交、备份生产数据库、更新 `/opt/eytle-museum/museum_guest_api.py`、重启服务并验证旧数据库从 schema v1 升至 v2。随后安装更新后的 `scripts/production/site-routes.conf` 与 `scripts/production/museum-locations.conf`（已放行图片上传 32m 与日志提交 1m 请求体限制），运行 `nginx -t` 并 reload，最后发布静态 `museum-admin.html`、`css/museum-admin.css` 和 `js/museum-admin.js`。若需在生产服务器直接通过管理端增删图画或编辑日志，还需为 `eytle-museum.service` 配置对应内容目录的读写权限，并与 `Eytle-Patch-Log` / `Eytle-Museum` 仓库同步策略保持一致。
