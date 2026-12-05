import { redirect } from "next/navigation";
import { getSession } from "./session";
import { db, type Student } from "./supabase";

/** 로그인한 학생. 없으면 null — 공개 페이지에서 씁니다. */
export async function currentStudent(): Promise<Student | null> {
  const s = await getSession();
  if (!s || s.role !== "student") return null;

  const { data } = await db
    .from("students")
    .select("*")
    .eq("id", s.sid)
    .maybeSingle();

  if (!data || !data.active) return null;
  return data as Student;
}

/** 로그인이 반드시 필요한 페이지에서 씁니다. */
export async function requireStudent(next?: string): Promise<Student> {
  const me = await currentStudent();
  if (!me) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return me;
}
