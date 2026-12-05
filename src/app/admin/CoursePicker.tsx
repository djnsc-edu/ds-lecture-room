import Link from "next/link";
import type { Course } from "@/lib/supabase";

/** 관리자 화면 위쪽의 강좌 고르기 — ?course= 로 넘깁니다. 수업·출석, 과제, 성적 화면이 같이 씁니다. */
export default function CoursePicker({
  base,
  courses,
  selected,
  allLabel,
}: {
  base: string;
  courses: Course[];
  selected: string | null;
  /** 있으면 "전체" 항목을 맨 앞에 둡니다 */
  allLabel?: string;
}) {
  return (
    <div className="pick" style={{ padding: 0 }}>
      {allLabel && (
        <Link href={base} className="pick-link" aria-current={!selected ? "page" : undefined}>{allLabel}</Link>
      )}
      {courses.map((c) => (
        <Link
          key={c.id}
          href={`${base}?course=${c.id}`}
          className="pick-link"
          aria-current={selected === c.id ? "page" : undefined}
        >
          {c.code ? `${c.code} · ` : ""}{c.title}
        </Link>
      ))}
    </div>
  );
}
