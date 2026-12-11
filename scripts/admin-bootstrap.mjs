import crypto from "node:crypto";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { PrismaClient, UserRole } from "@prisma/client";

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = "sha256";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString("hex");
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

async function main() {
  const prisma = new PrismaClient();
  let rl = null;

  try {
    let email = process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
    let password = process.env.ADMIN_PASSWORD || "";
    let name = process.env.ADMIN_NAME?.trim() || "";
    let organization = process.env.ADMIN_ORG?.trim() || "";

    if (!email || !password) {
      rl = readline.createInterface({ input, output });
      if (!email) {
        email = (await rl.question("Email Admin Universitas: ")).trim().toLowerCase();
      }
      if (!name) {
        name = (await rl.question("Nama Lengkap Admin [Admin Universitas]: ")).trim() || "Admin Universitas";
      }
      if (!organization) {
        organization =
          (await rl.question("Unit/Instansi [Pusat Teknologi Informasi Universitas]: ")).trim() ||
          "Pusat Teknologi Informasi Universitas";
      }
      if (!password) {
        password = await rl.question("Kata Sandi Admin (min. 10 karakter): ");
      }
    } else {
      name = name || "Admin Universitas";
      organization = organization || "Pusat Teknologi Informasi Universitas";
    }

    if (!email || !email.includes("@")) {
      throw new Error("Email Admin tidak valid.");
    }
    if (!password || password.length < 10) {
      throw new Error("Kata sandi Admin wajib minimal 10 karakter.");
    }

    const passwordHash = hashPassword(password);

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        name,
        organization,
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
      },
      create: {
        email,
        name,
        organization,
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: "admin",
        action: "ADMIN_BOOTSTRAP",
        entityType: "User",
        entityId: user.id,
        detailsJson: JSON.stringify({ organization: user.organization }),
      },
    });

    console.log(
      `[admin:bootstrap] Akun Admin Universitas siap: ${user.email} (id=${user.id}, unit="${user.organization}")`
    );
  } finally {
    if (rl) rl.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[admin:bootstrap] Gagal:", err.message || err);
  process.exit(1);
});
