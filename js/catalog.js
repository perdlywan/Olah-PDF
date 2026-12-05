// Complete 40-tool catalog organized into the 6 mega-menu columns matching the reference layout

export const TOOL_COLUMNS = [
  {
    id: 'col-1',
    groups: [
      {
        title: 'Kompres',
        tools: [
          {
            id: 'mengompres-pdf',
            name: 'Mengompres PDF',
            desc: 'Kecilkan ukuran file PDF tanpa mengorbankan keterbacaan.',
            color: '#E5322D',
            badge: 'compress',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
      {
        title: 'Konversi',
        tools: [
          {
            id: 'pengonversi-pdf',
            name: 'Pengonversi PDF',
            desc: 'Konverter serbaguna: deteksi otomatis gambar, dokumen, teks, atau PDF.',
            color: '#E5322D',
            badge: 'convert',
            accept: '.pdf,.jpg,.jpeg,.png,.webp,.txt,.html,.htm,.csv,.rtf,.docx,.xlsx,.pptx,.odt,.epub',
            multiple: true,
          },
          {
            id: 'pdf-ocr',
            name: 'PDF OCR',
            desc: 'Ekstrak teks dari PDF hasil scan dan buat PDF yang dapat dicari (OCR).',
            color: '#E5322D',
            badge: 'OCR',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pdf-ke-pdfa',
            name: 'PDF ke PDF/A',
            desc: 'Konversi dokumen PDF ke format arsip jangka panjang PDF/A-1b.',
            color: '#E5322D',
            badge: 'PDF/A',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
      {
        title: 'PDF ke Gambar',
        tools: [
          {
            id: 'pdf-ke-jpg',
            name: 'PDF ke JPG',
            desc: 'Ubah setiap halaman PDF menjadi gambar JPG berkualitas tinggi.',
            color: '#F59E0B',
            badge: 'JPG',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pdf-ke-png',
            name: 'PDF ke PNG',
            desc: 'Ekspor halaman PDF ke gambar PNG tajam (unduh satuan atau ZIP).',
            color: '#F59E0B',
            badge: 'PNG',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
    ],
  },
  {
    id: 'col-2',
    groups: [
      {
        title: 'Gambar ke PDF',
        tools: [
          {
            id: 'jpg-ke-pdf',
            name: 'JPG ke PDF',
            desc: 'Gabungkan gambar JPG, PNG, atau WebP menjadi satu file PDF rapi.',
            color: '#F59E0B',
            badge: 'image',
            accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
            multiple: true,
          },
        ],
      },
      {
        title: 'PDF ke Office',
        tools: [
          {
            id: 'pdf-ke-word',
            name: 'PDF ke Word',
            desc: 'Konversi konten PDF menjadi dokumen Microsoft Word (.docx).',
            color: '#2B579A',
            badge: 'W',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pdf-ke-excel',
            name: 'PDF ke Excel',
            desc: 'Ekstrak tabel & baris teks PDF ke spreadsheet Excel (.xlsx).',
            color: '#217346',
            badge: 'X',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pdf-ke-ppt',
            name: 'PDF ke PPT',
            desc: 'Ubah halaman PDF menjadi slide presentasi PowerPoint (.pptx).',
            color: '#D24726',
            badge: 'P',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
      {
        title: 'Office ke PDF',
        tools: [
          {
            id: 'word-ke-pdf',
            name: 'Word ke PDF',
            desc: 'Konversi file Microsoft Word (.docx) menjadi PDF.',
            color: '#2B579A',
            badge: 'W',
            accept: '.docx',
            multiple: false,
          },
          {
            id: 'excel-ke-pdf',
            name: 'Excel ke PDF',
            desc: 'Konversi spreadsheet Excel (.xlsx / .xls) menjadi tabel PDF.',
            color: '#217346',
            badge: 'X',
            accept: '.xlsx,.xls',
            multiple: false,
          },
          {
            id: 'ppt-ke-pdf',
            name: 'PPT ke PDF',
            desc: 'Ekstrak slide PowerPoint (.pptx) dan simpan sebagai dokumen PDF.',
            color: '#D24726',
            badge: 'P',
            accept: '.pptx',
            multiple: false,
          },
        ],
      },
    ],
  },
  {
    id: 'col-3',
    groups: [
      {
        title: 'OpenOffice ke PDF',
        tools: [
          {
            id: 'odt-ke-pdf',
            name: 'ODT ke PDF',
            desc: 'Konversi dokumen OpenOffice / LibreOffice (.odt) ke PDF.',
            color: '#0EA5E9',
            badge: 'ODT',
            accept: '.odt',
            multiple: false,
          },
        ],
      },
      {
        title: 'Konversikan ke PDF',
        tools: [
          {
            id: 'txt-ke-pdf',
            name: 'TXT ke PDF',
            desc: 'Ubah file teks polos (.txt) atau catatan menjadi PDF terformat.',
            color: '#0284C7',
            badge: 'TXT',
            accept: '.txt,.md,.log',
            multiple: false,
          },
          {
            id: 'rtf-ke-pdf',
            name: 'RTF ke PDF',
            desc: 'Konversi dokumen Rich Text Format (.rtf) menjadi PDF.',
            color: '#0284C7',
            badge: 'RTF',
            accept: '.rtf',
            multiple: false,
          },
          {
            id: 'html-ke-pdf',
            name: 'HTML ke PDF',
            desc: 'Render file HTML atau cuplikan kode web langsung ke PDF.',
            color: '#0284C7',
            badge: 'HTML',
            accept: '.html,.htm',
            multiple: false,
          },
          {
            id: 'epub-ke-pdf',
            name: 'EPUB ke PDF',
            desc: 'Konversi e-book (.epub) beserta babnya menjadi PDF.',
            color: '#0284C7',
            badge: 'EPUB',
            accept: '.epub',
            multiple: false,
          },
          {
            id: 'csv-ke-pdf',
            name: 'CSV ke PDF',
            desc: 'Ubah data tabel CSV menjadi laporan PDF berstruktur rapi.',
            color: '#16A34A',
            badge: 'CSV',
            accept: '.csv',
            multiple: false,
          },
        ],
      },
      {
        title: 'iWork ke PDF',
        tools: [
          {
            id: 'halaman-ke-pdf',
            name: 'Halaman ke PDF',
            desc: 'Konversi file Apple Pages (.pages) menjadi PDF.',
            color: '#2563EB',
            badge: 'pages',
            accept: '.pages',
            multiple: false,
          },
        ],
      },
    ],
  },
  {
    id: 'col-4',
    groups: [
      {
        title: 'Atur',
        tools: [
          {
            id: 'menggabungkan-pdf',
            name: 'Menggabungkan PDF',
            desc: 'Gabungkan beberapa file PDF menjadi satu dokumen dengan urutan bebas.',
            color: '#7C3AED',
            badge: 'merge',
            accept: '.pdf',
            multiple: true,
          },
          {
            id: 'pisahkan-pdf',
            name: 'Pisahkan PDF',
            desc: 'Pecah satu PDF menjadi beberapa file berdasarkan rentang halaman.',
            color: '#7C3AED',
            badge: 'split',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'putar-pdf',
            name: 'Putar PDF',
            desc: 'Putar halaman PDF tertentu atau seluruh dokumen 90°, 180°, 270°.',
            color: '#7C3AED',
            badge: 'rotate',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'hapus-halaman-pdf',
            name: 'Hapus Halaman PDF',
            desc: 'Pilih dan hapus halaman yang tidak diinginkan dari dokumen PDF.',
            color: '#7C3AED',
            badge: 'delete',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'ekstrak-halaman-pdf',
            name: 'Ekstrak Halaman PDF',
            desc: 'Ambil halaman tertentu dari PDF dan simpan sebagai PDF baru.',
            color: '#7C3AED',
            badge: 'extract',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'atur-pdf',
            name: 'Atur PDF',
            desc: 'Susun ulang urutan, duplikat, putar, atau hapus halaman secara visual.',
            color: '#7C3AED',
            badge: 'organize',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
    ],
  },
  {
    id: 'col-5',
    groups: [
      {
        title: 'Sunting',
        tools: [
          {
            id: 'edit-pdf',
            name: 'Edit PDF',
            desc: 'Tambahkan teks, gambar, bentuk, dan coretan langsung di halaman PDF.',
            color: '#0D9488',
            badge: 'edit',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'anotator-pdf',
            name: 'Anotator PDF',
            desc: 'Sorot (highlight), beri catatan, dan gambar anotasi di PDF.',
            color: '#0D9488',
            badge: 'annotate',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pembaca-pdf',
            name: 'Pembaca PDF',
            desc: 'Baca PDF dengan nyaman: zoom, thumbnail, pencarian teks & mode cetak.',
            color: '#0D9488',
            badge: 'reader',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'nomor-halaman',
            name: 'Nomor Halaman',
            desc: 'Tambahkan penomoran halaman otomatis dengan posisi & format kustom.',
            color: '#0D9488',
            badge: 'numbers',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pangkas-pdf',
            name: 'Pangkas PDF',
            desc: 'Potong (crop) margin atau area tertentu pada halaman PDF.',
            color: '#0D9488',
            badge: 'crop',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'sunting-pdf',
            name: 'Sunting PDF',
            desc: 'Sensor permanen (redact) teks atau area sensitif pada dokumen PDF.',
            color: '#0D9488',
            badge: 'redact',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'tanda-air-pdf',
            name: 'Tanda Air PDF',
            desc: 'Berikan watermark teks atau logo transparan ke seluruh halaman PDF.',
            color: '#0D9488',
            badge: 'watermark',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'pengisi-formulir-pdf',
            name: 'Pengisi Formulir PDF',
            desc: 'Isi kolom formulir interaktif PDF (AcroForm) atau tambah teks cepat.',
            color: '#0D9488',
            badge: 'form',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'bagikan-pdf',
            name: 'Bagikan PDF',
            desc: 'Ekspor paket HTML mandiri, QR Code, atau bagikan via Web Share.',
            color: '#0D9488',
            badge: 'share',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
    ],
  },
  {
    id: 'col-6',
    groups: [
      {
        title: 'Isi & Tanda Tangan',
        tools: [
          {
            id: 'tanda-tangani-pdf',
            name: 'Tanda Tangani PDF',
            desc: 'Buat tanda tangan digital (gambar/ketik/unggah) & tempel di PDF.',
            color: '#D946EF',
            badge: 'sign',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'minta-tanda-tangan',
            name: 'Minta Tanda Tangan',
            desc: 'Siapkan titik tanda tangan & ekspor paket penandatanganan mandiri.',
            color: '#FACC15',
            textColor: '#111827',
            badge: 'request',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
      {
        title: 'Lindungi',
        tools: [
          {
            id: 'buka-kunci-pdf',
            name: 'Buka kunci PDF',
            desc: 'Hapus kata sandi dan batasan cetak/salin dari file PDF.',
            color: '#F43F5E',
            badge: 'unlock',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'lindungi-pdf',
            name: 'Lindungi PDF',
            desc: 'Enkripsi dan kunci PDF dengan kata sandi buka & izin pengguna.',
            color: '#F43F5E',
            badge: 'protect',
            accept: '.pdf',
            multiple: false,
          },
          {
            id: 'ratakan-pdf',
            name: 'Ratakan PDF',
            desc: 'Gabungkan (flatten) formulir & anotasi agar tidak bisa diubah lagi.',
            color: '#F43F5E',
            badge: 'flatten',
            accept: '.pdf',
            multiple: false,
          },
        ],
      },
    ],
  },
];

export const ALL_TOOLS = TOOL_COLUMNS.flatMap((col) =>
  col.groups.flatMap((grp) =>
    grp.tools.map((t) => ({ ...t, category: grp.title }))
  )
);

export function getToolById(id) {
  return ALL_TOOLS.find((t) => t.id === id) || null;
}

export function renderToolIconSvg(tool) {
  const stroke = tool.textColor || '#FFFFFF';
  const badge = tool.badge;
  const textBadges = ['OCR', 'PDF/A', 'JPG', 'PNG', 'W', 'X', 'P', 'ODT', 'TXT', 'RTF', 'HTML', 'EPUB', 'CSV'];

  if (textBadges.includes(badge)) {
    const fontSize = badge.length >= 5 ? 7 : badge.length === 4 ? 7.5 : badge.length === 3 ? 9 : 14;
    const fontWeight = badge.length === 1 ? '800' : '700';
    return `
      <svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
        <text x="14" y="15.5" text-anchor="middle" dominant-baseline="central"
          fill="${stroke}" font-family="Inter, system-ui, sans-serif"
          font-size="${fontSize}" font-weight="${fontWeight}" letter-spacing="-0.2">${badge}</text>
      </svg>`;
  }

  const icons = {
    compress: `<path d="M5 10h5V5M23 10h-5V5M5 18h5v5M23 18h-5v5" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    convert: `<path d="M7 10h11l-3-3M21 18H10l3 3" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    image: `<rect x="4" y="5" width="20" height="18" rx="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="10" cy="11" r="2" fill="${stroke}"/><path d="M5 20l5-5 4 4 3-3 6 4" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    pages: `<path d="M6 21l13-13 3 3-13 13-4 1 1-4z" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/><path d="M16 11l3 3" stroke="${stroke}" stroke-width="2"/>`,
    merge: `<rect x="4" y="5" width="12" height="14" rx="2" fill="none" stroke="${stroke}" stroke-width="2"/><rect x="12" y="9" width="12" height="14" rx="2" fill="${tool.color}" stroke="${stroke}" stroke-width="2"/><path d="M18 13v6M15 16h6" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`,
    split: `<circle cx="9" cy="9" r="3" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="9" cy="19" r="3" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M11.5 11L22 20M11.5 17L22 8" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`,
    rotate: `<path d="M21 12a8 8 0 1 1-2.6-5.9L21 8" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/><path d="M21 4v5h-5" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    delete: `<path d="M6 8h16M10 8V5h8v3M8 8l1 14h10l1-14M12 12v6M16 12v6" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    extract: `<rect x="4" y="5" width="9" height="9" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><rect x="15" y="5" width="9" height="9" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><rect x="4" y="16" width="9" height="8" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><path d="M16 20h7M20 17l3 3-3 3" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    organize: `<rect x="4" y="5" width="8" height="8" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><rect x="16" y="5" width="8" height="8" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><rect x="4" y="16" width="8" height="8" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><rect x="16" y="16" width="8" height="8" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/>`,
    edit: `<path d="M6 7h16M14 7v14M10 21h8" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`,
    annotate: `<path d="M7 20l2-6L19 4l4 4-10 10-6 2z" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/><path d="M16 7l4 4" stroke="${stroke}" stroke-width="2"/>`,
    reader: `<rect x="6" y="4" width="16" height="20" rx="2" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M10 10h8M10 14h8M10 18h5" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`,
    numbers: `<rect x="4" y="7" width="12" height="15" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.8"/><text x="19" y="15" fill="${stroke}" font-size="11" font-weight="700" font-family="sans-serif">#</text>`,
    crop: `<path d="M8 4v14h14M4 8h14v14" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`,
    redact: `<path d="M5 9h18M5 14h12M5 19h18" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/><rect x="13" y="12" width="10" height="4" rx="1" fill="${stroke}"/>`,
    watermark: `<path d="M14 5v8M9 13h10l1 5H8l1-5zM6 21h16" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    form: `<rect x="5" y="5" width="18" height="18" rx="2" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M9 11h10M9 16h6" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`,
    share: `<circle cx="19" cy="7" r="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="8" cy="14" r="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="19" cy="21" r="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M10.2 12.7l6.6-4.2M10.2 15.3l6.6 4.2" stroke="${stroke}" stroke-width="2"/>`,
    sign: `<path d="M5 20c3-6 5-10 7-4s3 4 5-1 3 4 6 3" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 23h18" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>`,
    request: `<path d="M6 21l2-5L18 6l4 4-10 10-6 1z" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/><path d="M6 22h16" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`,
    unlock: `<rect x="6" y="12" width="16" height="11" rx="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M10 12V8.5a4 4 0 0 1 7.6-1.7" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="17.5" r="1.5" fill="${stroke}"/>`,
    protect: `<rect x="6" y="12" width="16" height="11" rx="2.5" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M10 12V8.5a4 4 0 0 1 8 0V12" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="17.5" r="1.5" fill="${stroke}"/>`,
    flatten: `<path d="M14 5v9M10 10l4 4 4-4M6 18h16M6 22h16" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  };

  return `<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">${icons[badge] || icons.edit}</svg>`;
}
