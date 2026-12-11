import { apiOk } from "@/lib/api-contract";
import { getServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = getServerSession();
  return apiOk({ session });
}
