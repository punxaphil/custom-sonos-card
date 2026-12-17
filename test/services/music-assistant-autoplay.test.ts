import { HomeAssistant } from 'custom-card-helpers';
import { describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import type { MediaPlayer } from '../../src/model/media-player';

function player(platform: string): MediaPlayer {
  return { id: 'media_player.ma_kok', attributes: { platform } } as unknown as MediaPlayer;
}

function serviceWithEntities() {
  const callService = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callService = callService;
  hass.entities = {
    'media_player.ma_kok': { entity_id: 'media_player.ma_kok', device_id: 'dev1', platform: 'music_assistant', labels: [] },
    'switch.ma_kok_autoplay': {
      entity_id: 'switch.ma_kok_autoplay',
      device_id: 'dev1',
      platform: 'music_assistant',
      translation_key: 'queue_autoplay',
      labels: [],
    },
    'switch.ma_kok_crossfade': {
      entity_id: 'switch.ma_kok_crossfade',
      device_id: 'dev1',
      platform: 'music_assistant',
      translation_key: 'queue_crossfade',
      labels: [],
    },
    'switch.hall_autoplay': {
      entity_id: 'switch.hall_autoplay',
      device_id: 'dev2',
      platform: 'music_assistant',
      translation_key: 'queue_autoplay',
      labels: [],
    },
  };
  return { service: new MusicAssistantService(hass), callService };
}

describe('Music Assistant autoplay switch lookup', () => {
  it('finds the autoplay switch on the same device, even with a renamed entity id', () => {
    const { service } = serviceWithEntities();
    expect(service.getAutoplaySwitchEntityId(player('music_assistant'))).toBe('switch.ma_kok_autoplay');
  });

  it('returns undefined for non-Music Assistant players', () => {
    const { service } = serviceWithEntities();
    expect(service.getAutoplaySwitchEntityId(player('sonos'))).toBeUndefined();
  });

  it('toggles the switch', async () => {
    const { service, callService } = serviceWithEntities();
    await service.toggleAutoplay(player('music_assistant'));
    expect(callService).toHaveBeenCalledExactlyOnceWith('switch', 'toggle', { entity_id: 'switch.ma_kok_autoplay' });
  });
});
