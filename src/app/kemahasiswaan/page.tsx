import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { KemahasiswaanClient } from "@/components/kemahasiswaan/KemahasiswaanClient";

export const dynamic = "force-dynamic";

export default function KemahasiswaanPage() {
  const session = getServerSession();
  if (!session) {
    redirect("/masuk?next=/kemahasiswaan");
  }
  if (session.role !== "kemahasiswaan") {
    const dest =
      session.role === "admin"
        ? "/admin"
        : session.role === "keuangan"
        ? "/keuangan"
        : "/ormawa";
    redirect(dest);
  }

  return <KemahasiswaanClient session={session} />;
}
