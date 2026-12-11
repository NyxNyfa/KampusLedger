<div align="center">
  <img src="public/brand/logo-full.png" alt="KampusLedger Logo" width="320" />

  <h1>KampusLedger</h1>
  <p>
    <strong>Platform Notarisasi Integritas Dokumen LPJ &amp; Transparansi Keuangan Organisasi Mahasiswa berbasis Solana</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-14.2-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
    <img src="https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Solana-Anchor%200.30-9945FF?style=flat-square&logo=solana&logoColor=white" alt="Solana Anchor" />
    <img src="https://img.shields.io/badge/PostgreSQL-16%20%2B%20Prisma-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL Prisma" />
    <img src="https://img.shields.io/badge/IPFS-Kubo%20%2F%20Pinata-65C2CB?style=flat-square&logo=ipfs&logoColor=white" alt="IPFS" />
    <img src="https://img.shields.io/badge/AI%20Vision-Gemini%20%2F%20OpenRouter-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="AI Vision" />
    <img src="https://img.shields.io/badge/Version-2.0.0-10B981?style=flat-square" alt="Version 2.0.0" />
  </p>

  <p>
    <a href="#ringkasan">Ringkasan</a> •
    <a href="#fitur-utama">Fitur Utama</a> •
    <a href="#arsitektur-sistem">Arsitektur</a> •
    <a href="#peran--alur-kerja">Peran &amp; Alur Kerja</a> •
    <a href="#smart-contract-solana">Smart Contract</a> •
    <a href="#memulai-cepat-docker">Memulai Cepat</a> •
    <a href="#keamanan--kepatuhan-uu-pdp">Keamanan</a>
  </p>
</div>

---

## Ringkasan

**KampusLedger v2.0** adalah platform *full-stack* penjaminan integritas keuangan dan notarisasi **Laporan Pertanggungjawaban (LPJ)** bagi Organisasi Mahasiswa (**UKM / HIMA / BEM**) serta institusi kampus.

Dengan pendekatan **Hybrid Web3**, seluruh berkas operasional (proposal, bukti transfer, foto nota, data identitas mahasiswa) tetap tersimpan secara aman di penyimpanan off-chain dan IPFS, sementara **hash kriptografis `SHA-256`, nominal pencairan, CID IPFS, penanda tangan resmi, dan stempel waktu pengesahan** dikunci secara permanen (*immutable*) ke dalam **Program Derived Account (PDA)** di blockchain **Solana**.

Auditor, Sidang Musker, DEMA/BPM, maupun masyarakat kampus dapat memverifikasi keaslian berkas PDF LPJ secara independen langsung di browser—**tanpa login dan tanpa dompet kripto**.

---

## Fitur Utama

| Modul | Kemampuan | Detail Implementasi |
| :--- | :--- | :--- |
| **AI OCR Nota Belanja** | Ekstraksi otomatis vendor, tanggal, item belanja, dan nominal total dari foto nota fisik, lengkap dengan deteksi duplikasi hash gambar (*anti-replay* **T-02**). | `POST /api/ocr/receipt` — Mendukung **OpenAI-Compatible Vision (OpenRouter / 9Router)** & **Google Gemini Vision** dengan penolakan tegas (`503`) tanpa fallback palsu. |
| **Pemisahan Kewenangan 5 Peran** | Kontrol akses ketat antara **Admin Universitas**, **Ormawa**, **Biro Keuangan**, **Kemahasiswaan**, dan **User Publik**. | Sesi `HttpOnly` bertanda tangan HMAC-SHA256 untuk peran kampus + **Sign-In With Solana (SIWS / Ed25519)** via Phantom Wallet untuk otoritas Kemahasiswaan. |
| **Gasless Sponsored Relayer** | Staf Kemahasiswaan dapat menandatangani persetujuan, penguncian dana, dan notarisasi LPJ menggunakan Phantom Wallet dengan saldo **0 SOL**. | `/api/tx/build` & `/api/tx/sponsor` — Backend *Fee-Payer Treasury* menanggung seluruh biaya gas transaksi Solana secara otomatis. |
| **Penguncian Plafon & Pencairan (F-02)** | Verifikasi plafon RAB vs nominal pencairan bank oleh Biro Keuangan beserta unggah bukti transfer privat, lalu dikunci on-chain oleh Kemahasiswaan. | `POST /api/disbursements` + instruksi `record_disbursement` di program Anchor. |
| **IPFS Pinning & Bundle PDF LPJ** | Penggabungan/pengarsipan dokumen LPJ final dan pinning otomatis ke **Kubo IPFS** lokal atau **Pinata Cloud**, menghasilkan CID persisten untuk dicatat on-chain. | `src/lib/storage/ipfs.ts`, `src/lib/pdf/bundle-lpj.ts`, `POST /api/activities/[id]/pin-lpj`. |
| **Portal Transparansi & Verifikasi Publik** | Daftar publik realisasi anggaran kegiatan + verifikasi deterministik **SHA-256** sisi klien (drag-and-drop PDF) terhadap data PDA Solana secara langsung. | `/transparansi` & `/transparansi/[id]` — Perubahan **1 bit** pada PDF otomatis terdeteksi sebagai **Tampered (T-03)**. |

---

## Arsitektur Sistem

```text
                       ┌────────────────────────────────────────────────────┐
                       │                  PENGGUNA KAMPUS                   │
                       │  Admin · Ormawa · Keuangan · Kemahasiswaan · Publik│
                       └───────────┬──────────────────────────┬─────────────┘
                                   │ Phantom Wallet (SIWS)    │ HTTPS / JSON
                                   ▼                          ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                       NEXT.JS 14 FULL-STACK APPLICATION (src/)                         │
│                                                                                        │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐  │
│  │  Frontend (React 18 · TypeScript · Tailwind CSS · Solana Wallet Adapter)         │  │
│  │  • /admin  • /ormawa  • /keuangan  • /kemahasiswaan  • /transparansi (Publik)    │  │
│  │  • WebCrypto SHA-256 Client-Side Verification (< 1 detik, tanpa wallet)          │  │
│  └────────────────────────────────────────┬─────────────────────────────────────────┘  │
│                                           ▼                                            │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐  │
│  │  API Route Handlers (src/app/api/)                                               │  │
│  │  • /api/auth/*        : Login email/sandi, SIWS nonce & sesi HttpOnly            │  │
│  │  • /api/activities/*  : State machine kegiatan, review, upload & pin LPJ         │  │
│  │  • /api/ocr/receipt   : AI Vision OCR + guard anti-replay nota (imageHash)       │  │
│  │  • /api/disbursements : Pencatatan pencairan bank & guard plafon RAB             │  │
│  │  • /api/tx/*          : Builder & Gasless Fee-Payer Relayer ke Solana            │  │
│  └──────────────────────────┬──────────────────────────────┬────────────────────────┘  │
└─────────────────────────────┼──────────────────────────────┼───────────────────────────┘
                              │                              │
                              ▼                              ▼
┌──────────────────────────────────────────┐   ┌─────────────────────────────────────────┐
│      INFRASTRUKTUR OFF-CHAIN             │   │       SOLANA BLOCKCHAIN LAYER           │
│  • PostgreSQL 16 + Prisma ORM            │   │  Program Anchor: `kampus_ledger`        │
│    (Users, Activities, Receipts,         │   │  • Config PDA: ["config"]               │
│     Disbursements, StoredFiles, AuditLog)│   │    authority (Kemahasiswaan Pubkey)     │
│  • Kubo IPFS / Pinata Cloud              │   │  • Ledger PDA: ["ledger", activity_id]  │
│    (Pinning LPJ Final -> IPFS CID)       │   │    doc_hash [u8;32] · disbursed_amount  │
│  • AI Vision API (OpenRouter / Gemini)   │   │    status · verifier_pubkey · timestamp │
│  • Private File Store (Proposal & Nota)  │   │    metadata_cid (IPFS CID)              │
└──────────────────────────────────────────┘   └─────────────────────────────────────────┘
```

### Pemisahan Data On-Chain vs Off-Chain

| Layer | Data yang Disimpan | Tujuan |
| :--- | :--- | :--- |
| **On-Chain (Solana PDA)** | `activity_id`, `doc_hash` (`SHA-256` 32-byte), `disbursed_amount`, `status`, `verifier_pubkey`, `finalized_timestamp`, `metadata_cid` (IPFS CID) | Menjamin integritas, kronologi pengesahan, dan immutabilitas dokumen tanpa mengekspos PII. |
| **Off-Chain (PostgreSQL + IPFS + Private Store)** | Proposal PDF, foto nota belanja, bukti transfer bank, data akun pengguna, catatan revisi, dan jejak `AuditLog` | Kepatuhan privasi (**UU PDP No. 27/2022**), efisiensi biaya penyimpanan, dan performa kueri institusi. |

---

## Peran & Alur Kerja

### Matriks 5 Peran Pengguna

| Peran | Rute | Metode Autentikasi | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| **Admin Universitas** | `/admin` | Email & Sandi (`admin:bootstrap`) | Mengelola akun resmi Ormawa dan Biro Keuangan di PostgreSQL (tanpa sandi hardcoded). |
| **Ormawa (UKM/HIMA/BEM)** | `/ormawa` | Email & Sandi (0 Wallet) | Mengajukan proposal + PDF, menindaklanjuti revisi, scan nota via AI OCR, dan mengunggah LPJ final. |
| **Biro Keuangan** | `/keuangan` | Email & Sandi (0 Wallet) | Memverifikasi plafon RAB, mencatat transfer bank, dan mengunggah bukti transfer privat. |
| **Kemahasiswaan** | `/kemahasiswaan` | Phantom Wallet (**SIWS Ed25519**) | Inisialisasi otoritas on-chain, menyetujui/merevisi proposal, mengunci nominal pencairan on-chain, memin LPJ ke IPFS, dan menotarisasi LPJ final (*gasless*). |
| **User Publik / Auditor** | `/` & `/transparansi` | Tanpa Login & Tanpa Wallet | Memantau transparansi anggaran kegiatan dan memverifikasi integritas berkas PDF LPJ secara langsung terhadap PDA Solana. |

### Siklus Status Kegiatan (State Machine)

```text
SUBMITTED ──(Revisi)──▶ REVISION_REQUESTED ──(Ajukan Ulang)──▶ SUBMITTED
    │
    ▼ (Kemahasiswaan: register_approve on-chain)
APPROVED
    │
    ▼ (Biro Keuangan: catat transfer bank & bukti transfer)
DISBURSEMENT_RECORDED
    │
    ▼ (Kemahasiswaan: record_disbursement on-chain)
DISBURSED
    │
    ▼ (Ormawa: scan nota AI OCR + unggah LPJ final PDF)
LPJ_SUBMITTED
    │
    ▼ (Kemahasiswaan: pin IPFS + notarize_lpj on-chain)
FINALIZED  (Terminal & Immutable)
```

---

## Smart Contract Solana

Program ditulis menggunakan **Rust & Anchor Framework (`0.30.1`)** di [`contracts/programs/kampus-ledger/src/lib.rs`](contracts/programs/kampus-ledger/src/lib.rs).

- **Program ID (Devnet / Localnet Preloaded):** `Gnu4SkaK25kZbeUckqGLHJZ4kEqQ5RmiaXfc1jctF22J`
- **Account Seeds:**
  - `Config` PDA: `seeds = [b"config"]`
  - `LedgerAccount` PDA: `seeds = [b"ledger", activity_id.to_le_bytes()]`

### Daftar Instruksi Program

| Instruksi | Penanda Tangan | Fungsi |
| :--- | :--- | :--- |
| `initialize_config` | `payer` (sekali saat bootstrap) | Mendaftarkan `authority` (public key Kemahasiswaan) pada `Config` PDA. |
| `init_ledger` | `authority` + `verifier` (relayer) | Membuat akun `LedgerAccount` PDA untuk `activity_id` dengan status awal `Draft`. |
| `approve_ledger` | `authority` | Mengubah status dari `Draft` → `Approved`. |
| `record_disbursement` | `authority` | Mengunci `disbursed_amount` (> 0) dan mengubah status → `Disbursed`. |
| `submit_lpj` | `authority` | Menandai berkas LPJ final telah diunggah (`Disbursed` → `LpjSubmitted`). |
| `notarize_lpj` | `authority` | Mengunci `doc_hash` (`[u8; 32]`), `metadata_cid`, `finalized_timestamp`, dan menetapkan status terminal `Finalized`. |

---

## Memulai Cepat (Docker)

Seluruh infrastruktur (**Solana Test Validator** dengan program preloaded, **PostgreSQL 16**, dan **Kubo IPFS**) telah dikemas dalam [`docker-compose.yml`](docker-compose.yml) sehingga Anda tidak perlu menginstal Rust, Solana CLI, Anchor, PostgreSQL, maupun IPFS secara manual di host.

### Prasyarat

- **Node.js** `>= 20.x` & **npm**
- **Docker** & **Docker Compose**
- **Phantom Wallet** *(khusus untuk login peran Kemahasiswaan)*

### 1. Kloning Repositori & Pasang Dependensi

```bash
git clone https://github.com/NyxNyfa/KampusLedger.git
cd KampusLedger
npm install
```

### 2. Konfigurasi Environment

Salin template konfigurasi ke `.env.local`:

```bash
cp .env.example .env.local
```

Sesuaikan nilai kunci AI Vision (`LLM_API_URL`/`LLM_API_KEY`/`LLM_MODEL` atau `GEMINI_API_KEY`) dan `AUTH_SESSION_SECRET` di `.env.local`.

### 3. Jalankan Infrastruktur Lokal (Solana + PostgreSQL + IPFS)

```bash
npm run localnet:up
```

Layanan yang aktif:
- **Solana Localnet RPC:** `http://127.0.0.1:8899`
- **PostgreSQL 16:** `localhost:5433` (`kampusledger`)
- **Kubo IPFS API:** `http://127.0.0.1:5001` · **Gateway:** `http://127.0.0.1:8081`

### 4. Migrasi Database & Bootstrap Admin Universitas

```bash
# Terapkan skema Prisma ke PostgreSQL
npm run db:migrate

# Buat akun Admin Universitas pertama secara interaktif (min. 10 karakter sandi)
npm run admin:bootstrap
```

### 5. Jalankan Aplikasi Next.js

```bash
# Mode pengembangan
npm run dev

# Atau mode produksi
npm run build
npm start
```

Buka **`http://localhost:3000`** di browser Anda.

> Untuk panduan deployment produksi lengkap, konfigurasi Devnet, dan operasional harian, lihat [`DEPLOYMENT.md`](DEPLOYMENT.md).

---

## Konfigurasi Environment

Lihat [`.env.example`](.env.example) untuk template lengkap:

| Variabel | Status | Deskripsi |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Wajib** | Connection string PostgreSQL 16 untuk Prisma ORM. |
| `SOLANA_RPC_URL` / `NEXT_PUBLIC_SOLANA_RPC_URL` | **Wajib** | Endpoint RPC Solana (`http://127.0.0.1:8899` untuk localnet atau RPC Devnet/Mainnet). |
| `PROGRAM_ID` / `NEXT_PUBLIC_PROGRAM_ID` | **Wajib** | Alamat program Anchor `kampus_ledger`. |
| `NEXT_PUBLIC_SOLANA_NETWORK` | **Wajib** | Jaringan target (`localnet`, `devnet`, atau `mainnet-beta`). |
| `IPFS_API_URL` & `IPFS_GATEWAY_URL` | **Wajib*** | Endpoint Kubo IPFS lokal (digunakan bila `PINATA_JWT` kosong). |
| `PINATA_JWT` | **Opsional*** | Token JWT Pinata Cloud untuk pinning IPFS terkelola. |
| `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` | **Opsional** | Endpoint Vision kompatibel OpenAI (OpenRouter / 9Router) untuk OCR nota belanja. |
| `GEMINI_API_KEY` | **Opsional** | Kunci Google AI Studio (Gemini Vision) jika `LLM_API_URL` dikosongkan. |
| `TREASURY_SECRET_KEY` | **Wajib di Devnet/Mainnet** | Keypair fee-payer relayer gasless (dibuat otomatis & diairdrop di localnet). |
| `AUTH_SESSION_SECRET` | **Disarankan** | Kunci rahasia HMAC-SHA256 penandatanganan cookie sesi `HttpOnly`. |

*\*Minimal salah satu penyedia IPFS (`PINATA_JWT` atau `IPFS_API_URL`) harus aktif.*

---

## Skrip & Pengujian

| Perintah | Kegunaan |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan Next.js (`http://localhost:3000`). |
| `npm run build` / `npm start` | Membangun dan menjalankan aplikasi dalam mode produksi. |
| `npm run localnet:up` | Menyalakan container Solana Validator, PostgreSQL 16, dan Kubo IPFS. |
| `npm run localnet:down` | Menghentikan sementara container infrastruktur Docker. |
| `npm run localnet:reset` | Mereset ledger Solana lokal secara bersih (disarankan setelah smoke test). |
| `npm run localnet:build-program` | Kompilasi smart contract Anchor di dalam Docker (tanpa perlu Rust/Anchor di host). |
| `npm run localnet:smoke` | Menjalankan **E2E Smoke Test 5 Peran** penuh (PostgreSQL + Kubo IPFS + Solana On-Chain). |
| `npm run devnet:deploy` | Mendeploy program Anchor ke **Solana Devnet**. |
| `npm run db:migrate` | Menjalankan `prisma migrate deploy` ke PostgreSQL. |
| `npm run admin:bootstrap` | Membuat akun Admin Universitas pertama secara interaktif. |

---

## Keamanan & Kepatuhan UU PDP

| ID Ancaman | Risiko | Mitigasi yang Diimplementasikan |
| :--- | :--- | :--- |
| **T-01** | Mutasi status oleh pihak tidak berwenang | Program Anchor memvalidasi `has_one = authority` pada `Config` PDA; transaksi dari signer lain otomatis ditolak di level runtime Solana. |
| **T-02** | Replay nota belanja di lebih dari satu kegiatan | Setiap foto nota dihitung hash SHA-256 (`imageHash @unique` di PostgreSQL); unggahan duplikat langsung ditolak. |
| **T-03** | Pemalsuan dokumen LPJ setelah disahkan | Status `Finalized` bersifat terminal dan permanen; portal publik menghitung ulang SHA-256 PDF di browser dan membandingkannya dengan `doc_hash` on-chain. |
| **UU PDP** | Kebocoran PII (NIM, rekening, tanda tangan, kontak) | Nol PII disimpan di blockchain; berkas sensitif tersimpan privat dengan kontrol akses berbasis peran di server. |

---

## Struktur Proyek

```text
KampusLedger/
├── contracts/                      # Smart contract Solana (Anchor / Rust)
│   ├── Anchor.toml
│   └── programs/kampus-ledger/
│       └── src/lib.rs              # Program kampus_ledger (Config & LedgerAccount PDA)
├── prisma/                         # Skema & migrasi PostgreSQL (Prisma ORM)
│   ├── schema.prisma
│   └── migrations/
├── public/brand/                   # Aset identitas visual (logo & ikon)
├── scripts/                        # Utilitas operasional & pengujian otomatis
│   ├── admin-bootstrap.mjs         # Bootstrap Admin Universitas
│   ├── localnet-smoke.mjs          # E2E Smoke Test 5 Peran
│   ├── devnet-deploy.mjs           # Skrip deploy ke Solana Devnet
│   └── db-clean-activities.mjs     # Pembersihan data kegiatan
├── src/
│   ├── app/                        # Next.js App Router (Halaman & API Route Handlers)
│   │   ├── admin/                  # Portal Admin Universitas
│   │   ├── ormawa/                 # Portal Ormawa (UKM / HIMA / BEM)
│   │   ├── keuangan/               # Portal Biro Keuangan
│   │   ├── kemahasiswaan/          # Portal Kemahasiswaan (Phantom SIWS)
│   │   ├── transparansi/           # Portal Audit & Verifikasi Publik
│   │   └── api/                    # REST API (auth, activities, ocr, disbursements, tx, storage)
│   ├── components/                 # Komponen UI modular per peran & Wallet Adapter
│   └── lib/                        # Logika inti (auth, db, pdf, solana relayer/PDA, ipfs)
├── docker-compose.yml              # Orkestrasi Solana Validator, PostgreSQL, IPFS & App
├── Dockerfile                      # Container build aplikasi Next.js produksi
├── DEPLOYMENT.md                   # Panduan deployment & operasional produksi
├── PRD_v2.md                       # Product Requirement Document v2.0
└── .env.example                    # Template variabel lingkungan
```

---

<div align="center">
  <sub>Dibangun dengan komitmen transparansi &amp; akuntabilitas keuangan organisasi mahasiswa — <strong>KampusLedger v2.0</strong></sub>
</div>
