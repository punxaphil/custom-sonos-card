import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { QueueSonos } from '../../../src/sections/queue/queue-sonos';
import type Store from '../../../src/model/store';
import type { MediaPlayer } from '../../../src/model/media-player';
import type { MediaPlayerItem } from '../../../src/types';

customElements.define('sonos-queue-sonos-optimistic', QueueSonos);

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
  optimisticSelectedIndex: number | null;
  suppressRowScroll: boolean;
  fetchQueue(): Promise<void>;
  handleMoveToPosition(fromIndex: number, toIndex: number): Promise<void>;
};

function createSection(): QueueSonosTestApi & HTMLElement {
  return document.createElement('sonos-queue-sonos-optimistic') as unknown as QueueSonosTestApi & HTMLElement;
}

function titles(section: QueueSonosTestApi): string[] {
  return section.queueItems.map((i) => i.title);
}

type MoveQueueItemToPosition = (
  mediaPlayer: MediaPlayer,
  items: MediaPlayerItem[],
  fromIndex: number,
  toIndex: number,
  currentIndex: number,
  shouldCancel?: () => boolean,
) => Promise<void>;

function setupSection(moveQueueItemToPosition: Mock<MoveQueueItemToPosition>) {
  const section = createSection();
  const getQueue = vi.fn(async () => ['P1', 'P2', 'C', 'A', 'B'].map(item));
  section.store = {
    hassService: { getQueue },
    mediaControlService: { moveQueueItemToPosition },
    activePlayer: { id: 'media_player.kok', attributes: { queue_position: 3 }, isPlaying: () => true, members: [], name: 'Kök' },
    config: { type: 'custom:sonos-card' },
  } as unknown as Store;
  // handleMoveToPosition awaits updateComplete, which only settles
  // while the section is connected.
  document.body.append(section);
  return { section, getQueue };
}

describe('optimistic drag-and-drop update', () => {
  it('shows the moved item at the drop position at once, and the current item follows', async () => {
    let releaseMove!: () => void;
    const moveFinished = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(() => moveFinished);
    const { section, getQueue } = setupSection(moveQueueItemToPosition);
    await section.fetchQueue();
    expect(titles(section)).toEqual(['P1', 'P2', 'C', 'A', 'B']);

    const move = section.handleMoveToPosition(0, 2);
    // No await: the drop already landed where the user dropped it.
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(section.optimisticSelectedIndex).toBe(1);
    expect(section.suppressRowScroll).toBe(true);
    // The service still gets the pre-move items and indices.
    expect(moveQueueItemToPosition).toHaveBeenCalledTimes(1);
    expect(moveQueueItemToPosition.mock.calls[0][1]).toEqual(['P1', 'P2', 'C', 'A', 'B'].map(item));
    expect(moveQueueItemToPosition.mock.calls[0].slice(2, 5)).toEqual([0, 2, 2]);
    expect(typeof moveQueueItemToPosition.mock.calls[0][5]).toBe('function');

    // The server confirms the move: the queue now has the optimistic order.
    getQueue.mockResolvedValue(['P2', 'C', 'P1', 'A', 'B'].map(item));
    releaseMove();
    await move;
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(section.optimisticSelectedIndex).toBeNull();
    // Scroll suppression outlives the move by a grace period, so a late
    // selected-index correction cannot scroll the list either.
    expect(section.suppressRowScroll).toBe(true);
    await new Promise((r) => setTimeout(r, 2100));
    expect(section.suppressRowScroll).toBe(false);
    expect(getQueue).toHaveBeenCalled();
  });

  it('replaces the optimistic order with the server order when they differ', async () => {
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(async () => undefined);
    const { section, getQueue } = setupSection(moveQueueItemToPosition);
    await section.fetchQueue();

    const move = section.handleMoveToPosition(0, 2);
    expect(titles(section)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    // The server put the item somewhere else than the optimistic guess.
    getQueue.mockResolvedValue(['P2', 'C', 'A', 'P1', 'B'].map(item));
    await move;
    expect(titles(section)).toEqual(['P2', 'C', 'A', 'P1', 'B']);
    expect(section.optimisticSelectedIndex).toBeNull();
    expect(section.suppressRowScroll).toBe(true);
  });

  it('reverts to the server order when the move fails', async () => {
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(async () => {
      throw new Error('boom');
    });
    const { section } = setupSection(moveQueueItemToPosition);
    await section.fetchQueue();

    await expect(section.handleMoveToPosition(0, 2)).resolves.toBeUndefined();
    expect(titles(section)).toEqual(['P1', 'P2', 'C', 'A', 'B']);
    expect(section.optimisticSelectedIndex).toBeNull();
    expect(section.suppressRowScroll).toBe(true);
  });
});
