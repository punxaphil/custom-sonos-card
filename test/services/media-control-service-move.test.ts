import { beforeEach, describe, expect, it, vi } from 'vitest';
import MediaControlService from '../../src/services/media-control-service';
import HassService from '../../src/services/hass-service';
import type { MediaPlayer } from '../../src/model/media-player';
import type { MediaPlayerItem } from '../../src/types';

function item(title: string): MediaPlayerItem {
  // Real Sonos queue items carry an x-sonos-spotify URI; playMedia strips
  // the scheme, so the enqueued id is the plain Spotify URI.
  return { title, media_content_id: `x-sonos-spotify:spotify:track:${title}`, media_content_type: 'music' };
}

describe('moveQueueItemToPosition (Sonos)', () => {
  const callMediaService = vi.fn();
  const removeFromQueue = vi.fn();
  const hassService = Object.create(HassService.prototype) as HassService;
  hassService.callMediaService = callMediaService;
  hassService.removeFromQueue = removeFromQueue;
  const player = { id: 'media_player.kok', attributes: { platform: 'sonos' } } as unknown as MediaPlayer;
  const service = new MediaControlService(hassService, { type: 'custom:sonos-card' });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('moves a played item back to right after the current track with exactly one enqueue and one remove', async () => {
    const items = ['P1', 'P2', 'C', 'A', 'B'].map(item);
    await service.moveQueueItemToPosition(player, items, 0, 2, 2);

    // The played item is enqueued once right after the current track...
    expect(callMediaService).toHaveBeenCalledExactlyOnceWith(
      'play_media',
      expect.objectContaining({ entity_id: 'media_player.kok', media_content_id: 'spotify:track:P1', enqueue: 'next' }),
    );
    // ...and its original is removed exactly once, at its original index.
    expect(removeFromQueue).toHaveBeenCalledExactlyOnceWith(player, 0, undefined);
  });

  it('moves a played item to the end with one append and one remove', async () => {
    const items = ['P1', 'P2', 'C', 'A', 'B'].map(item);
    await service.moveQueueItemToPosition(player, items, 0, 4, 2);

    // End drops append a copy and remove the original instead of
    // rebuilding the upcoming prefix step by step.
    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('play_media', expect.objectContaining({ media_content_id: 'spotify:track:P1', enqueue: 'add' }));
    expect(removeFromQueue).toHaveBeenCalledExactlyOnceWith(player, 0, undefined);
  });

  it('moves an upcoming item to the end of a long queue with one append and one remove', async () => {
    const items = Array.from({ length: 100 }, (_, i) => item(`T${i}`));
    await service.moveQueueItemToPosition(player, items, 50, 99, 0);

    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('play_media', expect.objectContaining({ media_content_id: 'spotify:track:T50', enqueue: 'add' }));
    expect(removeFromQueue).toHaveBeenCalledExactlyOnceWith(player, 50, undefined);
  });

  it('moves an upcoming item down by moving the anchor after the current track', async () => {
    const items = ['P1', 'P2', 'C', 'A', 'B', 'D'].map(item);
    await service.moveQueueItemToPosition(player, items, 3, 4, 2);

    // Moving A down one swaps it with B, which is done by moving B after
    // the current track instead of moving A itself.
    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('play_media', expect.objectContaining({ media_content_id: 'spotify:track:B', enqueue: 'next' }));
    expect(removeFromQueue).toHaveBeenCalledExactlyOnceWith(player, 5, undefined);
  });

  it('stops between steps when cancelled', async () => {
    const items = ['P1', 'P2', 'C', 'A', 'B'].map(item);
    let checks = 0;
    await service.moveQueueItemToPosition(player, items, 0, 3, 2, () => ++checks > 1);
    expect(callMediaService).toHaveBeenCalledTimes(1);
    expect(removeFromQueue).toHaveBeenCalledTimes(1);
  });
});
