import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { Keypair, Transaction } from "@solana/web3.js";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function req(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.cookie) headers["Cookie"] = opts.cookie;
  if (opts.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const json = await res.json().catch(() => null);
  return { status: res.status, json, setCookies };
}

function extractCookieHeader(setCookies) {
  return setCookies
    .map((c) => c.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

function signMessageEd25519(keypair, message) {
  // Build PKCS#8 DER for 32-byte Ed25519 seed (RFC 8410)
  const seed = Buffer.from(keypair.secretKey.subarray(0, 32));
  const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  const privKey = crypto.createPrivateKey({
    key: Buffer.concat([pkcs8Prefix, seed]),
    format: "der",
    type: "pkcs8",
  });
  const sig = crypto.sign(null, Buffer.from(message, "utf8"), privKey);
  return sig.toString("base64");
}

function makeMinimalPdfBase64(tag) {
  const content = `%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\n% ${tag} ${Date.now()}\n%%EOF\n`;
  return `data:application/pdf;base64,${Buffer.from(content, "utf8").toString("base64")}`;
}

async function main() {
  console.log(`[smoke] Target: ${BASE_URL}`);

  // 0. Health check
  const statusRes = await req("/api/solana/status");
  assert(statusRes.status === 200 && statusRes.json?.ok, "GET /api/solana/status harus 200 ok");
  assert(statusRes.json.data.programDeployed === true, "Solana Localnet program harus deployed & executable");
  console.log("[1/9] Solana Localnet RPC & program healthy:", statusRes.json.data.programId);

  // 1. Bootstrap Admin Universitas via CLI (zero hardcoded password in app)
  const runId = crypto.randomBytes(4).toString("hex");
  const adminEmail = `admin.${runId}@kampus.test`;
  const adminPass = `Adm!nProd#${runId}99`;
  execFileSync("node", ["scripts/admin-bootstrap.mjs"], {
    env: {
      ...process.env,
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: adminPass,
      ADMIN_NAME: "Admin Smoke Test",
      ADMIN_ORG: "PTI Universitas",
    },
    stdio: "inherit",
  });

  // 2. Admin Login & Provision Ormawa + Keuangan
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: { method: "credentials", expectedRole: "admin", email: adminEmail, password: adminPass },
  });
  assert(adminLogin.status === 200 && adminLogin.json?.ok, "Login Admin harus berhasil");
  const adminCookie = extractCookieHeader(adminLogin.setCookies);

  const ormawaEmail = `hmif.${runId}@kampus.test`;
  const ormawaPass = `Ormawa#${runId}88`;
  const keuEmail = `keu.${runId}@kampus.test`;
  const keuPass = `Keuangan#${runId}77`;

  const mkOrmawa = await req("/api/admin/users", {
    method: "POST",
    cookie: adminCookie,
    body: {
      email: ormawaEmail,
      password: ormawaPass,
      role: "ormawa",
      name: "Bendahara HMIF",
      organization: "HMIF",
    },
  });
  assert(mkOrmawa.status === 201 && mkOrmawa.json?.ok, "Admin buat akun Ormawa harus 201");

  const mkKeu = await req("/api/admin/users", {
    method: "POST",
    cookie: adminCookie,
    body: {
      email: keuEmail,
      password: keuPass,
      role: "keuangan",
      name: "Staf Biro Keuangan",
      organization: "Biro Keuangan",
    },
  });
  assert(mkKeu.status === 201 && mkKeu.json?.ok, "Admin buat akun Keuangan harus 201");
  console.log("[2/9] Admin Universitas bootstrap & provisioning Ormawa/Keuangan PASS");

  // 3. Ormawa Login & Submit Proposal + PDF
  const ormawaLogin = await req("/api/auth/login", {
    method: "POST",
    body: { method: "credentials", expectedRole: "ormawa", email: ormawaEmail, password: ormawaPass },
  });
  assert(ormawaLogin.status === 200, "Login Ormawa harus berhasil");
  const ormawaCookie = extractCookieHeader(ormawaLogin.setCookies);

  const createAct = await req("/api/activities", {
    method: "POST",
    cookie: ormawaCookie,
    body: {
      title: `Musyawarah Kerja HMIF ${runId}`,
      description: "Kegiatan musyawarah kerja tahunan dan pengesahan program kerja HMIF.",
      fiscalYear: 2026,
      budgetRequested: 12000000,
      proposalBase64: makeMinimalPdfBase64("proposal-v1"),
      proposalFilename: "proposal-musker.pdf",
    },
  });
  assert(createAct.status === 201 && createAct.json?.ok, `Pengajuan kegiatan gagal: ${JSON.stringify(createAct.json)}`);
  const activity = createAct.json.data.activity;
  assert(activity.status === "SUBMITTED", "Status awal harus SUBMITTED");
  assert(activity.proposalFile?.id, "proposalFile harus tersimpan");

  // Verify public Explorer direct read-only file access (internal campus transparency)
  const pubFile = await fetch(`${BASE_URL}/api/files/${activity.proposalFile.id}`);
  assert(pubFile.status === 200, "Explorer publik harus dapat membuka Proposal PDF (200)");
  console.log(`[3/9] Ormawa submit proposal #${activity.activityIdNumber} & Public Explorer StoredFile PASS`);

  // 4. Kemahasiswaan SIWS Login (Ed25519): unregistered wallet -> 403, then Admin registers wallet -> 200
  const kemKp = Keypair.generate();
  const nonceRes1 = await req("/api/auth/nonce", { method: "POST" });
  assert(nonceRes1.status === 200 && nonceRes1.json?.ok, "POST /api/auth/nonce harus 200");
  const nonceCookie1 = extractCookieHeader(nonceRes1.setCookies);
  const siwsMessage1 = nonceRes1.json.data.message;
  const siwsSig1 = signMessageEd25519(kemKp, siwsMessage1);

  const rejectedWallet = await req("/api/auth/login", {
    method: "POST",
    cookie: nonceCookie1,
    body: {
      method: "solana",
      publicKey: kemKp.publicKey.toBase58(),
      message: siwsMessage1,
      signatureBase64: siwsSig1,
    },
  });
  assert(
    rejectedWallet.status === 403 &&
      rejectedWallet.json?.error?.details?.reason === "WALLET_NOT_REGISTERED",
    `Wallet belum terdaftar wajib ditolak 403 WALLET_NOT_REGISTERED, dapat ${rejectedWallet.status}`
  );

  // Admin registers official Kemahasiswaan wallet
  const regWallet = await req("/api/admin/users", {
    method: "POST",
    cookie: adminCookie,
    body: {
      role: "kemahasiswaan",
      name: "Verifikator Kemahasiswaan",
      organization: "Direktorat Kemahasiswaan",
      walletAddress: kemKp.publicKey.toBase58(),
    },
  });
  assert(regWallet.status === 201 && regWallet.json?.ok, `Admin daftar wallet Kemahasiswaan gagal: ${JSON.stringify(regWallet.json)}`);

  const nonceRes = await req("/api/auth/nonce", { method: "POST" });
  assert(nonceRes.status === 200 && nonceRes.json?.ok, "POST /api/auth/nonce kedua harus 200");
  const nonceCookie = extractCookieHeader(nonceRes.setCookies);
  const siwsMessage = nonceRes.json.data.message;
  const siwsSig = signMessageEd25519(kemKp, siwsMessage);

  const kemLogin = await req("/api/auth/login", {
    method: "POST",
    cookie: nonceCookie,
    body: {
      method: "solana",
      publicKey: kemKp.publicKey.toBase58(),
      message: siwsMessage,
      signatureBase64: siwsSig,
    },
  });
  assert(kemLogin.status === 200 && kemLogin.json?.ok, `Login SIWS Kemahasiswaan gagal: ${JSON.stringify(kemLogin.json)}`);
  const kemCookie = extractCookieHeader(kemLogin.setCookies);

  async function signAndSponsor(transactionBase64) {
    const tx = Transaction.from(Buffer.from(transactionBase64, "base64"));
    tx.partialSign(kemKp);
    const signedTxBase64 = tx.serialize({ requireAllSignatures: false }).toString("base64");
    const sp = await req("/api/tx/sponsor", {
      method: "POST",
      cookie: kemCookie,
      body: { signedTxBase64 },
    });
    assert(sp.status === 200 && sp.json?.ok, `Sponsor tx gagal: ${JSON.stringify(sp.json)}`);
    return sp.json.data.txSignature;
  }

  // Bootstrap config if uninitialized
  const boot = await req("/api/solana/bootstrap", {
    method: "POST",
    cookie: kemCookie,
    body: { authorityPubkey: kemKp.publicKey.toBase58() },
  });
  assert(boot.status === 200 || boot.status === 409, `Bootstrap gagal: ${JSON.stringify(boot.json)}`);

  // Request Revision -> Ormawa revises -> Approve On-Chain
  const revReq = await req(`/api/activities/${activity.id}/review`, {
    method: "POST",
    cookie: kemCookie,
    body: { decision: "request_revision", revisionNotes: "Mohon perjelas rincian konsumsi peserta." },
  });
  assert(revReq.status === 200 && revReq.json.data.activity.status === "REVISION_REQUESTED", "Request revision harus berhasil");

  const revPatch = await req(`/api/activities/${activity.id}`, {
    method: "PATCH",
    cookie: ormawaCookie,
    body: {
      description: "Kegiatan musyawarah kerja tahunan dengan rincian konsumsi 120 peserta terlampir.",
      proposalBase64: makeMinimalPdfBase64("proposal-v2"),
      proposalFilename: "proposal-musker-revisi.pdf",
    },
  });
  assert(revPatch.status === 200 && revPatch.json.data.activity.status === "SUBMITTED", "Revisi Ormawa harus kembali SUBMITTED");

  const buildApprove = await req("/api/tx/build", {
    method: "POST",
    cookie: kemCookie,
    body: {
      action: "register_approve",
      activityId: activity.activityIdNumber,
      authorityPubkey: kemKp.publicKey.toBase58(),
    },
  });
  assert(buildApprove.status === 200 && buildApprove.json?.ok, `Build approve gagal: ${JSON.stringify(buildApprove.json)}`);
  const approveSig = await signAndSponsor(buildApprove.json.data.transactionBase64);

  const approveReview = await req(`/api/activities/${activity.id}/review`, {
    method: "POST",
    cookie: kemCookie,
    body: {
      decision: "approve",
      budgetApproved: 12000000,
      txSignature: approveSig,
      solanaPda: null,
    },
  });
  assert(approveReview.status === 200 && approveReview.json.data.activity.status === "APPROVED", "Status harus APPROVED");
  console.log("[4/9] Kemahasiswaan SIWS + Revision Loop + Approve On-Chain PASS");

  // 5. Keuangan Login + F-02 Guard + Record Disbursement with Proof
  const keuLogin = await req("/api/auth/login", {
    method: "POST",
    body: { method: "credentials", expectedRole: "keuangan", email: keuEmail, password: keuPass },
  });
  assert(keuLogin.status === 200, "Login Keuangan harus berhasil");
  const keuCookie = extractCookieHeader(keuLogin.setCookies);

  const overBudget = await req("/api/disbursements", {
    method: "POST",
    cookie: keuCookie,
    body: {
      activityId: activity.id,
      amount: 15000000,
      transferDate: "2026-11-24",
      bankReference: "BNI-OVER-001",
      overrideConfirmed: false,
    },
  });
  assert(overBudget.status === 422, "F-02 plafon guard harus menolak 422 jika melebihi plafon");

  const validDisb = await req("/api/disbursements", {
    method: "POST",
    cookie: keuCookie,
    body: {
      activityId: activity.id,
      amount: 11500000,
      transferDate: "2026-11-24",
      bankReference: `BNI-SMOKE-${runId}`,
      notes: "Pencairan penuh sesuai SK",
      proofBase64: makeMinimalPdfBase64("transfer-proof"),
      proofFilename: "bukti-transfer.pdf",
    },
  });
  assert(validDisb.status === 201 && validDisb.json?.ok, `Catat pencairan gagal: ${JSON.stringify(validDisb.json)}`);
  console.log("[5/9] Biro Keuangan F-02 guard & Disbursement PostgreSQL + Proof PASS");

  // 6. Kemahasiswaan Lock Disbursement On-Chain
  const buildDisb = await req("/api/tx/build", {
    method: "POST",
    cookie: kemCookie,
    body: {
      action: "record_disbursement",
      activityId: activity.activityIdNumber,
      authorityPubkey: kemKp.publicKey.toBase58(),
      amount: 11500000,
    },
  });
  assert(buildDisb.status === 200 && buildDisb.json?.ok, `Build record_disbursement gagal: ${JSON.stringify(buildDisb.json)}`);
  const disbSig = await signAndSponsor(buildDisb.json.data.transactionBase64);

  const confirmDisb = await req(`/api/activities/${activity.id}/review`, {
    method: "POST",
    cookie: kemCookie,
    body: { decision: "confirm_disbursement", txSignature: disbSig },
  });
  assert(confirmDisb.status === 200 && confirmDisb.json.data.activity.status === "DISBURSED", "Status harus DISBURSED");
  console.log("[6/9] Kemahasiswaan Lock Disbursement On-Chain PASS");

  // 7. Strict Gemini OCR 503 verification (if GEMINI_API_KEY unset) + Ormawa Upload LPJ Final
  if (!process.env.GEMINI_API_KEY) {
    const tinyPngB64 =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const ocrRes = await req("/api/ocr/receipt", {
      method: "POST",
      cookie: ormawaCookie,
      body: { activityId: activity.id, imageBase64: tinyPngB64, filename: "nota.png" },
    });
    assert(
      ocrRes.status === 503 && ocrRes.json?.error?.code === "SERVICE_UNAVAILABLE",
      `OCR tanpa GEMINI_API_KEY wajib 503 SERVICE_UNAVAILABLE, dapat ${ocrRes.status}`
    );
  }

  const lpjPdfB64 = makeMinimalPdfBase64("lpj-final-document");
  const uploadLpj = await req(`/api/activities/${activity.id}/lpj`, {
    method: "POST",
    cookie: ormawaCookie,
    body: { lpjBase64: lpjPdfB64, filename: "lpj-final-musker.pdf" },
  });
  assert(uploadLpj.status === 200 && uploadLpj.json.data.activity.status === "LPJ_SUBMITTED", "Upload LPJ harus LPJ_SUBMITTED");
  console.log("[7/9] Strict Gemini OCR (503 no-fallback) & Ormawa LPJ Final Upload PASS");

  // 8. Kemahasiswaan Pin LPJ to Real Kubo IPFS + Notarize On-Chain
  const pinRes = await req(`/api/activities/${activity.id}/pin-lpj`, {
    method: "POST",
    cookie: kemCookie,
  });
  assert(pinRes.status === 200 && pinRes.json?.ok, `Pin LPJ IPFS gagal: ${JSON.stringify(pinRes.json)}`);
  const { cid, sha256Hex, provider, gatewayUrl } = pinRes.json.data;
  assert(cid && sha256Hex && (provider === "kubo" || provider === "pinata"), "IPFS pin result tidak valid");

  // Verify the pinned PDF is actually retrievable from Kubo/Pinata gateway
  const gwRes = await fetch(gatewayUrl);
  assert(gwRes.ok, `IPFS gateway (${gatewayUrl}) gagal mengambil berkas ter-pin`);

  const buildNotarize = await req("/api/tx/build", {
    method: "POST",
    cookie: kemCookie,
    body: {
      action: "notarize",
      activityId: activity.activityIdNumber,
      authorityPubkey: kemKp.publicKey.toBase58(),
      docHashHex: sha256Hex,
      metadataCid: cid,
    },
  });
  assert(buildNotarize.status === 200 && buildNotarize.json?.ok, `Build notarize gagal: ${JSON.stringify(buildNotarize.json)}`);
  const notarizeSig = await signAndSponsor(buildNotarize.json.data.transactionBase64);

  const finalizeRes = await req(`/api/activities/${activity.id}/review`, {
    method: "POST",
    cookie: kemCookie,
    body: { decision: "finalize_lpj", txSignature: notarizeSig },
  });
  assert(finalizeRes.status === 200 && finalizeRes.json.data.activity.status === "FINALIZED", "Status akhir harus FINALIZED");
  console.log(`[8/9] Real IPFS Pin (${provider}: ${cid.slice(0, 14)}…) & Notarize On-Chain FINALIZED PASS`);

  // 9. Public Campus Explorer & Direct Evidence File Verification
  const pubActs = await req("/api/activities");
  assert(pubActs.status === 200 && pubActs.json?.ok, "Public GET /api/activities harus 200");
  const pubAct = pubActs.json.data.activities.find((a) => a.id === activity.id);
  assert(pubAct && pubAct.status === "FINALIZED", "Public harus melihat status FINALIZED");
  assert(pubAct.lpjIpfsCid === cid && pubAct.lpjSha256Hex === sha256Hex, "Public harus melihat CID & SHA-256 resmi");
  assert(pubAct.approveTxSignature && pubAct.disburseTxSignature && pubAct.notarizeTxSignature, "Public Explorer harus menampilkan 3 Tx Hash on-chain");
  assert(pubAct.proposalFile?.id && pubAct.lpjFile?.id && pubAct.disbursements[0]?.proofFileId, "Public Explorer harus menampilkan tautan Proposal, LPJ, & Bukti Transfer");

  const ledgerRes = await req(`/api/ledger/${activity.activityIdNumber}`);
  assert(ledgerRes.status === 200 && ledgerRes.json?.data?.exists, "On-chain PDA harus eksis");
  assert(ledgerRes.json.data.statusLabel === "FINALIZED", "On-chain PDA status harus FINALIZED");
  assert(ledgerRes.json.data.docHashHex.toLowerCase() === sha256Hex.toLowerCase(), "On-chain docHash harus cocok SHA-256");
  console.log("[9/9] Public Campus Explorer (Tx Hashes + Bound Evidence + On-Chain PDA) PASS");

  console.log("\nALL 9 PRODUCTION 5-ROLE E2E CHECKS PASSED!");
}

main().catch((err) => {
  console.error("\n[SMOKE TEST FAILED]:", err.message || err);
  process.exit(1);
});
