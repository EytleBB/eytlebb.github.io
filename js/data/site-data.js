/* Static content: the single source of truth for projects, tools and downloads. */
export const DATA = {
  about: {
    email: '3035986089@qq.com',
    github: 'https://github.com/EytleBB',
  },

  projects: [
    {
      id: 'csai',
      name: 'CSAI', nameEn: 'CSAI', nameKo: 'CSAI',
      github: 'https://github.com/EytleBB',
      sub: [
        { name: 'CS Scout', nameKo: 'CS 스카우트', github: 'https://github.com/EytleBB/CS-Scout' },
        { name: 'CS Prophet', nameKo: 'CS 프로핏', github: 'https://github.com/EytleBB/CS-Prophet' },
        { name: 'CS HLTV Downloader', nameKo: 'CS HLTV 다운로더', github: 'https://github.com/EytleBB/CS-HLTV_Downloader' },
      ],
    },
    {
      id: 'this-is-eytle',
      name: 'This is Eytle', nameEn: 'This is Eytle', nameKo: 'This is Eytle',
      github: 'https://github.com/EytleBB/eytlebb.github.io',
      sub: [
        { name: '图画展览会', nameEn: 'Pictures At An Exhibition', nameKo: '전람회의 그림', github: 'https://github.com/EytleBB/Eytle-Museum' },
        { name: 'Patch Log', nameKo: '패치 로그', github: 'https://github.com/EytleBB/Eytle-Patch-Log' },
      ],
    },
    {
      id: 'casual-projects',
      name: 'Casual Projects', nameEn: 'Casual Projects', nameKo: 'Casual Projects',
      github: 'https://github.com/EytleBB',
      sub: [
        { name: '抖音直播语音助手', nameEn: 'Douyin Live Voice', nameKo: '더우인 라이브 음성 도우미', github: 'https://github.com/EytleBB/douyin-live-voice' },
        { name: '抖音门卫', nameEn: 'Douyin Chat Guard', nameKo: '더우인 채팅 가드', github: 'https://github.com/EytleBB/douyinchat' },
        { name: 'Android 连点器', nameEn: 'Android Auto Clicker', nameKo: 'Android 자동 클릭기', github: 'https://github.com/EytleBB/AndroidAC' },
        { name: '校园一卡通', nameEn: 'Campus One Card', nameKo: '캠퍼스 원카드', github: 'https://github.com/EytleBB/one-card' },
      ],
    },
  ],

  tools: [
    {
      name: 'CS-Scout', nameEn: 'CS-Scout', nameKo: 'CS-Scout',
      url: 'https://scout.eytle.cn/', external: true,
      icon: 'images/cs-scout-icon.webp',
      tags: ['CS2', 'Web App'],
    },
    {
      name: 'MC 要塞定位器', nameEn: 'MC Stronghold Finder', nameKo: 'MC 요새 찾기',
      url: '/mc-calc', external: false,
      icon: 'images/Eye_of_Ender.png', // Eye of Ender: tool rows only
      pixelated: true,
      tags: ['Minecraft', 'Utility'],
    },
    {
      name: '网址导航', nameEn: 'Eytle Nav', nameKo: '웹 내비게이션',
      url: '/nav', external: false,
      icon: 'images/nav-icon.svg',
      tags: ['Startpage', 'Utility'],
    },
  ],

  downloads: [
    { name: '抖音直播语音助手', nameEn: 'Douyin Live Voice', nameKo: '더우인 라이브 음성 도우미', meta: 'Windows x64 · v0.1.1 · 2026-07-16', icon: '🎙️', iconName: 'windows', url: 'https://github.com/EytleBB/douyin-live-voice/releases/latest' },
    { name: '抖音门卫', nameEn: 'Douyin Chat Guard', nameKo: '더우인 채팅 가드', meta: 'Android APK · v0.1.0 · 2026-07-11', icon: '🛡️', iconName: 'android', url: 'https://github.com/EytleBB/douyinchat/releases/latest' },
    { name: 'Android 连点器', nameEn: 'Android Auto Clicker', nameKo: 'Android 자동 클릭기', meta: 'Android APK · v1.0.0 · 2026-07-11', icon: '⚙️', iconName: 'android', url: 'https://github.com/EytleBB/AndroidAC/releases/latest' },
    { name: '730', meta: 'Updated: 2025-12-20', tags: ['ZIP', '2025-12-20'], icon: '📦', iconName: 'archive', url: './files/730.zip', download: true },
    { name: 'Minecraft 1.21.8 生存存档', nameEn: 'Minecraft 1.21.8 Survival World', nameKo: 'Minecraft 1.21.8 서바이벌 월드', meta: '夸克网盘', metaEn: 'Quark Drive', metaKo: 'Quark 드라이브', icon: '⛏️', iconName: 'cloud', actionType: 'drive', url: 'https://pan.quark.cn/s/364c986a6e70' },
  ],
};

/* Web3Forms public submit key (not a secret). Empty → the form explains it is unavailable. */
export const MSG_CONFIG = { web3formsKey: '918bb7ac-52b3-4b34-8e20-7bbf4e897e20' };
