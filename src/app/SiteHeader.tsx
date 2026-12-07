import Link from "next/link";
import { ACADEMY, showAcademicFeatures } from "@/lib/config";
import { logout } from "./actions";

export type HeaderTab = "home" | "courses" | "assignments" | "grades" | "notices" | "qna" | "community" | "orders" | null;

/**
 * 학생 화면 공통 머리말.
 * 로그인 전이면 오른쪽에 "강좌 둘러보기 / 들어가기" 만 보여 줍니다.
 */
export default function SiteHeader({
  student,
  current = null,
}: {
  student?: { name: string } | null;
  current?: HeaderTab;
}) {
  const tab = (key: HeaderTab, href: string, label: string) => (
    <Link
      key={key}
      href={href}
      className="navlink"
      aria-current={current === key ? "page" : undefined}
    >
      {label}
    </Link>
  );

  return (
    <header className="app-head">
      <div className="app-head-in">
        <Link href="/" className="brand" aria-label={`${ACADEMY} 강의실`}>
          <img src="/logo-mark.png" alt="" className="brand-logo" width={30} height={30} />
          <span className="brand-mark">{ACADEMY}</span>
          <span className="brand-sub">강의실</span>
        </Link>

        <nav className="navbar">
          {student && tab("home", "/my", "내 강의실")}
          {tab("courses", "/courses", "강좌")}
          {student && showAcademicFeatures && tab("assignments", "/assignments", "과제")}
          {student && showAcademicFeatures && tab("grades", "/grades", "성적")}
          {tab("notices", "/notices", "공지")}
          {student && tab("qna", "/qna", "질문")}
          {student && tab("community", "/community", "커뮤니티")}
          {student && tab("orders", "/orders", "결제내역")}
        </nav>

        <div className="head-right">
          {student ? (
            <>
              <span className="avatar">{student.name.slice(0, 1)}</span>
              <span className="hide-sm">{student.name}</span>
              <form action={logout}>
                <button className="ghost-btn" type="submit">로그아웃</button>
              </form>
            </>
          ) : (
            <Link href="/login" className="ghost-btn">로그인</Link>
          )}
        </div>
      </div>
    </header>
  );
}
