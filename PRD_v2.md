# PRODUCT REQUIREMENT DOCUMENT (PRD) v2.0
## KampusLedger: Production-Grade Decentralized Document Notarization & Financial Integrity Platform on Solana

* **Nama Produk:** KampusLedger
* **Versi Dokumen:** 2.0 (Approved Full-Stack Production Specification)
* **Jaringan Target:** Solana Devnet & Mainnet-Beta
* **Status Dokumen:** Aligned & Approved via Engineering Interview (/grill-me)
* **Tanggal Rilis:** November 2026
* **Penulis:** Tim Arsitektur KampusLedger & Google DeepMind Antigravity

---

## 1. Visi Eksekutif & Ringkasan Keputusan Desain

KampusLedger v2.0 adalah platform penjaminan integritas keuangan dan notarisasi LPJ (Laporan Pertanggungjawaban) organisasi mahasiswa (UKM/HIMA/BEM) berbasis blockchain Solana. Sistem mengombinasikan keandalan verifikasi kriptografis on-chain dengan kemudahan pengalaman pengguna (UX) institusi pendidikan.

### Ringkasan Konsensus Arsitektur (Hasil Grill-Me Session & Pemisahan Kewenangan 4 Peran):
1. **Model 4 Peran & Pemisahan Kewenangan (Hybrid Web3):**
   * **Ormawa (UKM / HIMA / BEM):** Masuk menggunakan kredensial kampus standar tanpa dompet kripto untuk mengajukan proposal, scan nota belanja (AI OCR + anti-replay T-02), dan menyiapkan draf LPJ.
   * **Keuangan (Biro Keuangan Kampus):** Masuk menggunakan kredensial Biro Keuangan untuk memverifikasi plafon RAB dan mencatat pencairan transfer bank beserta nomor referensi (PRD F-02).
   * **Kemahasiswaan (Direktorat Kemahasiswaan):** Wajib menghubungkan **Phantom Wallet (SIWS)** resmi untuk menyetujui proposal, mengunci nominal pencairan terverifikasi ke on-chain, dan menandatangani notarisasi LPJ final ke Solana. *(Catatan roadmap Anchor v2: penambahan `finance_authority: Pubkey` terpisah pada `Config` agar Biro Keuangan dapat menandatangani instruksi `record_disbursement` langsung di on-chain.)*
   * **User Publik / Transparansi (Auditor, DEMA, Musker, Mahasiswa Umum):** Akses terbuka tanpa login dan tanpa dompet untuk memantau ringkasan transparansi anggaran seluruh kegiatan dan memverifikasi keaslian berkas PDF LPJ secara deterministik terhadap PDA Solana.
2. **Model Biaya Transaksi (Sponsored / Gasless Relayer):** Transaksi on-chain disubsidi secara *gasless* oleh server *Fee-Payer Treasury* kampus. Staf Kemahasiswaan dapat menandatangani transaksi notarisasi menggunakan Phantom dengan saldo **0 SOL**.
3. **Tech Stack Aplikasi:** **Next.js Full-Stack (App Router)** menggabungkan UI React modern (Tailwind CSS, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-phantom`, Lucide Icons) dan Backend API Routes / Server Actions dalam satu kesatuan kode yang modular.
4. **Basis Data Off-Chain:** **PostgreSQL (Docker / Supabase)** untuk pengelolaan data relasional skala institusi (identitas pengguna, status draf proposal, antrean nota belanja, dan log audit).
5. **Penyimpanan Dokumen:** **Decentralized IPFS Pinning (Pinata / Filebase)** untuk berkas LPJ final dan metadata manifest, dilengkapi mirror penyimpanan lokal/S3 untuk respons kilat.
6. **Mesin AI:** **Google Gemini Flash Vision API** untuk ekstraksi nota belanja berakurasi tinggi (JSON line items, nominal total, deteksi manipulasi) serta penyortiran data sensitif (PII redaction) sesuai UU PDP No. 27/2022.

---

## 2. Matriks Peran Pengguna & Skema Akses (Roles & Access Matrix — 4 Peran)

```
+---------------------------------------------------------------------------------------------------------------------+
| PERAN               | PERSONA KAMPUS              | METODE AKSES            | TANGGUNG JAWAB & INTERAKSI WEB3       |
+---------------------+-----------------------------+-------------------------+---------------------------------------+
| 1. Ormawa           | Bendahara / Ketua Organisasi| Kredensial Institusi    | • Unggah proposal RAB (PDF)           |
|    (UKM/HIMA/BEM)   | Mahasiswa (`/ormawa`)       | (Email Kampus + Sandi)  | • Scan nota belanja via Gemini Vision |
|                     |                             | HttpOnly Signed Cookie  | • Rekonsiliasi anggaran sisa saldo    |
|                     |                             | Tanpa Kripto / 0 Wallet | • Submit draf LPJ final               |
+---------------------+-----------------------------+-------------------------+---------------------------------------+
| 2. Keuangan         | Staf Pencairan & Bendahara  | Kredensial Institusi    | • Audit plafon RAB vs nominal cair    |
|    (Biro Keuangan)  | Biro Keuangan (`/keuangan`) | (Email Keuangan + Sandi)| • Catat transfer bank & referensi     |
|                     |                             | HttpOnly Signed Cookie  | • Kunci bukti pencairan (F-02 guard)  |
+---------------------+-----------------------------+-------------------------+---------------------------------------+
| 3. Kemahasiswaan    | Staf Verifikator & Pimpinan | Phantom Wallet Resmi    | • Review & approve proposal on-chain  |
|    (Institusi)      | Direktorat Kemahasiswaan    | Sign-In With Solana     | • Kunci pencairan on-chain (Solana)   |
|                     | (`/kemahasiswaan`)          | + Gasless Sponsored Tx  | • Menandatangani notarisasi LPJ final |
+---------------------+-----------------------------+-------------------------+---------------------------------------+
| 4. Publik /         | Mahasiswa Umum, DEMA, BPM,  | Publik Tanpa Login      | • Pantau tabel transparansi anggaran  |
|    Transparansi     | Sidang Musker (`/`)         | (Client-Side RPC Audit) | • Drag-and-drop PDF untuk verifikasi  |
|                     |                             | Tanpa Dompet Kripto     |   hash SHA-256 langsung vs PDA Solana |
+---------------------------------------------------------------------------------------------------------------------+
```

---

## 3. Arsitektur Sistem Produksi (Full-Stack Next.js + Solana)

```
                                    ┌────────────────────────────────────────────────────────┐
                                    │                     PENGGUNA KAMPUS                    │
                                    │      (UKM Browser / Kemahasiswaan Desktop / Auditor)   │
                                    └───────────────┬────────────────────────┬───────────────┘
                                                    │                        │
                                   Koneksi Phantom  │                        │ HTTP / JSON
                                   (Kemahasiswaan)  │                        │ (Semua Peran)
                                                    ▼                        ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ NEXT.JS FULL-STACK APPLICATION (src/)                                                                             │
│                                                                                                                    │
│  ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ CLIENT LAYER (React 19 / Tailwind CSS / Lucide)                                                              │  │
│  │  • Solana Wallet Adapter (@solana/wallet-adapter-react + @solana/wallet-adapter-phantom)                     │  │
│  │  • Portal Audit Musker (WebCrypto SHA-256 client-side hashing < 1s)                                          │  │
│  │  • Dashboard UKM & Kemahasiswaan                                                                             │  │
│  └────────────────────────────────────────────────┬─────────────────────────────────────────────────────────────┘  │
│                                                   │ Server Actions & Fetch                                         │
│                                                   ▼                                                                │
│  ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ SERVER API LAYER (Next.js Route Handlers /src/app/api)                                                       │  │
│  │  • /api/auth/*          : Manajemen sesi JWT / SSO Kampus                                                    │  │
│  │  • /api/ocr/receipt     : Integrasi Google Gemini 1.5/2.0 Flash Vision (Structured Output + PII Masking)   │  │
│  │  • /api/storage/ipfs    : Pinning berkas final ke Pinata / Filebase Gateway                                 │  │
│  │  • /api/tx/sponsor      : Gasless Fee-Payer Relayer (Injeksi Treasury Signature & Broadcast ke Solana)      │  │
│  │  • /api/activities/*   : State Machine CRUD & Validasi Plafon RAB                                           │  │
│  └───────────────────┬────────────────────────────────────────────────────────────────┬─────────────────────────┘  │
└──────────────────────┼────────────────────────────────────────────────────────────────┼────────────────────────────┘
                       │                                                                │
                       ▼                                                                ▼
┌──────────────────────────────────────────────┐             ┌───────────────────────────────────────────────────────┐
│        POSTGRESQL DATABASE (Off-Chain)       │             │                 EXTERNAL SERVICES                     │
│  • Tabel Users, Roles, Institutions          │             │  • Google Gemini API (Multimodal AI Vision)           │
│  • Tabel Activities, Proposals, Disbursements│             │  • Pinata / Filebase IPFS Pinning Cluster             │
│  • Tabel Receipts & Duplicate-Receipt Hashes │             │  • S3 Encrypted Backup Storage                        │
└──────────────────────────────────────────────┘             └───────────────────────────────────────────────────────┘
                                                                                        │
                                                                                        ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ SOLANA BLOCKCHAIN LAYER (Devnet / Mainnet-Beta)                                                                    │
│                                                                                                                    │
│  Program Anchor: `kampus_ledger`                                                                                   │
│                                                                                                                    │
│  ┌───────────────────────────────────────────┐         ┌────────────────────────────────────────────────────────┐  │
│  │  PDA Config: `["config"]`                 │         │  PDA Ledger: `["ledger", activity_id.to_le_bytes()]`   │  │
│  │  • authority: Pubkey (Kemahasiswaan)      │◄────────┤  • activity_id: u64                                    │  │
│  │  • fee_treasury: Pubkey (Backend Sponsor) │         │  • doc_hash: [u8; 32] (SHA-256 LPJ Final)              │  │
│  │  • bump: u8                               │         │  • disbursed_amount: u64 (Rupiah murni)                │  │
│  │                                           │         │  • status: ActivityStatus (Draft..Finalized)           │  │
│  │                                           │         │  • verifier_pubkey: Pubkey                             │  │
│  │                                           │         │  • finalized_timestamp: i64                            │  │
│  │                                           │         │  • metadata_cid: String (max 96 char IPFS CID)         │  │
│  │                                           │         │  • bump: u8                                            │  │
│  └───────────────────────────────────────────┘         └────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Pola Transaksi Bersponsor (Gasless Fee-Payer Execution Flow)

Untuk memastikan staf Kemahasiswaan tidak perlu mengelola saldo SOL pribadi:

```
[Staf Kemahasiswaan (Browser)]             [Next.js Backend Relayer]                 [Solana Cluster]
               │                                      │                                      │
               ├─ 1. Klik "Sahkan & Notarisasi"       │                                      │
               │     (Hitung SHA-256 LPJ final)       │                                      │
               │                                      │                                      │
               ├─ 2. Request Build Tx ───────────────►│                                      │
               │                                      ├─ 3. Siapkan Instruksi Anchor         │
               │                                      │     Set FeePayer = Treasury.Pubkey   │
               │                                      │     Set RecentBlockhash              │
               │◄─ 4. Kembalikan Unsigned Tx (Wire) ──┤                                      │
               │                                      │                                      │
               ├─ 5. Phantom Wallet Popup             │                                      │
               │     Staf sign partial (Authority)    │                                      │
               │     (Saldo Kemahasiswaan: 0 SOL)     │                                      │
               │                                      │                                      │
               ├─ 6. Kirim Partial Signed Tx ────────►│                                      │
               │                                      ├─ 7. Validasi Autentikasi Staf        │
               │                                      ├─ 8. Injeksi Signature Treasury Kampus│
               │                                      │     (Bayar ~0.000005 SOL fee)        │
               │                                      │                                      │
               │                                      ├─ 9. Broadcast sendRawTransaction ───►│
               │                                      │◄─ 10. Konfirmasi Transaksi (TxID) ───┤
               │◄─ 11. Notifikasi Sukses + Solscan ───┤                                      │
```

---

## 5. Spesifikasi Program Pintar Solana (Anchor Program Contract)

### 5.1 Definisi Status & Akun
```rust
#[derive(Clone, Copy, PartialEq, Eq, AnchorSerialize, AnchorDeserialize, InitSpace)]
pub enum ActivityStatus {
    Draft = 0,        // Proposal terdaftar di sistem
    Approved = 1,     // Disetujui Kemahasiswaan
    Disbursed = 2,    // Transfer bank dicatat, nominal dikunci
    LpjSubmitted = 3, // Dokumen LPJ final diunggah oleh UKM
    Finalized = 4,    // Notarisasi hash abadi (Terminal State)
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub fee_treasury: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LedgerAccount {
    pub activity_id: u64,
    pub doc_hash: [u8; 32],
    pub disbursed_amount: u64,
    pub status: u8,
    pub verifier_pubkey: Pubkey,
    pub finalized_timestamp: i64,
    pub bump: u8,
    #[max_len(96)]
    pub metadata_cid: String,
}
```

### 5.2 Instruksi Kunci & Pengamanan Integritas
* `notarize_lpj(activity_id, doc_hash, metadata_cid)`:
  * Memverifikasi penandatangan transaksi adalah `config.authority` (Kunci publik Kemahasiswaan).
  * Menolak mutasi jika akun sudah `Finalized` (menjamin prinsip *anti-tampering*).
  * Mengharuskan `doc_hash != [0u8; 32]`.
  * Memasukkan stempel waktu presisi dari `Clock::get()?.unix_timestamp`.
  * Menerbitkan event `emit!(LpjNotarized { activity_id, doc_hash, verifier, timestamp })`.

---

## 6. Pipeline AI Vision & Integritas Nota (Gemini Flash Vision)

1. **Anti-Replay Attack Protection (T-02):**
   * Sebelum foto nota belanja dikirim ke model AI, browser menghitung SHA-256 dari biner gambar.
   * Basis data PostgreSQL memeriksa apakah hash gambar sudah pernah digunakan di kegiatan mana pun. Jika duplikat, sistem langsung menolak dengan kode kesalahan `DUPLICATE_RECEIPT_DETECTED`.
2. **Ekstraksi Terstruktur (Gemini Vision API):**
   * Prompting multimodal terstandarisasi mengekstrak objek JSON murni:
     ```json
     {
       "vendor_name": "Toko Buku & ATK Barokah",
       "receipt_date": "2026-10-15",
       "line_items": [
         { "item_name": "Kertas HVS A4 80gr (2 rim)", "price": 110000 }
       ],
       "subtotal": 110000,
       "tax": 0,
       "total_nominal": 110000,
       "suspected_tampering": false
     }
     ```
3. **Kepatuhan Privasi (UU PDP No. 27/2022):**
   * Fitur auto-masking pada canvas browser menutup koordinat data pribadi perseorangan (nomor rekening pribadi, nomor kontak pengurus, alamat rumah) sebelum nota disimpan permanen.

---

## 7. Rencana Kerja Implementasi Langkah Demi Langkah (Step-by-Step Action Plan)

```mermaid
flowchart LR
    S1["Step 1: Setup Next.js Project & Wallet Adapter"] --> S2["Step 2: Database Schema & Prisma/PostgreSQL"]
    S2 --> S3["Step 3: Gasless Relayer API & Phantom Signer"]
    S3 --> S4["Step 4: Gemini Vision OCR API"]
    S4 --> S5["Step 5: IPFS Pinning Integration"]
    S5 --> S6["Step 6: Audit Musker Portal & Testing"]
```

### Milestone 1: Fondasi Full-Stack & Integrasi Phantom (Hari Ini - Target Utama)
* Inisialisasi struktur Next.js App Router di direktori proyek.
* Instalasi dependensi Web3 resmi: `@solana/web3.js`, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-react-ui`, `@solana/wallet-adapter-phantom`.
* Konfigurasi `WalletContextProvider` pada layout utama Next.js.
* Pembuatan komponen tombol interaktif: `WalletMultiButton` / "Connect Phantom" dengan tampilan status jaringan (Devnet) dan pubkey terpotong.

### Milestone 2: Gasless Relayer & Solana On-Chain Integration
* Konfigurasi Anchor IDL klien untuk program `kampus_ledger`.
* Pembangunan route handler `/api/tx/sponsor` untuk menandatangani transaksi sebagai *fee payer* dari keypair server.
* Pengujian alur transaksi gasless: staf Kemahasiswaan menandatangani notarisasi via Phantom tanpa saldo SOL.

### Milestone 3: Basis Data PostgreSQL & Auth
* Inisialisasi skema Prisma / PostgreSQL: tabel `users`, `activities`, `receipts`, `audit_logs`.
* Implementasi otentikasi berbasis peran (Role-Based Access Control) untuk UKM, Kemahasiswaan, dan Auditor.

### Milestone 4: Multimodal AI Vision & IPFS Pinning
* Integrasi Google Gemini Flash Vision API untuk parsing nota belanja otomatis.
* Integrasi Pinata SDK untuk pinning dokumen LPJ final dan pembuatan IPFS CID asli.

### Milestone 5: Portal Audit Musker & Uji Penetrasi Integritas
* Portal publik verifikasi deterministik: drag-and-drop file PDF lokal -> hitung SHA-256 -> bandingkan langsung dengan RPC Solana PDA.
* Pengujian tamper resistance: modifikasi 1 bit biner PDF menghasilkan indikator merah *"Integritas Gagal"*.

---

## 8. Kriteria Penerimaan Produksi (Production Acceptance Criteria)

1. **Phantom Wallet Native:** Verifikator Kemahasiswaan dapat menghubungkan Phantom Wallet dan menandatangani otorisasi secara non-custodial.
2. **Nol Biaya untuk Pengguna (Zero SOL Required):** Seluruh transaksi on-chain Kemahasiswaan disubsidi oleh fee-payer kampus.
3. **Imutabilitas Terverifikasi:** Setiap notarisasi LPJ menghasilkan rekaman permanen pada Solana Devnet/Mainnet yang dapat diverifikasi di Solana Explorer.
4. **Verifikasi Klien Cepat (< 1 Detik):** Portal audit Musker memverifikasi dokumen secara lokal tanpa mengirimkan file asli ke server.
5. **Keamanan Tanpa Secret Hardcoded:** Tidak ada *private key* atau secret yang tersimpan di dalam repositori kode Git.
