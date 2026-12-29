/* Default built-in dataset for Eytle Nav (/nav).
   Curated from Eytle's daily browsing history, excluding local debug ports,
   private auth/payment flows, and admin panels. */

export const NAV_SCHEMA_VERSION = 1;

export const SEARCH_ENGINES = [
  {
    id: 'google',
    label: 'Google',
    placeholder: '使用 Google 搜索，或直接输入名称快速匹配站内网址…',
    buildUrl: q => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'baidu',
    label: '百度',
    placeholder: '使用百度搜索，或输入关键字快速定位书签…',
    buildUrl: q => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}`,
  },
  {
    id: 'bilibili',
    label: 'B站',
    placeholder: '搜索哔哩哔哩视频、UP 主或番剧…',
    buildUrl: q => `https://search.bilibili.com/all?keyword=${encodeURIComponent(q)}`,
  },
  {
    id: 'github',
    label: 'GitHub',
    placeholder: '搜索 GitHub 仓库、代码或 Issue…',
    buildUrl: q => `https://github.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    id: 'local',
    label: '站内筛选',
    placeholder: '实时筛选本页全部网址（支持名称、备注、域名与分类）…',
    buildUrl: null,
  },
];

export const DEFAULT_CATEGORIES = [
  { id: 'stu',    name: '汕大校园', tone: 'amber' },
  { id: 'ai',     name: 'AI 助手',  tone: 'sage' },
  { id: 'dev',    name: '开发与云', tone: 'slate' },
  { id: 'media',  name: '影音社区', tone: 'ochre' },
  { id: 'gaming', name: '游戏电竞', tone: 'teal' },
  { id: 'tools',  name: '效率工具', tone: 'birch' },
];

export const DEFAULT_LINKS = [
  /* 01 · 汕大校园 */
  { id: 'stu-mystu',    category: 'stu', name: 'MY STU',       url: 'https://my.stu.edu.cn/',          note: '课程、作业与讨论区',       badge: 'MY' },
  { id: 'stu-net',      category: 'stu', name: '校园网登录',    url: 'http://a.stu.edu.cn/',            note: '校园网认证与帮助指南',     badge: '网',  lan: true },
  { id: 'stu-quota',    category: 'stu', name: '日流量配额',    url: 'http://1.1.1.2/',                 note: '校园网流量查询与状态',     badge: '流',  lan: true },
  { id: 'stu-mac',      category: 'stu', name: '无线 MAC 管理', url: 'http://192.168.13.48/',         note: '无线设备 MAC 绑定',        badge: 'MA',  lan: true },
  { id: 'stu-wifi',     category: 'stu', name: 'WiFi 认证',     url: 'https://wifi.stu.edu.cn/',        note: 'ClearPass 无线登录',       badge: 'Wi',  lan: true },
  { id: 'stu-sso',      category: 'stu', name: '统一身份认证',  url: 'https://sso.stu.edu.cn/',         note: 'STU Single Sign On',      badge: 'SS' },
  { id: 'stu-jw',       category: 'stu', name: '教务管理系统',  url: 'https://jw.stu.edu.cn/',          note: '选课、课表与成绩查询',     badge: '教' },
  { id: 'stu-netms',    category: 'stu', name: 'NetMS',        url: 'https://netms.stu.edu.cn/',       note: '校园网络自助管理',         badge: 'NM',  lan: true },
  { id: 'stu-phy-home', category: 'stu', name: '物理实验中心',  url: 'http://192.168.70.28/',           note: '物理实验教学中心主页',     badge: '物',  lan: true },
  { id: 'stu-phy-sel',  category: 'stu', name: '物理实验选课',  url: 'http://192.168.70.28:7101/',      note: '实验选修与课表查看',       badge: '选',  lan: true },
  { id: 'stu-phy-pre',  category: 'stu', name: '物理实验预习',  url: 'http://192.168.70.28:7102/',      note: '实验预习与成绩查询',       badge: '预',  lan: true },
  { id: 'stu-phy-rep',  category: 'stu', name: '物理实验报告',  url: 'http://192.168.70.28:7104/',      note: '在线实验报告提交',         badge: '报',  lan: true },
  { id: 'stu-oa',       category: 'stu', name: '校内 OA',       url: 'http://oa.stu.edu.cn/',           note: '校内办公信息网与公告',     badge: 'OA' },
  { id: 'stu-power',    category: 'stu', name: '水电费管理',    url: 'https://power.stu.edu.cn/',       note: '宿舍水电余额与缴费',       badge: '电' },
  { id: 'stu-mail',     category: 'stu', name: '汕大邮箱',      url: 'https://partner.outlook.cn/',     note: 'Outlook 校园邮箱',         badge: '邮' },
  { id: 'stu-yuketang', category: 'stu', name: '雨课堂',        url: 'https://www.yuketang.cn/',        note: '课程课件与随堂测验',       badge: '雨' },
  { id: 'stu-home',     category: 'stu', name: '汕头大学官网',  url: 'https://www.stu.edu.cn/',         note: 'Shantou University',      badge: '汕' },
  { id: 'stu-tulip',    category: 'stu', name: '郁金香导航',    url: 'http://d.stulip.org/',            note: '原版汕大百事通（备用）',    badge: '郁' },

  /* 02 · AI 助手 */
  { id: 'ai-gemini',   category: 'ai', name: 'Gemini',       url: 'https://gemini.google.com/',      note: 'Google Gemini 对话与写作', badge: 'Gm' },
  { id: 'ai-chatgpt',  category: 'ai', name: 'ChatGPT',      url: 'https://chatgpt.com/',            note: 'OpenAI ChatGPT',          badge: 'GP' },
  { id: 'ai-claude',   category: 'ai', name: 'Claude',       url: 'https://claude.ai/',              note: 'Anthropic Claude',        badge: 'Cl' },
  { id: 'ai-deepseek', category: 'ai', name: 'DeepSeek',     url: 'https://chat.deepseek.com/',      note: 'DeepSeek 深度思考对话',    badge: 'DS' },
  { id: 'ai-ds-api',   category: 'ai', name: 'DeepSeek API', url: 'https://platform.deepseek.com/',  note: 'API 控制台与开发文档',     badge: 'DA' },
  { id: 'ai-agy',      category: 'ai', name: 'Antigravity',  url: 'https://antigravity.google/',     note: 'Google AI Agent 平台',     badge: 'AG' },
  { id: 'ai-notebook', category: 'ai', name: 'NotebookLM',   url: 'https://notebook.google.com/',    note: 'Gemini Notebook 复习笔记', badge: 'NB' },
  { id: 'ai-hf',       category: 'ai', name: 'Hugging Face', url: 'https://huggingface.co/',         note: '开源模型与数据集社区',     badge: 'HF' },

  /* 03 · 开发与云 */
  { id: 'dev-github',  category: 'dev', name: 'GitHub',       url: 'https://github.com/',                  note: '代码托管与开源项目',     badge: 'GH' },
  { id: 'dev-netlify', category: 'dev', name: 'Netlify',      url: 'https://app.netlify.com/',             note: '静态站点与预览部署',     badge: 'NL' },
  { id: 'dev-tencent', category: 'dev', name: '腾讯云控制台',  url: 'https://console.cloud.tencent.com/',   note: '轻量应用服务器管理',     badge: '腾' },
  { id: 'dev-aliyun',  category: 'dev', name: '阿里云控制台',  url: 'https://home.console.aliyun.com/',     note: '云服务与域名资产',       badge: '阿' },
  { id: 'dev-alidns',  category: 'dev', name: '阿里云 DNS',    url: 'https://dnsnext.console.aliyun.com/',  note: '云解析 DNS 记录管理',    badge: 'DN' },
  { id: 'dev-cf',      category: 'dev', name: 'Cloudflare',   url: 'https://dash.cloudflare.com/',         note: 'DNS、CDN 与 Workers',   badge: 'CF' },
  { id: 'dev-gcp',     category: 'dev', name: 'Google Cloud', url: 'https://console.cloud.google.com/',    note: 'GCP 项目与账单控制台',   badge: 'GC' },
  { id: 'dev-eytle',   category: 'dev', name: 'This is Eytle', url: 'https://eytle.cn/',                   note: '个人主站与图画展览会',   badge: 'Ey' },
  { id: 'dev-scout',   category: 'dev', name: 'CS-Scout',     url: 'https://scout.eytle.cn/',              note: 'CS2 赛前情报与热力图',   badge: 'CS' },

  /* 04 · 影音社区 */
  { id: 'media-bili',   category: 'media', name: '哔哩哔哩',  url: 'https://www.bilibili.com/', note: '视频、动态与直播',      badge: 'B' },
  { id: 'media-huya',   category: 'media', name: '虎牙直播',  url: 'https://www.huya.com/',     note: '电竞赛事与游戏直播',    badge: '虎' },
  { id: 'media-x',      category: 'media', name: 'X',        url: 'https://x.com/',            note: '实时资讯与动态流',      badge: 'X' },
  { id: 'media-yt',     category: 'media', name: 'YouTube',  url: 'https://www.youtube.com/',  note: '视频与订阅频道',        badge: 'YT' },
  { id: 'media-douyin', category: 'media', name: '抖音网页版', url: 'https://www.douyin.com/',  note: '抖音精选电脑端',        badge: '抖' },
  { id: 'media-reddit', category: 'media', name: 'Reddit',   url: 'https://www.reddit.com/',   note: '海外主题讨论社区',      badge: 'Rd' },
  { id: 'media-tieba',  category: 'media', name: '百度贴吧',  url: 'https://tieba.baidu.com/',  note: '中文兴趣讨论区',        badge: '贴' },

  /* 05 · 游戏电竞 */
  { id: 'game-hltv',      category: 'gaming', name: 'HLTV',        url: 'https://www.hltv.org/',          note: 'CS2 赛程、排名与新闻', badge: 'HL' },
  { id: 'game-steam',     category: 'gaming', name: 'Steam 商店',   url: 'https://store.steampowered.com/', note: 'PC 游戏商店与库',     badge: 'St' },
  { id: 'game-steamcomm', category: 'gaming', name: 'Steam 社区',   url: 'https://steamcommunity.com/',    note: '个人主页、库存与工坊', badge: 'SC' },
  { id: 'game-wanmei',    category: 'gaming', name: '完美世界竞技', url: 'https://pvp.wanmei.com/',        note: 'CS2 官匹与赛事平台',   badge: '完' },
  { id: 'game-oopz',      category: 'gaming', name: 'Oopz 语音',    url: 'https://web.oopz.cn/',           note: '游戏开黑语音网页版',   badge: 'Op' },

  /* 06 · 效率工具 */
  { id: 'tool-gmail',    category: 'tools', name: 'Gmail',          url: 'https://mail.google.com/',          note: 'Google 电子邮箱',       badge: 'GM' },
  { id: 'tool-qqmail',   category: 'tools', name: 'QQ 邮箱',        url: 'https://wx.mail.qq.com/',           note: '日常中文邮箱',          badge: 'QQ' },
  { id: 'tool-gdrive',   category: 'tools', name: 'Google Drive',   url: 'https://drive.google.com/',         note: '云端硬盘与文档协作',     badge: 'GD' },
  { id: 'tool-quark',    category: 'tools', name: '夸克网盘',        url: 'https://pan.quark.cn/',             note: '文件网盘与外链分享',     badge: '夸' },
  { id: 'tool-cws',      category: 'tools', name: 'Chrome 扩展商店', url: 'https://chromewebstore.google.com/', note: '浏览器插件与扩展',       badge: 'Cr' },
  { id: 'tool-gf',       category: 'tools', name: 'Greasy Fork',    url: 'https://greasyfork.org/',           note: '油猴用户脚本目录',       badge: 'GF' },
  { id: 'tool-ipsb',     category: 'tools', name: 'IP.SB',          url: 'https://ip.sb/',                    note: '当前 IP 与归属地查询',   badge: 'IP' },
  { id: 'tool-ipcoffee', category: 'tools', name: 'Claude IP 检测', url: 'https://ip.net.coffee/',            note: '出口 IP 纯净度风险查询', badge: '净' },
  { id: 'tool-cstimer',  category: 'tools', name: 'csTimer',        url: 'https://cstimer.net/',              note: '魔方竞速训练计时器',     badge: '魔' },
  { id: 'tool-easytier', category: 'tools', name: 'EasyTier',       url: 'https://easytier.cn/',              note: '去中心化 SD-WAN 组网',   badge: 'ET' },
];

export const DEFAULT_FAVORITES = [
  'stu-mystu',
  'stu-net',
  'ai-gemini',
  'ai-chatgpt',
  'ai-claude',
  'dev-github',
  'media-bili',
  'media-huya',
];
