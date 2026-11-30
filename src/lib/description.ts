export type ParsedDescription = {
  venue: string | null;
  doorsAt: string | null;
  openAt: string | null;
  closesAt: string | null;
  price: string | null;
  ticketUrl: string | null;
  performers: string | null;
  links: string[];
  description: string | null;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, body: string) => {
    if (!body.startsWith("#")) {
      return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
    }
    const isHex = body[1]?.toLowerCase() === "x";
    const code = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : entity;
  });
}

// Google カレンダーの説明欄は HTML を含むことがあるため、プレーンテキストにする
function stripTags(raw: string): string {
  return raw
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>[\s\S]*?<\/a\s*>/gi, "$1")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|dt|dd|dl)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
}

// 貼り付けた埋め込みコードは &lt;blockquote&gt; のように届くため、文字参照を戻してからもう一度除去する
export function toPlainText(raw: string): string {
  return decodeEntities(stripTags(decodeEntities(stripTags(raw)))).replace(/\r\n?/g, "\n");
}

export function toHttpUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeTime(value: string): string | null {
  const halfWidth = value
    .trim()
    .replace(/[０-９：]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  const match = /^(\d{1,2}):(\d{2})$/.exec(halfWidth);
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

const DIGITS = "[0-9０-９]";
const JAPANESE_TIME = `(${DIGITS}{1,2})時(?:(${DIGITS}{1,2})分|(半))?`;
// 「21:30頃」の「頃」は時刻と一緒に取り除く
const APPROX = "(?:頃|ごろ)?";

type Extracted = { value: string | null; text: string };

// 読み取った部分は表の項目に出すため、説明文からは取り除く
function extractTime(label: string, text: string): Extracted {
  const time = `(${DIGITS}{1,2}[:：]${DIGITS}{2})`;
  // 「20:45開場 21:00開演」のように時刻が先の書き方。「開場19:00開演19:30」の 19:00 は開場の時刻なので読まない
  const clock =
    new RegExp(`(?<!(?:開場|開演|終演)(?:時間|時刻)?\\s*[:：]?\\s*)${time}${label}`).exec(text) ??
    new RegExp(`${label}(?:時間|時刻)?\\s*[:：]?\\s*${time}${APPROX}`).exec(text);
  const clockValue = clock?.[1] ? normalizeTime(clock[1]) : null;
  if (clock && clockValue) return { value: clockValue, text: text.replace(clock[0], "") };

  // 「19時開演」「開演19時30分」のような書き方
  const japanese =
    new RegExp(`${JAPANESE_TIME}\\s*${label}`).exec(text) ??
    new RegExp(`${label}(?:時間|時刻)?\\s*[:：]?\\s*${JAPANESE_TIME}${APPROX}`).exec(text);
  if (!japanese?.[1]) return { value: null, text };
  const minutes = japanese[3] ? "30" : (japanese[2] ?? "00").padStart(2, "0");
  const value = normalizeTime(`${japanese[1]}:${minutes}`);
  return value ? { value, text: text.replace(japanese[0], "") } : { value: null, text };
}

const YEN = "[0-9０-９][0-9０-９,，]*円";
const PRICE_TYPE = "会場|配信|前売り?|当日|一般|学生";
// 「1500円(現金のみ)」の括弧書きは料金と一緒に取り除く
const PRICE_NOTE = "(?:[ \\t　]*[(（][^)）\\n]*[)）])?";

// 賞金などの金額を料金と誤読しないよう、料金とわかる語や記号が直前にあるものだけを読む
function extractPrice(text: string): Extracted {
  const typePattern = new RegExp(`(${PRICE_TYPE})(?:券|チケット)?\\s*[:：]?\\s*(${YEN})${PRICE_NOTE}`, "g");
  const byType = [...text.matchAll(typePattern)];
  if (byType.length > 0) {
    return {
      value: byType.map((match) => `${match[1]}${match[2]}`).join(" / "),
      text: text.replace(typePattern, ""),
    };
  }

  const general = new RegExp(`(?:🎫|🎟️?|料金|入場料|チケット代?)\\s*[:：]?\\s*(${YEN})${PRICE_NOTE}`).exec(text);
  return general?.[1]
    ? { value: general[1], text: text.replace(general[0], "") }
    : { value: null, text };
}

const DECORATION = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]/gu;
const DECORATIONS = String.raw`(?:[\p{Extended_Pictographic}\uFE0F\u200D【】■□●○◆◇★☆＜＞<>\[\]［］]|[^\S\n])*`;
const PERFORMERS_HEADING = new RegExp(
  // 「出演者が変更になる場合…」のような文は見出しとして読まない
  String.raw`^${DECORATIONS}出演者${DECORATIONS}[:：]?[^\S\n]*(?![がはのにをもへとで])(.*)$`,
  "mu",
);

// 「出演者」の行から出演者を読む。同じ行に名前がなければ、空行までの各行を 1 人として読む
function extractPerformers(text: string): Extracted {
  const heading = PERFORMERS_HEADING.exec(text);
  if (!heading) return { value: null, text };

  const start = heading.index;
  let end = start + heading[0].length;
  let names = [heading[1].trim()].filter(Boolean);
  if (names.length === 0) {
    const following = text.slice(end).split("\n").slice(1);
    const block = following.findIndex((line) => line.trim() === "");
    names = following.slice(0, block === -1 ? undefined : block).map((line) => line.trim());
    end += names.reduce((length, line, index) => length + following[index].length + 1, 0);
  }
  if (names.length === 0) return { value: null, text };
  return { value: names.join("、"), text: text.slice(0, start) + text.slice(end) };
}

// 説明文の URL をリンクの項目に移す。「ご予約はこちら」のような案内も一緒に消す
function extractLinks(text: string): { links: string[]; text: string } {
  const links = [...text.matchAll(URL_PATTERN)]
    .map((match) => toHttpUrl(match[0]))
    .filter((url): url is string => url !== null);
  if (links.length === 0) return { links, text };
  return {
    links: [...new Set(links)],
    text: text.replace(
      new RegExp(String.raw`(?:(?:ご|お)?(?:予約|購入|申し?込み?|詳細)(?:は|の)?(?:こちら|コチラ)[^\S\n]*[:：→▶👉]*[^\S\n]*)?` + URL_PATTERN.source, "g"),
      (match) => (toHttpUrl(match.replace(/^[^h]*/, "")) ? "" : match),
    ),
  };
}

// 「日時:12月4日（金）」「2026年12月06日(日)」「🗓️ 11月6日(金)」のような日付。
// 「12月4日に発売」のような文を消さないよう、曜日か「日時」などの見出しが付いたものだけを読む
const DATE = `(?:${DIGITS}{4}年)?${DIGITS}{1,2}月${DIGITS}{1,2}日`;
const WEEKDAY = "[(（][月火水木金土日](?:・?祝)?[)）]";
const DATE_LABEL = "(?:🗓️?|📅|📆)?[^\\S\\n]*(?:日時|日付|日程|開催日)[^\\S\\n]*[:：]?";
const DATE_PATTERN = new RegExp(
  `(?:${DATE_LABEL}[^\\S\\n]*${DATE}(?:[^\\S\\n]*${WEEKDAY})?|(?:(?:🗓️?|📅|📆)[^\\S\\n]*)?${DATE}[^\\S\\n]*${WEEKDAY})`,
  "gu",
);

// 項目を取り除いたあとに残る記号と空行を片付ける
function cleanUpRemainder(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(/[⏰🕐]/gu, "")
        .replace(/[\s　]+[/／|｜・][\s　]*/g, " ")
        .replace(/[ \t　]{2,}/g, " ")
        .replace(/^[\s/／|｜・、,]+|[\s/／|｜・、,]+$/g, ""),
    )
    // 項目を取り除いて絵文字や記号だけになった行（「♨️」など）は消す
    .filter((line) => line.replace(DECORATION, "").replace(/[\s/／|｜・、,]/g, "") !== "")
    .join("\n");
}

export function parseDescription(raw: string | undefined): ParsedDescription {
  const parsed: ParsedDescription = {
    venue: null,
    doorsAt: null,
    openAt: null,
    closesAt: null,
    price: null,
    ticketUrl: null,
    performers: null,
    links: [],
    description: null,
  };
  if (!raw) return parsed;

  // 出演者は複数行にわたるため、行ごとに読む前に取り出す
  const performers = extractPerformers(toPlainText(raw));
  parsed.performers = performers.value;

  const rest: string[] = [];
  for (const line of performers.text.split("\n")) {
    const match = /^\s*(会場|場所|開場|開演|終演|入り|料金|チケット)(?:時間|時刻)?(?:\s*[:：]\s*|\s+)(.+?)\s*$/.exec(line);
    const label = match?.[1];
    const value = match?.[2] ?? "";

    // 「会場: 1,500円」は会場で払う料金のため、場所として読まない
    if ((label === "会場" || label === "場所") && !parsed.venue && !new RegExp(YEN).test(value)) {
      parsed.venue = value;
    } else if (label === "開場" && !parsed.doorsAt && normalizeTime(value)) {
      parsed.doorsAt = normalizeTime(value);
    } else if (label === "開演" && !parsed.openAt && normalizeTime(value)) {
      parsed.openAt = normalizeTime(value);
    } else if (label === "終演" && !parsed.closesAt && normalizeTime(value)) {
      parsed.closesAt = normalizeTime(value);
    } else if (label === "入り" && normalizeTime(value)) {
      // 入り時間はカレンダーの開始時刻にも入るため、サイトには出さない
      continue;
    } else if (label === "料金" && !parsed.price) {
      parsed.price = value;
    } else if (label === "チケット" && !parsed.ticketUrl && toHttpUrl(value)) {
      parsed.ticketUrl = toHttpUrl(value);
    } else {
      rest.push(line);
    }
  }

  // 告知文を貼っただけの説明欄でも表の項目に出せるよう、文中からも探す
  let remainder = rest.join("\n").trim();
  const before = remainder;
  const applyExtraction = (extract: (text: string) => Extracted): string | null => {
    const { value, text } = extract(remainder);
    remainder = text;
    return value;
  };
  parsed.doorsAt ??= applyExtraction((text) => extractTime("開場", text));
  parsed.openAt ??= applyExtraction((text) => extractTime("開演", text));
  parsed.closesAt ??= applyExtraction((text) => extractTime("終演", text));
  parsed.price ??= applyExtraction(extractPrice);
  const links = extractLinks(remainder);
  parsed.links = links.links;
  remainder = links.text;
  // 日付はカレンダーの予定に入っているため、説明文には残さない
  remainder = remainder.replace(DATE_PATTERN, "");

  const changed = remainder !== before || parsed.performers !== null;
  parsed.description = (changed ? cleanUpRemainder(remainder) : remainder) || null;
  return parsed;
}

const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;

export type TextPart = { type: "text"; value: string } | { type: "link"; value: string };

// 説明文の URL をリンクとして表示するために分割する
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let index = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index > index) parts.push({ type: "text", value: text.slice(index, match.index) });
    parts.push(
      toHttpUrl(match[0]) ? { type: "link", value: match[0] } : { type: "text", value: match[0] },
    );
    index = match.index + match[0].length;
  }
  if (index < text.length) parts.push({ type: "text", value: text.slice(index) });
  return parts;
}

const COLLAPSE_THRESHOLD = 120;
const PREVIEW_LENGTH = 80;

// 長い説明文を、最初に見せる部分と折りたたむ部分に分ける
export function splitForPreview(text: string): { preview: string; rest: string | null } {
  const chars = [...text];
  if (chars.length <= COLLAPSE_THRESHOLD) return { preview: text, rest: null };

  let cut = chars.slice(0, PREVIEW_LENGTH).join("").length;
  // 近くに改行があればそこで区切る
  const lineBreak = text.lastIndexOf("\n", cut);
  if (lineBreak >= cut / 2) cut = lineBreak;
  // URL の途中で切らない
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index < cut && cut < match.index + match[0].length) cut = match.index;
  }
  return { preview: text.slice(0, cut).trimEnd(), rest: text.slice(cut).trimStart() };
}
