export interface MarketNoteOptions {
  title: string;
  content: string;
  mediaInfo: { image_resources: { url: string }[] };
}

interface NativeResult {
  errMsg?: string;
  errCode?: number;
}

export interface MarketNoteTool {
  postNote?(options: MarketNoteOptions): Promise<NativeResult>;
  writeTempFile?(options: { data: string }): Promise<NativeResult & { filePath?: string }>;
  saveImageToPhotosAlbum?(options: { filePath: string }): Promise<NativeResult>;
}

export interface MarketNoteStats {
  level: number;
  orders: number;
  revenue: number;
  bestRevenue: number;
}

type NoteResult = { status: 'done' | 'cancelled' | 'failed'; message: string };
type ReportCanvas = Pick<HTMLCanvasElement, 'toDataURL'>;

function reportImage(canvas: ReportCanvas): string {
  const image = canvas.toDataURL('image/png');
  if (!/^data:image\/png;base64,.+/.test(image)) throw new Error('手账图片生成失败');
  return image;
}

async function imageReference(tool: MarketNoteTool, image: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), 2000);
    });
    const file = await Promise.race([tool.writeTempFile!({ data: image }), timeout]);
    if (typeof file?.filePath === 'string' && file.filePath.trim()) return file.filePath;
  } catch {
    // Base64 remains a supported input if the container cannot write a temporary file.
  } finally {
    clearTimeout(timer);
  }
  return image;
}

function failure(error: unknown, saving = false): NoteResult {
  const detail = error as (NativeResult & { message?: string }) | null;
  const raw = typeof error === 'string' ? error : (detail?.errMsg ?? detail?.message);
  const reason = typeof raw === 'string' ? raw : '';
  if (/cancel|取消/i.test(reason))
    return { status: 'cancelled', message: saving ? '已取消保存手账图。' : '已取消发笔记。' };
  const method = saving ? 'saveImageToPhotosAlbum' : 'postNote';
  const summary = reason.replace(new RegExp('^' + method + ':fail[\u0020:]*', 'i'), '').trim();
  const code = Number.isSafeInteger(detail?.errCode) ? String(detail?.errCode) : '';
  // Only plain, short diagnostics belong on screen. Native errors can contain local media paths.
  const diagnostic = code
    ? `错误码 ${code}`
    : /^[a-z0-9\u3400-\u9fff _-]{1,64}$/i.test(summary)
      ? summary
      : '';
  return {
    status: 'failed',
    message:
      (saving ? '无法保存手账图' : '暂时无法打开笔记编辑页') +
      (diagnostic ? `（${diagnostic}）` : '。'),
  };
}

/** The image and text describe the same ledger snapshot, even if the shop keeps running. */
export function createMarketNoteActions(tool: MarketNoteTool | undefined, version: number) {
  let busy = false;
  const canWrite = typeof tool?.writeTempFile === 'function';
  const postNote = typeof tool?.postNote === 'function' ? tool.postNote.bind(tool) : undefined;
  const saveImage =
    version >= 9420 && typeof tool?.saveImageToPhotosAlbum === 'function'
      ? tool.saveImageToPhotosAlbum.bind(tool)
      : undefined;
  async function withImage(
    canvas: ReportCanvas,
    use: (url: string) => Promise<NoteResult>,
    saving = false,
  ): Promise<NoteResult> {
    if (busy) return { status: 'cancelled', message: '正在处理手账图片。' };
    busy = true;
    try {
      let image: string;
      try {
        image = reportImage(canvas);
      } catch {
        return { status: 'failed', message: '手账图片暂时无法生成，请重新打开手账。' };
      }
      return await use(canWrite ? await imageReference(tool!, image) : image);
    } catch (error) {
      return failure(error, saving);
    } finally {
      busy = false;
    }
  }
  return {
    post:
      postNote &&
      ((canvas: ReportCanvas, stats: MarketNoteStats) =>
        withImage(canvas, async (url) => {
          const result = await postNote({
            title: '我的农场小超市经营手账',
            content:
              `我的店长等级是 ${stats.level} 级，小店累计接待 ${stats.orders.toLocaleString()} 位顾客，` +
              `营业总收入 $${stats.revenue.toLocaleString('zh-CN')}。本机最高营业总收入是 $${stats.bestRevenue.toLocaleString('zh-CN')}。`,
            mediaInfo: { image_resources: [{ url }] },
          });
          return result?.errMsg === 'postNote:ok'
            ? { status: 'done', message: '已提交笔记发布请求。' }
            : failure(result);
        })),
    save:
      saveImage &&
      ((canvas: ReportCanvas) =>
        withImage(
          canvas,
          async (filePath) => {
            const result = await saveImage({ filePath });
            return result?.errMsg === 'saveImageToPhotosAlbum:ok'
              ? { status: 'done', message: '手账图已存到相册，可以在小红书选图发笔记。' }
              : failure(result, true);
          },
          true,
        )),
  };
}
