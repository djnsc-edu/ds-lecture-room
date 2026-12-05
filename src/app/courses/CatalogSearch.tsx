"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Course } from "@/lib/supabase";
import { CATEGORY_NOTES, CATEGORY_TAGS, daysOf, groupByCategory, scheduleText } from "@/lib/catalog";
import { fmtDate, won } from "@/lib/config";
import { courseSearchFields, highlight, matchesAll, termsOf } from "@/lib/search";

/** 강좌표 한 줄을 그리는 데 필요한 것. 서버가 만들어 내려보냅니다 */
export type CatalogItem = {
  course: Course;
  teacher: string | null;
  lectures: number;
  mine: boolean;
};

/**
 * 강좌표 검색 + 목록.
 *   - 검색어가 없으면: children(수강 중·시간표) → 개설 강좌(분류별) → 지난 강좌
 *   - 검색어가 있으면: children 을 감추고 맞는 강좌만 분류별로. 지난 강좌도 함께 찾아 준다
 * 맞춰 보는 규칙은 lib/search.ts 에. 주소의 ?q= 와 맞춰 두어 링크를 공유할 수 있습니다.
 */
export default function CatalogSearch({
  open,
  archived,
  initialQuery,
  children,
}: {
  open: CatalogItem[];
  archived: CatalogItem[];
  initialQuery: string;
  children?: ReactNode;
}) {
  const [q, setQ] = useState(initialQuery);
  const terms = useMemo(() => termsOf(q), [q]);
  const searching = terms.length > 0;

  // 주소창의 ?q= 를 따라가되, 글자마다 서버를 다시 부르지는 않는다
  useEffect(() => {
    const url = new URL(window.location.href);
    if (q.trim()) url.searchParams.set("q", q.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }, [q]);

  const hits = (list: CatalogItem[]) =>
    searching ? list.filter((it) => matchesAll(courseSearchFields(it.course, it.teacher), terms)) : list;
  const openHits = hits(open);
  const archivedHits = hits(archived);
  const total = openHits.length + archivedHits.length;

  return (
    <>
      <form className="search-box" role="search" onSubmit={(e) => e.preventDefault()}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="강좌 검색 — 학년, 단원, 강좌 코드, 선생님 (예: 중2 심화, 피타고라스, HS2)"
          aria-label="강좌 검색"
          autoComplete="off"
          enterKeyHint="search"
        />
        {q && (
          <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="검색어 지우기">×</button>
        )}
      </form>

      {searching ? (
        <p className="search-summary">
          {total === 0 ? (
            <>“{q.trim()}” 에 맞는 강좌가 없습니다. 다른 말로 찾아보거나, 초성으로도 찾을 수 있습니다 (예: ㅍㅌㄱㄹㅅ).</>
          ) : (
            <>“{q.trim()}” 검색 결과 <b>{total}개</b> 강좌</>
          )}
        </p>
      ) : (
        children
      )}

      {/* 개설 강좌 (강좌표) */}
      {open.length === 0 ? (
        !searching && <div className="panel"><p className="empty">아직 공개된 강좌가 없습니다.</p></div>
      ) : (
        groupByCategory(openHits.map(withKeys)).map(([category, list]) => (
          <div key={category}>
            <div className="cat-head">
              <h2>{category}</h2>
              {CATEGORY_TAGS[category] && <span className="en">{CATEGORY_TAGS[category]}</span>}
              {searching ? (
                <span className="en">{list.length}개</span>
              ) : (
                CATEGORY_NOTES[category] && <span className="note">※ {CATEGORY_NOTES[category]}</span>
              )}
            </div>
            <div className="panel">
              <div className="catalog">
                {list.map((it) => <CatalogRow key={it.course.id} item={it} terms={terms} />)}
              </div>
            </div>
          </div>
        ))
      )}

      {/* 지난 강좌 */}
      {archivedHits.length > 0 && (
        <div>
          <div className="cat-head">
            <h2>지난 강좌</h2>
            <span className="en">녹화 {archivedHits.length}개</span>
          </div>
          <div className="panel">
            <div className="catalog">
              {archivedHits.map((it) => <CatalogRow key={it.course.id} item={it} terms={terms} />)}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** groupByCategory 가 category·sort_order 를 바로 읽을 수 있게 펼칩니다 */
function withKeys(it: CatalogItem) {
  return { ...it, category: it.course.category, sort_order: it.course.sort_order };
}

function Hl({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  return (
    <>
      {highlight(text, terms).map((seg, i) => (seg.hit ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>))}
    </>
  );
}

function CatalogRow({ item, terms }: { item: CatalogItem; terms: string[] }) {
  const { course: c, teacher, lectures, mine } = item;
  const days = daysOf(c);
  const sched = scheduleText(c);
  return (
    <Link href={`/courses/${c.slug}`} className={`crow${mine ? " mine" : ""}`}>
      <span className="crow-code">
        {c.code ? <Hl text={c.code} terms={terms} /> : "—"}
        {c.track && <small><Hl text={c.track} terms={terms} /></small>}
      </span>
      <span>
        <span className="crow-title">
          <Hl text={c.title} terms={terms} />
          {mine && <span className="badge b-done" style={{ marginLeft: 8 }}>수강 중</span>}
        </span>
        {c.curriculum && <div className="crow-cur"><Hl text={c.curriculum} terms={terms} /></div>}
        <div className="crow-meta">
          {c.prerequisite && <span>선수 <Hl text={c.prerequisite} terms={terms} /></span>}
          {sched && (<><i className="dot" /><span>{sched}</span></>)}
          {c.capacity != null && (<><i className="dot" /><span>정원 {c.capacity}명</span></>)}
          {teacher && (<><i className="dot" /><span><Hl text={teacher} terms={terms} /> 선생님</span></>)}
          {days.length > 0 && (<><i className="dot" /><span>{days.join("·")} {c.time_text ?? ""}{c.room ? ` · ${c.room}` : ""}</span></>)}
          {c.start_date && (<><i className="dot" /><span>개강 {fmtDate(c.start_date)}</span></>)}
        </div>
      </span>
      <span className="crow-right">
        {c.tuition != null && (
          <span className="crow-fee">
            {c.tuition_discount != null && c.tuition_discount < c.tuition ? (
              <><s>{won(c.tuition)}</s>{won(c.tuition_discount)}</>
            ) : (
              won(c.tuition)
            )}
          </span>
        )}
        <span className="tiny">녹화 {lectures}회차</span>
      </span>
    </Link>
  );
}
