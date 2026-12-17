import { describe, expect, it, vi } from 'vitest';
import { QueueController } from '../../../src/sections/queue/queue-controller';
import type Store from '../../../src/model/store';
import type { MediaPlayerItem } from '../../../src/types';

function items(count: number): MediaPlayerItem[] {
  return Array.from({ length: count }, (_, i) => ({ title: `Song ${i}`, queueItemId: `qid-${i}` }));
}

describe('QueueController atomic fetch', () => {
  it('never shows a partial count while a full queue read is in flight', async () => {
    let release!: (value: MediaPlayerItem[]) => void;
    const getQueue = vi.fn(() => new Promise<MediaPlayerItem[]>((resolve) => (release = resolve)));
    const store = {
      activePlayer: { id: 'media_player.ma_biljardrum', attributes: {} },
      hassService: {
        getQueue,
        musicAssistantService: { getCurrentQueueItemId: vi.fn(async () => 'qid-3') },
      },
    } as unknown as Store;
    const host = { addController: vi.fn(), requestUpdate: vi.fn(), dispatchEvent: vi.fn(() => true) };
    const ctrl = new QueueController(host as never, () => store);
    ctrl.activePlayer = store.activePlayer;

    const first = ctrl.fetchQueue();
    const second = ctrl.fetchQueue();
    // While the read is in flight the displayed queue is untouched:
    // no 500-item intermediate state.
    expect(ctrl.queueItems).toHaveLength(0);
    expect(getQueue).toHaveBeenCalledTimes(1);

    release(items(727));
    // The coalesced second request re-reads once after; serve it too.
    getQueue.mockResolvedValue(items(727));
    await Promise.all([first, second]);

    expect(ctrl.queueItems).toHaveLength(727);
    expect(getQueue).toHaveBeenCalledTimes(2);
  });
});
