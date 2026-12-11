import crypto from "node:crypto";

export interface IpfsPinResult {
  cid: string;
  sha256Hex: string;
  sizeBytes: number;
  provider: "pinata" | "kubo";
  gatewayUrl: string;
}

export async function pinBufferToIpfs(
  fileBuffer: Buffer,
  filename: string,
  mimeType = "application/pdf"
): Promise<IpfsPinResult> {
  const sha256Hex = crypto.createHash("sha256").update(fileBuffer).digest("hex");
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_") || "document.pdf";

  const pinataJwt = process.env.PINATA_JWT?.trim();
  if (pinataJwt) {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
    formData.append("file", blob, safeName);

    const pinRes = await fetch(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${pinataJwt}`,
        },
        body: formData,
        signal: AbortSignal.timeout(30_000),
      }
    );

    if (!pinRes.ok) {
      const errText = await pinRes.text().catch(() => "");
      throw new Error(
        `Pinata IPFS menolak unggahan (HTTP ${pinRes.status}): ${errText.slice(0, 200)}`
      );
    }

    const pinJson = (await pinRes.json()) as { IpfsHash?: string };
    if (!pinJson.IpfsHash) {
      throw new Error("Pinata IPFS tidak mengembalikan IpfsHash/CID.");
    }

    const gatewayBase = (
      process.env.PINATA_GATEWAY_URL || "https://gateway.pinata.cloud/ipfs"
    ).replace(/\/$/, "");

    return {
      cid: pinJson.IpfsHash,
      sha256Hex,
      sizeBytes: fileBuffer.length,
      provider: "pinata",
      gatewayUrl: `${gatewayBase}/${pinJson.IpfsHash}`,
    };
  }

  const kuboApiUrl = (
    process.env.IPFS_API_URL || "http://127.0.0.1:5001"
  ).replace(/\/$/, "");
  const kuboGatewayBase = (
    process.env.IPFS_GATEWAY_URL || "http://127.0.0.1:8081"
  ).replace(/\/$/, "");

  const formData = new FormData();
  const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
  formData.append("file", blob, safeName);

  const kuboRes = await fetch(
    `${kuboApiUrl}/api/v0/add?pin=true&cid-version=1`,
    {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(20_000),
    }
  );

  if (!kuboRes.ok) {
    const errText = await kuboRes.text().catch(() => "");
    throw new Error(
      `Node Kubo IPFS (${kuboApiUrl}) gagal memin berkas (HTTP ${kuboRes.status}): ${errText.slice(0, 200)}`
    );
  }

  const rawText = await kuboRes.text();
  const lastLine = rawText
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .pop();
  if (!lastLine) {
    throw new Error("Respons kosong dari node Kubo IPFS.");
  }

  const kuboJson = JSON.parse(lastLine) as { Hash?: string };
  if (!kuboJson.Hash) {
    throw new Error("Node Kubo IPFS tidak mengembalikan CID (Hash).");
  }

  return {
    cid: kuboJson.Hash,
    sha256Hex,
    sizeBytes: fileBuffer.length,
    provider: "kubo",
    gatewayUrl: `${kuboGatewayBase}/ipfs/${kuboJson.Hash}`,
  };
}
