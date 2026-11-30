// 検索エンジン向けのタイトル、説明文、構造化データ（JSON-LD）を組み立てる

import { GROUP_KIND, MEMBER_JOB, SITE_CONTENTS } from "../data/links";

export type ProfileItem = { label: string; value: string };

export type SeoProfile = {
  items: ProfileItem[];
  members: { name: string; items: ProfileItem[] }[];
};

export type SeoInput = {
  siteName: string;
  siteNameEn: string;
  /** サイトのルート（Astro.site） */
  site: URL;
  profile: SeoProfile;
  /** コンビの公式アカウント */
  groupLinks: { href: string }[];
  /** メンバー名ごとの公式アカウント。名前はプロフィールと同じ表記にする */
  memberLinks: { name: string; links: { href: string }[] }[];
};

/** SEO に使うプロフィールの見出し。変えるときはプロフィールの Markdown も合わせる */
export const SEO_LABELS = {
  agency: "所属",
  founded: "結成",
  birthDate: "生年月日",
  birthPlace: "出身地",
} as const;

/** OGP と構造化データで共通に使う画像の URL */
export function ogImageUrl(site: URL | undefined): URL {
  return new URL("/og.jpg", site);
}

const findValue = (items: ProfileItem[], label: string) =>
  items.find((item) => item.label === label)?.value;

/** 「2026年7月21日」を「2026-07-21」にする。読めない日付や存在しない日付は undefined */
export function toIsoDate(value: string | undefined): string | undefined {
  // 全角数字や空白が混ざっていても読む
  const match = value?.normalize("NFKC").replace(/\s/g, "").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  if (!match) return undefined;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const LEGAL_FORMS = "株式会社|有限会社|合同会社|合資会社|合名会社|一般社団法人|一般財団法人|[（(][株有][）)]|㈱|㈲";
const LEGAL_FORM_PATTERN = new RegExp(`^(?:${LEGAL_FORMS})\\s*|\\s*(?:${LEGAL_FORMS})$`, "g");

/** 検索結果で見せる名前から「株式会社」などの法人格を外す。外すと何も残らなければそのまま返す */
export function shortCompanyName(name: string): string {
  return name.replace(LEGAL_FORM_PATTERN, "").trim() || name;
}

type Agency = { name: string; shortName: string } | undefined;

/** 所属事務所の正式名と、法人格を外した名前 */
function agencyOf(profile: SeoProfile): Agency {
  const name = findValue(profile.items, SEO_LABELS.agency);
  return name ? { name, shortName: shortCompanyName(name) } : undefined;
}

/** 「〇〇所属のお笑いコンビ」 */
const groupSummary = (agency: Agency) => `${agency ? `${agency.shortName}所属の` : ""}${GROUP_KIND}`;

/** トップページのタイトル、説明文、構造化データ */
export function homeSeo(input: SeoInput) {
  const agency = agencyOf(input.profile);
  return { ...homeMeta(input, agency), jsonLd: homeJsonLd(input, agency) };
}

/** タイトルと説明文。同名の人物や作品と区別できる言葉を入れる */
function homeMeta({ siteName, profile }: SeoInput, agency: Agency) {
  const memberNames = profile.members.map((member) => member.name).join("・");

  const title = `${siteName}（${GROUP_KIND}）公式サイト`;
  const description =
    `${groupSummary(agency)}「${siteName}」` +
    `${memberNames ? `（${memberNames}）` : ""}の公式サイト。` +
    SITE_CONTENTS;
  return { title, description };
}

/** 構造化データ */
function homeJsonLd(input: SeoInput, agency: Agency) {
  const { siteName, siteNameEn, site, profile, groupLinks, memberLinks } = input;
  const siteUrl = new URL("/", site);
  const groupId = new URL("#group", siteUrl).href;
  const agencyId = new URL("#agency", siteUrl).href;
  const hrefs = (links: { href: string }[]) => (links.length > 0 ? links.map((link) => link.href) : undefined);

  const members = profile.members.map((member) => {
    const birthPlace = findValue(member.items, SEO_LABELS.birthPlace);
    return compact({
      "@type": "Person",
      name: member.name,
      jobTitle: MEMBER_JOB,
      birthDate: toIsoDate(findValue(member.items, SEO_LABELS.birthDate)),
      birthPlace: birthPlace ? { "@type": "Place", name: birthPlace } : undefined,
      affiliation: agency ? { "@id": agencyId } : undefined,
      memberOf: { "@id": groupId },
      sameAs: hrefs(memberLinks.find((entry) => entry.name === member.name)?.links ?? []),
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
        description: groupSummary(agency),
        url: siteUrl.href,
        image: ogImageUrl(site).href,
        foundingDate: toIsoDate(findValue(profile.items, SEO_LABELS.founded)),
        member: members,
        sameAs: hrefs(groupLinks),
      }),
      ...(agency
        ? [
            compact({
              "@type": "Organization",
              "@id": agencyId,
              name: agency.name,
              alternateName: agency.shortName !== agency.name ? agency.shortName : undefined,
            }),
          ]
        : []),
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
