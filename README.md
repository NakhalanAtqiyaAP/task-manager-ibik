<div align="center">

# TI-25-KA

**Ekosistem Digital Manajemen Akademik Kelas TI-25-KA**  
Institut Bisnis dan Informatika Kesatuan (IBI Kesatuan)

[![Portal Web](https://img.shields.io/badge/Portal_Web-ti--25--ka.vercel.app-0F172A?style=for-the-badge&logo=vercel&logoColor=white)](https://ti-25-ka.vercel.app)
[![Backend](https://img.shields.io/badge/Backend-Supabase_PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Bot WA](https://img.shields.io/badge/WhatsApp_Bot-Baileys_v7-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://github.com/WhiskeySockets/Baileys)
[![Desktop & Mobile](https://img.shields.io/badge/TI--25--KA_App-Tauri_v2_%2B_Rust-FFC131?style=for-the-badge&logo=tauri&logoColor=black)](https://tauri.app)
[![Excel Recap](https://img.shields.io/badge/Laporan-ExcelJS_(.xlsx)-1D6F42?style=for-the-badge&logo=microsoftexcel&logoColor=white)](https://github.com/exceljs/exceljs)

</div>

---

## Tentang Proyek

**TI-25-KA** adalah sistem manajemen perkuliahan terpadu yang dirancang untuk mengotomatisasi aktivitas akademik harian kelas TI-25-KA di Institut Bisnis dan Informatika Kesatuan. Ekosistem ini menghubungkan tiga antarmuka sekaligus ke satu sumber data terpusat di **Supabase (PostgreSQL)**: portal web untuk akses informasi kelas, aplikasi *cross-platform* **TI-25-KA App** dengan dukungan *offline-first* berbasis SQLite, serta **Bot WhatsApp** untuk menjalankan absensi hibrida otomatis, pengingat jadwal maupun tugas adaptif, sistem poin dan klasemen bulanan, hingga koordinasi langsung bersama dosen pengampu.

Seluruh alur dirancang agar pengurus kelas tidak perlu lagi merekap daftar hadir secara manual, mengompresi foto bukti satu per satu, atau mengirim pengumuman rutin yang berulang di grup WhatsApp.

---

## Arsitektur Sistem

```text
                    +------------------------------------+
                    |        Mahasiswa / Admin / Dosen   |
                    +------+------------------+----------+
                           |                  |
        +------------------+        +---------+------------------+
        |                           |                            |
        v                           v                            v
+---------------+       +------------------------+      +----------------+
|  Portal Web   |       |     TI-25-KA App       |      |  Bot WhatsApp  |
| React + Vite  |       | Tauri v2 + Rust + Vite |      | Node.js +      |
| (Vercel)      |       | SQLite Cache & Notif   |      | Baileys v7     |
+-------+-------+       +-----------+------------+      | (Pterodactyl)  |
        |                           |                   +--------+-------+
        +---------------------------+----------------------------+
                                    |
                                    v
              +------------------------------------------+
              |      Supabase (PostgreSQL & Realtime)    |
              |  jadwal_kuliah | attendance_* | students |
              |         lecturers | student_tasks        |
              +------------------------------------------+
```

---

## Tech Stack

| Lapisan | Teknologi | Keterangan |
| :--- | :--- | :--- |
| **Portal Web** | React, Vite, Vercel | Akses informasi akademik terpusat di `ti-25-ka.vercel.app` |
| **Aplikasi Desktop & Mobile** | Tauri v2, Rust, React, Vite, SQLite (`tauri-plugin-sql`), `tauri-plugin-notification` | **TI-25-KA App** dengan penyimpanan *cache* lokal *offline-first* dan notifikasi native |
| **Bot WhatsApp** | Node.js (v25.9.0 di kontainer Pterodactyl), `@whiskeysockets/baileys` (`7.0.0-rc.9`), `pino` | Otomatisasi percakapan grup, DM mahasiswa, dan komunikasi dosen |
| **Laporan & Arsip** | `exceljs`, `adm-zip`, `date-fns`, `date-fns-tz` | Pembuatan rekap `.xlsx` per sesi maupun satu semester, kompresi bukti foto ke `.zip`, dan manajemen zona waktu WIB |
| **Database & Backend** | Supabase (PostgreSQL, Realtime) | Sumber data tunggal untuk jadwal, absensi, tugas, poin, mahasiswa, dan dosen |
| **Infrastruktur** | Pterodactyl Panel, Vercel | Hosting proses bot 24/7 dan *deployment* portal web |

---

## Fitur Utama

### 1. Absensi Hibrida Otomatis & Verifikasi Foto
Cron job di bot WhatsApp memantau tabel `jadwal_kuliah` setiap menit (mendukung jadwal **Reguler**, **UTS**, dan **UAS**). Begitu waktu WIB memasuki `jam_mulai`, sesi baru berstatus `OPEN` otomatis dibuat di tabel `attendance_sessions` dan seluruh mahasiswa aktif (`role != guest`, `status != tidak_aktif`) didaftarkan ke `attendance_records` dengan status awal `Tidak Ada Kabar`. Bot mengirim rekap awal ke grup kelas serta panduan konfirmasi ke chat pribadi masing-masing mahasiswa. Bukti foto kehadiran (`!hadir`) diunduh ke folder sementara `temp_attendance/[session_id]/` dengan penamaan terstandar `Nama_NPM_Tanggal_Matkul.ext` sebelum dikemas saat sesi berakhir.

### 2. Generator Rekap Excel (`.xlsx`) & Arsip ZIP
Saat sesi berakhir—baik otomatis pada `jam_selesai` maupun ditutup lebih awal oleh admin melalui `!selesaiabsen` (termasuk penggabungan dua atau lebih mata kuliah berurutan dari satu dosen)—modul `src/utils/excelRecap.js` otomatis membuat file **`rekap_[Matkul]_[Tanggal].xlsx`** lengkap dengan metadata mata kuliah, ringkasan persentase kehadiran, pewarnaan status, alasan izin/sakit, dan waktu konfirmasi WIB. Jika terdapat foto bukti kehadiran, file Excel langsung disatukan ke dalam arsip **`arsip_[Matkul]_[Tanggal].zip`** bersama seluruh foto bukti; bila tidak ada foto, file `.xlsx` dikirimkan secara langsung.

### 3. Pemantauan Persentase Kehadiran & Syarat UAS
Mahasiswa dapat mengecek persentase kehadiran kapan saja lewat perintah `!rekapabsen` di chat pribadi. Perhitungan memakai rasio status `Hadir` terhadap seluruh sesi berstatus `CLOSED` pada semester berjalan dan dibandingkan dengan konstanta **`MIN_ATTENDANCE_PERCENTAGE` (75%)** sebagai batas syarat mengikuti UAS. Indikator warna menampilkan status aman (`🟢`), mendekati batas (`🟡`), atau di bawah syarat minimal (`🔴`). Admin juga dapat menghasilkan laporan Excel multi-sheet seluruh mahasiswa satu semester melalui `!rekapabsen kelas`.

### 4. Interaksi & Distribusi Cerdas Berbasis Preferensi Dosen
Modul `src/handlers/lecturer.js` mengatur menu interaktif dosen, konfirmasi jadwal perkuliahan malam setiap pukul **18.10 WIB**, dan ucapan terima kasih setelah perkuliahan selesai. Distribusi rekap absensi maupun interaksi bot mengikuti kolom `bot_feature_type` milik setiap dosen pada tabel `lecturers`:

| Nilai `bot_feature_type` | Interaksi ke WhatsApp Dosen | Tujuan Pengiriman Rekap Excel / ZIP |
| :--- | :--- | :--- |
| **`full`** | Aktif penuh (konfirmasi, rekap absensi, ucapan terima kasih) | Langsung dikirim ke WhatsApp dosen pengampu |
| **`thanks_only`** | Terbatas (tanpa rekap absensi otomatis ke dosen) | Otomatis dialihkan ke seluruh admin aktif dan `CLASS_PIC` |
| **`none`** | Tidak ada pesan bot sama sekali ke nomor dosen | Otomatis dialihkan ke seluruh admin aktif dan `CLASS_PIC` untuk diteruskan manual |

### 5. Tugas, Poin Adaptif, & Leaderboard Bulanan
Sistem mencatat tugas pada tabel `student_tasks`, mengirim pengingat adaptif terjadwal di grup pada pukul **12.00 WIB** dan **19.00 WIB**, memantau perubahan jadwal secara langsung, serta mengelola akumulasi poin penyelesaian tugas untuk pengumuman *leaderboard* bulanan setiap tanggal **28**.

---


## Pengembang

Dikembangkan dan dikelola secara mandiri oleh **Nakhalan Atqiya Arifin Putra** ([@minecraft-linux](https://github.com/minecraft-linux)) untuk kebutuhan manajemen akademik kelas **TI-25-KA**, Institut Bisnis dan Informatika Kesatuan (IBI Kesatuan).

Proyek ini ditujukan untuk penggunaan internal kelas TI-25-KA. Silakan ajukan *Issue* atau *Pull Request* apabila menemukan kendala teknis atau memiliki usulan perbaikan.
