import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { KeuanganClient } from "@/components/keuangan/KeuanganClient";

export const dynamic = "force-dynamic";

export default function KeuanganPage() {
  const session = getServerSession();
  if (!session) {
    redirect("/masuk?next=/keuangan");
  }
  if (session.role !== "keuangan") {
    const dest =
      session.role === "admin"
        ? "/admin"
        : session.role === "kemahasiswaan"
        ? "/kemahasiswaan"
        : "/ormawa";
    redirect(dest);
  }

  return <KeuanganClient session={session} />;
}
