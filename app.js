/* ═══════════════════════════════════════════════════
   Simulasi Pensiunan Babada Corp – app.js
   Kalkulasi pensiun BPJS TK berbasis regulasi
   PP No. 45/2015 (JHT) & PP No. 46/2015 (JP)
   Developed by Ronald Smith
   ═══════════════════════════════════════════════════ */

'use strict';

// ── KONSTANTA REGULASI ──────────────────────────────
const CFG = {
  USIA_PENSIUN_NORMAL:   57,
  USIA_DIPERCEPAT_MIN:   46,
  MK_DIPERCEPAT_MIN:     10,
  MK_CACAT_MIN:           1,
  FAKTOR_JP:           0.01,
  JP_MIN:            300000,
  BATAS_GAJI_JP:    9559600,
  FAKTOR_ANUITAS:        15,
  JHT_PEMBERI:        0.037,
  JHT_KARYAUSAHAWAN:  0.020,
  // 3 skenario bunga JHT
  BUNGA_JHT: {
    konservatif: 0.03,   // 3%
    moderat:     0.06,   // 6%
    optimis:     0.12,   // 12%
  },
  REDUKSI_DIPERCEPAT: 0.040,
  JAMINAN_CACAT_BULAN:   25,
  PCT_AHLI_WARIS:      0.50,
};

// ── DATA STORE ─────────────────────────────────────
let karyausahawanList = JSON.parse(localStorage.getItem('babadacorp_data') || '[]');

function simpanData() {
  localStorage.setItem('babadacorp_data', JSON.stringify(karyausahawanList));
}

// ── UTILITIES ──────────────────────────────────────
function hitungSelisihTahun(tglAwal, tglAkhir) {
  const a = new Date(tglAwal), b = new Date(tglAkhir);
  let tahun = b.getFullYear() - a.getFullYear();
  const bulanDiff = b.getMonth() - a.getMonth();
  if (bulanDiff < 0 || (bulanDiff === 0 && b.getDate() < a.getDate())) tahun--;
  return Math.max(0, tahun);
}

function formatRp(angka) {
  if (angka === null || angka === undefined || isNaN(angka)) return '-';
  return 'Rp ' + Math.round(angka).toLocaleString('id-ID');
}

function parseGaji(str) {
  return parseInt(String(str).replace(/\D/g, ''), 10) || 0;
}

function showToast(msg, duration = 2800) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), duration);
}

// ── KALKULASI JHT PER SKENARIO BUNGA ───────────────
function hitungSaldoJHT(iuranBulanan, mk, bungaTahunan) {
  if (mk === 0) return 0;
  const r = bungaTahunan / 12;
  const n = mk * 12;
  return iuranBulanan * ((Math.pow(1 + r, n) - 1) / r);
}

// ── KALKULASI UTAMA ─────────────────────────────────
function hitungPensiun(k) {
  const ref   = k.tglBerhenti ? k.tglBerhenti : new Date().toISOString().split('T')[0];
  const usia  = hitungSelisihTahun(k.tglLahir, ref);
  const mk    = hitungSelisihTahun(k.tglMasuk, ref);
  const gaji  = k.gajiPokok;

  // Status
  let status;
  if      (usia >= CFG.USIA_PENSIUN_NORMAL + 3)  status = 'terlambat';
  else if (usia >= CFG.USIA_PENSIUN_NORMAL)       status = 'normal';
  else if (usia >= CFG.USIA_DIPERCEPAT_MIN && mk >= CFG.MK_DIPERCEPAT_MIN) status = 'dipercepat';
  else                                             status = 'belum';

  const sisaTahun  = Math.max(0, CFG.USIA_PENSIUN_NORMAL - usia);
  const gajiDasarJP = Math.min(gaji, CFG.BATAS_GAJI_JP);
  const jpNormal   = Math.max(CFG.FAKTOR_JP * mk * gajiDasarJP, CFG.JP_MIN);

  let jpDipercepat = 0;
  if (status === 'dipercepat') {
    const lebihAwal = CFG.USIA_PENSIUN_NORMAL - usia;
    const reduksi   = Math.min(CFG.REDUKSI_DIPERCEPAT * lebihAwal, 0.5);
    jpDipercepat    = Math.max(jpNormal * (1 - reduksi), CFG.JP_MIN);
  }

  const jpBulanan = (status === 'dipercepat') ? jpDipercepat : jpNormal;
  const jpLumpSum = jpBulanan * 12 * CFG.FAKTOR_ANUITAS;

  // JHT – iuran
  const iuranJHTPerBulan = (CFG.JHT_PEMBERI + CFG.JHT_KARYAUSAHAWAN) * gaji;

  // JHT – 3 skenario bunga
  const saldoJHT = {
    konservatif: hitungSaldoJHT(iuranJHTPerBulan, mk, CFG.BUNGA_JHT.konservatif),
    moderat:     hitungSaldoJHT(iuranJHTPerBulan, mk, CFG.BUNGA_JHT.moderat),
    optimis:     hitungSaldoJHT(iuranJHTPerBulan, mk, CFG.BUNGA_JHT.optimis),
  };

  // Total manfaat pakai skenario moderat (6%) sebagai default rekap
  const totalLumpSum = jpLumpSum + saldoJHT.moderat;

  const manfaatCacat = (mk >= CFG.MK_CACAT_MIN)
    ? Math.max(jpNormal, (CFG.JAMINAN_CACAT_BULAN * gaji) / 12) : 0;
  const manfaatAhliWaris = (mk >= CFG.MK_CACAT_MIN)
    ? jpBulanan * CFG.PCT_AHLI_WARIS : 0;

  return {
    usia, mk, gaji, gajiDasarJP, status, sisaTahun,
    jpNormal, jpDipercepat, jpBulanan, jpLumpSum,
    iuranJHTPerBulan, saldoJHT, totalLumpSum,
    manfaatCacat, manfaatAhliWaris,
  };
}

// ── TAMPILKAN HASIL ─────────────────────────────────
function tampilHasil(k, hasil) {
  const panel = document.getElementById('resultPanel');
  panel.style.display = 'block';

  const badgeMap = {
    normal:     ['✅ Pensiun Normal',           'badge-normal'],
    terlambat:  ['⚠️ Sudah Lewat Usia Pensiun', 'badge-terlambat'],
    dipercepat: ['⚡ Pensiun Dipercepat',        'badge-dipercepat'],
    belum:      ['🔵 Belum Dapat Pensiun',       'badge-belum'],
  };
  const [badgeTxt, badgeCls] = badgeMap[hasil.status];
  const badge = document.getElementById('resultBadge');
  badge.textContent = badgeTxt;
  badge.className   = `result-badge ${badgeCls}`;
  document.getElementById('resultNama').textContent = k.nama;

  document.getElementById('resultMeta').innerHTML = `
    <span>NIK: <strong>${k.nik}</strong></span>
    <span>Usia: <strong>${hasil.usia} tahun</strong></span>
    <span>Masa Kerja: <strong>${hasil.mk} tahun</strong></span>
    <span>Jabatan: <strong>${k.jabatan || '-'}</strong></span>
    ${hasil.sisaTahun > 0 ? `<span>Sisa ke pensiun: <strong>${hasil.sisaTahun} tahun</strong></span>` : ''}
  `;

  document.getElementById('resultGrid').innerHTML = `
    <div class="result-item">
      <div class="result-item-label">Gaji Pokok</div>
      <div class="result-item-value">${formatRp(hasil.gaji)}</div>
    </div>
    <div class="result-item">
      <div class="result-item-label">Gaji Dasar JP</div>
      <div class="result-item-value">${formatRp(hasil.gajiDasarJP)}</div>
    </div>
    <div class="result-item">
      <div class="result-item-label">JP Bulanan</div>
      <div class="result-item-value highlight">${formatRp(hasil.jpBulanan)}</div>
    </div>
    <div class="result-item">
      <div class="result-item-label">JP Lump Sum (15 th)</div>
      <div class="result-item-value highlight">${formatRp(hasil.jpLumpSum)}</div>
    </div>
    <div class="result-item">
      <div class="result-item-label">Iuran JHT / Bulan</div>
      <div class="result-item-value">${formatRp(hasil.iuranJHTPerBulan)}</div>
    </div>
    <div class="result-item">
      <div class="result-item-label">Total Manfaat (JP + JHT 6%)</div>
      <div class="result-item-value big">${formatRp(hasil.totalLumpSum)}</div>
    </div>
  `;

  // ── 3 Skenario Bunga JHT ──
  document.getElementById('jhtCompareGrid').innerHTML = `
    <div class="jht-card jht-card-konservatif">
      <div class="jht-card-label">🟡 Konservatif</div>
      <div class="jht-card-rate">3%</div>
      <div class="jht-card-saldo">${formatRp(hasil.saldoJHT.konservatif)}</div>
      <div class="jht-card-iuran">Iuran ${formatRp(hasil.iuranJHTPerBulan)}/bln</div>
    </div>
    <div class="jht-card jht-card-moderat">
      <div class="jht-card-label">🟢 Moderat (Default)</div>
      <div class="jht-card-rate">6%</div>
      <div class="jht-card-saldo">${formatRp(hasil.saldoJHT.moderat)}</div>
      <div class="jht-card-iuran">Iuran ${formatRp(hasil.iuranJHTPerBulan)}/bln</div>
    </div>
    <div class="jht-card jht-card-optimis">
      <div class="jht-card-label">🔵 Optimis</div>
      <div class="jht-card-rate">12%</div>
      <div class="jht-card-saldo">${formatRp(hasil.saldoJHT.optimis)}</div>
      <div class="jht-card-iuran">Iuran ${formatRp(hasil.iuranJHTPerBulan)}/bln</div>
    </div>
  `;

  // ── Skenario Lengkap ──
  document.getElementById('resultScenarios').innerHTML = `
    <div style="font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:.5rem">Semua Skenario Pensiun</div>
    <div class="scenario-row">
      <span class="scenario-icon">✅</span>
      <div class="scenario-info">
        <div class="scenario-title">Pensiun Normal (usia 57)</div>
        <div class="scenario-desc">1% × ${hasil.mk} th × ${formatRp(hasil.gajiDasarJP)}</div>
      </div>
      <span class="scenario-value">${formatRp(hasil.jpNormal)}/bln</span>
    </div>
    ${hasil.jpDipercepat > 0 ? `
    <div class="scenario-row">
      <span class="scenario-icon">⚡</span>
      <div class="scenario-info">
        <div class="scenario-title">Pensiun Dipercepat (usia ${hasil.usia})</div>
        <div class="scenario-desc">Reduksi 4% × ${CFG.USIA_PENSIUN_NORMAL - hasil.usia} tahun lebih awal</div>
      </div>
      <span class="scenario-value">${formatRp(hasil.jpDipercepat)}/bln</span>
    </div>` : ''}
    <div class="scenario-row">
      <span class="scenario-icon">🦽</span>
      <div class="scenario-info">
        <div class="scenario-title">Pensiun Cacat Total</div>
        <div class="scenario-desc">${hasil.mk >= CFG.MK_CACAT_MIN ? 'MAX(JP Normal, 25 bulan upah)' : 'Belum memenuhi syarat masa kerja minimum'}</div>
      </div>
      <span class="scenario-value">${hasil.manfaatCacat > 0 ? formatRp(hasil.manfaatCacat)+'/bln' : '—'}</span>
    </div>
    <div class="scenario-row">
      <span class="scenario-icon">🕊️</span>
      <div class="scenario-info">
        <div class="scenario-title">Meninggal – Manfaat Ahli Waris</div>
        <div class="scenario-desc">${hasil.manfaatAhliWaris > 0 ? '50% dari JP Bulanan untuk ahli waris' : 'Belum memenuhi syarat masa kerja minimum'}</div>
      </div>
      <span class="scenario-value">${hasil.manfaatAhliWaris > 0 ? formatRp(hasil.manfaatAhliWaris)+'/bln' : '—'}</span>
    </div>
    <div class="scenario-row" style="background:var(--green-lt);border-color:var(--green)">
      <span class="scenario-icon">💰</span>
      <div class="scenario-info">
        <div class="scenario-title" style="color:var(--green)">Total Manfaat ${k.jenisBayar} (JP + JHT 6%)</div>
        <div class="scenario-desc">JP Lump Sum + Estimasi Saldo JHT skenario moderat</div>
      </div>
      <span class="scenario-value" style="color:var(--green);font-size:1.15rem">${formatRp(hasil.totalLumpSum)}</span>
    </div>
  `;

  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── TAMBAH KARYAUSAHAWAN ────────────────────────────
function tambahKaryausahawan() {
  const errEl = document.getElementById('formError');
  errEl.textContent = '';

  const nama     = document.getElementById('fNama').value.trim();
  const nik      = document.getElementById('fNIK').value.trim();
  const lahir    = document.getElementById('fLahir').value;
  const masuk    = document.getElementById('fMasuk').value;
  const berhenti = document.getElementById('fBerhenti').value;
  const gajiStr  = document.getElementById('fGaji').value;
  const jabatan  = document.getElementById('fJabatan').value.trim();
  const divisi   = document.getElementById('fDivisi').value.trim();
  const bpjs     = document.getElementById('fBPJS').value.trim();
  const bayar    = document.getElementById('fBayar').value;

  if (!nama)    { errEl.textContent = '⚠ Nama lengkap wajib diisi.'; return; }
  if (!nik)     { errEl.textContent = '⚠ NIK / ID Karyausahawan wajib diisi.'; return; }
  if (!lahir)   { errEl.textContent = '⚠ Tanggal lahir wajib diisi.'; return; }
  if (!masuk)   { errEl.textContent = '⚠ Tanggal masuk kerja wajib diisi.'; return; }
  const gaji = parseGaji(gajiStr);
  if (!gaji || gaji < 1000) { errEl.textContent = '⚠ Gaji pokok wajib diisi dengan benar.'; return; }
  if (new Date(lahir) >= new Date(masuk)) { errEl.textContent = '⚠ Tanggal masuk kerja harus setelah tanggal lahir.'; return; }
  if (berhenti && new Date(berhenti) < new Date(masuk)) { errEl.textContent = '⚠ Tanggal berhenti tidak valid.'; return; }
  if (karyausahawanList.find(k => k.nik === nik)) {
    errEl.textContent = `⚠ NIK "${nik}" sudah ada dalam daftar.`; return;
  }

  const k = {
    id: Date.now(),
    nama, nik,
    tglLahir:   lahir,
    tglMasuk:   masuk,
    tglBerhenti: berhenti || null,
    gajiPokok:  gaji,
    jabatan, divisi,
    noBPJS:     bpjs,
    jenisBayar: bayar,
  };

  karyausahawanList.push(k);
  simpanData();
  updateStats();
  renderTable();

  const hasil = hitungPensiun(k);
  tampilHasil(k, hasil);
  showToast(`✅ ${nama} berhasil ditambahkan!`);
  resetForm();
}

// ── RESET FORM ──────────────────────────────────────
function resetForm() {
  ['fNama','fNIK','fLahir','fMasuk','fBerhenti','fGaji','fJabatan','fDivisi','fBPJS'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('fBayar').value = 'Lump Sum';
  document.getElementById('formError').textContent = '';
}

// ── HAPUS ───────────────────────────────────────────
function hapusKaryausahawan(id) {
  const k = karyausahawanList.find(x => x.id === id);
  if (!k) return;
  if (!confirm(`Hapus data ${k.nama}?`)) return;
  karyausahawanList = karyausahawanList.filter(x => x.id !== id);
  simpanData(); updateStats(); renderTable();
  showToast(`🗑 Data ${k.nama} dihapus.`);
}

function hapusSemua() {
  if (!karyausahawanList.length) return showToast('Tidak ada data untuk dihapus.');
  if (!confirm('Hapus SEMUA data karyausahawan? Tindakan ini tidak bisa dibatalkan.')) return;
  karyausahawanList = [];
  simpanData(); updateStats(); renderTable();
  showToast('🗑 Semua data telah dihapus.');
}

// ── LIHAT DETAIL MODAL ──────────────────────────────
function lihatDetail(id) {
  const k = karyausahawanList.find(x => x.id === id);
  if (!k) return;
  const h = hitungPensiun(k);
  const statusLabel = {
    normal:     '✅ Pensiun Normal',
    terlambat:  '⚠️ Sudah Lewat Usia Pensiun',
    dipercepat: '⚡ Bisa Pensiun Dipercepat',
    belum:      '🔵 Belum Memenuhi Syarat',
  };

  document.getElementById('modalContent').innerHTML = `
    <h2 style="font-family:var(--font-serif);font-size:1.5rem;margin-bottom:.2rem">${k.nama}</h2>
    <p style="color:var(--ink-muted);margin-bottom:1.25rem">${k.nik} · ${k.jabatan||'-'} · ${k.divisi||'-'}</p>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-bottom:1.25rem">
      ${infoRow('Tanggal Lahir', new Date(k.tglLahir).toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}))}
      ${infoRow('Tanggal Masuk', new Date(k.tglMasuk).toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}))}
      ${infoRow('Usia', h.usia + ' tahun')}
      ${infoRow('Masa Kerja', h.mk + ' tahun')}
      ${infoRow('Status', statusLabel[h.status])}
      ${infoRow('Pilihan Bayar', k.jenisBayar)}
      ${infoRow('No. BPJS TK', k.noBPJS||'-')}
      ${h.sisaTahun > 0 ? infoRow('Sisa ke Pensiun', h.sisaTahun + ' tahun') : ''}
    </div>

    <div style="font-size:.78rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:.6rem">Komponen JP</div>
    <table style="width:100%;border-collapse:collapse;font-size:.86rem;margin-bottom:1.25rem">
      <thead><tr style="background:var(--ink);color:#fff">
        <th style="padding:.55rem .85rem;text-align:left">Komponen</th>
        <th style="padding:.55rem .85rem;text-align:right">Nilai</th>
      </tr></thead>
      <tbody>
        ${tableRow('Gaji Pokok', formatRp(h.gaji))}
        ${tableRow('Gaji Dasar JP', formatRp(h.gajiDasarJP))}
        ${tableRow('JP Bulanan', formatRp(h.jpBulanan), true)}
        ${tableRow('JP Lump Sum (15 th)', formatRp(h.jpLumpSum), true)}
        ${tableRow('Iuran JHT/Bulan (5,7%)', formatRp(h.iuranJHTPerBulan))}
        ${tableRow('Manfaat Cacat Total', h.manfaatCacat > 0 ? formatRp(h.manfaatCacat)+'/bln' : '—')}
        ${tableRow('Manfaat Ahli Waris', h.manfaatAhliWaris > 0 ? formatRp(h.manfaatAhliWaris)+'/bln' : '—')}
      </tbody>
    </table>

    <div style="font-size:.78rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:.6rem">Estimasi Saldo JHT – 3 Skenario Bunga</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.65rem;margin-bottom:1rem">
      <div style="background:#fffde7;border:2px solid #f9a825;border-radius:8px;padding:.85rem;text-align:center">
        <div style="font-size:.7rem;font-weight:700;color:#e65100;letter-spacing:.06em;text-transform:uppercase">Konservatif</div>
        <div style="font-size:1.3rem;font-weight:900;font-family:var(--font-serif);color:#e65100">3%</div>
        <div style="font-size:.88rem;font-weight:600">${formatRp(h.saldoJHT.konservatif)}</div>
      </div>
      <div style="background:var(--green-lt);border:2px solid var(--green);border-radius:8px;padding:.85rem;text-align:center">
        <div style="font-size:.7rem;font-weight:700;color:var(--green);letter-spacing:.06em;text-transform:uppercase">Moderat ★</div>
        <div style="font-size:1.3rem;font-weight:900;font-family:var(--font-serif);color:var(--green)">6%</div>
        <div style="font-size:.88rem;font-weight:600">${formatRp(h.saldoJHT.moderat)}</div>
      </div>
      <div style="background:var(--blue-lt);border:2px solid var(--blue);border-radius:8px;padding:.85rem;text-align:center">
        <div style="font-size:.7rem;font-weight:700;color:var(--blue);letter-spacing:.06em;text-transform:uppercase">Optimis</div>
        <div style="font-size:1.3rem;font-weight:900;font-family:var(--font-serif);color:var(--blue)">12%</div>
        <div style="font-size:.88rem;font-weight:600">${formatRp(h.saldoJHT.optimis)}</div>
      </div>
    </div>

    <div style="background:var(--green-lt);border:2px solid var(--green);border-radius:8px;padding:1rem;text-align:center">
      <div style="font-size:.75rem;font-weight:700;color:var(--green);letter-spacing:.06em;text-transform:uppercase;margin-bottom:.25rem">Total Manfaat (JP + JHT 6%)</div>
      <div style="font-size:1.5rem;font-weight:900;font-family:var(--font-serif);color:var(--green)">${formatRp(h.totalLumpSum)}</div>
    </div>
  `;
  document.getElementById('modalOverlay').classList.add('open');
}

function infoRow(label, val) {
  return `<div style="background:var(--bg);padding:.65rem .85rem;border-radius:8px;border:1px solid var(--border)">
    <div style="font-size:.7rem;font-weight:700;color:var(--ink-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem">${label}</div>
    <div style="font-weight:600;font-size:.88rem">${val}</div>
  </div>`;
}
function tableRow(label, val, bold = false) {
  const style = bold ? 'color:var(--accent);font-weight:700' : '';
  return `<tr style="border-bottom:1px solid var(--border)">
    <td style="padding:.55rem .85rem">${label}</td>
    <td style="padding:.55rem .85rem;text-align:right;${style}">${val}</td>
  </tr>`;
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
}

// ── RENDER TABLE ────────────────────────────────────
function renderTable() {
  const tbody   = document.getElementById('tableBody');
  const emptyEl = document.getElementById('emptyState');
  const q  = (document.getElementById('searchInput').value || '').toLowerCase();
  const fs = (document.getElementById('filterStatus').value || '').toLowerCase();

  let list = karyausahawanList.filter(k => {
    const h       = hitungPensiun(k);
    const matchQ  = !q ||
      k.nama.toLowerCase().includes(q) ||
      k.nik.toLowerCase().includes(q)  ||
      (k.jabatan||'').toLowerCase().includes(q) ||
      (k.divisi||'').toLowerCase().includes(q);
    const matchSt = !fs || h.status === fs;
    return matchQ && matchSt;
  });

  if (list.length === 0) {
    tbody.innerHTML = '';
    emptyEl.style.display = 'block';
    return;
  }
  emptyEl.style.display = 'none';

  const statusDisplay = {
    normal:     '<span class="status-badge" style="background:var(--green-lt);color:var(--green)">✅ Normal</span>',
    terlambat:  '<span class="status-badge" style="background:var(--orange-lt);color:var(--orange)">⚠️ Terlambat</span>',
    dipercepat: '<span class="status-badge" style="background:var(--blue-lt);color:var(--blue)">⚡ Dipercepat</span>',
    belum:      '<span class="status-badge" style="background:#f0f4ff;color:#5c6bc0">🔵 Belum</span>',
  };

  tbody.innerHTML = list.map((k, i) => {
    const h = hitungPensiun(k);
    return `<tr>
      <td>${i+1}</td>
      <td style="font-weight:600">${k.nik}</td>
      <td><strong>${k.nama}</strong><br/><small style="color:var(--ink-muted)">${k.jabatan||''} ${k.divisi?'· '+k.divisi:''}</small></td>
      <td>${h.usia} th</td>
      <td>${h.mk} th</td>
      <td>${statusDisplay[h.status]||''}</td>
      <td style="font-weight:500">${formatRp(h.gaji)}</td>
      <td style="color:var(--accent);font-weight:600">${formatRp(h.jpBulanan)}</td>
      <td>${formatRp(h.saldoJHT.moderat)}</td>
      <td style="color:var(--green);font-weight:700">${formatRp(h.totalLumpSum)}</td>
      <td>
        <button class="btn-view" onclick="lihatDetail(${k.id})">Detail</button>
        <button class="btn-del"  onclick="hapusKaryausahawan(${k.id})">Hapus</button>
      </td>
    </tr>`;
  }).join('');
}

// ── UPDATE STATS ────────────────────────────────────
function updateStats() {
  const c = { total: karyausahawanList.length, normal: 0, terlambat: 0, dipercepat: 0, belum: 0 };
  karyausahawanList.forEach(k => { const h = hitungPensiun(k); if (h.status in c) c[h.status]++; });
  animCount('statTotal',      c.total);
  animCount('statNormal',     c.normal);
  animCount('statTerlambat',  c.terlambat);
  animCount('statDipercepat', c.dipercepat);
}

function animCount(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const start = parseInt(el.textContent) || 0;
  const diff  = target - start;
  if (diff === 0) return;
  const step = diff / 20;
  let cur = start;
  const timer = setInterval(() => {
    cur += step;
    if ((diff > 0 && cur >= target) || (diff < 0 && cur <= target)) {
      el.textContent = target; clearInterval(timer);
    } else { el.textContent = Math.round(cur); }
  }, 25);
}

// ── EKSPOR CSV ──────────────────────────────────────
function exportCSV() {
  if (!karyausahawanList.length) { showToast('⚠ Tidak ada data untuk diekspor.'); return; }

  const headers = [
    'No','NIK','Nama','Jabatan','Divisi','Tgl Lahir','Tgl Masuk','Tgl Berhenti',
    'Gaji Pokok','Usia','Masa Kerja','Status','Gaji Dasar JP',
    'JP Bulanan (Rp)','JP Lump Sum (Rp)','Iuran JHT/Bln (Rp)',
    'Saldo JHT 3% (Rp)','Saldo JHT 6% (Rp)','Saldo JHT 12% (Rp)',
    'Total Manfaat JP+JHT6% (Rp)','Manfaat Cacat (Rp/bln)','Manfaat Ahli Waris (Rp/bln)',
    'Pilihan Bayar','No BPJS TK'
  ];

  const statusMap = { normal:'Normal', terlambat:'Terlambat', dipercepat:'Dipercepat', belum:'Belum Pensiun' };

  const rows = karyausahawanList.map((k, i) => {
    const h = hitungPensiun(k);
    return [
      i+1, k.nik, k.nama, k.jabatan||'', k.divisi||'',
      k.tglLahir, k.tglMasuk, k.tglBerhenti||'',
      h.gaji, h.usia, h.mk, statusMap[h.status]||'',
      h.gajiDasarJP, Math.round(h.jpBulanan), Math.round(h.jpLumpSum),
      Math.round(h.iuranJHTPerBulan),
      Math.round(h.saldoJHT.konservatif),
      Math.round(h.saldoJHT.moderat),
      Math.round(h.saldoJHT.optimis),
      Math.round(h.totalLumpSum),
      Math.round(h.manfaatCacat), Math.round(h.manfaatAhliWaris),
      k.jenisBayar, k.noBPJS||''
    ].map(v => `"${String(v).replace(/"/g,'""')}"`).join(',');
  });

  const csv  = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `BabadaCorp_Pensiun_${new Date().toISOString().split('T')[0]}.csv`;
  a.click(); URL.revokeObjectURL(url);
  showToast('✅ File CSV berhasil diunduh!');
}

// ── FORMAT GAJI INPUT ───────────────────────────────
document.getElementById('fGaji').addEventListener('input', function() {
  const raw = this.value.replace(/\D/g,'');
  this.value = raw ? parseInt(raw).toLocaleString('id-ID') : '';
});

// ── STICKY HEADER ───────────────────────────────────
window.addEventListener('scroll', () => {
  document.getElementById('siteHeader').classList.toggle('scrolled', window.scrollY > 10);
});

// ── MOBILE MENU ─────────────────────────────────────
function toggleMenu() {
  document.getElementById('mobileNav').classList.toggle('open');
}

// ── KEYBOARD ────────────────────────────────────────
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// ── INIT ─────────────────────────────────────────────
updateStats();
renderTable();
