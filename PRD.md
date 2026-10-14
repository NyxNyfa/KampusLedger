# PRODUCT REQUIREMENT DOCUMENT (PRD)

**Nama Produk:** KampusLedger

**Versi:** 1.0 (MVP Modul 1 Praktikum Keamanan Data dan Blockchain)

**Jaringan Target:** Solana Devnet

**Status Dokumen:** Approved for Prototyping

---

## 1. Ringkasan Eksekutif & Problem Statement

### 1.1 Problem Statement

Untuk pengurus Unit Kegiatan Mahasiswa (UKM) dan staf Kemahasiswaan yang menghadapi lambatnya birokrasi verifikasi dokumen serta tingginya risiko manipulasi nota belanja pada Laporan Pertanggungjawaban (LPJ), sistem KampusLedger dibangun sebagai platform notarisi integritas dokumen dan asistensi rekonsiliasi AI berbasis Solana Devnet. Berbeda dari pencatatan manual berbasis spreadsheet atau pengumpulan berkas fisik, sistem ini menyediakan bukti audit anti-ubah (*tamper-proof*) dengan verifikasi hash on-chain tanpa membebani organisasi mahasiswa dengan pengelolaan aset kripto atau dompet digital yang rumit.

### 1.2 Tujuan Produk

* Mengeliminasi risiko pemalsuan nota belanja dan penggantian dokumen LPJ fisik pasca-persetujuan.


* Mengotomatisasi verifikasi struktur proposal serta rekapitulasi numerik nota belanja menggunakan AI Vision/OCR.
* Menyediakan portal audit publik yang independen untuk memvalidasi keabsahan dokumen saat Musyawarah Kerja (Musker) melalui verifikasi kriptografis.



---

## 2. Pengguna Sistem (Roles & Personas)

Sistem dibatasi secara ketat pada tiga peran pengguna utama:

```
+-----------------------------------------------------------------------------------+
|                                  USER ROLES                                       |
+-----------------------------------------------------------------------------------+
|  1. UKM (Bendahara/Ketua)     | Mengajukan proposal, mengunggah nota belanja,     |
|                               | dan mengirim dokumen LPJ akhir[cite: 1].         |
+-------------------------------+---------------------------------------------------+
|  2. Kemahasiswaan             | Menyetujui/menolak proposal, mencatat bukti       |
|     (Verifikator Kampus)      | transfer bank, dan menandatangani status          |
|                               | notarisi LPJ ke blockchain[cite: 1].             |
+-------------------------------+---------------------------------------------------+
|  3. Auditor / Publik          | Mengakses berkas LPJ final dan memverifikasi      |
|     (DEMA / Mahasiswa Musker) | integritas hash dokumen secara independen[cite: 1, 4]. |
+-----------------------------------------------------------------------------------+

```

---

## 3. Fitur Utama (MVP Scope)

Berdasarkan batasan Modul 1, fungsionalitas sistem dibatasi pada 5 fitur inti:

### F-01: Asistensi AI untuk Validasi Template & Ekstraksi Nota

* Pemeriksaan format proposal PDF terhadap struktur baku institusi (Bab pendahuluan, susunan panitia, Rencana Anggaran Biaya).
* Ekstraksi teks dan angka (OCR) dari foto nota belanja: nama vendor, tanggal, daftar item, dan nominal total.
* Rekapitulasi otomatis akumulasi pengeluaran dan perhitungan sisa saldo terhadap dana yang diterima.

### F-02: Pencatatan Penyaluran Dana (Disbursement Logging)

* Pencatatan konfirmasi penyaluran dana via transfer perbankan konvensional.
* Unggah bukti transfer bank oleh Kemahasiswaan.
* Penguncian nilai nominal yang disetujui ke dalam parameter sistem.

### F-03: Manajemen Status Persetujuan Bertingkat (Workflow State Machine)

* Pengendali alur dokumen dari status pengajuan, penolakan dengan catatan revisi, hingga persetujuan final.
* Pencegahan pengajuan LPJ sebelum proposal disetujui dan bukti transfer dicatat.

### F-04: Notarisasi Hash Dokumen ke Solana Devnet

* Ekstraksi Content Identifier (CID) IPFS / Hash SHA-256 dari berkas LPJ final.


* Pencatatan CID, metadata kegiatan, stempel waktu, dan public key Kemahasiswaan ke dalam akun program Solana (Devnet).



### F-05: Portal Audit dan Verifikasi Integritas Musker

* Pencarian dokumen LPJ berdasarkan ID Kegiatan.
* Pengecekan keaslian berkas: pengguna mengunggah berkas PDF untuk dihitung ulang hash-nya dan dicocokkan langsung dengan hash on-chain.


* Penampil visual status validasi (*Valid / Tampered*).

---

## 4. Alur Bisnis (User Flow)

```
[UKM]                     [AI Engine]               [Kemahasiswaan]            [Solana Devnet]
  │                            │                           │                          │
  ├─ Unggah Proposal (PDF) ───►│                           │                          │
  │                            ├─ Validasi Template        │                          │
  │                            │  (Format Lolos)           │                          │
  │                            └──────────────────────────►│                          │
  │                                                        ├─ Review: Approve         │
  │                                                        ├─ Transfer Bank           │
  │                                                        ├─ Upload Bukti Bayar      │
  │◄──────────────── Informasi Dana Cair ──────────────────┤                          │
  │                                                        │                          │
  ├─ Belanja & Unggah Nota ───►│                           │                          │
  │                            ├─ OCR & Rekap Saldo        │                          │
  │                            └──────────────────────────►│                          │
  ├─ Unggah Draft LPJ (PDF) ──────────────────────────────►│                          │
  │                                                        ├─ Rekonsiliasi & Approve  │
  │                                                        ├─ Generate Hash (CID) ───►│
  │                                                        │  (Status: LPJ_FINALIZED) ├─ Catat Hash[cite: 2]
  │                                                        │                          │  & Metadata
  ▼                                                        ▼                          ▼
[MUSKER / AUDITOR] ── Mengunggah Berkas LPJ Fisik/PDF ───► Hitung Hash vs Solana Ledger ──► Tampil Status Valid

```

---

## 5. Spesifikasi Fungsional & Acceptance Criteria

### 5.1 F-01: Ekstraksi Nota Belanja

* **Input:** Berkas gambar (JPG, PNG) maksimum 5 MB per berkas.
* **Proses:** Modul Vision mendeteksi batas nota, mengekstrak angka nominal belanja, dan mendeteksi duplikasi visual/hash.
* **Acceptance Criteria:**
* Sistem mampu mengekstrak tanggal, nama vendor, dan total nominal nota dengan akurasi pembacaan standar dokumen jelas.
* Tabel rekapitulasi terisi otomatis tanpa intervensi pengetikan manual oleh UKM.
* Jika gambar buram atau tidak terbaca, sistem memunculkan indikator peringatan (*warning state*) agar pengguna melakukan input penyesuaian manual.



### 5.2 F-02: Pencatatan Penyaluran Dana

* **Input:** File bukti transfer bank (PDF/JPG), tanggal transfer, nominal rupiah.
* **Proses:** Validasi nominal input terhadap nominal RAB yang disetujui pada proposal.
* **Acceptance Criteria:**
* Sistem menolak penyimpanan jika nominal bukti transfer melebihi plafon anggaran proposal tanpa konfirmasi persetujuan admin.
* Status kegiatan berubah menjadi `DISBURSED`.



### 5.3 F-03 & F-04: Notarisasi Solana Devnet

* **Input:** Trigger klik "Sahkan & Notarisasi" oleh akun Kemahasiswaan.


* **Proses:** Sistem mengunggah LPJ final ke penyimpanan berkas, mengambil CID/hash, dan mengirim instruksi transaksi ke Program Solana Devnet.


* **Acceptance Criteria:**
* Transaksi berhasil dieksekusi pada jaringan Solana Devnet.


* Data akun on-chain menyimpan: `activity_id`, `doc_hash`, `disbursed_amount`, `timestamp`, dan `signer_pubkey`.


* Status on-chain berubah permanen menjadi `FINALIZED` dan tidak dapat di-override kembali ke status draft.





### 5.4 F-05: Verifikasi Musker

* **Input:** Berkas PDF atau string Hash / CID.


* **Proses:** Menghitung SHA-256 / CID berkas lokal secara *client-side*, lalu memanggil RPC Solana untuk membandingkan nilainya dengan data on-chain.


* **Acceptance Criteria:**
* Jika hash identik, sistem menampilkan badge hijau: *"Dokumen Sah & Terverifikasi On-Chain"*.
* Jika ada modifikasi minimal 1 biner pada PDF, sistem menampilkan badge merah: *"Integritas Gagal: Dokumen Telah Diubah"*.
* Waktu proses verifikasi pembacaan hash hingga selesai di bawah 3 detik.



---

## 6. Kebutuhan Non-Fungsional

* **Performa:** Proses hashing dokumen di browser berlangsung < 1 detik untuk berkas ukuran hingga 25 MB. Panggilan RPC data status Solana selesai dalam < 2 detik.


* **Kompatibilitas:** Antarmuka web responsif berbasis *mobile-first*, dapat diakses optimal pada layar ponsel cerdas (sidang Musker) maupun desktop/laptop (admin Kemahasiswaan).


* **Ketersediaan Data:** Dokumen off-chain tersimpan dengan skema replikasi IPFS/Storage server agar berkas tetap dapat diunduh selama masa kepengurusan.


* **Usabilitas:** Tidak memerlukan ekstensi dompet pihak ketiga (*wallet extension*) di sisi UKM umum; interaksi signing on-chain diisolasi pada akun otoritas Kemahasiswaan.



---

## 7. Arsitektur Data: On-Chain vs. Off-Chain

Untuk menjaga efisiensi penyimpanan jaringan dan mematuhi regulasi privasi data, data diklasifikasikan secara ketat:

```
+---------------------------------------------------------------------------------------+
|                                ARSITEKTUR DATA SISTEM                                 |
+---------------------------------------------------------------------------------------+
|                                 OFF-CHAIN STORAGE                                     |
|  - Dokumen Proposal Lengkap (PDF)[cite: 2]                                           |
|  - Berkas Laporan Pertanggungjawaban Lengkap (PDF)[cite: 2]                          |
|  - Foto Nota Belanja Mentah (JPG/PNG)                                                 |
|  - Data Identitas Mahasiswa (Nama, NIM, No. Telp, No. Rekening Bank)[cite: 2]        |
|  - Catatan Evaluasi dan Riwayat Chat Revisi                                           |
+---------------------------------------------------------------------------------------+
                                           │
                        Hashing & Upload   │ (SHA-256 / IPFS CID)[cite: 2]
                                           ▼
+---------------------------------------------------------------------------------------+
|                              ON-CHAIN (SOLANA DEVNET)[cite: 1, 2]                     |
|  Program Account:                                                                     |
|  ┌───────────────────────┬────────────┬────────────────────────────────────────────┐  |
|  │ Field                 │ Type       │ Deskripsi                                  │  |
|  ├───────────────────────┼────────────┼────────────────────────────────────────────┤  |
|  │ activity_id           │ u64        │ Identifier unik kegiatan ormawa            │  |
|  │ doc_hash              │ [u8; 32]   │ Hash kriptografis dokumen LPJ final[cite: 2] │  |
|  │ disbursed_amount      │ u64        │ Nominal dana yang disalurkan               │  |
|  │ status                │ u8 (Enum)  │ Status kegiatan (0=Draft, 1=Disbursed, ..) │  |
|  │ verifier_pubkey       │ Pubkey     │ Public key pejabat Kemahasiswaan[cite: 2] │  |
|  │ finalized_timestamp   │ i64        │ Unix timestamp pengesahan on-chain[cite: 2]│  |
|  └───────────────────────┴────────────┴────────────────────────────────────────────┘  |
+---------------------------------------------------------------------------------------+

```

---

## 8. Keamanan, Privasi & Threat Modeling

### 8.1 Manajemen Privasi (Kepatuhan UU PDP)

* Data pribadi (PII) seperti nomor induk mahasiswa, tanda tangan basah pengurus, nomor rekening, dan nomor kontak tidak boleh disimpan di blockchain.


* Modul AI harus menerapkan penyamaran otomatis (*redaction*) pada koordinat gambar nota yang memuat data pribadi perseorangan sebelum foto diunggah ke repositori terbuka.



### 8.2 Model Ancaman (Threat Modeling)



* **T-01: Unauthorized Status Mutation:** Aktor tidak sah mengirim transaksi langsung ke RPC untuk mengubah status proposal menjadi disetujui.
*Mitigasi:* Program Solana menerapkan constraint pemeriksaan penandatangan: `require_keys_eq!(ctx.accounts.verifier.key(), KEMAHASISWAAN_AUTHORITY)`.


* **T-02: Invoice Replay Attack:** Pengurus UKM mengunggah nota belanja yang sama untuk dua mata anggaran kegiatan yang berbeda.
*Mitigasi:* Sistem menghitung hash biner setiap foto nota belanja saat diunggah; sistem menolak berkas jika hash nota sudah ada di basis data kegiatan lain.
* **T-03: Post-Approval Tampering:** Mahasiswa mengubah rincian angka di berkas fisik/PDF setelah disahkan oleh kemahasiswaan sebelum dibawa ke Musker.
*Mitigasi:* Portal verifikasi menghitung hash dokumen masukan secara deterministik; perbedaan 1 bit biner akan menggagalkan pencocokan terhadap data Solana.



---

## 9. Batasan MVP & Kriteria Keberhasilan Rilis (Modul 1)

### 9.1 Batasan MVP



* Sistem berjalan pada lingkungan **Solana Devnet**.


* Menggunakan data sintetis/dummy (tidak ada data rekening riil, dana riil, atau identitas mahasiswa asli).


* Tidak ada transaksi native token (SOL) atau token SPL antar-pengguna; dana bergerak murni lewat simulasi transfer bank.


* Tidak menyimpan private key atau mnemonic seed phrase pengguna di dalam basis data.


* Interaksi smart contract difokuskan pada manipulasi state dan penyimpanan hash bukti integritas.



### 9.2 Acceptance Criteria Rilis Prototipe



1. Prototipe antarmuka terdeploy dan dapat dioperasikan secara lokal atau via web preview.


2. Pengujian simulasi alur end-to-end berhasil: input proposal $\rightarrow$ simulasi transfer $\rightarrow$ ekstraksi nota $\rightarrow$ penandatanganan on-chain $\rightarrow$ verifikasi hash valid di portal Musker.


3. Kode repositori bersih dari *hardcoded secret*, API key, atau private key.


4. Repositori GitHub terhubung dan terdokumentasi dengan panduan instalasi yang jelas.