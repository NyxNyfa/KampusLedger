import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { readStoredFileBuffer } from "@/lib/storage/files";
import { pinBufferToIpfs } from "@/lib/storage/ipfs";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  const id = context.params.id;
  const activity = await prisma.activity.findUnique({
    where: { id },
    include: { lpjFile: true },
  });

  if (!activity) {
    return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
  }
  if (activity.status !== "LPJ_SUBMITTED") {
    return apiError(
      "CONFLICT",
      `Pinning LPJ ke IPFS hanya untuk kegiatan berstatus LPJ_SUBMITTED (saat ini ${activity.status}).`,
      409
    );
  }
  if (!activity.lpjFile) {
    return apiError(
      "NOT_FOUND",
      "Ormawa belum mengunggah berkas PDF LPJ final untuk kegiatan ini.",
      404
    );
  }

  const buffer = readStoredFileBuffer(activity.lpjFile.storagePath);
  if (!buffer) {
    return apiError(
      "NOT_FOUND",
      "Berkas PDF LPJ tidak ditemukan pada volume penyimpanan server.",
      404
    );
  }

  try {
    const pinned = await pinBufferToIpfs(
      buffer,
      activity.lpjFile.originalName,
      activity.lpjFile.mimeType
    );

    await prisma.activity.update({
      where: { id },
      data: {
        lpjSha256Hex: pinned.sha256Hex,
        lpjIpfsCid: pinned.cid,
        lpjIpfsGatewayUrl: pinned.gatewayUrl,
        lpjIpfsProvider: pinned.provider,
      },
    });

    await recordAuditLog({
      actorEmail: auth.session.walletPubkey || auth.session.sub,
      actorRole: auth.session.role,
      action: "LPJ_PINNED_IPFS",
      entityType: "Activity",
      entityId: id,
      details: {
        cid: pinned.cid,
        provider: pinned.provider,
        sha256Hex: pinned.sha256Hex,
      },
    });

    return apiOk(pinned);
  } catch (error: any) {
    return apiError(
      "SERVICE_UNAVAILABLE",
      `Gagal memin berkas LPJ ke IPFS (${error?.message || "unknown error"}). Pastikan node Kubo IPFS aktif atau PINATA_JWT valid.`,
      503
    );
  }
}
