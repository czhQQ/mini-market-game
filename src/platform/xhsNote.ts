export interface MarketNoteOptions {
  title: string;
  content: string;
  pageType?: 'photo_publish';
  mediaInfo: { image_resources: { url: string }[] };
}

export interface MarketNoteTool {
  postNote?(options: MarketNoteOptions): Promise<unknown>;
}

export interface MarketNoteStats {
  level: number;
  orders: number;
  revenue: number;
  bestRevenue: number;
}

/** The image and text describe the same ledger snapshot, even if the shop keeps running. */
export function createMarketNoteAction(tool: MarketNoteTool | undefined, version: number) {
  if (typeof tool?.postNote !== 'function') return undefined;
  const postNote = tool.postNote.bind(tool);
  let editing = false;

  return async (canvas: Pick<HTMLCanvasElement, 'toDataURL'>, stats: MarketNoteStats) => {
    if (editing) return '笔记编辑页正在使用中。';
    editing = true;
    try {
      const image = canvas.toDataURL('image/png');
      if (!/^data:image\/png;base64,.+/.test(image))
        return '手账图片暂时无法生成，请重新打开手账。';
      await postNote({
        title: '我的农场小超市经营手账',
        content:
          `我的店长等级是 ${stats.level} 级，小店累计接待 ${stats.orders.toLocaleString()} 位顾客，` +
          `营业总收入 $${stats.revenue.toLocaleString('zh-CN')}。本机最高营业总收入是 $${stats.bestRevenue.toLocaleString('zh-CN')}。`,
        ...(version >= 9430 ? { pageType: 'photo_publish' as const } : {}),
        mediaInfo: { image_resources: [{ url: image }] },
      });
      return '经营手账已带入小红书笔记。';
    } catch (error) {
      const detail = error as { errMsg?: string; message?: string } | null;
      const message = typeof error === 'string' ? error : (detail?.errMsg ?? detail?.message ?? '');
      if (/cancel|取消/i.test(message)) return '已取消发笔记。';
      return '暂时无法打开笔记编辑页，请稍后再试。';
    } finally {
      editing = false;
    }
  };
}
