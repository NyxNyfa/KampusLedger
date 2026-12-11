import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { OrmawaClient } from "@/components/ormawa/OrmawaClient";

export const dynamic = "force-dynamic";

export default function OrmawaPage() {
  const session = getServerSession();
  if (!session) {
    redirect("/masuk?next=/ormawa");
  }
  if (session.role !== "ormawa") {
    const dest =
      session.role === "admin"
        ? "/admin"
        : session.role === "kemahasiswaan"
        ? "/kemahasiswaan"
        : "/keuangan";
    redirect(dest);
  }

  return <OrmawaClient session={session} />;
}
