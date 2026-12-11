import type {
  Activity,
  Disbursement,
  Receipt,
  StoredFile,
  User,
} from "@prisma/client";
import type { SessionUser } from "@/lib/auth/session";

export type ActivityWithRelations = Activity & {
  createdBy?: Pick<User, "id" | "name" | "email" | "organization"> | null;
  proposalFile?: Pick<StoredFile, "id" | "originalName" | "mimeType" | "sizeBytes" | "sha256Hex"> | null;
  lpjFile?: Pick<StoredFile, "id" | "originalName" | "mimeType" | "sizeBytes" | "sha256Hex"> | null;
  receipts?: Array<
    Receipt & {
      file?: Pick<StoredFile, "id" | "originalName" | "mimeType" | "sizeBytes"> | null;
    }
  >;
  disbursements?: Array<
    Disbursement & {
      proofFile?: Pick<StoredFile, "id" | "originalName" | "mimeType" | "sizeBytes"> | null;
    }
  >;
};

export interface ActivityDto {
  id: string;
  activityIdNumber: number;
  title: string;
  description: string;
  organization: string;
  fiscalYear: number;
  budgetRequested: number;
  budgetApproved: number | null;
  status: string;
  revisionNotes: string | null;
  proposalFile: {
    id: string;
    originalName: string;
    sizeBytes: number;
    sha256Hex: string;
  } | null;
  lpjFile: {
    id: string;
    originalName: string;
    sizeBytes: number;
    sha256Hex: string;
  } | null;
  lpjSha256Hex: string | null;
  lpjIpfsCid: string | null;
  lpjIpfsGatewayUrl: string | null;
  lpjIpfsProvider: string | null;
  solanaPda: string | null;
  approveTxSignature: string | null;
  disburseTxSignature: string | null;
  notarizeTxSignature: string | null;
  createdBy: {
    id: string;
    name: string;
    organization: string;
  } | null;
  receiptCount: number;
  receiptTotalAmount: number;
  disbursedTotalAmount: number;
  receipts: Array<{
    id: string;
    fileId: string;
    imageHash: string;
    vendor: string;
    receiptDate: string;
    totalAmount: number;
    items: Array<{ name: string; qty?: number; price?: number }>;
    confidence: number;
    ocrModel: string;
    createdAt: string;
  }>;
  disbursements: Array<{
    id: string;
    amount: number;
    transferDate: string;
    bankRef?: string;
    notes?: string | null;
    proofFileId?: string | null;
    proofFileName?: string | null;
    recordedByName: string;
    onChainTxSignature: string | null;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export function serializeActivity(
  activity: ActivityWithRelations,
  _session: SessionUser | null
): ActivityDto {
  const receiptsList = activity.receipts ?? [];
  const disbursementsList = activity.disbursements ?? [];

  const receiptTotalAmount = receiptsList.reduce(
    (acc, r) => acc + Number(r.totalAmount),
    0
  );
  const disbursedTotalAmount = disbursementsList.reduce(
    (acc, d) => acc + Number(d.amount),
    0
  );

  return {
    id: activity.id,
    activityIdNumber: activity.activityIdNumber,
    title: activity.title,
    description: activity.description,
    organization: activity.organization,
    fiscalYear: activity.fiscalYear,
    budgetRequested: Number(activity.budgetRequested),
    budgetApproved:
      activity.budgetApproved !== null ? Number(activity.budgetApproved) : null,
    status: activity.status,
    revisionNotes: activity.revisionNotes,
    proposalFile: activity.proposalFile
      ? {
          id: activity.proposalFile.id,
          originalName: activity.proposalFile.originalName,
          sizeBytes: activity.proposalFile.sizeBytes,
          sha256Hex: activity.proposalFile.sha256Hex,
        }
      : null,
    lpjFile: activity.lpjFile
      ? {
          id: activity.lpjFile.id,
          originalName: activity.lpjFile.originalName,
          sizeBytes: activity.lpjFile.sizeBytes,
          sha256Hex: activity.lpjFile.sha256Hex,
        }
      : null,
    lpjSha256Hex: activity.lpjSha256Hex,
    lpjIpfsCid: activity.lpjIpfsCid,
    lpjIpfsGatewayUrl: activity.lpjIpfsGatewayUrl,
    lpjIpfsProvider: activity.lpjIpfsProvider,
    solanaPda: activity.solanaPda,
    approveTxSignature: activity.approveTxSignature,
    disburseTxSignature: activity.disburseTxSignature,
    notarizeTxSignature: activity.notarizeTxSignature,
    createdBy: activity.createdBy
      ? {
          id: activity.createdBy.id,
          name: activity.createdBy.name,
          organization: activity.createdBy.organization,
        }
      : null,
    receiptCount: receiptsList.length,
    receiptTotalAmount,
    disbursedTotalAmount,
    receipts: receiptsList.map((r) => {
      let parsedItems: Array<{ name: string; qty?: number; price?: number }> = [];
      try {
        const raw = JSON.parse(r.itemsJson);
        if (Array.isArray(raw)) {
          parsedItems = raw.map((item) =>
            typeof item === "string" ? { name: item } : item
          );
        }
      } catch {
        parsedItems = [];
      }
      return {
        id: r.id,
        fileId: r.fileId,
        imageHash: r.imageHash,
        vendor: r.vendor,
        receiptDate: r.receiptDate,
        totalAmount: Number(r.totalAmount),
        items: parsedItems,
        confidence: r.confidence,
        ocrModel: r.ocrModel,
        createdAt: r.createdAt.toISOString(),
      };
    }),
    disbursements: disbursementsList.map((d) => ({
      id: d.id,
      amount: Number(d.amount),
      transferDate: d.transferDate,
      bankRef: d.bankRef,
      notes: d.notes,
      proofFileId: d.proofFileId,
      proofFileName: d.proofFile?.originalName ?? null,
      recordedByName: d.recordedByName,
      onChainTxSignature: d.onChainTxSignature,
      createdAt: d.createdAt.toISOString(),
    })),
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
  };
}
