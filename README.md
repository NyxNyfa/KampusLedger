# KampusLedger

**Notarasi integritas dokumen LPJ ormawa di Solana Devnet, dengan asistensi AI untuk validasi proposal dan ekstraksi nota belanja.**

KampusLedger membantu pengurus Unit Kegiatan Mahasiswa (UKM) dan staf Kemahasiswaan menghilangkan risiko manipulasi dokumen Laporan Pertanggungjawaban (LPJ): berkas disimpan off-chain, sedangkan **hash SHA-256 + metadata kegiatan dicatat permanen di Solana Devnet**. Auditor Musker dapat memverifikasi keaslian dokumen secara independen lewat portal publik, tanpa perlu dompet kripto.

> Prototipe MVP **Modul 1**. Jaringan target: **Solana Devnet**. Data demo sintetis (tidak ada identitas/rekening riil).

---

## 1. Fitur (MVP Scope)

| Kode | Fitur | Implementasi |
|------|-------|--------------|
| **F-01** | Asistensi AI: validasi template proposal (Bab pendahuluan, susunan panitia, RAB) + ekstraksi nota belanja (vendor, tanggal, item, nominal) + rekap otomatis sisa saldo | `shared/proposal-validate.js`, `web/lib/ocr.js`, `shared/pdf-text.js`, `shared/receipt-parse.js` — 100% di browser |
| **F-02** | Pencatatan penyaluran dana + bukti transfer + **penguncian nominal** (penolakan bila melebihi plafon RAB tanpa konfirmasi admin) | `server/api.js` (`POST /api/activities/:id/disbursement`) |
| **F-03** | Manajemen status bertingkat `DRAFT → SUBMITTED → APPROVED → DISBURSED → LPJ_SUBMITTED → FINALIZED` (+ `REVISION_REQUESTED`), dengan guard: LPJ tidak bisa diajukan sebelum dana cair | `shared/workflow.js` |
| **F-04** | Notarisasi `doc_hash`/CID/nominal/signer/timestamp ke akun program Solana | `contracts/programs/kampus-ledger/src/lib.rs` + `server/adapters/` |
| **F-05** | Portal audit publik: cari per ID kegiatan, unggah PDF → hitung SHA-256 di klien → bandingkan dengan on-chain → badge **Valid / Tampered** | `web/views/audit.js`, `POST /api/audit/verify` |

### Ancaman & mitigasi (PRD §8.2)

| Kode | Ancaman | Mitigasi |
|------|---------|----------|
| **T-01** | Mutasi status oleh aktor tidak sah | Program Solana wajib penanda tangan == `config.authority` (`require_keys_eq!`); server memisahkan peran |
| **T-02** | Replay nota belanja di dua kegiatan | Hash biner tiap foto nota diindeks server; berkas duplikat dari kegiatan lain ditolak (`DUPLICATE_RECEIPT`) |
| **T-03** | Dokumen diubah setelah pengesahan | Portal menghitung ulang hash secara deterministik di browser; perubahan 1 bit → gagal verifikasi |
| **UU PDP** | PII (NIM, rekening, telepon, tanda tangan) | Semua PII off-chain; mesin AI mendeteksi & **menyamarkan** koordinat kata PII pada canvas sebelum berkas disimpan (`web/lib/image.js`) |

---

## 2. Arsitektur

```
                        ┌─────────────────────────── BROWSER (UKM / KEMAHASISWAAN / AUDITOR)
                        │  • hashing SHA-256 (WebCrypto)  • ekstraksi PDF & OCR   • redaksi PII
                        │  • UI mobile-first tanpa framework (ES modules + CSS)
                        └───────────────┬───────────────────────┬──────────────────────
                                        │ fetch (REST/JSON)      │ berkas (base64)
                                        ▼                       ▼
┌────────────────────────────────────────────────────────────────────────────────────┐
│ SERVER NODE (tanpa dependensi)  server/                                            │
│  • REST API + state machine (server/api.js)                                        │
│  • Penyimpanan content-addressed (server/store.js)                                 │
│  ┌────────────────────────┐   ┌────────────────────────────────────────────────┐   │
│  │ LEDGER_MODE=simulation │   │ LEDGER_MODE=devnet (opsional, npm install)     │   │
│  │  mirror akun on-chain  │   │  @solana/web3.js + instruksi Anchor manual      │   │
│  └────────────────────────┘   └───────────────────────┬────────────────────────┘   │
└─────────────────────────────────────────────────────────┼──────────────────────────┘
                                                          ▼
                                      ┌───────────────────────────────────────┐
                                      │  SOLANA DEVNET — program kampus_ledger  │
                                      │  PDA ["ledger", activity_id]           │
                                      │  activity_id · doc_hash · amount ·      │
                                      │  status · verifier_pubkey · timestamp · │
                                      │  metadata_cid                          │
                                      └───────────────────────────────────────┘
```

**On-chain vs off-chain (PRD §7):**

* **On-chain (hanya integritas):** `activity_id`, `doc_hash [u8;32]`, `disbursed_amount`, `status`, `verifier_pubkey`, `finalized_timestamp`, `metadata_cid`.
* **Off-chain:** proposal PDF, bukti transfer, foto nota, LPJ final, seluruh data identitas mahasiswa, catatan revisi.

---

## 3. Menjalankan (tanpa instalasi dependensi)

Prasyarat: **Node.js ≥ 20.6** (diuji pada Node 24). Tidak perlu Rust, Solana CLI, maupun koneksi internet untuk mode simulasi.

```bash
# 1. masuk ke folder repositori
cd KampusLedger

# 2. jalankan server (data demo otomatis dibuat)
npm start            # atau: node server/index.js

# 3. buka browser
#    http://localhost:8787
```

Halaman pertama adalah **Portal Audit (publik)**. Untuk masuk:

| Peran | Nama tampilan contoh | Yang bisa dilakukan |
|-------|---------------------|---------------------|
| UKM | `Bendahara BEM` | Daftar 4 kegiatan demo tersedia (DRAFT, FINALIZED, dll.) |
| Kemahasiswaan | `Staf Kemahasiswaan` | Review proposal, catat dana, sahkan & notarisasi |
| Auditor / Publik | bebas | Portal audit + verifikasi hash |

### Menguji verifikasi dalam 30 detik

1. Masuk sebagai **Auditor** → pilih kegiatan `KL-2026-0001` (sudah tersahkan).
2. Klik **“Unduh berkas LPJ resmi”**, unggah kembali berkas itu di kotak verifikasi → badge hijau **“Dokumen Sah & Terverifikasi On-Chain”**.
3. Klik **“Contoh: ubah 1 byte berkas resmi dan verifikasi”** → badge merah **“Integritas Gagal: Dokumen Telah Diubah”** (demo T-03).
4. Anda juga bisa menempel hash SHA-256 atau IPFS CID (`bafkrei…`) secara manual.

---

## 4. Menjalankan pengujian end-to-end

```bash
# terminal 1
npm start

# terminal 2 (butuh server berjalan)
npm test
```

`tests/e2e.test.js` memvalidasi 21 skenario, antara lain: validasi AI proposal, konsistensi hash/CID, parser nota, guard workflow, penolakan nominal di atas plafon, duplicate-receipt (T-02), notarisasi, immutability `FINALIZED`, verifikasi **VALID**, verifikasi **TAMPERED** setelah 1 bit diubah, serta record audit bebas PII.

---

## 5. Menyalakan notarisasi Solana Devnet sungguhan

```bash
# 1. (opsional) pasang pustaka web3 — hanya diperlukan untuk devnet
npm install

# 2. build & deploy program Anchor (butuh Rust + Solana CLI + Anchor)
cd contracts
anchor build
anchor deploy --provider.cluster devnet
anchor idl init --filepath target/idl/kampus_ledger.json <PROGRAM_ID>

# 3. konfigurasi server
cd ..
cp .env.example .env
# edit .env:
#   LEDGER_MODE=devnet
#   RPC_URL=https://api.devnet.solana.com
#   PROGRAM_ID=<hasil deploy>
#   KEMAHASISWAAN_KEYPAIR=./keys/kemahasiswaan-devnet.json   # keypair otoritas

# 4. jalankan dan sahkan satu kegiatan lewat UI Kemahasiswaan ("Sahkan & Notarisasi")
npm start
```

Catatan keamanan:

* Private key **hanya** hidup di server (`.env`/berkas keypair), tidak pernah dikirim ke browser dan **tidak boleh** masuk repositori (PRD §6 & §9.2).
* Tombol notarisasi menghubungi program lewat `POST /api/activities/:id/notarize`; akun `Config` PDA menyimpan otoritas Kemahasiswaan, sehingga transaksi mentah dari pihak lain akan ditolak program (T-01).
* Program memakai akun PDA `seeds = ["ledger", activity_id]` sehingga tidak ada konflik akun antar kegiatan.

Perintah yang dieksekusi urut: `initialize_config` → `init_ledger` → `approve_ledger` → `record_disbursement` → `submit_lpj` → `notarize_lpj`.

---

## 6. Struktur repositori

```
KampusLedger/
├── PRD.md                          Dokumen kebutuhan produk (sumber kebenaran)
├── README.md                       Berkas ini
├── package.json                    Skrip start/test (tanpa dependensi runtime)
├── .env.example                    Template konfigurasi (tanpa secret)
├── contracts/                      Program Solana (Anchor, Rust)
│   ├── Anchor.toml
│   └── programs/kampus-ledger/src/lib.rs
├── server/                         Backend Node (ESM, tanpa dependensi)
│   ├── index.js  api.js  http.js  config.js  store.js  seed.js
│   └── adapters/                   ledger-sim.js · ledger-devnet.js · borsh.js · ledger.js
├── shared/                         Logika murni dipakai browser & server
│   ├── workflow.js  digest.js  multihash.js  pdf-text.js  pdfgen.js
│   ├── proposal-validate.js  receipt-parse.js  base58.js  money.js  pnggen.js
├── web/                            Frontend (ES modules + CSS, tanpa framework)
│   ├── index.html  styles.css  app.js
│   ├── lib/                        api.js  ui.js  ocr.js  image.js  sample.js
│   └── views/                      login.js  ukm.js  kemas.js  audit.js
└── tests/e2e.test.js               Pengujian end-to-end
```

---

## 7. Catatan teknis

* **Hashing di klien.** `WebCrypto SHA-256` pada berkas hingga 25 MB (< 1 detik); verifikasi penuh (hash + RPC) < 3 detik sesuai PRD §6.
* **OCR.** Tesseract.js dimuat *lazy* dari CDN ketika pertama kali dibutuhkan. Jika offline/CDN gagal, UI jatuh ke **mode penyesuaian manual** dengan indikator peringatan (sesuai acceptance criteria F-01), plus deteksi bukur/resolusi gelap secara lokal.
* **CID.** `CIDv1` (raw + multihash sha2-256) dihitung sendiri di `shared/multihash.js` sehingga auditor dapat memasukkan `bafkrei…` maupun hex.
* **Ekstraksi teks PDF.** Parser mandiri (`shared/pdf-text.js`) menangani stream `FlateDecode` (via `DecompressionStream`) maupun stream biasa, dan mendeteksi PDF hasil pindai.
* **Sesi.** Sesi demo disimpan di `sessionStorage` browser; server menjaga token di memori. Restart server mengakhiri sesi (UI otomatis mengarahkan ke halaman masuk).
* **Data.** Metadata di `server/data/db.json`; berkas di `server/data/files/<2-hex>/<sha256>`. `POST /api/admin/reset` mengembalikan data demo ke kondisi awal.
