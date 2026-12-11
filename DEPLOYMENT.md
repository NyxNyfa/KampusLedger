# PANDUAN DEPLOYMENT & PENGATURAN PRODUKSI
## KampusLedger v2.0 — Zero Demo Production (PostgreSQL + Kubo IPFS + Solana + 5 Peran)

Dokumen ini menjelaskan cara menjalankan **KampusLedger v2.0** dalam mode produksi penuh (tanpa data demo, tanpa mockup, dan tanpa fallback palsu) baik secara lokal menggunakan Docker maupun di server produksi.

---

## 1. Menjalankan Infrastruktur Lokal via Docker

Seluruh dependensi infrastruktur (**Solana Validator**, **PostgreSQL 16**, dan **Kubo IPFS**) berjalan di Docker sehingga tidak memerlukan instalasi Rust, Solana CLI, Anchor CLI, Postgres, atau IPFS di host.

1. **Nyalakan Solana Localnet, PostgreSQL 16, dan Kubo IPFS:**
   ```bash
   npm run localnet:up
   ```
   - Solana RPC: `http://127.0.0.1:8899` (program `Gnu4SkaK25kZbeUckqGLHJZ4kEqQ5RmiaXfc1jctF22J` preloaded saat genesis)
   - PostgreSQL 16: `localhost:5433` (`kampusledger`)
   - Kubo IPFS API: `http://127.0.0.1:5001` · Gateway: `http://127.0.0.1:8081`

2. **Terapkan Migrasi Prisma ke PostgreSQL:**
   ```bash
   npm run db:migrate
   ```

3. **Inisialisasi Akun Admin Universitas Pertama (Nol Sandi Hardcoded):**
   ```bash
   npm run admin:bootstrap
   ```
   Masukkan email, nama, unit, dan kata sandi Admin Universitas (min. 10 karakter) saat diminta di terminal.

4. **Bangun & Jalankan Aplikasi Next.js:**
   ```bash
   npm run build
   npm start
   ```
   Aplikasi aktif di `http://localhost:3000`.

5. **Alur Kerja 5 Peran Produksi:**
   - **Admin Universitas (`/admin`):** Login dengan akun hasil `admin:bootstrap` → buat akun resmi untuk **Ormawa** dan **Biro Keuangan** di PostgreSQL.
   - **Ormawa (`/ormawa`):** Login email & sandi (0 wallet) → ajukan proposal kegiatan + unggah Proposal PDF, revisi bila diminta, unggah foto nota nyata untuk ekstraksi Gemini Vision, dan unggah LPJ final PDF.
   - **Kemahasiswaan (`/kemahasiswaan`):** Set Phantom Wallet ke **Solana Localnet (`http://127.0.0.1:8899`)** → login SIWS (Ed25519) → inisialisasi otoritas on-chain (sekali) → review/revisi/setujui proposal on-chain (`register_approve`), kunci pencairan on-chain (`record_disbursement`), dan pin LPJ ke IPFS + notarisasi final on-chain (`notarize_lpj` → `FINALIZED`).
   - **Biro Keuangan (`/keuangan`):** Login email & sandi → verifikasi plafon RAB (guard F-02) → catat transfer bank + unggah bukti transfer privat (PDF/JPG).
   - **User Publik (`/`):** Tanpa login & tanpa wallet → pantau transparansi anggaran dari PostgreSQL + Solana PDA dan verifikasi integritas PDF LPJ secara deterministik (`SHA-256`) di browser.

---

## 2. Konfigurasi Environment Produksi (`.env.local`)

| Variabel | Sifat | Keterangan |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Wajib** | Koneksi PostgreSQL 16 (lokal Docker: `postgresql://kampususer:kampussecret@localhost:5433/kampusledger`). |
| `SOLANA_RPC_URL` & `NEXT_PUBLIC_SOLANA_RPC_URL` | **Wajib** | RPC Solana (`http://127.0.0.1:8899` untuk localnet, atau RPC Devnet/Mainnet). |
| `PROGRAM_ID` & `NEXT_PUBLIC_PROGRAM_ID` | **Wajib** | Alamat program Anchor KampusLedger. |
| `IPFS_API_URL` / `PINATA_JWT` | **Wajib salah satu** | Jika `PINATA_JWT` diisi, sistem memin ke Pinata Cloud; jika kosong, memin ke node Kubo di `IPFS_API_URL`. Jika keduanya tidak terjangkau → HTTP `503`. |
| `GEMINI_API_KEY` | **Wajib untuk OCR Nota** | Kunci Google AI Studio untuk ekstraksi nota via Gemini Vision. Jika kosong → `/api/ocr/receipt` menolak dengan HTTP `503` (tanpa fallback palsu). |
| `TREASURY_SECRET_KEY` | **Opsional di localnet, Wajib di Devnet/Mainnet** | Keypair fee-payer relayer gasless. Di localnet dibuat otomatis dan diairdrop 100 SOL. |
| `AUTH_SESSION_SECRET` | **Disarankan di produksi** | Kunci HMAC-SHA256 untuk penandatanganan cookie sesi HttpOnly. |

---

## 3. Uji Otomatis & Pemeliharaan

- **Jalankan E2E Smoke Test 5 Peran (PostgreSQL + Kubo IPFS + Solana On-Chain):**
  ```bash
  npm run localnet:smoke
  ```
- **Reset penuh ledger Solana lokal** *(wajib setelah smoke test sebelum mengklaim authority dengan Phantom di browser)*:
  ```bash
  npm run localnet:reset
  ```
- **Hentikan container Docker sementara:**
  ```bash
  npm run localnet:down
  ```
