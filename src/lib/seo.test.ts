import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { memberLinks } from "../data/links";
import { homeJsonLd, homeMeta, SEO_LABELS, serializeJsonLd, shortCompanyName, toIsoDate, type SeoInput } from "./seo";

const input: SeoInput = {
  siteName: "クリストファー",
  siteNameEn: "CHRISTOPHER",
  siteUrl: new URL("https://example.com/"),
  imageUrl: new URL("https://example.com/og.jpg"),
  profile: {
    items: [
      { label: "結成", value: "2026年7月21日" },
      { label: "所属", value: "株式会社ワタナベエンターテインメント" },
    ],
    members: [
      {
        name: "齊藤木曜日",
        items: [
          { label: "生年月日", value: "1998年1月13日" },
          { label: "出身地", value: "山梨県" },
        ],
      },
      { name: "高橋", items: [] },
    ],
  },
  groupLinks: [{ href: "https://youtube.com/channel/combo" }],
  memberLinks: [{ name: "齊藤木曜日", links: [{ href: "https://x.com/saitou" }] }],
};

it("toIsoDate は「年月日」表記の日付を ISO 8601 にする", () => {
  expect(toIsoDate("2026年7月21日")).toBe("2026-07-21");
  expect(toIsoDate("1998年12月3日")).toBe("1998-12-03");
  expect(toIsoDate("2024年2月29日")).toBe("2024-02-29");
  expect(toIsoDate("2026年7月")).toBeUndefined();
  expect(toIsoDate("1998年2月30日")).toBeUndefined();
  expect(toIsoDate("1998年13月1日")).toBeUndefined();
  expect(toIsoDate("2023年2月29日")).toBeUndefined();
  expect(toIsoDate("２０２６年７月２１日")).toBe("2026-07-21");
  expect(toIsoDate("2026年 7月 21日")).toBe("2026-07-21");
  expect(toIsoDate(undefined)).toBeUndefined();
});

it("shortCompanyName は前後の法人格を外す", () => {
  expect(shortCompanyName("株式会社ワタナベエンターテインメント")).toBe("ワタナベエンターテインメント");
  expect(shortCompanyName("ワタナベ株式会社")).toBe("ワタナベ");
  expect(shortCompanyName("ワタナベ")).toBe("ワタナベ");
  expect(shortCompanyName("合同会社XYZ")).toBe("XYZ");
  expect(shortCompanyName("一般社団法人XYZ")).toBe("XYZ");
  expect(shortCompanyName("（株）XYZ")).toBe("XYZ");
  expect(shortCompanyName("XYZ(株)")).toBe("XYZ");
  expect(shortCompanyName("㈱XYZ")).toBe("XYZ");
  expect(shortCompanyName("株式会社")).toBe("株式会社");
});

describe("homeMeta", () => {
  it("タイトルと説明文に、コンビであること、事務所、メンバー名を入れる", () => {
    const { title, description } = homeMeta(input);
    expect(title).toBe("クリストファー（お笑いコンビ）公式サイト | ワタナベエンターテインメント");
    expect(description).toBe(
      "ワタナベエンターテインメント所属のお笑いコンビ「クリストファー」（齊藤木曜日・高橋）の公式サイト。" +
        "ライブの出演情報、プロフィール、各種リンクを掲載しています。",
    );
  });

  it("所属がなければ事務所名を省く", () => {
    const { title, description } = homeMeta({ ...input, profile: { items: [], members: [] } });
    expect(title).toBe("クリストファー（お笑いコンビ）公式サイト");
    expect(description.startsWith("お笑いコンビ「クリストファー」の公式サイト。")).toBe(true);
  });
});

describe("homeJsonLd", () => {
  const [website, group, agency] = homeJsonLd(input)["@graph"] as Record<string, unknown>[];

  it("サイトとコンビを結びつける", () => {
    expect(website).toMatchObject({ "@type": "WebSite", url: "https://example.com/", publisher: { "@id": "https://example.com/#group" } });
    expect(group).toMatchObject({
      "@type": "PerformingGroup",
      "@id": "https://example.com/#group",
      name: "クリストファー",
      alternateName: "CHRISTOPHER",
      foundingDate: "2026-07-21",
      image: "https://example.com/og.jpg",
      sameAs: ["https://youtube.com/channel/combo"],
    });
  });

  it("メンバーに生年月日、出身地、所属、SNS を入れ、分からない項目は省く", () => {
    const [saitou, takahashi] = group.member as Record<string, unknown>[];
    expect(saitou).toEqual({
      "@type": "Person",
      name: "齊藤木曜日",
      jobTitle: "お笑い芸人",
      birthDate: "1998-01-13",
      birthPlace: { "@type": "Place", name: "山梨県" },
      affiliation: { "@id": "https://example.com/#agency" },
      memberOf: { "@id": "https://example.com/#group" },
      sameAs: ["https://x.com/saitou"],
    });
    expect(takahashi).not.toHaveProperty("birthDate");
    expect(takahashi).not.toHaveProperty("sameAs");
  });

  it("所属事務所は 1 つの Organization にまとめ、正式名と短い名前を持たせる", () => {
    expect(agency).toEqual({
      "@type": "Organization",
      "@id": "https://example.com/#agency",
      name: "株式会社ワタナベエンターテインメント",
      alternateName: "ワタナベエンターテインメント",
    });
    expect(group.description).toBe("ワタナベエンターテインメント所属のお笑いコンビ");
  });

  it("所属がなければ Organization を作らない", () => {
    const graph = homeJsonLd({ ...input, profile: { ...input.profile, items: [] } })["@graph"] as Record<string, unknown>[];
    expect(graph.some((node) => node["@type"] === "Organization")).toBe(false);
  });
});

it("serializeJsonLd は < をエスケープし、JSON としては元の値に戻る", () => {
  const text = serializeJsonLd({ name: "</script><b>" });
  expect(text).not.toContain("<");
  expect(JSON.parse(text)).toEqual({ name: "</script><b>" });
});

describe("実際のプロフィールと links.ts", () => {
  const markdown = readFileSync(new URL("../content/profile/index.md", import.meta.url), "utf8");
  const labelsIn = (text: string) => [...text.matchAll(/- label: (.+)/g)].map((match) => match[1].trim());
  const [groupPart, membersPart] = markdown.split(/^members:/m);
  const memberParts = membersPart.split(/^\s*- name: /m).slice(1);
  const names = memberParts.map((part) => part.split("\n")[0].trim());

  it("コンビの見出しに所属と結成がある", () => {
    expect(labelsIn(groupPart)).toEqual(expect.arrayContaining([SEO_LABELS.agency, SEO_LABELS.founded]));
  });

  it("各メンバーの見出しに生年月日と出身地がある", () => {
    for (const part of memberParts) {
      expect(labelsIn(part)).toEqual(expect.arrayContaining([SEO_LABELS.birthDate, SEO_LABELS.birthPlace]));
    }
  });

  it("links.ts のメンバー名がプロフィールと同じ表記になっている", () => {
    expect(memberLinks.map((member) => member.name)).toEqual(names);
  });
});
