import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { AdminClient } from "@/components/admin/AdminClient";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  const session = getServerSession();
  if (!session) {
    redirect("/masuk?next=/admin");
  }
  if (session.role !== "admin") {
    const dest =
      session.role === "kemahasiswaan"
        ? "/kemahasiswaan"
        : session.role === "keuangan"
        ? "/keuangan"
        : "/ormawa";
    redirect(dest);
  }

  return <AdminClient session={session} />;
}
