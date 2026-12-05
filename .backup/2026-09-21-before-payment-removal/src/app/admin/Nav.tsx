import Link from "next/link";
import { ACADEMY } from "@/lib/config";
import { logout } from "@/app/actions";

export type AdminTab =
  | "home"
  | "courses"
  | "lectures"
  | "students"
  | "orders"
  | "notices"
  | "qna";

const TABS: [AdminTab, string, string][] = [
  ["home", "/admin", "시청 현황"],
  ["courses", "/admin/courses", "강좌"],
  ["lectures", "/admin/lectures", "영상"],
  ["students", "/admin/students", "학생"],
  ["orders", "/admin/orders", "결제"],
  ["notices", "/admin/notices", "공지"],
  ["qna", "/admin/qna", "질문"],
];

export default function Nav({ current, badge }: { current: AdminTab; badge?: number }) {
  return (
    <header className="app-head">
      <div className="app-head-in">
        <Link href="/admin" className="brand" aria-label={`${ACADEMY} 관리자`}>
          <img src="/logo-mark.png" alt="" className="brand-logo" width={30} height={30} />
          <span className="brand-mark">{ACADEMY}</span>
          <span className="brand-sub">관리자</span>
        </Link>

        <nav className="navbar">
          {TABS.map(([key, href, label]) => (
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
          <Link href="/" className="ghost-btn">학생 화면</Link>
          <form action={logout}>
            <button className="ghost-btn" type="submit">로그아웃</button>
          </form>
        </div>
      </div>
    </header>
  );
}
