# Implementation Plan: KampusLedger Production (Zero Demo, 5 Peran, PostgreSQL + IPFS + Editorial Calm UI)

## Overview
Mengubah **KampusLedger** dari prototipe berdata statis/fallback menjadi sistem **production-ready 100% nyata tanpa data demo, tanpa mockup, dan tanpa fallback palsu**. Seluruh data (pengguna, pengajuan kegiatan, proposal PDF, nota belanja, bukti transfer, log audit) disimpan di **PostgreSQL** via **Prisma ORM**, berkas LPJ final dipin ke **IPFS nyata** (node Kubo lokal di Docker atau Pinata Cloud), ekstraksi nota memanggil **Google Gemini Vision API** secara ketat (*fail-fast* 503 bila belum dikonfigurasi), dan antarmuka didesain ulang bergaya **Editorial Calm** (mengacu pada referensi *FIELD NOTES*) menggunakan palet biru tenang `#1B365D`, `#005A9C`, `#60C1E5`, `#A0E0EF` serta divalidasi dengan `taste-skill`.

---

## Architecture Decisions (Hasil `/grill-me`)

1. **Database & ORM:** **Prisma ORM + PostgreSQL 16** (`kampusledger-postgres`). Menghapus total `src/lib/activities.ts`, `server/data/disbursements.json`, akun hardcoded di `src/lib/auth/users.ts`, serta cache in-memory hash nota.
2. **5 Peran & Pemisahan Kewenangan (Segregation of Duties):**
   - **Admin Universitas (`/admin`):** Mengelola seluruh akun institusi (buat/nonaktifkan/reset sandi akun Ormawa & Biro Keuangan, lihat status wallet Kemahasiswaan & audit log). Di-bootstrap sekali via CLI `npm run admin:bootstrap` (membaca env atau input interaktif, nol sandi hardcoded).
   - **Ormawa (`/ormawa`):** Login email + sandi (0 wallet). Mengajukan kegiatan baru + unggah Proposal PDF, merevisi proposal bila diminta, mengunggah & memindai foto nota belanja nyata (JPG/PNG), dan mengunggah berkas LPJ final (PDF).
   - **Keuangan (`/keuangan`):** Login email + sandi Biro Keuangan. Memverifikasi plafon RAB (guard F-02) dan mencatat transfer bank beserta unggahan bukti transfer (PDF/JPG).
   - **Kemahasiswaan (`/kemahasiswaan`):** Login **Phantom Wallet (SIWS Ed25519)**. Meninjau proposal (Setujui → `init_ledger` + `approve_ledger` on-chain, atau Minta Revisi dengan catatan), mengunci nominal pencairan on-chain (`record_disbursement`), dan menotarisasi LPJ final ke IPFS + Solana (`notarize_lpj` → `FINALIZED`).
   - **User Publik / Transparansi (`/`):** Tanpa login & tanpa wallet. Melihat ringkasan & tabel transparansi seluruh kegiatan dari PostgreSQL + Solana PDA, serta mengaudit berkas PDF LPJ secara deterministik di browser (SHA-256).
3. **Zero Mock / Zero Fallback Policy:**
   - **IPFS:** Menambahkan service `ipfs` (`ipfs/kubo:v0.30.0`) di `docker-compose.yml` (atau Pinata Cloud bila `PINATA_JWT` diisi). Jika keduanya tidak terjangkau, kembalikan `503 SERVICE_UNAVAILABLE` (tidak ada CID lokal palsu).
   - **OCR Vision:** Wajib memanggil Google Gemini Vision API nyata (`GEMINI_API_KEY`). Jika env kosong atau API gagal, kembalikan `503 SERVICE_UNAVAILABLE` dengan pesan konfigurasi yang jelas (tidak ada parser heuristik palsu).
   - **Berkas Privat:** Proposal PDF, foto nota mentah, dan bukti transfer disimpan *content-addressed* pada volume `DATA_DIR/uploads` dengan metadata di tabel `StoredFile` PostgreSQL dan hanya dapat diunduh lewat endpoint berotorisasi `GET /api/files/[id]`.
4. **Tema Visual Editorial Calm + Palet `#1B365D`, `#005A9C`, `#60C1E5`, `#A0E0EF`:**
   - Latar tenang off-white (`#F7F9FB`), permukaan sekunder sangat halus (`#EEF5F9` / tint `#A0E0EF` 16%), garis pemisah hairline 1px (`rgba(27, 54, 93, 0.11)`), tanpa kartu kotak berat dan tanpa shadow diam.
   - Teks utama `#1B365D` (navy tenang, kontras nyaman), teks sekunder `#526A85` (≥ 4.5:1 WCAG AA), aksen primer `#005A9C`, progress & indikator halus `#60C1E5` / `#A0E0EF`.
   - Tipografi: `Plus Jakarta Sans` (body/UI/angka `tabular-nums`) + `Newsreader` (serif italic untuk aksen judul editorial ala *FIELD NOTES*) + `JetBrains Mono` khusus hash/PDA/ID.
   - Divalidasi dengan `taste-skill` (`lint.mjs --app` + `inspect.mjs --app` bila browser tersedia).

---

## Dependency Graph

```
Prisma Schema + PostgreSQL + Kubo IPFS (Docker)
    │
    ├── File Storage Service (DATA_DIR/uploads + StoredFile)
    ├── Auth & RBAC 5 Peran (Prisma User + CLI admin:bootstrap)
    │       │
    │       ├── Admin Universitas Slice (API /api/admin/users + UI /admin)
    │       ├── Proposal & Revision Slice (API /api/activities + Ormawa & Kemahasiswaan)
    │       ├── Disbursement Slice (API /api/disbursements + Keuangan & Kemahasiswaan)
    │       ├── Receipt OCR Slice (API /api/ocr/receipt strict Gemini + DB unique hash)
    │       └── Final LPJ + IPFS + Notarization Slice (Kubo/Pinata + Solana Anchor)
    │
    └── Editorial Calm Design System (tokens, typography, shell, 5 role pages + Public /)
            │
            └── Validation (taste-skill lint/inspect + build + E2E production smoke)
```

---

## Task List

### Phase 1: Infrastructure, Prisma Schema & File Storage
- [ ] **Task 1:** Setup Prisma ORM, schema PostgreSQL lengkap, dan migrasi awal
- [ ] **Task 2:** Tambahkan node Kubo IPFS ke Docker Compose & hapus fallback IPFS palsu
- [ ] **Task 3:** Layanan penyimpanan berkas privat (`StoredFile`) & endpoint unduh berotorisasi

### Checkpoint 1: Foundation
- [ ] `npx prisma migrate deploy` sukses pada `kampusledger-postgres`
- [ ] Container `kampusledger-ipfs` dan `kampusledger-solana` berstatus `healthy`
- [ ] Build TypeScript bersih

### Phase 2: Auth 5 Peran & Admin Universitas
- [ ] **Task 4:** Migrasi autentikasi ke PostgreSQL (5 peran) & CLI `npm run admin:bootstrap`
- [ ] **Task 5:** API & UI Manajemen Akun Admin Universitas (`/admin`, `/api/admin/users`)
- [ ] **Task 6:** Bersihkan halaman `/masuk` (hapus seluruh akun demo, tambah dukungan role `admin`)

### Checkpoint 2: Auth & Provisioning
- [ ] Bootstrap admin via CLI berhasil, login `/admin` membuat akun Ormawa & Keuangan nyata di PostgreSQL
- [ ] Tidak ada lagi akun atau kata sandi hardcoded di seluruh `src/`

### Phase 3: End-to-End Activity, Proposal, Keuangan & Strict Gemini OCR
- [ ] **Task 7:** API & UI Pengajuan Kegiatan + Unggah Proposal PDF (Ormawa) dan Review/Revisi/Approve On-Chain (Kemahasiswaan)
- [ ] **Task 8:** Migrasi Pencairan Biro Keuangan ke PostgreSQL + Unggah Bukti Transfer Nyata (`/keuangan`)
- [ ] **Task 9:** Migrasi Nota Belanja ke PostgreSQL + Unggah Foto Nyata + Strict Gemini Vision (zero heuristic fallback)
- [ ] **Task 10:** Unggah LPJ Final (Ormawa) + Pinning IPFS Nyata + Notarisasi On-Chain (Kemahasiswaan)

### Checkpoint 3: Core Production Flow
- [ ] Seluruh data statis `src/lib/activities.ts` dan `server/data/disbursements.json` terhapus
- [ ] Alur nyata end-to-end berjalan dari 0 data di PostgreSQL hingga `FINALIZED` di Solana

### Phase 4: Editorial Calm UI Redesign & Validation
- [ ] **Task 11:** Design System Editorial Calm (`#1B365D`, `#005A9C`, `#60C1E5`, `#A0E0EF`, Plus Jakarta Sans + Newsreader) & Shell Navbar/Footer
- [ ] **Task 12:** Poles tampilan seluruh halaman (`/`, `/masuk`, `/admin`, `/ormawa`, `/keuangan`, `/kemahasiswaan`) bergaya *FIELD NOTES*
- [ ] **Task 13:** Validasi `taste-skill` (`lint.mjs --app`), E2E production test, dan pembaruan dokumentasi (`PRD_v2.md`, `DEPLOYMENT.md`)

### Checkpoint 4: Production Release Ready
- [ ] `taste-skill` linter 0 FAIL
- [ ] `npm run build` lulus tanpa error/warning
- [ ] E2E test 5 peran lulus penuh di localnet + PostgreSQL + Kubo IPFS, lalu reset bersih

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Prisma `postinstall` / binary engine di Windows & Docker Alpine | High | Tambahkan `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` pada `prisma/schema.prisma`. |
| Kontainer Kubo IPFS gagal pull atau port 8080/5001 bentrok di host | Med | Bind port host lewat env `${IPFS_API_PORT:-5001}` & `${IPFS_GATEWAY_PORT:-8081}` agar tidak bentrok dengan layanan lain. |
| Pengujian OCR tanpa `GEMINI_API_KEY` mengembalikan 503 | Med | Sesuai prinsip *zero mock fallback*: smoke test memverifikasi respons `503 SERVICE_UNAVAILABLE` yang jujur saat key belum diisi, dan memverifikasi ekstraksi penuh saat key diisi. |
| Penghapusan `activities.ts` memecah impor lama | Low | Ganti semua referensi dengan query Prisma/API `/api/activities` dan pastikan `npm run build` lolos type-check. |
