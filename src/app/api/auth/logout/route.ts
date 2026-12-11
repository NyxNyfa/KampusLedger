import { apiOk } from "@/lib/api-contract";
import { clearNonceCookie, clearSessionCookie } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  const res = apiOk({ loggedOut: true });
  clearSessionCookie(res);
  clearNonceCookie(res);
  return res;
}
