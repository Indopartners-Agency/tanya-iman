/**
 * Content for the Panduan (tutorial) page — pages/panduan.vue renders it.
 *
 * Audience: the editorial team, who are not engineers (Admin UX §2.1). Write
 * in plain Indonesian, name things the way the portal labels them, and never
 * use validator codes or setting keys without saying what they mean.
 *
 * Keep the facts in step with the product. If one of these changes, update
 * the text here too:
 *   - answer length 25–350 words  → web/shared/src/word-count.ts
 *   - scripture and terminology rules → backend/engine/validators.py
 *   - 30 questions per hour, threshold 0.72 → backend/config/settings.py
 *   - the five approved sites → backend/config/approved_sites.yml
 *
 * Regenerating the screenshots in public/tutorial/ (demo fixtures only, never
 * real seeker data):
 *   1. NUXT_PUBLIC_DEMO_MODE=1 npm run dev:admin
 *   2. node --experimental-websocket web/admin/scripts/capture-tutorial-screenshots.mjs
 */

export type GuideRole = 'all' | 'edit' | 'administer'

export interface GuideNote {
  tone: 'info' | 'warning' | 'danger'
  text: string
}

export interface GuideImage {
  src: string
  alt: string
}

export interface GuideSection {
  id: string
  title: string
  roles: GuideRole
  images: GuideImage[]
  purpose: string
  steps: string[]
  notes: GuideNote[]
}

export interface PipelineStep {
  title: string
  body: string
  /** The "Hasil" label an admin sees when the question stops at this step. */
  exit?: { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info'; text: string }
}

export interface TocEntry {
  id: string
  title: string
}

export function roleLabel(role: GuideRole): string {
  if (role === 'edit') return 'Editor & Admin Utama'
  if (role === 'administer') return 'Khusus Admin Utama'
  return 'Semua peran'
}

export function roleTone(role: GuideRole): 'neutral' | 'info' | 'warning' {
  if (role === 'edit') return 'info'
  if (role === 'administer') return 'warning'
  return 'neutral'
}

export const intro = [
  'Tanya Iman adalah asisten tanya-jawab berbahasa Indonesia tentang Allah, Isa Al-Masih, dan Kitab Suci. Pengguna bertanya lewat aplikasi Android, situs web, atau widget yang dipasang di situs WordPress, dan menerima jawaban singkat yang disusun hanya dari artikel di lima situs yang disetujui, lengkap dengan 1–2 tautan ke artikel sumbernya.',
  'Portal Editorial ini adalah tempat tim membaca apa yang sebenarnya ditanyakan orang, melihat topik mana yang paling dicari, menemukan materi yang belum ada, dan menulis jawaban resmi untuk sebuah topik — tanpa perlu meminta bantuan tim teknis.',
]

export const roleRows: Array<{ role: string; can: string; cannot: string }> = [
  {
    role: 'Peninjau',
    can: 'Membaca semua halaman: pertanyaan, topik, pertanyaan serupa, kekosongan materi, dan antrean tinjauan. Menandai pertanyaan untuk ditinjau dan menandai item tinjauan sebagai sudah ditinjau.',
    cannot: 'Menulis atau menerbitkan jawaban kurasi, mengelola kluster, menandai kekosongan sudah ditulis, dan membuka Pengaturan.',
  },
  {
    role: 'Editor',
    can: 'Semua yang bisa dilakukan Peninjau, ditambah menulis dan menerbitkan jawaban kurasi, mengubah nama dan menggabungkan kluster, dan menandai kekosongan materi sudah ditulis.',
    cannot: 'Membuka Pengaturan, menghapus pertanyaan, dan menghapus kluster.',
  },
  {
    role: 'Admin Utama',
    can: 'Semua yang bisa dilakukan Editor, ditambah Pengaturan (nilai sistem, kontak dukungan emosional, pengambilan materi, akun admin, jejak audit) serta menghapus pertanyaan dan kluster.',
    cannot: '—',
  },
]

export const pipeline: PipelineStep[] = [
  {
    title: 'Pemeriksaan krisis',
    body: 'Setiap pesan pertama-tama diperiksa untuk tanda bahaya seperti keinginan menyakiti diri. Pemeriksaan ini selalu berjalan paling awal, bahkan sebelum batas kuota, agar orang yang sedang dalam bahaya selalu mendapat nomor bantuan.',
    exit: {
      label: 'Krisis',
      tone: 'danger',
      text: 'Pengguna menerima pesan krisis yang sudah disetujui beserta nomor layanan bantuan. AI tidak menyusun jawaban.',
    },
  },
  {
    title: 'Batas kuota',
    body: 'Setiap pengguna dapat bertanya hingga 30 kali per jam. Jika melewati batas, pengguna diminta mencoba lagi nanti dan pertanyaannya tidak diproses.',
  },
  {
    title: 'Klasifikasi dan topik',
    body: 'AI menilai jenis pertanyaan — tentang iman, curahan perasaan saja, atau di luar cakupan — dan memilih satu dari topik yang tersedia (atau "lainnya"). Pertanyaan yang sulit dipastikan jenisnya tetap diproses, lalu masuk Antrean Tinjauan sebagai "Klasifikasi ambigu".',
    exit: {
      label: 'Emosional / Ditolak',
      tone: 'warning',
      text: 'Curahan perasaan tanpa pertanyaan iman mendapat pesan empatik berisi kontak dukungan dari Pengaturan (Emosional). Pertanyaan di luar cakupan, atau upaya mengakali sistem, mendapat penolakan yang sopan (Ditolak).',
    },
  },
  {
    title: 'Jawaban kurasi',
    body: 'Jika topiknya sudah punya jawaban kurasi berstatus Terbit, jawaban itu langsung dikirim apa adanya beserta tautannya. AI tidak menyusun apa pun untuk topik itu.',
    exit: {
      label: 'Kurasi',
      tone: 'success',
      text: 'Pengguna menerima jawaban yang ditulis tim editorial.',
    },
  },
  {
    title: 'Mencari di materi',
    body: 'Sistem mencari potongan artikel yang paling mirip maknanya dari lima situs yang disetujui. Hanya potongan yang cukup mirip (di atas ambang kemiripan) yang dipakai, paling banyak dua potongan per artikel. Jika kurang dari dua potongan yang lolos, sistem tidak menebak.',
    exit: {
      label: 'Tanpa Sumber',
      tone: 'neutral',
      text: 'Pengguna diberi tahu bahwa materinya belum tersedia. Pertanyaan seperti ini dikumpulkan di halaman Kekosongan Materi.',
    },
  },
  {
    title: 'Menyusun jawaban',
    body: 'AI menulis jawaban berdasarkan paling banyak empat potongan tadi saja, dengan nada empatik. AI tidak pernah melihat alamat tautan, sehingga tidak bisa mengarang sumber; tautan ditambahkan sistem dari artikel yang benar-benar dipakai.',
  },
  {
    title: 'Lima pemeriksaan aturan',
    body: 'Setiap jawaban diperiksa: panjang 25–350 kata; hanya memakai sebutan "Allah" dan "Isa Al-Masih"; keseimbangan ayat (paling banyak satu rujukan Al-Quran di bagian awal, dengan rujukan Alkitab lebih banyak); 1–2 tautan dari situs yang disetujui; dan isinya dapat ditelusuri ke potongan materi. Jika gagal, AI diberi satu kesempatan memperbaiki.',
    exit: {
      label: 'Gagal',
      tone: 'danger',
      text: 'Jika perbaikan juga gagal, pengguna menerima pesan cadangan yang aman. Kejadian ini masuk Antrean Tinjauan sebagai "Kegagalan validator".',
    },
  },
  {
    title: 'Jawaban dikirim',
    body: 'Jawaban yang lolos semua pemeriksaan dikirim beserta 1–2 tautan artikel sumber. Pengguna bisa menyukainya, dan pertanyaannya dikelompokkan otomatis ke Pertanyaan Serupa.',
    exit: {
      label: 'Dijawab',
      tone: 'success',
      text: 'Jawaban disusun AI dari materi dan lolos semua pemeriksaan.',
    },
  },
]

export const menuSections: GuideSection[] = [
  {
    id: 'beranda',
    title: 'Beranda',
    roles: 'all',
    images: [
      {
        src: '/tutorial/beranda.png',
        alt: 'Halaman Beranda dengan kartu jumlah pertanyaan, kekosongan materi, perlu ditinjau, kesehatan jawaban, dan daftar topik teratas.',
      },
    ],
    purpose: 'Ringkasan tujuh hari terakhir dalam sekali lihat. Setiap kartu bisa diklik untuk membuka halaman di baliknya.',
    steps: [
      'Jumlah pertanyaan: berapa banyak pertanyaan minggu ini dibanding minggu lalu.',
      'Kekosongan materi: berapa banyak tema pertanyaan yang belum bisa dijawab dari materi yang ada, dan mana yang terbesar.',
      'Perlu ditinjau: jumlah item di Antrean Tinjauan yang belum ditangani.',
      'Kesehatan jawaban: persentase jawaban yang lolos pemeriksaan aturan, persentase pertanyaan yang terjawab, dan persentase jawaban yang disukai.',
      'Topik teratas: lima topik paling banyak ditanyakan, beserta status jawaban kurasinya.',
    ],
    notes: [
      {
        tone: 'danger',
        text: 'Jika kartu Kesehatan jawaban berwarna merah (lolos pemeriksaan di bawah 100%), ini syarat rilis yang harus segera ditangani. Klik kartunya untuk melihat pertanyaan yang gagal dan laporkan ke tim teknis.',
      },
    ],
  },
  {
    id: 'pertanyaan',
    title: 'Pertanyaan dan Detail Pertanyaan',
    roles: 'all',
    images: [
      {
        src: '/tutorial/pertanyaan.png',
        alt: 'Halaman Pertanyaan berisi tabel waktu, pertanyaan, topik, hasil, suka, kanal, dan penanda, dengan kotak pencarian dan filter di atasnya.',
      },
      {
        src: '/tutorial/pertanyaan-detail.png',
        alt: 'Detail Pertanyaan: percakapan di kiri, lalu Klasifikasi, Sumber yang diambil (Dikutip atau Diambil), dan Validasi di kanan.',
      },
    ],
    purpose: 'Semua pertanyaan yang masuk, bisa dicari dan disaring. Dari sini Anda membuka satu pertanyaan untuk melihat jawaban dan alasan di baliknya.',
    steps: [
      'Ketik di kotak pencarian untuk mencari teks pertanyaan.',
      'Saring berdasarkan Topik, Hasil (Dijawab, Kurasi, Ditolak, Tanpa Sumber, Krisis, Emosional, Gagal), Kanal (Web, Widget, Android), status validator, atau rentang tanggal. Filter aktif tampil sebagai chip yang bisa dihapus satu per satu.',
      'Klik Ekspor CSV untuk mengunduh semua baris yang cocok dengan filter saat ini — bukan hanya yang terlihat di layar.',
      'Klik sebuah pertanyaan untuk membuka Detail Pertanyaan: percakapan di sebelah kiri, diagnostik di sebelah kanan.',
      'Di Detail: Klasifikasi menunjukkan jenis dan topik; Sumber yang diambil menunjukkan potongan materi yang ditemukan dan mana yang benar-benar Dikutip; Validasi dan Perbaikan menunjukkan pemeriksaan aturan mana yang gagal dan apakah AI memperbaikinya.',
      'Gunakan Tandai untuk ditinjau agar pertanyaan masuk Antrean Tinjauan, atau Salin tautan untuk membagikannya ke rekan.',
    ],
    notes: [
      {
        tone: 'warning',
        text: 'Tombol Hapus hanya terlihat oleh Admin Utama. Pertanyaan dihapus permanen dan tindakan ini tercatat di jejak audit, jadi pastikan Anda memilih pertanyaan yang benar sebelum mengonfirmasi.',
      },
    ],
  },
  {
    id: 'topik',
    title: 'Topik',
    roles: 'all',
    images: [
      {
        src: '/tutorial/topik.png',
        alt: 'Halaman Topik berisi tabel topik dengan jumlah pertanyaan, suka, status jawaban kurasi, tingkat penolakan, dan tautan Tulis jawaban.',
      },
    ],
    purpose: 'Daftar topik beserta jumlah pertanyaannya, diurutkan dari yang paling banyak ditanyakan. Dibaca dari atas, tabel ini adalah daftar prioritas editorial.',
    steps: [
      'Lihat kolom Jawaban kurasi: Belum ada, Draf, atau Terbit.',
      'Topik teratas yang belum punya jawaban kurasi adalah kandidat pertama untuk ditulis.',
      'Tingkat penolakan yang tinggi (ditandai kuning, di atas 15%) berarti banyak pertanyaan di topik itu yang tidak terjawab.',
      'Klik Tulis jawaban atau Ubah jawaban untuk membuka Editor Jawaban (hanya Editor dan Admin Utama).',
    ],
    notes: [
      {
        tone: 'info',
        text: 'Jika porsi topik "lainnya" melebihi 10%, muncul peringatan bahwa daftar topik perlu ditinjau — banyak pertanyaan tidak cocok dengan topik mana pun. Sampaikan ke tim produk.',
      },
    ],
  },
  {
    id: 'editor',
    title: 'Editor Jawaban',
    roles: 'edit',
    images: [
      {
        src: '/tutorial/editor.png',
        alt: 'Editor Jawaban dengan kotak teks jawaban di kiri, pemilih tautan di bawahnya, dan panel aturan Panjang, Sebutan, Ayat, dan Tautan di kanan.',
      },
    ],
    purpose: 'Tempat menulis jawaban resmi (jawaban kurasi) untuk satu topik. Panel aturan di samping memeriksa tulisan Anda saat mengetik, jadi Anda tahu masalahnya sebelum menerbitkan.',
    steps: [
      'Tulis jawaban di kotak Jawaban. Panel Aturan diperbarui setiap kali Anda mengetik.',
      'Panjang: jawaban harus 25–350 kata. Penghitungnya sama persis dengan yang dipakai sistem.',
      'Sebutan: gunakan "Allah" dan "Isa Al-Masih". Jika Anda mengetik "Tuhan" atau "Yesus", panel langsung memberi tahu kata mana yang perlu diganti.',
      'Ayat: paling banyak satu rujukan Al-Quran, diletakkan di bagian awal (25% pertama), dan jika ada rujukan Al-Quran harus disertai minimal dua rujukan Alkitab.',
      'Tautan: cari dan pilih 1–2 artikel dari situs yang disetujui. Tidak ada kolom untuk mengetik alamat tautan sendiri.',
      'Klik Simpan sebagai draf untuk menyimpan tanpa menampilkan, atau Terbitkan untuk menampilkan ke pengguna.',
    ],
    notes: [
      {
        tone: 'danger',
        text: 'Terbitkan adalah perubahan langsung pada produk: jawaban ini akan menggantikan jawaban AI untuk semua pengguna yang bertanya tentang topik ini, mulai saat itu juga.',
      },
      {
        tone: 'info',
        text: 'Draf tidak pernah ditampilkan kepada pengguna. Editor hanya tersedia di layar selebar minimal 768px.',
      },
    ],
  },
  {
    id: 'serupa',
    title: 'Pertanyaan Serupa',
    roles: 'all',
    images: [
      {
        src: '/tutorial/serupa.png',
        alt: 'Halaman Pertanyaan Serupa berisi daftar kluster dengan pertanyaan umum, jumlah, topik, dan terakhir ditanya.',
      },
    ],
    purpose: 'Pertanyaan yang mirip dikelompokkan otomatis menjadi kluster. Diurutkan dari kluster terbesar, daftar ini adalah antrean konten: tema apa yang paling sering ditanyakan.',
    steps: [
      'Saring per topik dengan pilihan di atas daftar.',
      'Klik sebuah kluster untuk melihat Pertanyaan asli — cara orang benar-benar menuliskannya. Di sinilah wawasan editorial paling banyak.',
      'Ubah nama: perbaiki kalimat "pertanyaan umum" kluster agar lebih jelas.',
      'Gabung kluster: satukan dua kluster yang sebenarnya membahas hal yang sama.',
      'Jadikan jawaban kurasi: membuka Editor Jawaban untuk topik kluster itu, dengan pertanyaan kluster sebagai konteks.',
    ],
    notes: [
      {
        tone: 'info',
        text: 'Ubah nama, gabung, dan jadikan jawaban kurasi hanya tersedia untuk Editor dan Admin Utama; menghapus kluster khusus Admin Utama. Pesan krisis, emosional, dan penolakan tidak dimasukkan ke kluster.',
      },
    ],
  },
  {
    id: 'kekosongan',
    title: 'Kekosongan Materi',
    roles: 'all',
    images: [
      {
        src: '/tutorial/kekosongan.png',
        alt: 'Halaman Kekosongan Materi berisi tabel pertanyaan, berapa kali ditanyakan, terakhir ditanya, dan topik terdekat.',
      },
    ],
    purpose: 'Pertanyaan yang tidak bisa dijawab karena materinya belum ada di lima situs, dikelompokkan dan diurutkan menurut seberapa sering ditanyakan. Halaman ini memberi tahu apa yang belum kita miliki.',
    steps: [
      'Baca dari atas: baris teratas adalah materi yang paling dibutuhkan.',
      'Teruskan kebutuhan ini ke tim penulis artikel di situs-situs yang disetujui.',
      'Jika topiknya jelas, klik Tulis jawaban untuk menulis jawaban kurasi sebagai solusi sementara.',
      'Setelah artikel baru terbit di situs, klik Sudah ditulis.',
    ],
    notes: [
      {
        tone: 'warning',
        text: 'Kekosongan baru benar-benar hilang setelah proses pengambilan materi berikutnya menemukan artikel barunya. Menandai "Sudah ditulis" tanpa artikel baru tidak akan membuat pertanyaan itu terjawab.',
      },
    ],
  },
  {
    id: 'tinjauan',
    title: 'Antrean Tinjauan',
    roles: 'all',
    images: [
      {
        src: '/tutorial/tinjauan.png',
        alt: 'Halaman Antrean Tinjauan dengan pemberitahuan data sensitif, pilihan jenis, dan daftar item yang bisa dibuka.',
      },
    ],
    purpose: 'Satu daftar kerja untuk hal-hal yang perlu dilihat manusia. Jumlah item yang belum ditinjau tampil di sidebar.',
    steps: [
      'Saring berdasarkan jenis: Kegagalan validator, Peristiwa krisis, Penangguhan emosional, atau Klasifikasi ambigu.',
      'Kegagalan validator: periksa apakah jawaban AI melanggar aturan, sebagai tanda awal ada yang berubah pada AI.',
      'Peristiwa krisis: pastikan pesan itu memang krisis dan pengguna mendapat nomor bantuan yang benar.',
      'Penangguhan emosional: pastikan pesan itu memang curahan perasaan dan nomor kontak yang tampil benar.',
      'Klasifikasi ambigu: lihat apakah AI menilai jenis pertanyaan dengan tepat.',
      'Buka item, tulis catatan bila perlu, lalu klik Tandai sudah ditinjau. Item yang sudah ditinjau tetap bisa dicari.',
      'Untuk potongan materi yang ditandai, pilih Terima (tetap dipakai), Tulis Ulang (perbaiki teksnya), atau Kecualikan (jangan dipakai lagi).',
    ],
    notes: [
      {
        tone: 'danger',
        text: 'Catatan krisis dan emosional bersifat sensitif. Jangan menyalin, memotret, atau membagikannya ke luar portal ini.',
      },
    ],
  },
  {
    id: 'pengaturan',
    title: 'Pengaturan',
    roles: 'administer',
    images: [
      {
        src: '/tutorial/pengaturan.png',
        alt: 'Halaman Pengaturan dengan bagian Sistem, Kontak dukungan emosional, Materi, Akun admin, dan Jejak audit.',
      },
    ],
    purpose: 'Nilai-nilai yang mengatur perilaku sistem, akun admin, dan catatan semua tindakan penting. Hanya Admin Utama yang dapat membuka halaman ini.',
    steps: [
      'Sistem — Masa simpan: berapa bulan data pertanyaan boleh disimpan. Pertanyaan yang lebih tua dari batas ini dihapus saat pembersihan data dijalankan.',
      'Sistem — Batas pertanyaan per jam: kuota per pengguna (bawaan 30).',
      'Sistem — Ambang kemiripan: seberapa mirip materi harus dengan pertanyaan agar boleh dipakai (bawaan 0,72). Lebih tinggi berarti lebih ketat dan lebih banyak "Tanpa Sumber"; lebih rendah berarti lebih banyak dijawab, dengan risiko materi yang kurang tepat.',
      'Kontak dukungan emosional: nama dan nomor telepon yang ditampilkan kepada pengguna yang sedang mencurahkan perasaan.',
      'Materi: kapan terakhir materi diambil dari lima situs, berapa artikel dan potongan yang ada, dan tombol Jalankan sekarang untuk mengambil ulang.',
      'Akun admin: buat akun baru dengan peran Editor, Peninjau, atau Admin Utama, atau hapus akun. Tidak ada pendaftaran mandiri.',
      'Jejak audit: siapa melakukan apa, pada objek apa, dan kapan.',
    ],
    notes: [
      {
        tone: 'danger',
        text: 'Nomor kontak dukungan emosional harus nomor asli yang sudah disetujui tim pastoral. Jangan pernah mengisi nomor contoh: nomor yang salah dikirim langsung kepada orang yang sedang rapuh.',
      },
      {
        tone: 'warning',
        text: 'Mengubah ambang kemiripan mengubah pertanyaan mana yang bersedia dijawab asisten. Diskusikan dengan tim teknis dan tinjau hasil pengujian sebelum menyimpan.',
      },
    ],
  },
]

export const routine: Array<{ title: string; text: string; to: string }> = [
  { title: 'Cek Beranda', text: 'Pastikan Kesehatan jawaban 100% dan lihat apakah ada lonjakan pertanyaan.', to: '/' },
  { title: 'Buka Kekosongan Materi', text: 'Catat lima tema teratas yang belum ada materinya dan teruskan ke tim penulis.', to: '/kekosongan' },
  { title: 'Telusuri Pertanyaan Serupa', text: 'Cari kluster besar yang topiknya belum punya jawaban kurasi.', to: '/serupa' },
  { title: 'Tulis jawaban kurasi', text: 'Mulai dari topik dengan pertanyaan terbanyak di halaman Topik.', to: '/topik' },
  { title: 'Kosongkan Antrean Tinjauan', text: 'Tinjau krisis dan emosional terlebih dahulu, lalu kegagalan validator dan klasifikasi ambigu.', to: '/tinjauan' },
]

export const glossary: Array<{ term: string; meaning: string }> = [
  { term: 'Materi (korpus)', meaning: 'Kumpulan artikel dari lima situs yang disetujui. Asisten hanya boleh menjawab dari sini.' },
  { term: 'Potongan', meaning: 'Bagian pendek dari sebuah artikel. Sistem mencari dan mengutip per potongan, bukan per artikel utuh.' },
  { term: 'Jawaban kurasi', meaning: 'Jawaban resmi yang ditulis tim editorial untuk satu topik. Jika berstatus Terbit, menggantikan jawaban AI.' },
  { term: 'Kekosongan materi', meaning: 'Tema pertanyaan yang tidak bisa dijawab karena belum ada artikel yang membahasnya.' },
  { term: 'Kluster', meaning: 'Kelompok pertanyaan yang maknanya mirip, beserta satu kalimat "pertanyaan umum" yang mewakilinya.' },
  { term: 'Ambang kemiripan', meaning: 'Batas minimal kemiripan antara pertanyaan dan potongan materi agar potongan itu boleh dipakai.' },
  { term: 'Validator', meaning: 'Lima pemeriksaan aturan otomatis (panjang, sebutan, ayat, tautan, dan dasar materi) yang harus dilewati setiap jawaban AI.' },
  { term: 'Pengambilan materi', meaning: 'Proses membaca ulang lima situs untuk memasukkan artikel baru atau yang berubah ke dalam materi.' },
]

export const toc: TocEntry[] = [
  { id: 'mulai', title: 'Mulai di sini' },
  { id: 'alur', title: 'Perjalanan sebuah pertanyaan' },
  ...menuSections.map((s) => ({ id: s.id, title: s.title })),
  { id: 'rutinitas', title: 'Rutinitas yang disarankan' },
  { id: 'istilah', title: 'Istilah' },
]
