import { redirect } from "next/navigation";

/** Short address to give employees: credcapai.com/login. */
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  redirect(`/admin/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
}
