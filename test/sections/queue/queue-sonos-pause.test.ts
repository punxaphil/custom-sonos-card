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
  fetchQueue(): Promise<void>;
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
    expect(section.suppressRowScroll).toBe(false);
  });
});
