import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueueSonos } from '../../../src/sections/queue/queue-sonos';
import type Store from '../../../src/model/store';
import type { MediaPlayerItem } from '../../../src/types';

customElements.define('sonos-queue-sonos', QueueSonos);

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function item(title: string): MediaPlayerItem {
  return { title, media_content_id: title, media_content_type: 'music' };
}

type QueueSonosTestApi = {
  store: Store;
  queueItems: MediaPlayerItem[];
  queueUpdatesPaused: boolean;
  optimisticSelectedIndex: number | null;
  suppressRowScroll: boolean;
  fetchQueue(forceApply?: boolean): Promise<void>;
  operationProgress: unknown;
  handleDeleteItem(index: number): Promise<void>;
  handleMoveToPosition(fromIndex: number, toIndex: number): Promise<void>;
};

function createSection(): QueueSonosTestApi & HTMLElement {
  return document.createElement('sonos-queue-sonos') as unknown as QueueSonosTestApi & HTMLElement;
}

function titles(section: QueueSonosTestApi): string[] {
  return section.queueItems.map((i) => i.title);
}

describe('queue updates pause during a drag-and-drop move', () => {
  it('does not apply fetched queue updates while paused, and applies them once unpaused', async () => {
    const section = createSection();
    const getQueue = vi.fn(async () => ['A', 'B', 'C'].map(item));
    section.store = {
      hassService: { getQueue },
      activePlayer: { id: 'media_player.kok' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;

    await section.fetchQueue();
    expect(titles(section)).toEqual(['A', 'B', 'C']);

    section.queueUpdatesPaused = true;
    getQueue.mockResolvedValue(['X', 'Y'].map(item));
    await section.fetchQueue();
    expect(titles(section)).toEqual(['A', 'B', 'C']);

    section.queueUpdatesPaused = false;
    await section.fetchQueue();
    expect(titles(section)).toEqual(['X', 'Y']);
  });

  it('a fetch skipped while paused does not discard the reconciliation fetch', async () => {
    const section = createSection();
    const getQueue = vi.fn(async () => ['A', 'B', 'C'].map(item));
    section.store = {
      hassService: { getQueue },
      activePlayer: { id: 'media_player.kok' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;
    await section.fetchQueue();
    expect(titles(section)).toEqual(['A', 'B', 'C']);

    section.queueUpdatesPaused = true;
    let release!: (items: MediaPlayerItem[]) => void;
    getQueue.mockImplementationOnce(() => new Promise<MediaPlayerItem[]>((resolve) => (release = resolve)));
    const reconciliation = section.fetchQueue(true);
    // A store-change fetch arrives while paused, during reconciliation.
    await section.fetchQueue();
    release(['C', 'B', 'A'].map(item));
    await reconciliation;
    expect(titles(section)).toEqual(['C', 'B', 'A']);
  });

  it('pauses updates while the move runs and fetches once when it settles', async () => {
    const section = createSection();
    const getQueue = vi.fn(async () => ['P1', 'P2', 'C', 'A', 'B'].map(item));
    let releaseMove!: () => void;
    const moveFinished = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    const moveQueueItemToPosition = vi.fn(() => moveFinished);
    section.store = {
      hassService: { getQueue },
      mediaControlService: { moveQueueItemToPosition },
      activePlayer: { id: 'media_player.kok', attributes: { queue_position: 3 }, isPlaying: () => true, members: [], name: 'Kök' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;
    // handleMoveToPosition awaits updateComplete, which only settles
    // while the section is connected.
    document.body.append(section);
    await section.fetchQueue();
    expect(section.queueItems).toHaveLength(5);

    const move = section.handleMoveToPosition(0, 2);
    // The optimistic update already put the moved item at the drop
    // position, and the current item ('C') followed to its new index.
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(section.optimisticSelectedIndex).toBe(1);
    expect(section.suppressRowScroll).toBe(true);
    // The move is in flight: a store-change fetch must not touch the list.
    getQueue.mockResolvedValue(['P2', 'C', 'P1', 'A', 'B'].map(item));
    await section.fetchQueue();
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(moveQueueItemToPosition).toHaveBeenCalledTimes(1);

    releaseMove();
    await move;
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(section.optimisticSelectedIndex).toBeNull();
    expect(section.suppressRowScroll).toBe(true);
  });

  it('discards a fetch that started before updates were paused', async () => {
    const section = createSection();
    const getQueue = vi.fn(async () => ['A', 'B', 'C'].map(item));
    section.store = {
      hassService: { getQueue },
      activePlayer: { id: 'media_player.kok' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;
    await section.fetchQueue();
    let release!: (items: MediaPlayerItem[]) => void;
    getQueue.mockImplementationOnce(() => new Promise<MediaPlayerItem[]>((resolve) => (release = resolve)));
    const staleFetch = section.fetchQueue();
    section.queueUpdatesPaused = true;
    release(['X', 'Y'].map(item));
    await staleFetch;
    expect(titles(section)).toEqual(['A', 'B', 'C']);
  });

  it('applies a reconciliation fetch even when titles are identical', async () => {
    const section = createSection();
    const first = { title: 'Same', media_content_id: 'one', media_content_type: 'music' };
    const second = { title: 'Same', media_content_id: 'two', media_content_type: 'music' };
    const getQueue = vi.fn(async () => [first, second]);
    section.store = {
      hassService: { getQueue },
      activePlayer: { id: 'media_player.kok' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;
    await section.fetchQueue();
    section.queueUpdatesPaused = true;
    getQueue.mockResolvedValue([second, first]);
    await section.fetchQueue(true);
    expect(section.queueItems.map((i) => i.media_content_id)).toEqual(['two', 'one']);
  });

  it('keeps delete controls disabled until the refresh finishes', async () => {
    const section = createSection();
    const getQueue = vi.fn(async () => ['A', 'B'].map(item));
    const deleteQueueItem = vi.fn(async () => undefined);
    section.store = {
      hassService: { getQueue },
      mediaControlService: { deleteQueueItem },
      activePlayer: { id: 'media_player.kok' },
      config: { type: 'custom:sonos-card' },
    } as unknown as Store;
    await section.fetchQueue();
    let release!: (items: MediaPlayerItem[]) => void;
    getQueue.mockImplementationOnce(() => new Promise<MediaPlayerItem[]>((resolve) => (release = resolve)));
    const deletion = section.handleDeleteItem(1);
    await vi.waitFor(() => expect(getQueue).toHaveBeenCalledTimes(2));
    expect(section.operationProgress).not.toBeNull();
    release(['A'].map(item));
    await deletion;
    expect(section.operationProgress).toBeNull();
    expect(titles(section)).toEqual(['A']);
  });
});
