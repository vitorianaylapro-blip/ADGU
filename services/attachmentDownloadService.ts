export interface AttachmentItem {
  name: string;
  type?: string;
  data: string;
  driveId?: string;
  viewLink?: string;
}

/**
 * Faz o download direto de um anexo (foto / comprovante)
 */
export const downloadAttachment = async (
  item: AttachmentItem,
  fallbackName = 'foto_anexada.jpg'
): Promise<void> => {
  const filename = item.name || fallbackName;

  // 1. Data URL Base64
  if (item.data && item.data.startsWith('data:')) {
    const link = document.createElement('a');
    link.href = item.data;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  // 2. URL remota (Google Drive / CDN)
  const targetUrl = item.data || item.viewLink;
  if (targetUrl) {
    try {
      const response = await fetch(targetUrl, { mode: 'cors' });
      if (response.ok) {
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
        return;
      }
    } catch {
      // Fallback caso ocorra bloqueio de CORS na requisição remota
    }

    const link = document.createElement('a');
    link.href = targetUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

/**
 * Baixa todos os anexos sequencialmente
 */
export const downloadAllAttachments = async (
  items: AttachmentItem[],
  basePrefix = 'comprovante'
): Promise<void> => {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const hasExt = item.name && item.name.includes('.');
    const fallback = `${basePrefix}_${i + 1}${hasExt ? '' : '.jpg'}`;
    await downloadAttachment(item, fallback);
    if (i < items.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
};
