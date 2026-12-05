import Link from "next/link";
import type { Course } from "@/lib/supabase";
import { scheduleLine } from "@/lib/catalog";
import { fmtDate } from "@/lib/config";

/**
 * 수강 중인 강좌 카드 — 학생 강의실과 강좌 탭 위쪽에서 같이 씁니다.
 * 복습용 사이트라 진도·시청 완료는 보여 주지 않습니다 (기록은 쌓이고 관리자만 봄).
 */
export default function CourseCard({
  course,
  teacher,
  lectureCount,
  left,
}: {
  course: Course;
  teacher: string | null;
  lectureCount: number;
  /** 수강 남은 일수. null 이면 무기한 */
  left: number | null;
}) {
  const sched = scheduleLine(course);
  return (
    <Link href={`/courses/${course.slug}`} className="card">
      <div className="card-top">
        <div className="card-tags">
          {course.code && <span className="tag num">{course.code}</span>}
          {course.track && <span className="tag">{course.track}</span>}
          {course.grade && <span className="tag">{course.grade}</span>}
          {teacher && <span className="tag">{teacher} 선생님</span>}
        </div>
        <h2>{course.title}</h2>
        {course.curriculum && <p className="card-sum">{course.curriculum}</p>}
      </div>
      <div className="card-foot">
        <span className="lesson-meta">
          <span className="num">녹화 {lectureCount}회차</span>
          {sched && (<><i className="dot" /><span>{sched}</span></>)}
          {course.start_date && (<><i className="dot" /><span>개강 {fmtDate(course.start_date)}</span></>)}
          {left != null && (
            <>
              <i className="dot" />
              <span className={left <= 7 ? "warn-text" : undefined}>{left > 0 ? `${left}일 남음` : "기간 만료"}</span>
            </>
          )}
        </span>
        <span className="badge b-done">수강 중</span>
      </div>
    </Link>
  );
}
