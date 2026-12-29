import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Store from '../../../src/model/store';
import type { MediaPlayer } from '../../../src/model/media-player';
import type { QueueController } from '../../../src/sections/queue/queue-controller';
import { deleteSelected } from '../../../src/sections/queue/queue-operations-utils';
import { deleteSelected as deleteSelectedSonos } from '../../../src/sections/queue/queue-sonos-utils';
import { recalculateIndicesAfterDeletion } from '../../../src/utils/batch-operation-utils';

function createController(selected: number[], failOnce?: string) {
  const removedIds: string[] = [];
  let shouldFail = true;
  const removeFromQueue = async (_player: unknown, _index: number, queueItemId: string) => {
    if (queueItemId === failOnce && shouldFail) {
      shouldFail = false;
      throw new Error('failed');
    }
    removedIds.push(queueItemId);
  };
  const ctrl = {
    operationProgress: null,
    cancelOperation: false,
    selectedIndices: new Set(selected),
    queueItems: Array.from({ length: 10 }, (_, i) => ({ title: `Track ${i}`, queueItemId: `id${i}` })),
    activePlayer: { id: 'media_player.test' },
    requestUpdate: vi.fn(),
    exitSelectMode: vi.fn(),
    fetchQueue: vi.fn().mockResolvedValue(true),
    store: { hassService: { removeFromQueue } },
  } as unknown as QueueController;
  return { ctrl, removedIds };
}

describe('deleteSelected', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function runDelete(ctrl: QueueController) {
    const done = deleteSelected(ctrl);
    await vi.runAllTimersAsync();
    await done;
  }

  it.each([
    ['scattered', [2, 5, 8]],
    ['contiguous', [2, 3, 4, 5]],
    ['mixed', [1, 2, 3, 6, 9]],
  ])('removes exactly the selected items (%s)', async (_name, selected) => {
    const { ctrl, removedIds } = createController(selected);
    await runDelete(ctrl);
    expect([...removedIds].sort()).toEqual(selected.map((i) => `id${i}`));
  });

  it('retries a failed item without touching unselected ones', async () => {
    const { ctrl, removedIds } = createController([2, 3, 4, 5, 6, 7], 'id3');
    await runDelete(ctrl);
    expect([...removedIds].sort()).toEqual(['id2', 'id3', 'id4', 'id5', 'id6', 'id7']);
  });
});

describe('recalculateIndicesAfterDeletion', () => {
  it('shifts a failed item down by the deletions before it, not by all deletions', () => {
    // Batch [0, 1, 2] with 0 and 2 deleted and 1 failed: the failed
    // item moves to 0, the rest shift by both deletions.
    expect(recalculateIndicesAfterDeletion([0, 1, 2, 3, 4, 5], [0, 2])).toEqual([0, 1, 2, 3]);
  });
});

describe('deleteSelected (Sonos, by position)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Simulate the server queue: removal splices by position, so later
  // positions shift exactly as they do on the player.
  function createSonosQueue(failAtTitle?: string) {
    const queue = Array.from({ length: 10 }, (_, i) => `Track ${i}`);
    const removeFromQueue = async (_player: unknown, index: number) => {
      const title = queue[index];
      // Yield before splicing, longer for higher indices, so removals
      // launched in parallel would land out of order and delete the
      // wrong items; only awaiting each one keeps this correct.
      await new Promise((resolve) => setTimeout(resolve, index * 2));
      if (title === failAtTitle) {
        throw new Error('failed');
      }
      queue.splice(index, 1);
    };
    const store = { hassService: { removeFromQueue, clearQueue: vi.fn() } } as unknown as Store;
    const player = { id: 'media_player.test' } as unknown as MediaPlayer;
    const items = queue.map((title) => ({ title }));
    return { queue, store, player, items };
  }

  async function runSonosDelete(selected: number[], failAtTitle?: string) {
    const { queue, store, player, items } = createSonosQueue(failAtTitle);
    await deleteSelectedSonos(
      store,
      player,
      items as never,
      new Set(selected),
      vi.fn(),
      () => false,
      async () => undefined,
    );
    return queue;
  }

  it.each([
    ['scattered', [2, 5, 8]],
    ['contiguous', [2, 3, 4, 5]],
    ['mixed', [1, 2, 3, 6, 9]],
  ])('removes exactly the selected items (%s)', async (_name, selected) => {
    const queue = await runSonosDelete(selected);
    expect(queue).toEqual(Array.from({ length: 10 }, (_, i) => `Track ${i}`).filter((_, i) => !selected.includes(i)));
  });

  it('keeps deleting the right items after a failure', async () => {
    const queue = await runSonosDelete([2, 3, 4, 5], 'Track 3');
    expect(queue).toEqual(['Track 0', 'Track 1', 'Track 3', 'Track 6', 'Track 7', 'Track 8', 'Track 9']);
  });

  it('aborts after repeated failures instead of trying every item', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const removeFromQueue = vi.fn(async () => {
      throw new Error('player unreachable');
    });
    const store = { hassService: { removeFromQueue, clearQueue: vi.fn() } } as unknown as Store;
    const player = { id: 'media_player.test' } as unknown as MediaPlayer;
    const items = Array.from({ length: 20 }, (_, i) => ({ title: `Track ${i}` }));
    await deleteSelectedSonos(
      store,
      player,
      items as never,
      new Set(items.map((_, i) => i).slice(0, 15)),
      vi.fn(),
      () => false,
      async () => undefined,
    );
    expect(removeFromQueue).toHaveBeenCalledTimes(5);
  });

  it('stops after the in-flight removal when cancelled', async () => {
    const queue = Array.from({ length: 10 }, (_, i) => `Track ${i}`);
    let releaseFirst!: () => void;
    const firstRemoval = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const removeFromQueue = vi.fn(async (_player: unknown, index: number) => {
      await firstRemoval;
      queue.splice(index, 1);
    });
    const store = { hassService: { removeFromQueue, clearQueue: vi.fn() } } as unknown as Store;
    const player = { id: 'media_player.test' } as unknown as MediaPlayer;
    const items = queue.map((title) => ({ title }));
    const setProgress = vi.fn();
    const onDone = vi.fn(async () => undefined);
    let cancelled = false;
    const done = deleteSelectedSonos(store, player, items as never, new Set([2, 5, 8]), setProgress, () => cancelled, onDone);
    // First removal (highest index) is in flight; cancel, then let it land.
    expect(removeFromQueue).toHaveBeenCalledTimes(1);
    cancelled = true;
    releaseFirst();
    await done;
    expect(removeFromQueue).toHaveBeenCalledTimes(1);
    expect(queue).toEqual(Array.from({ length: 10 }, (_, i) => `Track ${i}`).filter((i) => i !== 'Track 8'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(setProgress).toHaveBeenLastCalledWith(null);
  });
});
