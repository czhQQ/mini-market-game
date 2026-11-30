import { describe, expect, it, vi } from 'vitest';
import { createMarketNoteAction, type MarketNoteOptions } from '../src/platform/xhsNote';

const image = 'data:image/png;base64,iVBORw0KGgo=';
const canvas = { toDataURL: () => image };
const stats = { level: 2, orders: 14, revenue: 1780, bestRevenue: 12500 };

describe('Xiaohongshu market note', () => {
  it('waits for the player to open the composer and carries the ledger snapshot into the note', async () => {
    const postNote = vi.fn<(options: MarketNoteOptions) => Promise<unknown>>().mockResolvedValue({
      errMsg: 'postNote:ok',
    });
    const open = createMarketNoteAction({ postNote }, 9550)!;
    expect(postNote).not.toHaveBeenCalled();
    expect(await open(canvas, stats)).toBe('经营手账已带入小红书笔记。');
    const [note] = postNote.mock.calls[0];
    expect(note.title.length).toBeLessThanOrEqual(20);
    expect(note.content).toContain('2 级');
    expect(note.content).toContain('14 位顾客');
    expect(note.content).toContain('营业总收入 $1,780');
    expect(note.content).toContain('本机最高营业总收入是 $12,500');
    expect(note.pageType).toBe('photo_publish');
    expect(note.mediaInfo.image_resources).toEqual([{ url: image }]);
  });

  it('supports clients without the pageType option and skips absent APIs and empty images', async () => {
    expect(createMarketNoteAction({}, 9550)).toBeUndefined();
    const postNote = vi
      .fn<(options: MarketNoteOptions) => Promise<unknown>>()
      .mockResolvedValue({});
    const open = createMarketNoteAction({ postNote }, 0)!;
    await open({ toDataURL: () => 'data:,' }, stats);
    expect(postNote).not.toHaveBeenCalled();
    await open(canvas, stats);
    expect(postNote.mock.calls[0][0]).not.toHaveProperty('pageType');
  });

  it('keeps one composer active, releases it after cancellation and permits a later retry', async () => {
    let rejectComposer!: (reason: unknown) => void;
    const postNote = vi.fn(() => new Promise<void>((_, reject) => (rejectComposer = reject)));
    const open = createMarketNoteAction({ postNote }, 9550)!;
    const first = open(canvas, stats);
    expect(await open(canvas, stats)).toBe('笔记编辑页正在使用中。');
    expect(postNote).toHaveBeenCalledTimes(1);
    rejectComposer({ errMsg: 'postNote:fail cancel' });
    expect(await first).toBe('已取消发笔记。');
    postNote.mockRejectedValueOnce(new Error('Bridge unavailable'));
    expect(await open(canvas, stats)).toContain('暂时无法打开');
    expect(postNote).toHaveBeenCalledTimes(2);
  });
});
