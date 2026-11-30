// 検索エンジン向けのタイトル、説明文、構造化データ（JSON-LD）を組み立てる

export type ProfileItem = { label: string; value: string };

export type SeoProfile = {
  items: ProfileItem[];
  members: { name: string; items: ProfileItem[] }[];
};

export type SeoInput = {
  siteName: string;
  siteNameEn: string;
  siteUrl: URL;
  imageUrl: URL;
  profile: SeoProfile;
  /** コンビの公式アカウントの URL */
  groupLinks: string[];
  /** メンバー名ごとの公式アカウントの URL */
  memberLinks: { name: string; links: string[] }[];
};

const findValue = (items: ProfileItem[], label: string) =>
  items.find((item) => item.label === label)?.value;

/** 「2026年7月21日」を「2026-07-21」にする。読めなければ undefined */
export function toIsoDate(value: string | undefined): string | undefined {
  const match = value?.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  if (!match) return undefined;
  const [, year, month, day] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** 検索結果で見せる名前から「株式会社」などの法人格を外す */
export function shortCompanyName(name: string): string {
  return name.replace(/^(株式会社|有限会社)\s*|\s*(株式会社|有限会社)$/g, "");
}

/** トップページのタイトルと説明文。同名の人物や作品と区別できる言葉を入れる */
export function homeMeta({ siteName, profile }: Pick<SeoInput, "siteName" | "profile">) {
  const agency = findValue(profile.items, "所属");
  const agencyName = agency ? shortCompanyName(agency) : undefined;
  const memberNames = profile.members.map((member) => member.name).join("・");

  const title = `${siteName}（お笑いコンビ）公式サイト${agencyName ? ` | ${agencyName}` : ""}`;
  const description =
    `${agencyName ? `${agencyName}所属の` : ""}お笑いコンビ「${siteName}」` +
    `${memberNames ? `（${memberNames}）` : ""}の公式サイト。` +
    "ライブの出演情報、プロフィール、各種リンクを掲載しています。";
  return { title, description };
}

/** トップページに埋め込む構造化データ */
export function homeJsonLd(input: SeoInput) {
  const { siteName, siteNameEn, siteUrl, imageUrl, profile, groupLinks, memberLinks } = input;
  const groupId = new URL("#group", siteUrl).href;
  const agency = findValue(profile.items, "所属");
  const agencyName = agency ? shortCompanyName(agency) : undefined;
  const affiliation = agency ? { "@type": "Organization", name: agency } : undefined;

  const members = profile.members.map((member) => {
    const links = memberLinks.find((entry) => entry.name === member.name)?.links ?? [];
    const birthPlace = findValue(member.items, "出身地");
    return compact({
      "@type": "Person",
      name: member.name,
      jobTitle: "お笑い芸人",
      birthDate: toIsoDate(findValue(member.items, "生年月日")),
      birthPlace: birthPlace ? { "@type": "Place", name: birthPlace } : undefined,
      affiliation,
      memberOf: { "@id": groupId },
      sameAs: links.length > 0 ? links : undefined,
    });
  });

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": new URL("#website", siteUrl).href,
        url: siteUrl.href,
        name: `${siteName} 公式サイト`,
        inLanguage: "ja",
        publisher: { "@id": groupId },
      },
      compact({
        "@type": "PerformingGroup",
        "@id": groupId,
        name: siteName,
        alternateName: siteNameEn,
        description: `${agencyName ? `${agencyName}所属の` : ""}お笑いコンビ`,
        url: siteUrl.href,
        image: imageUrl.href,
        foundingDate: toIsoDate(findValue(profile.items, "結成")),
        member: members,
        sameAs: groupLinks.length > 0 ? groupLinks : undefined,
      }),
    ],
  };
}

/** `<script type="application/ld+json">` にそのまま埋め込める文字列にする */
export function serializeJsonLd(data: unknown): string {
  // 値に「</script>」が含まれてもスクリプトが閉じないようにする
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function compact<T extends Record<string, unknown>>(object: T): Partial<T> {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as Partial<T>;
}
