import Link from "next/link";
import { ACADEMY, showAcademicFeatures } from "@/lib/config";
import { logout } from "@/app/actions";
import { adminLabel, currentAdmin } from "@/lib/teacher";

export type AdminTab =
  | "home"
  | "progress"
  | "courses"
  | "lectures"
  | "students"
  | "sessions"
  | "tasks"
  | "exams"
  | "notices"
  | "qna"
  | "orders"
  | "teachers";

const TABS: [AdminTab, string, string][] = [
  ["home", "/admin", "강좌 현황"],
  ["progress", "/admin/progress", "시청 현황"],
  ["courses", "/admin/courses", "강좌"],
  ["lectures", "/admin/lectures", "영상"],
  ["students", "/admin/students", "학생"],
  ["sessions", "/admin/sessions", "수업·출석"],
  ["tasks", "/admin/tasks", "과제"],
  ["exams", "/admin/exams", "성적"],
  ["notices", "/admin/notices", "공지"],
  ["qna", "/admin/qna", "질문"],
  ["orders", "/admin/orders", "주문·결제"], // 원장만
  ["teachers", "/admin/teachers", "선생님"], // 원장만
];

const OWNER_ONLY: AdminTab[] = ["orders", "teachers"];
// 학사 기능(수업·출석/과제/성적). config.showAcademicFeatures 로 끈다.
const ACADEMIC: AdminTab[] = ["sessions", "tasks", "exams"];

/** 관리자 화면 공통 머리말. 누가 들어와 있는지, 원장인지 선생님인지 보여 줍니다. */
export default async function Nav({ current, badge }: { current: AdminTab; badge?: number }) {
  const admin = await currentAdmin();
  const tabs = TABS
    .filter(([key]) => !OWNER_ONLY.includes(key) || admin?.isOwner)
    .filter(([key]) => showAcademicFeatures || !ACADEMIC.includes(key));

  return (
    <header className="app-head">
      <div className="app-head-in">
        <Link href="/admin" className="brand" aria-label={`${ACADEMY} 관리자`}>
          <img src="/logo-mark.png" alt="" className="brand-logo" width={30} height={30} />
          <span className="brand-mark">{ACADEMY}</span>
          <span className="brand-sub">관리자</span>
        </Link>

        <nav className="navbar">
          {tabs.map(([key, href, label]) => (
            <Link
              key={key}
              href={href}
              className="navlink"
              aria-current={current === key ? "page" : undefined}
            >
              {label}
              {key === "qna" && badge ? <b className="pip num">{badge}</b> : null}
            </Link>
          ))}
        </nav>

        <div className="head-right">
          {admin && (
            <>
              <span className="avatar">{admin.name.slice(0, 1)}</span>
              <span className="hide-sm">{adminLabel(admin)}</span>
            </>
          )}
          <Link href="/" className="ghost-btn">학생 화면</Link>
          <form action={logout}>
            <button className="ghost-btn" type="submit">로그아웃</button>
          </form>
        </div>
      </div>
    </header>
  );
}
