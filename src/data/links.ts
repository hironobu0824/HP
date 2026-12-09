export const SITE_NAME = "クリストファー";
export const SITE_NAME_EN = "CHRISTOPHER";

// 検索エンジン向けの説明やタイトルに使う、コンビと芸人の呼び方
export const GROUP_KIND = "お笑いコンビ";
export const MEMBER_JOB = "お笑い芸人";
// ページの説明文の後半
export const SITE_CONTENTS = "ライブの出演情報、プロフィール、各種リンクを掲載しています。";

// チャンネル ID の先頭 UC を UU に変えると、アップロード動画の再生リストになる
export const YOUTUBE_UPLOADS_PLAYLIST = "UUm3o-x-KILHHeNEsn5O8W2Q";

export const CONTACT_EMAIL = "mokuyoubi.takahashi1998@gmail.com";

export type SocialService = "x" | "instagram" | "youtube" | "spotify" | "standfm";

export type SocialLinkItem = {
  service: SocialService;
  name: string;
  detail: string;
  href: string;
};

export const comboLinks: SocialLinkItem[] = [
  {
    service: "youtube",
    name: SITE_NAME,
    detail: "クリストファー公式",
    href: "https://youtube.com/channel/UCm3o-x-KILHHeNEsn5O8W2Q",
  },
  {
    service: "spotify",
    name: SITE_NAME,
    detail: "クリストファーのトルティーラジオ",
    href: "https://open.spotify.com/show/1yQZ9dwg2k1zWP14UjaL98",
  },
  {
    service: "standfm",
    name: SITE_NAME,
    detail: "クリストファーのトルティーラジオ",
    href: "https://stand.fm/channels/6b19446222f18d75af99c5ff",
  },
];

export const memberLinks: { name: string; links: SocialLinkItem[] }[] = [
  {
    name: "齊藤木曜日",
    links: [
      {
        service: "x",
        name: "齊藤木曜日",
        detail: "@sharon_saitou",
        href: "https://x.com/sharon_saitou",
      },
      {
        service: "instagram",
        name: "齊藤木曜日",
        detail: "@mokuyoubi_saitou",
        href: "https://www.instagram.com/mokuyoubi_saitou/",
      },
    ],
  },
  {
    name: "高橋",
    links: [
      {
        service: "x",
        name: "高橋",
        detail: "@qjaLWHL9QS78389",
        href: "https://x.com/qjaLWHL9QS78389",
      },
      {
        service: "instagram",
        name: "高橋",
        detail: "@gjptwnmj",
        href: "https://www.instagram.com/gjptwnmj/",
      },
      {
        service: "youtube",
        name: "高橋",
        detail: "大喜利特訓中【クリストファー 髙橋】",
        href: "https://youtube.com/channel/UCALJ_RFCr1qehgtUB057Cyw",
      },
    ],
  },
];

// ライブ情報を取得できないときの案内に使う
export const xLinks = memberLinks.flatMap(({ links }) =>
  links.filter((link) => link.service === "x"),
);
