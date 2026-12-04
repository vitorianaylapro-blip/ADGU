/**
 * Serviço de Processamento de Assinatura Digitalizada
 * Remove o fundo de fotos de assinatura em papel (inclusive com sombras,
 * iluminação amarelada ou linhas de caderno), preservando apenas o traço
 * da caneta em PNG transparente com recorte automático.
 */

export interface ProcessSignatureOptions {
  /** Intensidade da limpeza do fundo: 10 (mais traço) a 90 (mais limpo). Padrão: 48 */
  cleanup?: number;
  /** Compatibilidade legada */
  threshold?: number;
  /** Cor final do traço da caneta */
  inkMode?: 'BLUE' | 'BLACK' | 'ORIGINAL';
  smoothEdges?: boolean;
}

export const formatCPF = (val: string): string => {
  const clean = (val || '').replace(/\D/g, '').slice(0, 11);
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)}.${clean.slice(3)}`;
  if (clean.length <= 9) return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6)}`;
  return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9, 11)}`;
};

/**
 * Converte um arquivo (File/Blob) em Data URL base64
 */
export const fileToDataUrl = (file: File | Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

/**
 * Lê largura e altura (em pixels) diretamente do cabeçalho IHDR de um PNG base64.
 * Síncrono e seguro para posicionamento proporcional em jsPDF.
 */
export const getPngDimensionsFromDataUrl = (
  dataUrl: string
): { width: number; height: number } | null => {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) return null;
    const base64 = dataUrl.slice('data:image/png;base64,'.length, 'data:image/png;base64,'.length + 64);
    const bin = atob(base64);
    if (bin.length < 24) return null;
    const width =
      ((bin.charCodeAt(16) & 0xff) << 24) |
      ((bin.charCodeAt(17) & 0xff) << 16) |
      ((bin.charCodeAt(18) & 0xff) << 8) |
      (bin.charCodeAt(19) & 0xff);
    const height =
      ((bin.charCodeAt(20) & 0xff) << 24) |
      ((bin.charCodeAt(21) & 0xff) << 16) |
      ((bin.charCodeAt(22) & 0xff) << 8) |
      (bin.charCodeAt(23) & 0xff);
    if (width > 0 && height > 0) return { width, height };
    return null;
  } catch {
    return null;
  }
};

/**
 * Calcula posição e tamanho proporcionais (object-contain) dentro de uma caixa no PDF
 * para evitar que a assinatura fique esticada ou distorcida.
 */
export const calcContainedSignatureBox = (
  dataUrl: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): { x: number; y: number; w: number; h: number } => {
  const dims = getPngDimensionsFromDataUrl(dataUrl);
  if (!dims) {
    return { x: boxX, y: boxY, w: boxW, h: boxH };
  }
  const aspect = dims.width / dims.height;
  const boxAspect = boxW / boxH;

  let w = boxW;
  let h = boxH;

  if (aspect > boxAspect) {
    w = boxW;
    h = boxW / aspect;
  } else {
    h = boxH;
    w = boxH * aspect;
  }

  return {
    x: boxX + (boxW - w) / 2,
    y: boxY + (boxH - h) / 2,
    w,
    h,
  };
};

/**
 * Remove o fundo de uma foto de assinatura usando estimativa adaptativa local de iluminação.
 * Funciona bem mesmo com sombras, luz amarela de celular e folhas pautadas.
 * Retorna uma imagem PNG com fundo 100% transparente e recorte automático.
 */
export const removeSignatureBackground = async (
  imageSource: string | File | Blob,
  options: ProcessSignatureOptions = {}
): Promise<string> => {
  const { inkMode = 'BLUE', cleanup = 48 } = options;
  const clampedCleanup = Math.max(10, Math.min(90, cleanup));

  const src =
    typeof imageSource === 'string' ? imageSource : await fileToDataUrl(imageSource);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      // 1. Limitar dimensões para processamento rápido no celular e payload leve
      const maxDim = 1100;
      let w = img.width;
      let h = img.height;

      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) {
        reject(new Error('Não foi possível inicializar canvas 2D'));
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const pixelCount = w * h;

      // 2. Calcular luminância perceptiva de cada pixel
      const lumaArr = new Uint8Array(pixelCount);
      for (let p = 0; p < pixelCount; p++) {
        const i = p * 4;
        lumaArr[p] = Math.round(
          0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        );
      }

      // 3. Estimar o mapa local de iluminação do papel em uma grade reduzida
      // Usa o percentil ~85% de cada bloco para ignorar a tinta escura da caneta
      // e capturar com precisão sombras e gradientes de luz do papel.
      const gridCols = Math.max(8, Math.min(32, Math.round(w / 32)));
      const gridRows = Math.max(8, Math.min(32, Math.round(h / 32)));
      const bgGrid = new Float32Array(gridCols * gridRows);

      const cellW = w / gridCols;
      const cellH = h / gridRows;
      const hist = new Uint16Array(256);

      for (let gy = 0; gy < gridRows; gy++) {
        const y0 = Math.floor(gy * cellH);
        const y1 = Math.min(h, Math.ceil((gy + 1) * cellH));
        for (let gx = 0; gx < gridCols; gx++) {
          const x0 = Math.floor(gx * cellW);
          const x1 = Math.min(w, Math.ceil((gx + 1) * cellW));

          hist.fill(0);
          let total = 0;
          const stepY = Math.max(1, Math.floor((y1 - y0) / 14));
          const stepX = Math.max(1, Math.floor((x1 - x0) / 14));

          for (let y = y0; y < y1; y += stepY) {
            const rowOff = y * w;
            for (let x = x0; x < x1; x += stepX) {
              hist[lumaArr[rowOff + x]]++;
              total++;
            }
          }

          // Percentil 85 (representa a cor do papel naquela região, ignorando tinta)
          const target = Math.max(1, Math.floor(total * 0.85));
          let acc = 0;
          let p85 = 235;
          for (let v = 0; v < 256; v++) {
            acc += hist[v];
            if (acc >= target) {
              p85 = v;
              break;
            }
          }
          bgGrid[gy * gridCols + gx] = p85;
        }
      }

      // Suavizar a grade de iluminação (2 passadas de média 3x3)
      let smoothGrid = new Float32Array(bgGrid);
      for (let pass = 0; pass < 2; pass++) {
        const nextGrid = new Float32Array(gridCols * gridRows);
        for (let gy = 0; gy < gridRows; gy++) {
          for (let gx = 0; gx < gridCols; gx++) {
            let sum = 0;
            let cnt = 0;
            for (let dy = -1; dy <= 1; dy++) {
              const ny = gy + dy;
              if (ny < 0 || ny >= gridRows) continue;
              for (let dx = -1; dx <= 1; dx++) {
                const nx = gx + dx;
                if (nx < 0 || nx >= gridCols) continue;
                sum += smoothGrid[ny * gridCols + nx];
                cnt++;
              }
            }
            nextGrid[gy * gridCols + gx] = sum / cnt;
          }
        }
        smoothGrid = nextGrid;
      }

      // 4. Definir sensibilidade de separação tinta vs. papel
      // cleanup = 10 -> cutDiff ~ 14 (mantém traços muito finos)
      // cleanup = 48 -> cutDiff ~ 34 (equilíbrio ideal para foto de celular)
      // cleanup = 90 -> cutDiff ~ 62 (remove sombras fortes e linhas de caderno)
      const cutDiff = 10 + (clampedCleanup / 100) * 56;
      const fullInkSpan = 36;

      const alphaMap = new Uint8Array(pixelCount);

      for (let y = 0; y < h; y++) {
        // Interpolação bilinear no mapa de fundo local
        const fy = (y / h) * (gridRows - 1);
        const gy0 = Math.floor(fy);
        const gy1 = Math.min(gridRows - 1, gy0 + 1);
        const wy = fy - gy0;
        const rowOff = y * w;

        for (let x = 0; x < w; x++) {
          const fx = (x / w) * (gridCols - 1);
          const gx0 = Math.floor(fx);
          const gx1 = Math.min(gridCols - 1, gx0 + 1);
          const wx = fx - gx0;

          const topBg =
            smoothGrid[gy0 * gridCols + gx0] * (1 - wx) +
            smoothGrid[gy0 * gridCols + gx1] * wx;
          const botBg =
            smoothGrid[gy1 * gridCols + gx0] * (1 - wx) +
            smoothGrid[gy1 * gridCols + gx1] * wx;
          const localPaperLuma = topBg * (1 - wy) + botBg * wy;

          const p = rowOff + x;
          const i = p * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const luma = lumaArr[p];
          // Reforço sutil para tinta azul/colorida (alta saturação ajuda a separar do papel cinza)
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const blueBoost = b > r + 14 ? Math.min(18, (b - r) * 0.35) : 0;
          const chromaBoost = chroma > 28 ? Math.min(12, (chroma - 28) * 0.22) : 0;

          const inkStrength = localPaperLuma - luma + blueBoost + chromaBoost;

          if (inkStrength <= cutDiff) {
            alphaMap[p] = 0;
          } else {
            const rawRatio = Math.min(1, (inkStrength - cutDiff) / fullInkSpan);
            // Curva smoothstep para bordas nítidas e sem serrilhado
            const smoothRatio = rawRatio * rawRatio * (3 - 2 * rawRatio);
            const alpha = Math.round(smoothRatio * 255);
            alphaMap[p] = alpha < 28 ? 0 : alpha;
          }
        }
      }

      // 5. Limpar pontos isolados (ruído/poeira do papel) para recorte limpo
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;
      let hasInk = false;

      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          const p = rowOff + x;
          let a = alphaMap[p];
          const i = p * 4;

          if (a > 0 && x > 0 && x < w - 1 && y > 0 && y < h - 1) {
            const neighbors =
              (alphaMap[p - 1] > 28 ? 1 : 0) +
              (alphaMap[p + 1] > 28 ? 1 : 0) +
              (alphaMap[p - w] > 28 ? 1 : 0) +
              (alphaMap[p + w] > 28 ? 1 : 0);
            if (neighbors === 0) {
              a = 0;
            }
          }

          data[i + 3] = a;

          if (a > 0) {
            // Intensidade natural do traço (0 = borda suave, 1 = centro firme da caneta)
            const depth = a / 255;

            if (inkMode === 'BLUE') {
              // Azul caneta esferográfica natural com leve variação de pressão
              data[i] = Math.round(14 + (1 - depth) * 18);
              data[i + 1] = Math.round(62 + (1 - depth) * 26);
              data[i + 2] = Math.round(154 + (1 - depth) * 22);
            } else if (inkMode === 'BLACK') {
              // Preto nanquim/esferográfica nítido
              const tone = Math.round(18 + (1 - depth) * 28);
              data[i] = tone;
              data[i + 1] = tone + 2;
              data[i + 2] = tone + 8;
            } else {
              // Cor original reforçada (remove lavagem clara do papel)
              data[i] = Math.max(0, Math.round(data[i] * 0.78));
              data[i + 1] = Math.max(0, Math.round(data[i + 1] * 0.78));
              data[i + 2] = Math.max(0, Math.round(data[i + 2] * 0.82));
            }

            if (a >= 55) {
              hasInk = true;
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      // 6. Recorte automático das margens vazias ao redor da assinatura
      if (hasInk && maxX > minX && maxY > minY) {
        const pad = 14;
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(w - cropX, maxX - minX + pad * 2);
        const cropH = Math.min(h - cropY, maxY - minY + pad * 2);

        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = cropW;
        cropCanvas.height = cropH;
        const cropCtx = cropCanvas.getContext('2d');

        if (cropCtx) {
          cropCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
          resolve(cropCanvas.toDataURL('image/png'));
          return;
        }
      }

      resolve(canvas.toDataURL('image/png'));
    };

    img.onerror = () => {
      reject(new Error('Erro ao carregar a imagem da assinatura'));
    };

    img.src = src;
  });
};
