import Link from "next/link";
import type { CSSProperties } from "react";
import type { Course } from "@/lib/supabase";
import { courseAccent, priceLabel } from "@/lib/config";

/**
 * 공개 메인의 강좌 카드. 강좌마다 포인트 색(accent_color)이 다릅니다.
 * 썸네일은 아직 없으면 회색 칸(작업 4에서 영상 썸네일 연결).
 */
export default function PublicCourseCard({
  course,
  teacher,
  lectureCount,
  thumbnail,
}: {
  course: Course;
  teacher: string | null;
  lectureCount: number;
  thumbnail?: string | null;
}) {
  const accent = courseAccent(course);
  return (
    <div className="pub-card" style={{ "--card-accent": accent } as CSSProperties}>
      <div className="pub-thumb">
        {thumbnail ? <img src={thumbnail} alt="" /> : <span className="pub-thumb-empty" aria-hidden />}
      </div>
      <div className="pub-card-body">
        <div className="pub-tags">
          {course.category && <span className="pub-tag">{course.category}</span>}
          {course.track && <span className="pub-tag">{course.track}</span>}
          {course.grade && <span className="pub-tag">{course.grade}</span>}
        </div>
        <h3 className="pub-title">{course.title}</h3>
        <div className="pub-meta">
          <span className="num">{lectureCount}회차</span>
          <i className="dot" />
          <span className="num">{course.period_days}일 수강</span>
          <i className="dot" />
          <span className="pub-price num">{priceLabel(course)}</span>
        </div>
        <div className="pub-card-foot">
          <span className="pub-teacher">{teacher ? `${teacher} 선생님` : " "}</span>
          <Link href={`/courses/${course.slug}`} className="btn sm">자세히</Link>
        </div>
      </div>
    </div>
  );
}
