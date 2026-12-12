import { describe, expect, it, vi, type Mock } from 'vitest';
import { QueueController } from '../../../src/sections/queue/queue-controller';
import { moveItemToPosition } from '../../../src/sections/queue/queue-operations-utils';
import type Store from '../../../src/model/store';
import type { MediaPlayer } from '../../../src/model/media-player';
import type { MediaPlayerItem } from '../../../src/types';

type MoveQueueItemToPosition = (
  mediaPlayer: MediaPlayer,
  items: MediaPlayerItem[],
  fromIndex: number,
  toIndex: number,
  currentIndex: number,
  shouldCancel?: () => boolean,
) => Promise<void>;

function item(title: string): MediaPlayerItem {
  return { title, media_content_id: title, media_content_type: 'music', queueItemId: `id-${title}` };
}

function titles(ctrl: QueueController): string[] {
  return ctrl.queueItems.map((i) => i.title);
}

function setupController(moveQueueItemToPosition: Mock<MoveQueueItemToPosition>) {
  const host = {
    addController: vi.fn(),
    requestUpdate: vi.fn(),
    dispatchEvent: () => true,
    shadowRoot: null,
    updateComplete: Promise.resolve(),
  };
  const getQueue = vi.fn(async () => ['P1', 'P2', 'C', 'A', 'B'].map(item));
  const getCurrentQueueItemId = vi.fn(async () => 'id-C');
  const store = {
    hassService: { getQueue, musicAssistantService: { getCurrentQueueItemId } },
    mediaControlService: { moveQueueItemToPosition },
    activePlayer: { id: 'media_player.kok', attributes: {} },
    config: { type: 'custom:sonos-card' },
  } as unknown as Store;
  const ctrl = new QueueController(host as unknown as ConstructorParameters<typeof QueueController>[0], () => store);
  ctrl.activePlayer = store.activePlayer;
  ctrl.currentQueueItemId = 'id-C';
  ctrl.queueItems = ['P1', 'P2', 'C', 'A', 'B'].map(item);
  ctrl.lastQueueHash = ctrl.queueItems.map((i) => i.title).join('|');
  return { ctrl, getQueue };
}

describe('optimistic drag-and-drop update (Music Assistant)', () => {
  it('shows the moved item at the drop position at once and reconciles with the server', async () => {
    let releaseMove!: () => void;
    const moveFinished = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(() => moveFinished);
    const { ctrl, getQueue } = setupController(moveQueueItemToPosition);
    expect(ctrl.selectedQueueIndex).toBe(2);

    const move = moveItemToPosition(ctrl, 0, 2);
    // No await: the drop already landed where the user dropped it, and
    // the current item followed to its new index.
    expect(titles(ctrl)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(ctrl.selectedQueueIndex).toBe(1);
    expect(ctrl.queueUpdatesPaused).toBe(true);
    expect(ctrl.suppressRowScroll).toBe(true);
    // The service still gets the pre-move items and indices.
    expect(moveQueueItemToPosition).toHaveBeenCalledTimes(1);
    expect(moveQueueItemToPosition.mock.calls[0][1]).toEqual(['P1', 'P2', 'C', 'A', 'B'].map(item));
    expect(moveQueueItemToPosition.mock.calls[0].slice(2, 5)).toEqual([0, 2, 2]);
    expect(typeof moveQueueItemToPosition.mock.calls[0][5]).toBe('function');

    // A store-change fetch mid-move must not clobber the optimistic order.
    getQueue.mockResolvedValue(['X', 'Y'].map(item));
    await ctrl.fetchQueue();
    expect(titles(ctrl)).toEqual(['P2', 'C', 'P1', 'A', 'B']);

    getQueue.mockResolvedValue(['P2', 'C', 'P1', 'A', 'B'].map(item));
    releaseMove();
    await move;
    expect(titles(ctrl)).toEqual(['P2', 'C', 'P1', 'A', 'B']);
    expect(ctrl.selectedQueueIndex).toBe(1);
    expect(ctrl.optimisticSelectedIndex).toBeNull();
    expect(ctrl.suppressRowScroll).toBe(false);
    expect(ctrl.queueUpdatesPaused).toBe(false);
  });

  it('reverts to the server order when the move fails', async () => {
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(async () => {
      throw new Error('boom');
    });
    const { ctrl, getQueue } = setupController(moveQueueItemToPosition);

    await expect(moveItemToPosition(ctrl, 0, 2)).resolves.toBeUndefined();
    expect(getQueue).toHaveBeenCalled();
    expect(titles(ctrl)).toEqual(['P1', 'P2', 'C', 'A', 'B']);
    expect(ctrl.optimisticSelectedIndex).toBeNull();
    expect(ctrl.suppressRowScroll).toBe(false);
    expect(ctrl.queueUpdatesPaused).toBe(false);
  });

  it('discards a fetch that started before updates were paused', async () => {
    const moveQueueItemToPosition = vi.fn<MoveQueueItemToPosition>(async () => undefined);
    const { ctrl, getQueue } = setupController(moveQueueItemToPosition);
    let release!: (items: MediaPlayerItem[]) => void;
    getQueue.mockImplementationOnce(() => new Promise<MediaPlayerItem[]>((resolve) => (release = resolve)));
    const staleFetch = ctrl.fetchQueue();
    ctrl.queueUpdatesPaused = true;
    release(['X', 'Y'].map(item));
    await staleFetch;
    expect(titles(ctrl)).toEqual(['P1', 'P2', 'C', 'A', 'B']);
  });
});
