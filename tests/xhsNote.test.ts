import { describe, expect, it, vi } from 'vitest';
import { createMarketNoteActions, type MarketNoteOptions } from '../src/platform/xhsNote';

const image = 'data:image/png;base64,iVBORw0KGgo=';
const canvas = { toDataURL: () => image };
const stats = { level: 2, orders: 14, revenue: 1780, bestRevenue: 12500 };

describe('Xiaohongshu market note', () => {
  it('waits for the player to open the composer and carries the ledger snapshot into the note', async () => {
    const postNote = vi
      .fn<(options: MarketNoteOptions) => Promise<{ errMsg: string }>>()
      .mockResolvedValue({
        errMsg: 'postNote:ok',
      });
    const filePath = 'xhsfile://temp/report.png';
    const writeTempFile = vi.fn().mockResolvedValue({ errMsg: 'writeTempFile:ok', filePath });
    const open = createMarketNoteActions({ postNote, writeTempFile }, 9550).post!;
    expect(postNote).not.toHaveBeenCalled();
    expect(writeTempFile).not.toHaveBeenCalled();
    expect(await open(canvas, stats)).toEqual({ status: 'done', message: '已提交笔记发布请求。' });
    expect(writeTempFile).toHaveBeenCalledWith({ data: image });
    const [note] = postNote.mock.calls[0];
    expect(note.title.length).toBeLessThanOrEqual(20);
    expect(note.content).toContain('2 级');
    expect(note.content).toContain('14 位顾客');
    expect(note.content).toContain('营业总收入 $1,780');
    expect(note.content).toContain('本机最高营业总收入是 $12,500');
    expect(note.mediaInfo.image_resources).toEqual([{ url: filePath }]);
    expect(note).not.toHaveProperty('pageType');
  });

  it('uses the original image when the temp writer is missing or fails and skips empty images', async () => {
    expect(createMarketNoteActions({}, 9550).post).toBeUndefined();
    const postNote = vi.fn().mockResolvedValue({ errMsg: 'postNote:ok' });
    const writeTempFile = vi.fn().mockRejectedValue({ errMsg: 'writeTempFile:fail' });
    const open = createMarketNoteActions({ postNote, writeTempFile }, 9550).post!;
    await open({ toDataURL: () => 'data:,' }, stats);
    expect(postNote).not.toHaveBeenCalled();
    expect(writeTempFile).not.toHaveBeenCalled();
    await open(canvas, stats);
    await createMarketNoteActions({ postNote }, 0).post!(canvas, stats);
    expect(postNote).toHaveBeenCalledTimes(2);
    expect(
      postNote.mock.calls.every(([note]) => note.mediaInfo.image_resources[0].url === image),
    ).toBe(true);
  });

  it('reports native refusal without reopening the composer or claiming success', async () => {
    const postNote = vi
      .fn()
      .mockResolvedValueOnce({ errMsg: 'postNote:fail', errCode: 10003 })
      .mockRejectedValueOnce({ errMsg: 'postNote:fail invalid image' })
      .mockRejectedValueOnce({ errMsg: 'postNote:fail /local/report.png' });
    const open = createMarketNoteActions({ postNote }, 9550).post!;
    expect(await open(canvas, stats)).toEqual({
      status: 'failed',
      message: '暂时无法打开笔记编辑页（错误码 10003）',
    });
    expect(postNote).toHaveBeenCalledTimes(1);
    expect((await open(canvas, stats)).message).toContain('invalid image');
    expect((await open(canvas, stats)).message).not.toContain('/local/');
  });

  it.each([10002, '10002'])(
    'offers a user-triggered inline retry after a temp-file post fails with %s',
    async (errCode) => {
      const filePath = 'xhsfile://temp/report.png';
      const writeTempFile = vi.fn().mockResolvedValue({ errMsg: 'writeTempFile:ok', filePath });
      const postNote = vi.fn<(options: MarketNoteOptions) => Promise<{ errMsg: string }>>();
      const refusal = { errMsg: 'postNote:fail /private/report.png', errCode };
      if (typeof errCode === 'number') postNote.mockRejectedValueOnce(refusal);
      else postNote.mockResolvedValueOnce(refusal);
      postNote.mockResolvedValueOnce({ errMsg: 'postNote:ok' });
      const open = createMarketNoteActions({ postNote, writeTempFile }, 9550).post!;

      const first = await open(canvas, stats);
      expect(first).toMatchObject({ status: 'failed', retryWithInlineImage: true });
      expect(first.message).toContain('重试发笔记');
      expect(first.message).not.toContain('/private/');
      expect(postNote).toHaveBeenCalledTimes(1);
      const fileNote = postNote.mock.calls[0][0];
      expect(fileNote.mediaInfo.image_resources).toEqual([{ url: filePath }]);

      expect((await open(canvas, stats, true)).status).toBe('done');
      expect(writeTempFile).toHaveBeenCalledTimes(1);
      expect(postNote).toHaveBeenCalledTimes(2);
      expect(postNote.mock.calls[1][0]).toEqual({
        ...fileNote,
        mediaInfo: { image_resources: [{ url: image }] },
      });
    },
  );

  it('does not repeat an inline request when the writer and composer both fail', async () => {
    const writeTempFile = vi.fn().mockResolvedValue({
      errMsg: 'writeTempFile:fail',
      filePath: 'xhsfile://temp/invalid.png',
    });
    const postNote = vi.fn().mockRejectedValue({ errMsg: 'postNote:fail', errCode: 10002 });
    const { post } = createMarketNoteActions({ postNote, writeTempFile }, 9550);
    expect(await post!(canvas, stats)).toEqual({
      status: 'failed',
      message: '暂时无法打开笔记编辑页（错误码 10002）',
    });
    expect(postNote).toHaveBeenCalledTimes(1);
    expect(postNote.mock.calls[0][0].mediaInfo.image_resources).toEqual([{ url: image }]);
  });

  it('keeps one composer active, releases it after cancellation and permits a later retry', async () => {
    let rejectComposer!: (reason: unknown) => void;
    const postNote = vi.fn(
      () => new Promise<{ errMsg: string }>((_, reject) => (rejectComposer = reject)),
    );
    const open = createMarketNoteActions({ postNote }, 9550).post!;
    const first = open(canvas, stats);
    expect((await open(canvas, stats)).message).toBe('正在处理手账图片。');
    expect(postNote).toHaveBeenCalledTimes(1);
    rejectComposer({ errMsg: 'postNote:fail cancel' });
    expect((await first).message).toBe('已取消发笔记。');
    postNote.mockRejectedValueOnce(new Error('Bridge unavailable'));
    expect((await open(canvas, stats)).message).toContain('暂时无法打开');
    expect(postNote).toHaveBeenCalledTimes(2);
  });

  it('saves a ledger image only on request on a supported client', async () => {
    const saveImageToPhotosAlbum = vi
      .fn()
      .mockResolvedValue({ errMsg: 'saveImageToPhotosAlbum:ok' });
    const tool = { saveImageToPhotosAlbum };
    expect(createMarketNoteActions(tool, 9410).save).toBeUndefined();
    const { save } = createMarketNoteActions(tool, 9550);
    expect(saveImageToPhotosAlbum).not.toHaveBeenCalled();
    expect((await save!(canvas)).status).toBe('done');
    expect(saveImageToPhotosAlbum).toHaveBeenCalledWith({ filePath: image });
  });
});
