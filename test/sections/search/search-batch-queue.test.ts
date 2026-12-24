import { describe, expect, it } from 'vitest';
import type Store from '../../../src/model/store';
import { executeBatchQueue } from '../../../src/sections/search/search-batch-utils';
import type { MediaPlayerItem } from '../../../src/types';

describe('executeBatchQueue', () => {
  it.each([
    ['add', ['current', 'old', 'a', 'b', 'c']],
    ['next', ['current', 'a', 'b', 'c', 'old']],
    ['replace_next', ['current', 'a', 'b', 'c']],
  ] as const)('queues the selection in order with %s', async (mode, expected) => {
    let queue = ['current', 'old'];
    const playMedia = async (_player: unknown, { title }: MediaPlayerItem, enqueue: string) => {
      if (enqueue === 'add') {
        queue.push(title);
      } else {
        queue = ['current', title, ...(enqueue === 'next' ? queue.slice(1) : [])];
      }
    };
    const store = { activePlayer: {}, mediaControlService: { playMedia } } as unknown as Store;
    const items = ['a', 'b', 'c'].map((title) => ({ title }));
    await executeBatchQueue(store, items, mode, { setProgress: () => {}, shouldCancel: () => false, onComplete: () => {} });
    expect(queue).toEqual(expected);
  });
});
