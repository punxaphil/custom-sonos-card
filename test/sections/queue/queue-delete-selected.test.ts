import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueueController } from '../../../src/sections/queue/queue-controller';
import { deleteSelected } from '../../../src/sections/queue/queue-operations-utils';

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
