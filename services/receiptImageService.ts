import { ReceiptRecord } from '../types';
import { SystemSettings } from './storageService';
import { valorPorExtenso } from './extensoService';
import { getDefaultLogoDataUrl, getSignaturesForInstitution } from './reportPdfService';

const formatBRL = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const loadImageSafe = (src?: string | null): Promise<HTMLImageElement | null> => {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

const wrapTextLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const clean = (text || '').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
};

const drawImageContained = (
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) => {
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgAspect > boxAspect) {
    drawW = w;
    drawH = w / imgAspect;
  } else {
    drawH = h;
    drawW = h * imgAspect;
  }
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
};

/**
 * Renderiza o recibo oficial diretamente em HTML5 Canvas 2D (alta resolução, PNG).
 * Não depende de html2canvas, evitando erros com cores CSS modernas (oklch/Tailwind v4)
 * e garantindo funcionamento perfeito em celulares e computadores.
 */
export const renderReceiptToPngBlob = async (
  receipt: ReceiptRecord,
  settings: Partial<SystemSettings> | null,
  signatureLayout: 'DUAL' | 'SINGLE_PASTOR' | 'SINGLE_TREASURER' = 'DUAL'
): Promise<{ blob: Blob; dataUrl: string }> => {
  const W = 1080;
  const pad = 48;
  const cardX = 28;
  const cardY = 28;
  const cardW = W - cardX * 2;
  const innerX = cardX + pad;
  const innerW = cardW - pad * 2;

  const teal = '#0f766e';
  const tealLight = '#e6f6f5';
  const slateDark = '#0f172a';
  const slateBody = '#334155';
  const slateMuted = '#64748b';
  const borderCol = '#cbd5e1';

  const congSigs = getSignaturesForInstitution(receipt.institutionName, settings);
  const treasurerSigSrc = congSigs.hasEntry
    ? congSigs.treasurerSignature || null
    : receipt.treasurerSignature || congSigs.treasurerSignature || null;
  const pastorSigSrc = congSigs.hasEntry
    ? congSigs.pastorSignature || null
    : receipt.pastorSignature || congSigs.pastorSignature || null;

  let logoSrc = settings?.logo || '';
  if (!logoSrc) {
    try {
      logoSrc = (await getDefaultLogoDataUrl()) || '';
    } catch {}
  }

  const [logoImg, treasurerSigImg, pastorSigImg] = await Promise.all([
    loadImageSafe(logoSrc),
    loadImageSafe(treasurerSigSrc),
    loadImageSafe(pastorSigSrc),
  ]);

  // Measure dynamic height first using an offscreen context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;

  const formattedDate = new Date((receipt.date || new Date().toISOString().split('T')[0]) + 'T12:00:00').toLocaleDateString(
    'pt-BR',
    { day: '2-digit', month: 'long', year: 'numeric' }
  );
  const extenso = valorPorExtenso(receipt.amount || 0);
  const amountWithExtenso = `${formatBRL(receipt.amount || 0)} (${extenso})`;

  mctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const personStr = `${(receipt.personName || '').toUpperCase()}${
    receipt.docNumber ? `  •  CPF/CNPJ: ${receipt.docNumber}` : ''
  }`;
  const personLines = wrapTextLines(mctx, personStr, innerW - 44);
  const extensoLines = wrapTextLines(mctx, amountWithExtenso, innerW - 44);
  const descLines = wrapTextLines(mctx, receipt.description || '-', innerW - 44);

  // Compute exact card height
  let contentH = 20; // top stripe
  contentH += 176; // header + divider
  contentH += 24;

  if (receipt.type === 'RECEITA') {
    contentH += 92; // congregation + date row
    contentH += 18;
    contentH += 130; // 3 boxes (Dizimos, Ofertas, Especial)
    contentH += 18;
    contentH += 56 + extensoLines.length * 34; // total extenso box
    contentH += 18;
    contentH += 82; // payment method + observation
  } else {
    contentH += 56 + personLines.length * 34; // person box
    contentH += 18;
    contentH += 56 + extensoLines.length * 34; // amount box
    contentH += 18;
    contentH += 56 + descLines.length * 34; // description box
    contentH += 18;
    contentH += 92; // congregation + payment method + date
  }

  contentH += 28;
  contentH += 230; // signatures block
  contentH += 58; // footer slogan

  const cardH = Math.max(960, contentH);
  const H = cardH + cardY * 2;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Outer Card
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Top Teal Accent Stripe (clipped inside card)
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.clip();
  ctx.fillStyle = teal;
  ctx.fillRect(cardX, cardY, cardW, 18);
  ctx.restore();

  // Header
  let curY = cardY + 46;
  const logoSize = 104;
  if (logoImg) {
    drawImageContained(ctx, logoImg, innerX, curY, logoSize, logoSize);
  } else {
    drawRoundedRect(ctx, innerX, curY, logoSize, logoSize, 20);
    ctx.fillStyle = teal;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ADGU', innerX + logoSize / 2, curY + logoSize / 2);
  }

  const instX = innerX + logoSize + 24;
  const badgeW = 290;
  const badgeX = innerX + innerW - badgeW;
  const instMaxW = badgeX - instX - 20;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = slateDark;
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  const instTitle = (settings?.institutionName || 'ASSEMBLEIA DE DEUS GERAÇÃO UNIDA').toUpperCase();
  const titleLines = wrapTextLines(ctx, instTitle, instMaxW);
  titleLines.slice(0, 2).forEach((line, idx) => {
    ctx.fillText(line, instX, curY + idx * 32);
  });

  const metaStartY = curY + Math.min(2, titleLines.length) * 32 + 6;
  ctx.fillStyle = teal;
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`CNPJ: ${settings?.cnpj || '49.386.673/0001-10'}`, instX, metaStartY);

  ctx.fillStyle = slateMuted;
  ctx.font = '500 16px system-ui, -apple-system, sans-serif';
  const addrLines = wrapTextLines(
    ctx,
    settings?.address || 'Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE',
    instMaxW
  );
  ctx.fillText(addrLines[0] || '', instX, metaStartY + 24);

  // Right Badges (Receipt Number + Total Amount)
  drawRoundedRect(ctx, badgeX, curY, badgeW, 56, 14);
  ctx.fillStyle = tealLight;
  ctx.fill();
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = teal;
  ctx.font = '800 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(receipt.number || 'RECIBO', badgeX + badgeW / 2, curY + 8);

  const typeTitle =
    receipt.type === 'DESPESA'
      ? 'RECIBO DE DESPESA'
      : receipt.type === 'MEMBRO'
      ? 'RECIBO DE CONTRIBUIÇÃO'
      : 'RECIBO DE RECEITA';
  ctx.fillStyle = slateMuted;
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(typeTitle, badgeX + badgeW / 2, curY + 34);

  drawRoundedRect(ctx, badgeX, curY + 64, badgeW, 52, 14);
  ctx.fillStyle = teal;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatBRL(receipt.amount || 0), badgeX + badgeW / 2, curY + 90);

  // Header Divider
  curY += 138;
  ctx.beginPath();
  ctx.moveTo(innerX, curY);
  ctx.lineTo(innerX + innerW, curY);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  curY += 26;

  const drawLabelValueBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    lines: string[],
    highlight = false
  ) => {
    drawRoundedRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = highlight ? tealLight : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = highlight ? '#99f6e4' : '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = highlight ? teal : slateMuted;
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(label.toUpperCase(), x + 22, y + 14);

    ctx.fillStyle = slateDark;
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 22, y + 40 + idx * 32);
    });
  };

  if (receipt.type === 'RECEITA') {
    const halfW = (innerW - 18) / 2;
    drawLabelValueBox(
      innerX,
      curY,
      halfW,
      86,
      'Congregação',
      [(receipt.institutionName || 'SEDE').toUpperCase()]
    );
    drawLabelValueBox(
      innerX + halfW + 18,
      curY,
      halfW,
      86,
      'Local e Data',
      [`${receipt.city || 'Maracanaú - CE'}, ${formattedDate}`],
      true
    );
    curY += 104;

    const colW = (innerW - 32) / 3;
    const cols = [
      { label: 'Dízimos', val: formatBRL(receipt.tithes || 0) },
      { label: 'Ofertas', val: formatBRL(receipt.offerings || 0) },
      { label: 'Oferta Especial', val: formatBRL(receipt.specialOfferings || 0) },
    ];
    cols.forEach((col, i) => {
      const cx = innerX + i * (colW + 16);
      drawRoundedRect(ctx, cx, curY, colW, 120, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2;
      ctx.stroke();

      drawRoundedRect(ctx, cx, curY, colW, 40, 14);
      ctx.fillStyle = tealLight;
      ctx.fill();
      ctx.fillRect(cx, curY + 24, colW, 16);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = teal;
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(col.label.toUpperCase(), cx + colW / 2, curY + 21);

      ctx.fillStyle = slateDark;
      ctx.font = '900 30px system-ui, -apple-system, sans-serif';
      ctx.fillText(col.val, cx + colW / 2, curY + 82);
    });
    curY += 138;

    const extBoxH = 52 + extensoLines.length * 32;
    drawLabelValueBox(innerX, curY, innerW, extBoxH, 'Valor Total por Extenso', extensoLines, true);
    curY += extBoxH + 18;

    drawLabelValueBox(
      innerX,
      curY,
      halfW,
      82,
      'Forma de Entrada',
      [receipt.paymentMethod || 'PIX']
    );
    drawLabelValueBox(
      innerX + halfW + 18,
      curY,
      halfW,
      82,
      'Referente a',
      [descLines[0] || 'Fechamento de Receita do Culto']
    );
    curY += 104;
  } else {
    const labelMain = receipt.type === 'DESPESA' ? 'Pagamos a' : 'Recebemos de';
    const personBoxH = 52 + personLines.length * 32;
    drawLabelValueBox(innerX, curY, innerW, personBoxH, labelMain, personLines);
    curY += personBoxH + 18;

    const extBoxH = 52 + extensoLines.length * 32;
    drawLabelValueBox(innerX, curY, innerW, extBoxH, 'A quantia de', extensoLines, true);
    curY += extBoxH + 18;

    const descBoxH = 52 + descLines.length * 32;
    drawLabelValueBox(innerX, curY, innerW, descBoxH, 'Referente a', descLines);
    curY += descBoxH + 18;

    const col3W = (innerW - 28) / 3;
    drawLabelValueBox(
      innerX,
      curY,
      col3W,
      86,
      'Congregação',
      [(receipt.institutionName || 'SEDE').toUpperCase()]
    );
    drawLabelValueBox(
      innerX + col3W + 14,
      curY,
      col3W,
      86,
      receipt.type === 'DESPESA' ? 'Forma de Pagamento' : 'Forma de Entrada',
      [receipt.paymentMethod || 'PIX'],
      true
    );
    drawLabelValueBox(
      innerX + (col3W + 14) * 2,
      curY,
      col3W,
      86,
      'Data',
      [formattedDate]
    );
    curY += 108;
  }

  // Signature Section
  curY += 8;
  const sigBoxH = 210;

  const drawSignatureCard = (
    x: number,
    y: number,
    w: number,
    h: number,
    header: string,
    name: string,
    role: string,
    sigImg: HTMLImageElement | null
  ) => {
    drawRoundedRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = teal;
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(header.toUpperCase(), x + w / 2, y + 16);

    if (sigImg) {
      drawImageContained(ctx, sigImg, x + 28, y + 42, w - 56, 86);
    }

    const lineY = y + h - 72;
    ctx.beginPath();
    ctx.moveTo(x + 28, lineY);
    ctx.lineTo(x + w - 28, lineY);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = slateDark;
    ctx.font = '800 19px system-ui, -apple-system, sans-serif';
    ctx.fillText((name || '').toUpperCase(), x + w / 2, lineY + 12, w - 32);

    ctx.fillStyle = slateBody;
    ctx.font = '500 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(role || '', x + w / 2, lineY + 38, w - 32);
  };

  if (signatureLayout === 'SINGLE_PASTOR' || signatureLayout === 'SINGLE_TREASURER') {
    const isT = signatureLayout === 'SINGLE_TREASURER';
    const singleW = 540;
    const singleX = innerX + (innerW - singleW) / 2;
    drawSignatureCard(
      singleX,
      curY,
      singleW,
      sigBoxH,
      isT ? 'Tesouraria Geral' : 'Diretoria / Dirigente',
      isT ? receipt.treasurerName || 'Tesoureiro Geral' : receipt.pastorName || 'Pr. Antônio Chaves Crus',
      isT ? receipt.treasurerRole || 'Tesoureiro Geral' : receipt.pastorRole || 'Pastor Presidente / Dirigente',
      isT ? treasurerSigImg : pastorSigImg
    );
  } else {
    const sigW = (innerW - 22) / 2;
    drawSignatureCard(
      innerX,
      curY,
      sigW,
      sigBoxH,
      'Tesouraria Geral',
      receipt.treasurerName || 'Tesoureiro Geral',
      receipt.treasurerRole || 'Tesoureiro Geral',
      treasurerSigImg
    );
    drawSignatureCard(
      innerX + sigW + 22,
      curY,
      sigW,
      sigBoxH,
      'Diretoria / Dirigente',
      receipt.pastorName || 'Pr. Antônio Chaves Crus',
      receipt.pastorRole || 'Pastor Presidente / Dirigente',
      pastorSigImg
    );
  }

  // Footer Slogan
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = teal;
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('ADGU - GERANDO VIDAS PARA O REINO!', W / 2, cardY + cardH - 30);

  const dataUrl = canvas.toDataURL('image/png');
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Falha ao gerar imagem PNG do recibo.'));
    }, 'image/png');
  });

  return { blob, dataUrl };
};

/**
 * Faz o download confiável de um Blob em desktop e celular
 */
export const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
};
