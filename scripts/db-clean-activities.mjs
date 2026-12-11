import { PrismaClient } from "@prisma/client";

async function main() {
  const prisma = new PrismaClient();
  try {
    await prisma.receipt.deleteMany();
    await prisma.disbursement.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.storedFile.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.$executeRawUnsafe(
      'ALTER SEQUENCE "Activity_activityIdNumber_seq" RESTART WITH 1'
    );
    const users = await prisma.user.count();
    console.log(
      `[db-clean] Seluruh data kegiatan, nota, pencairan, dan berkas dibersihkan. Akun pengguna dipertahankan: ${users} akun.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[db-clean] Gagal:", err.message || err);
  process.exit(1);
});
