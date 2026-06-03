function _buildTicketPDF(opts) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: [80, 297] });

  pdf.setProperties({
    title: opts.titulo || 'Reporte BazarZaZ',
    author: opts.usuario || 'Administrador',
    subject: 'Reporte generado por el sistema',
    creator: 'BazarZaZ - Sistema Ecommerce | MongoDB + Express + Node.js',
  });

  const PW = 80, ML = 4, MR = 4, CW = PW - ML - MR;
  let y = 4;
  let pagina = 1;
  const BM = 8;
  const maxY = 297 - BM;

  function checkPage() {
    if (y <= maxY) return;
    pdf.setFont('Courier', 'normal');
    pdf.setFontSize(6);
    const r = '-- Pagina ' + pagina + ' --';
    const tw = pdf.getStringUnitWidth(r) * 6 / pdf.internal.scaleFactor;
    pdf.text(r, ML + (CW - tw) / 2, y);
    pdf.addPage([80, 297]);
    pagina++;
    y = 4;
  }

  function centerText(txt, sz) {
    pdf.setFont('Courier', 'normal');
    pdf.setFontSize(sz);
    const tw = pdf.getStringUnitWidth(txt) * sz / pdf.internal.scaleFactor;
    pdf.text(txt, ML + (CW - tw) / 2, y);
  }

  function centerBold(txt, sz) {
    pdf.setFont('Courier', 'bold');
    pdf.setFontSize(sz);
    const tw = pdf.getStringUnitWidth(txt) * sz / pdf.internal.scaleFactor;
    pdf.text(txt, ML + (CW - tw) / 2, y);
  }

  function sep(ch, sz) {
    pdf.setFont('Courier', 'normal');
    pdf.setFontSize(sz);
    const cw = pdf.getStringUnitWidth(ch) * sz / pdf.internal.scaleFactor;
    const n = Math.max(1, Math.floor(CW / cw));
    pdf.text(ch.repeat(n), ML, y);
  }

  function line(txt, sz) {
    pdf.setFont('Courier', 'normal');
    pdf.setFontSize(sz);
    pdf.text(txt, ML, y);
  }

  function maxValChars(labelLen, sz) {
    const cw = pdf.getStringUnitWidth('A') * sz / pdf.internal.scaleFactor;
    const total = Math.floor(CW / cw);
    return Math.max(5, total - labelLen - 2);
  }

  // ─── LOGO ───
  if (opts.logoDataURL) {
    try {
      const logoSz = 14;
      pdf.addImage(opts.logoDataURL, 'PNG', (PW - logoSz) / 2, y, logoSz, logoSz);
      y += logoSz + 3;
      checkPage();
    } catch (e) { /* fallo silencioso */ }
  }

  // ─── HEADER ───
  centerBold('BAZARZAZ', 16); y += 7; checkPage();
  centerText('TIENDA ONLINE PREMIUM', 8); y += 4.5; checkPage();
  sep('=', 9); y += 5.5; checkPage();

  // ─── INFO ───
  const now = new Date();
  const dStr = now.toLocaleDateString('es-MX');
  const tStr = now.toLocaleTimeString('es-MX');
  const folio = opts.folio || (
    'BZ-' + now.getFullYear().toString().slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') + '-' +
    Math.random().toString(36).substring(2, 6).toUpperCase()
  );

  line('Fecha: ' + dStr, 8); y += 4; checkPage();
  line('Hora: ' + tStr, 8); y += 4; checkPage();
  line('Folio: ' + folio, 8); y += 4; checkPage();
  line('Tipo: ' + (opts.titulo || 'Reporte'), 8); y += 5; checkPage();
  sep('=', 9); y += 5.5; checkPage();

  // ─── TITLE ───
  centerBold(opts.titulo || 'REPORTE', 10); y += 5.5; checkPage();

  // ─── DATA ───
  for (let i = 0; i < opts.datos.length; i++) {
    checkPage();
    sep('-', 7); y += 3.5; checkPage();
    const item = opts.datos[i];
    for (const c of opts.campos) {
      let val = item[c.key];
      if (val === undefined || val === null) val = '';
      if (c.prefix && typeof val === 'number') {
        val = c.prefix + Number(val).toFixed(c.decimals !== undefined ? c.decimals : 2);
      }
      val = String(val);
      const m = maxValChars(c.label.length, 8);
      if (val.length > m) val = val.substring(0, m - 2) + '..';
      line(c.label + ': ' + val, 8); y += 3.8; checkPage();
    }
  }

  checkPage();
  sep('-', 7); y += 3.5; checkPage();
  line('Total: ' + opts.datos.length + ' registros', 8); y += 5; checkPage();

  // ─── STATISTICS ───
  if (opts.estadisticas && opts.estadisticas.length > 0) {
    checkPage();
    sep('=', 9); y += 5; checkPage();
    centerBold('ESTADISTICAS', 9); y += 5; checkPage();
    for (const s of opts.estadisticas) {
      line(s.label + ': ' + s.value, 8); y += 4; checkPage();
    }
    y += 2; checkPage();
  }

  // ─── AUDIT ───
  checkPage();
  sep('=', 9); y += 5; checkPage();
  line('Generado por:', 7); y += 3.5; checkPage();
  line('Usuario: ' + (opts.usuario || 'Administrador'), 7); y += 3.5; checkPage();
  if (opts.ip) { line('IP: ' + opts.ip, 7); y += 3.5; checkPage(); }
  line('Fecha exacta: ' + dStr + ' ' + tStr, 7); y += 5; checkPage();
  sep('=', 9); y += 5; checkPage();

  // ─── QR CODE ───
  if (opts.qrDataURL) {
    try {
      const qrSz = 22;
      pdf.addImage(opts.qrDataURL, 'PNG', (PW - qrSz) / 2, y, qrSz, qrSz);
      y += qrSz + 3;
      checkPage();
    } catch (e) { /* fallo silencioso */ }
  }

  // ─── FOOTER ───
  centerText('Gracias por utilizar', 8); y += 4; checkPage();
  centerBold('BAZARZAZ', 12); y += 6; checkPage();
  centerText('Sistema Ecommerce', 7); y += 3.5; checkPage();
  centerText('MongoDB  Express  Node.js', 7); y += 4.5; checkPage();
  sep('=', 9); y += 5; checkPage();
  centerText('Documento oficial del sistema', 7); y += 5; checkPage();

  // ─── PAGE NUMBER ───
  pdf.setFont('Courier', 'normal');
  pdf.setFontSize(6);
  const pageStr = '-- Pagina ' + pagina + ' --';
  const pw = pdf.getStringUnitWidth(pageStr) * 6 / pdf.internal.scaleFactor;
  pdf.text(pageStr, ML + (CW - pw) / 2, Math.min(y, maxY));

  return pdf;
}

function generarTicketPDF(opts) {
  const pdf = _buildTicketPDF(opts);
  pdf.save(opts.archivo || 'reporte.pdf');
}

function imprimirTicketPDF(opts) {
  const pdf = _buildTicketPDF(opts);
  pdf.autoPrint();
  const url = pdf.output('bloburl');
  window.open(url, '_blank');
}
