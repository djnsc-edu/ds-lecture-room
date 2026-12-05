/**
 * 강좌표 검색 — 외부 검색엔진 없이 코드에서 맞춰 봅니다.
 *
 * 강좌가 수십 개뿐이라 강좌 탭이 이미 전부 읽어 오고, 그 목록을 브라우저에서 거릅니다.
 * 별도 서버(Meilisearch·Typesense 등)를 붙이면 관리 대상이 하나 늘고 로컬 폴백이 흉내 낼 수 없어서 쓰지 않습니다.
 *
 * 맞춰 보는 규칙:
 *   - 띄어쓰기·대소문자를 무시한다 ("중2수학" = "중2 수학" = "중 2 수 학")
 *   - 검색어를 공백으로 나눠 **모든 낱말**이 어딘가에 있어야 한다 ("고2 심화")
 *   - 낱말이 초성만이면 초성으로 맞춘다 ("ㅍㅌㄱㄹㅅ" → "피타고라스")
 */

const CHOSUNG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

/** 한글 음절이면 초성, 아니면 그 글자 그대로 */
export function chosungOf(ch: string) {
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return ch;
  return CHOSUNG[Math.floor((code - 0xac00) / 588)];
}

export function isChosungOnly(term: string) {
  return term.length > 0 && [...term].every((ch) => CHOSUNG.includes(ch));
}

/** 검색어 → 낱말 목록. 빈 문자열이면 [] */
export function termsOf(query: string) {
  return query.normalize("NFC").toLowerCase().split(/\s+/).map((t) => t.trim()).filter(Boolean);
}

type Cell = { ch: string; cho: string; at: number };

/** 공백을 뺀 글자 배열. 각 글자가 원문의 몇 번째인지 기억해서 강조 표시에 씁니다 */
function cells(text: string): Cell[] {
  const out: Cell[] = [];
  const src = text.normalize("NFC");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (/\s/.test(ch)) continue;
    out.push({ ch: ch.toLowerCase(), cho: chosungOf(ch), at: i });
  }
  return out;
}

/** 원문에서 낱말이 처음 나타나는 구간 [시작, 끝). 없으면 null */
export function findMatch(text: string, term: string): [number, number] | null {
  if (!term) return null;
  const hay = cells(text);
  const needle = [...term];
  const byCho = isChosungOnly(term);
  const n = needle.length;
  for (let i = 0; i + n <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < n; j++) {
      const cell = hay[i + j];
      if ((byCho ? cell.cho : cell.ch) !== needle[j]) { ok = false; break; }
    }
    if (ok) return [hay[i].at, hay[i + n - 1].at + 1];
  }
  return null;
}

/**
 * 모든 낱말이 texts 중 어딘가에 있으면 true. 낱말이 없으면(빈 검색) true.
 * 칸을 전부 이어 붙인 글에서도 찾아서, "중2수학"처럼 학년(중2)과 과목(수학)이 다른 칸에 있어도 맞는다.
 */
export function matchesAll(texts: (string | null | undefined)[], terms: string[]) {
  const fields = texts.filter((t): t is string => !!t);
  const joined = fields.join(" ");
  return terms.every((term) => findMatch(joined, term) !== null);
}

/** 강조 표시용 조각. hit 인 조각을 <mark> 로 감싸면 됩니다 */
export function highlight(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const ranges: [number, number][] = [];
  for (const term of terms) {
    const r = findMatch(text, term);
    if (r) ranges.push(r);
  }
  if (!ranges.length) return [{ text, hit: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const out: { text: string; hit: boolean }[] = [];
  let pos = 0;
  for (const [s, e] of ranges) {
    if (e <= pos) continue;
    const start = Math.max(s, pos);
    if (start > pos) out.push({ text: text.slice(pos, start), hit: false });
    out.push({ text: text.slice(start, e), hit: true });
    pos = e;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
  return out;
}

/** 강좌 한 건에서 검색 대상이 되는 글감. 담당 선생님 이름은 courses 표에 없어서 밖에서 넣어 줍니다 */
export function courseSearchFields(
  c: {
    code: string | null; title: string; track: string | null; category: string | null;
    grade: string | null; subject: string | null; curriculum: string | null; prerequisite: string | null;
    summary: string | null; description: string | null; days: string | null; time_text: string | null; room: string | null;
  },
  teacher: string | null
) {
  return [
    c.code, c.title, c.track, c.category, c.grade, c.subject, c.curriculum, c.prerequisite,
    c.summary, c.description, c.days, c.time_text, c.room, teacher,
  ];
}
