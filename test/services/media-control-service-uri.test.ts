import { describe, expect, it, vi } from 'vitest';
import type { MediaPlayer } from '../../src/model/media-player';
import type HassService from '../../src/services/hass-service';
import MediaControlService from '../../src/services/media-control-service';

describe('playMedia content id when enqueueing', () => {
  it.each([
    'itunes_podcasts://podcast_episode/https://example.com/feed?format=xml guid',
    'filesystem_local--x://track/Artist/Who Are You?.mp3',
    'http://192.168.1.5:8123/local/song.mp3?token=1',
  ])('keeps %s unchanged', async (id) => {
    expect(await enqueuedId(id)).toBe(id);
  });

  it('still unwraps Sonos queue uris', async () => {
    expect(await enqueuedId('x-sonos-spotify:spotify%3atrack%3aabc?sid=12&flags=8232')).toBe('spotify:track:abc');
  });

  async function enqueuedId(id: string) {
    const callMediaService = vi.fn();
    const service = new MediaControlService({ callMediaService } as unknown as HassService, { type: 'custom:sonos-card' });
    await service.playMedia({ id: 'media_player.test', attributes: {} } as unknown as MediaPlayer, { title: 'Test', media_content_id: id }, 'play');
    return callMediaService.mock.calls[0][1].media_content_id;
  }
});
