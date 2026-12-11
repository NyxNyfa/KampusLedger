# Task Breakdown: KampusLedger Production (Zero Demo)

---

## Phase 1: Infrastructure, Prisma Schema & File Storage

### Task 1: Setup Prisma ORM, schema PostgreSQL lengkap, dan migrasi awal
**Description:** Memasang `prisma` dan `@prisma/client`, mendefinisikan skema relasional lengkap (`User`, `Activity`, `StoredFile`, `Receipt`, `Disbursement`, `AuditLog`) di `prisma/schema.prisma`, membuat singleton Prisma client di `src/lib/db.ts`, dan menjalankan migrasi awal ke container `kampusledger-postgres`.

**Acceptance criteria:**
- [ ] `prisma/schema.prisma` mencakup model `User` (role enum: `ADMIN`, `ORMAWA`, `KEUANGAN`, `KEMAHASISWAAN`), `Activity` (numeric `activityIdNumber` autoincrement/sequence untuk PDA Solana, status workflow lengkap termasuk `REVISION_REQUESTED`), `StoredFile`, `Receipt` (unique `imageHash`), `Disbursement`, dan `AuditLog`.
- [ ] `npx prisma migrate dev --name init` berhasil membuat tabel pada PostgreSQL lokal (`localhost:5433`).
- [ ] `src/lib/db.ts` mengekspor singleton `prisma` yang aman terhadap Next.js hot-reload.

**Verification:**
- [ ] `npx prisma validate` dan `npx prisma migrate status` menunjukkan skema sinkron.
- [ ] `npx tsc --noEmit` lulus tanpa error.

**Dependencies:** None

**Files likely touched:**
- `package.json`
- `prisma/schema.prisma`
- `src/lib/db.ts`
- `.env.local`

**Estimated scope:** Medium (4 files)

---

### Task 2: Tambahkan node Kubo IPFS ke Docker Compose & hapus fallback IPFS palsu
**Description:** Menambahkan service `ipfs` (`ipfs/kubo:v0.30.0`) pada `docker-compose.yml` dan memperbarui `src/app/api/storage/ipfs/route.ts` agar melakukan pinning nyata ke Pinata Cloud (bila `PINATA_JWT` tersedia) atau Kubo RPC (`IPFS_API_URL`, default `http://127.0.0.1:5001`), serta mengembalikan `503 SERVICE_UNAVAILABLE` bila keduanya gagal (menghapus kalkulasi CID lokal tanpa pinning nyata).

**Acceptance criteria:**
- [ ] `docker-compose.yml` memiliki service `ipfs` dengan volume persisten dan healthcheck, termasuk pada skrip `localnet:up` / `localnet:down`.
- [ ] `POST /api/storage/ipfs` memin berkas nyata ke Kubo/Pinata dan mengembalikan `cid`, `sha256Hex`, `sizeBytes`, `provider` (`"pinata"` | `"kubo"`), dan `gatewayUrl`.
- [ ] Bila Kubo & Pinata tidak terjangkau, endpoint mengembalikan HTTP `503` (`SERVICE_UNAVAILABLE`) — tidak ada fallback palsu.

**Verification:**
- [ ] `docker compose up -d ipfs` → container `kampusledger-ipfs` berstatus `healthy`.
- [ ] Uji unggah ke `POST /api/storage/ipfs` mengembalikan CID valid yang dapat diambil kembali dari gateway Kubo.

**Dependencies:** Task 1

**Files likely touched:**
- `docker-compose.yml`
- `package.json`
- `src/app/api/storage/ipfs/route.ts`
- `.env.local`
- `.env.example`

**Estimated scope:** Medium (5 files)

---

### Task 3: Layanan penyimpanan berkas privat (`StoredFile`) & endpoint unduh berotorisasi
**Description:** Membangun modul penyimpanan berkas privat (`src/lib/storage/files.ts`) yang menyimpan file (proposal PDF, foto nota mentah, bukti transfer bank, PDF LPJ) secara *content-addressed* di `DATA_DIR/uploads` dan mencatat metadatanya ke tabel `StoredFile` PostgreSQL, ditambah endpoint `GET /api/files/[id]` dengan pemeriksaan otorisasi peran (mencegah kebocoran PII/UU PDP).

**Acceptance criteria:**
- [ ] Fungsi `saveUploadedFile({ buffer, originalName, mimeType, category, uploadedById })` menghitung SHA-256, menulis file ke disk, dan membuat baris `StoredFile`.
- [ ] `GET /api/files/[id]` memverifikasi sesi login dan hak akses (bukti transfer hanya untuk Keuangan/Kemahasiswaan/Admin; proposal & LPJ untuk pemilik Ormawa/Kemahasiswaan/Keuangan/Admin).
- [ ] Batas ukuran file (maks 10 MB untuk PDF, 5 MB untuk gambar) dan validasi MIME type ditegakkan di boundary.

**Verification:**
- [ ] `npx tsc --noEmit` lulus.
- [ ] Permintaan `GET /api/files/[id]` tanpa sesi ditolak `401`.

**Dependencies:** Task 1

**Files likely touched:**
- `src/lib/storage/files.ts`
- `src/app/api/files/[id]/route.ts`

**Estimated scope:** Small (2 files)

---

## Checkpoint 1: Foundation
- [ ] `kampusledger-postgres`, `kampusledger-solana`, dan `kampusledger-ipfs` semuanya `healthy`
- [ ] Migrasi Prisma terpasang bersih di PostgreSQL
- [ ] `npx tsc --noEmit` lulus tanpa error

---

## Phase 2: Auth 5 Peran & Admin Universitas

### Task 4: Migrasi autentikasi ke PostgreSQL (5 peran) & CLI `npm run admin:bootstrap`
**Description:** Menghapus seluruh akun hardcoded di `src/lib/auth/users.ts`, memigrasikan verifikasi login kredensial dan SIWS Kemahasiswaan ke tabel `User` PostgreSQL (5 peran: `admin`, `ormawa`, `keuangan`, `kemahasiswaan`, plus publik tanpa login), dan menyediakan skrip CLI `scripts/admin-bootstrap.mjs` untuk membuat akun Admin Universitas pertama tanpa sandi hardcoded di repositori.

**Acceptance criteria:**
- [ ] `UserRole` mencakup `"admin" | "ormawa" | "keuangan" | "kemahasiswaan"`.
- [ ] `POST /api/auth/login` memverifikasi akun `admin`, `ormawa`, dan `keuangan` langsung dari tabel `User` PostgreSQL (menolak akun `isActive = false`), serta menyimpan/memverifikasi wallet `kemahasiswaan` via SIWS Ed25519.
- [ ] `npm run admin:bootstrap` membuat atau memperbarui akun `ADMIN` dari env `ADMIN_EMAIL` / `ADMIN_PASSWORD` (atau argumen CLI) dengan salt acak `crypto.randomBytes(16)` + `scryptSync`.

**Verification:**
- [ ] `ADMIN_EMAIL=admin@kampus.ac.id ADMIN_PASSWORD=... npm run admin:bootstrap` berhasil membuat baris di tabel `User`.
- [ ] Tidak ada lagi kata sandi atau akun demo hardcoded di `src/lib/auth/users.ts`.

**Dependencies:** Task 1

**Files likely touched:**
- `src/lib/auth/session.ts`
- `src/lib/auth/users.ts`
- `src/app/api/auth/login/route.ts`
- `scripts/admin-bootstrap.mjs`
- `package.json`

**Estimated scope:** Medium (5 files)

---

### Task 5: API & UI Manajemen Akun Admin Universitas (`/admin`, `/api/admin/users`)
**Description:** Membangun endpoint CRUD akun khusus peran `admin` (`GET/POST /api/admin/users`, `PATCH /api/admin/users/[id]` untuk aktif/nonaktif & reset sandi, `GET /api/admin/audit-logs`) dan halaman server-guarded `/admin` beserta kliennya agar Admin Universitas dapat mengelola akun Ormawa & Biro Keuangan secara nyata.

**Acceptance criteria:**
- [ ] Semua endpoint `/api/admin/*` dilindungi `requireApiRole(["admin"])` (401 tanpa sesi, 403 untuk peran lain).
- [ ] Admin dapat membuat akun baru (`ormawa` atau `keuangan` beserta nama unit/ormawa dan kata sandi awal), menonaktifkan/mengaktifkan akun, dan mereset kata sandi.
- [ ] Setiap mutasi akun tercatat pada tabel `AuditLog`.
- [ ] Halaman `/admin` melakukan server redirect ke `/masuk?next=/admin` bila bukan `admin`.

**Verification:**
- [ ] Uji buat akun Ormawa & Keuangan lewat `/api/admin/users`, lalu verifikasi akun tersebut dapat login di `/api/auth/login`.
- [ ] Uji nonaktifkan akun → login ditolak `401`/`403`.

**Dependencies:** Task 4

**Files likely touched:**
- `src/app/api/admin/users/route.ts`
- `src/app/api/admin/users/[id]/route.ts`
- `src/app/admin/page.tsx`
- `src/components/admin/AdminClient.tsx`

**Estimated scope:** Medium (4 files)

---

### Task 6: Bersihkan halaman `/masuk` (hapus akun demo, tambah dukungan role `admin`)
**Description:** Menghapus seluruh daftar tombol cepat akun demo dan kata sandi bawaan dari `src/app/masuk/page.tsx`, memperbarui form masuk agar mendukung login kredensial institusi (`Admin Universitas`, `Ormawa`, `Biro Keuangan`) dan `Kemahasiswaan (Phantom SIWS)` secara bersih dan siap produksi.

**Acceptance criteria:**
- [ ] Tidak ada lagi `SEEDED_ORMAWA`, `SEEDED_KEUANGAN`, nilai default email/sandi terisi otomatis, atau teks sandi demo di `/masuk`.
- [ ] Login kredensial otomatis mengarahkan pengguna ke dasbor sesuai perannya (`/admin`, `/ormawa`, atau `/keuangan`) atau ke parameter `?next=...` yang sah.
- [ ] Login Phantom SIWS mengarahkan ke `/kemahasiswaan`.

**Verification:**
- [ ] `npx tsc --noEmit` lulus.
- [ ] Cek grep di `src/` memastikan nol string `ukm12345`, `keuangan12345`, `SEEDED_`.

**Dependencies:** Task 4, Task 5

**Files likely touched:**
- `src/app/masuk/page.tsx`

**Estimated scope:** Small (1 file)

---

## Checkpoint 2: Auth & Provisioning
- [ ] Admin Universitas dapat login ke `/admin` dan membuat akun Ormawa & Keuangan di PostgreSQL
- [ ] Nol akun demo/hardcoded di seluruh kode sumber `src/`

---

## Phase 3: End-to-End Activity, Proposal, Keuangan & Strict Gemini OCR

### Task 7: API & UI Pengajuan Kegiatan + Unggah Proposal PDF (Ormawa) dan Review/Revisi/Approve On-Chain (Kemahasiswaan)
**Description:** Menghapus katalog statis `src/lib/activities.ts`. Membangun API `/api/activities` (`GET` publik/terfilter, `POST` oleh Ormawa dengan unggah Proposal PDF nyata), `/api/activities/[id]/review` (oleh Kemahasiswaan untuk meminta revisi beserta catatan atau menyinkronkan status `APPROVED` pasca transaksi on-chain `register_approve`), serta memperbarui alur UI di Ormawa & Kemahasiswaan.

**Acceptance criteria:**
- [ ] Ormawa dapat mengajukan kegiatan baru (Judul, Deskripsi, Plafon RAB, file Proposal PDF nyata) yang tersimpan di PostgreSQL dengan status `SUBMITTED` dan `activityIdNumber` unik.
- [ ] Kemahasiswaan dapat mengunduh Proposal PDF, mengirim catatan `REVISION_REQUESTED` (yang bisa diperbaiki & diajukan ulang oleh Ormawa), atau menandatangani `register_approve` on-chain via Phantom untuk mengubah status ke `APPROVED`.
- [ ] File `src/lib/activities.ts` dihapus sepenuhnya.

**Verification:**
- [ ] Pengajuan kegiatan dari akun Ormawa muncul di antrean Kemahasiswaan dan tabel publik `/`.
- [ ] `npm run build` lulus tanpa referensi ke `activities.ts`.

**Dependencies:** Task 3, Task 5

**Files likely touched:**
- `src/app/api/activities/route.ts`
- `src/app/api/activities/[id]/route.ts`
- `src/app/api/activities/[id]/review/route.ts`
- `src/components/ormawa/OrmawaClient.tsx`
- `src/components/kemahasiswaan/KemahasiswaanClient.tsx`

**Estimated scope:** Medium (5 files)

---

### Task 8: Migrasi Pencairan Biro Keuangan ke PostgreSQL + Unggah Bukti Transfer Nyata (`/keuangan`)
**Description:** Menghapus `src/lib/disbursements.ts` (JSON file). Memigrasikan `GET/POST /api/disbursements` ke tabel `Disbursement` PostgreSQL dengan unggahan file bukti transfer bank (PDF/JPG) via `StoredFile`, menegakkan guard plafon RAB F-02, dan memperbarui UI `/keuangan` serta sinkronisasi on-chain `record_disbursement` oleh Kemahasiswaan.

**Acceptance criteria:**
- [ ] Biro Keuangan wajib mengunggah bukti transfer nyata (PDF/JPG), mengisi nominal, tanggal transfer, dan nomor referensi bank untuk kegiatan berstatus `APPROVED`.
- [ ] Guard F-02 menolak nominal > plafon RAB (`422`) tanpa konfirmasi override tertulis.
- [ ] Kemahasiswaan melihat bukti transfer yang diunggah Biro Keuangan dan menandatangani `record_disbursement` on-chain via Phantom; status kegiatan di PostgreSQL ikut diperbarui menjadi `DISBURSED`.

**Verification:**
- [ ] File `src/lib/disbursements.ts` dihapus.
- [ ] Bukti transfer tersimpan di PostgreSQL dan tidak membocorkan `bankReference` pada respons publik.

**Dependencies:** Task 3, Task 7

**Files likely touched:**
- `src/app/api/disbursements/route.ts`
- `src/components/keuangan/KeuanganClient.tsx`
- `src/components/kemahasiswaan/KemahasiswaanClient.tsx`

**Estimated scope:** Small (3 files)

---

### Task 9: Migrasi Nota Belanja ke PostgreSQL + Unggah Foto Nyata + Strict Gemini Vision (zero heuristic fallback)
**Description:** Menghapus `SAMPLE_RECEIPT_IMAGE`, daftar `REC-001` hardcoded, cache Map in-memory, dan parser heuristik palsu di `/api/ocr/receipt`. Mewajibkan unggahan berkas foto nota nyata (JPG/PNG) dari browser Ormawa, mengecek duplikasi hash SHA-256 pada unique constraint tabel `Receipt` PostgreSQL (T-02), dan memanggil **Google Gemini Vision API** secara ketat (mengembalikan `503 SERVICE_UNAVAILABLE` bila `GEMINI_API_KEY` belum diisi atau gagal).

**Acceptance criteria:**
- [ ] Ormawa memilih kegiatan berstatus `DISBURSED` lalu mengunggah foto nota belanja nyata (JPG/PNG ≤ 5 MB).
- [ ] `POST /api/ocr/receipt` memvalidasi hash gambar terhadap kolom unik `Receipt.imageHash` di PostgreSQL (`409 DUPLICATE_RECEIPT` bila duplikat lintas kegiatan).
- [ ] Bila `GEMINI_API_KEY` tidak ada atau API gagal, endpoint mengembalikan `503 SERVICE_UNAVAILABLE` dengan pesan operator yang jelas (nol data palsu).
- [ ] Bila ekstraksi sukses, nota tersimpan di tabel `Receipt` dan total realisasi dihitung dari baris DB nyata.

**Verification:**
- [ ] Uji tanpa `GEMINI_API_KEY` → respons `503` (jujur, tidak ada data palsu).
- [ ] Uji unggah gambar yang sama pada dua kegiatan berbeda → `409 DUPLICATE_RECEIPT`.

**Dependencies:** Task 3, Task 7

**Files likely touched:**
- `src/app/api/ocr/receipt/route.ts`
- `src/app/api/activities/[id]/receipts/route.ts`
- `src/components/ormawa/OrmawaClient.tsx`

**Estimated scope:** Small (3 files)

---

### Task 10: Unggah LPJ Final (Ormawa) + Pinning IPFS Nyata + Notarisasi On-Chain (Kemahasiswaan)
**Description:** Menambahkan endpoint `POST /api/activities/[id]/lpj` agar Ormawa dapat mengunggah berkas PDF LPJ final untuk kegiatan berstatus `DISBURSED` (mengubah status menjadi `LPJ_SUBMITTED` dan menyimpan `lpjFileId` + `lpjSha256`), sehingga Kemahasiswaan dapat meninjau PDF LPJ tersebut, meminnya ke Kubo/Pinata IPFS nyata, dan menandatangani `notarize_lpj` ke Solana (`FINALIZED`).

**Acceptance criteria:**
- [ ] Ormawa tidak dapat mengunggah LPJ sebelum status kegiatan `DISBURSED` (`409 CONFLICT` — PRD F-03 guard).
- [ ] Kemahasiswaan dapat mengunduh & meninjau LPJ yang diunggah Ormawa, lalu klik "Notarisasi Solana" yang melakukan pinning IPFS nyata + penandatanganan Phantom `notarize_lpj` + menyimpan `txSignature`, `ipfsCid`, `finalizedAt` di PostgreSQL.
- [ ] Portal Publik `/` menampilkan kegiatan dari PostgreSQL + mencocokkan langsung dengan PDA Solana.

**Verification:**
- [ ] Alur penuh Ormawa unggah LPJ → Kemahasiswaan pin IPFS & notarisasi → Portal Publik verifikasi PDF sah (`VALID`) dan uji ubah 1 byte (`TAMPERED`).

**Dependencies:** Task 2, Task 7, Task 8

**Files likely touched:**
- `src/app/api/activities/[id]/lpj/route.ts`
- `src/app/api/tx/sponsor/route.ts`
- `src/components/ormawa/OrmawaClient.tsx`
- `src/components/kemahasiswaan/KemahasiswaanClient.tsx`

**Estimated scope:** Medium (4 files)

---

## Checkpoint 3: Core Production Flow
- [ ] Nol data demo, nol fallback heuristik, nol CID palsu di seluruh codebase
- [ ] Alur lengkap 5 peran (Admin → Ormawa → Kemahasiswaan → Keuangan → Ormawa → Kemahasiswaan → Publik) berjalan 100% di atas PostgreSQL + Kubo IPFS + Solana localnet

---

## Phase 4: Editorial Calm UI Redesign & Validation

### Task 11: Design System Editorial Calm (`#1B365D`, `#005A9C`, `#60C1E5`, `#A0E0EF`) & Shell
**Description:** Mengimplementasikan sistem desain **Editorial Calm** terinspirasi referensi *FIELD NOTES* dengan kontras lembut dan profesional di `src/app/globals.css`, `src/app/layout.tsx`, `src/components/layout/Navbar.tsx`, `src/components/layout/Footer.tsx`, dan `src/components/wallet/ConnectWalletButton.tsx`.

**Acceptance criteria:**
- [ ] Token warna memakai palet yang ditetapkan: latar `#F7F9FB`, permukaan halus `#FFFFFF` / `#EFF6FA` (tint `#A0E0EF`), garis hairline `rgba(27, 54, 93, 0.11)`, teks `#1B365D`, muted `#526A85`, primary `#005A9C`, aksen bar/indikator `#60C1E5` & `#A0E0EF` (kontras teks ≥ 4.5:1 namun tidak menyilaukan).
- [ ] Tipografi memuat `Plus Jakarta Sans` + `Newsreader` (serif italic untuk aksen judul) + `JetBrains Mono` (khusus hash/ID/PDA).
- [ ] Topbar tenang tanpa kotak berat/gradien, menampilkan monogram geometris kiri, navigasi kontekstual 5 peran di tengah, status jaringan & tombol Masuk/Keluar di kanan.

**Verification:**
- [ ] `npx tsc --noEmit` lulus.
- [ ] Cek rasio kontras warna teks dan zero gradient/shadow diam.

**Dependencies:** Task 6

**Files likely touched:**
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/components/layout/Navbar.tsx`
- `src/components/layout/Footer.tsx`
- `src/components/wallet/ConnectWalletButton.tsx`

**Estimated scope:** Medium (5 files)

---

### Task 12: Poles tampilan 6 halaman utama bergaya Editorial Calm (*FIELD NOTES*)
**Description:** Merapikan layout seluruh halaman (`/`, `/masuk`, `/admin`, `/ormawa`, `/keuangan`, `/kemahasiswaan`) dengan ritme spasi lapang, pemisah garis hairline horizontal (bukan kotak kartu berat bertumpuk), angka KPI ringan & besar (`tabular-nums`), progress bar datar `#005A9C` di atas track `#A0E0EF`/30%, serta *empty state* jujur saat database masih kosong.

**Acceptance criteria:**
- [ ] Setiap halaman memiliki `h1` editorial (`Plus Jakarta Sans` + aksen `Newsreader` italic halus), 1 baris keterangan ringkas, dan garis hairline pemisah ke area kerja.
- [ ] Empty state di `/`, `/ormawa`, `/keuangan`, `/kemahasiswaan`, dan `/admin` tampil rapi dan informatif saat 0 data (tidak ada angka bohong atau placeholder).
- [ ] Responsif penuh pada desktop (1440px), tablet (768px), dan mobile (390px).

**Verification:**
- [ ] `node "C:\Users\dfn4y\.gemini\config\skills\taste-skill\scripts\lint.mjs" --app src/` → **0 FAIL**.
- [ ] `npm run build` lulus tanpa error.

**Dependencies:** Task 10, Task 11

**Files likely touched:**
- `src/app/page.tsx`
- `src/app/masuk/page.tsx`
- `src/components/admin/AdminClient.tsx`
- `src/components/ormawa/OrmawaClient.tsx`
- `src/components/keuangan/KeuanganClient.tsx`
- `src/components/kemahasiswaan/KemahasiswaanClient.tsx`

**Estimated scope:** Medium (6 files)

---

### Task 13: Validasi `taste-skill`, E2E Production Test 5 Peran & Pembaruan Dokumentasi
**Description:** Memperbarui `scripts/localnet-smoke.mjs` agar menguji seluruh alur produksi 5 peran (bootstrap Admin → buat akun Ormawa & Keuangan → pengajuan proposal PDF → revisi/approve on-chain → pencairan Keuangan + bukti transfer → kunci pencairan on-chain → OCR 503 jujur tanpa key / duplikat → unggah LPJ → Kubo IPFS pinning nyata → notarisasi Solana → audit publik), menjalankan validasi `taste-skill` (`lint.mjs` & `inspect.mjs` jika Chrome/Edge tersedia), mereset state bersih, dan memperbarui `PRD_v2.md` & `DEPLOYMENT.md`.

**Acceptance criteria:**
- [ ] `npm run localnet:smoke` lulus 100% pada PostgreSQL + Kubo IPFS + Solana localnet.
- [ ] `taste-skill` linter melaporkan **0 FAIL** (dan screenshot dicek bila browser tersedia).
- [ ] State DB + ledger Solana di-reset bersih sesudah uji, menyisakan kesiapan bootstrap Admin oleh operator.
- [ ] `PRD_v2.md` dan `DEPLOYMENT.md` mutakhir dengan 5 peran, Prisma, Kubo IPFS, dan CLI `admin:bootstrap`.

**Verification:**
- [ ] `npm run build` exit 0.
- [ ] `npm run localnet:smoke` exit 0.
- [ ] `taste-skill` lint exit 0.

**Dependencies:** Task 12

**Files likely touched:**
- `scripts/localnet-smoke.mjs`
- `PRD_v2.md`
- `DEPLOYMENT.md`

**Estimated scope:** Small (3 files)

---

## Checkpoint 4: Production Release Ready
- [ ] Semua 13 task selesai dan terverifikasi
- [ ] Aplikasi siap produksi tanpa sisa demo, mockup, maupun fallback palsu
