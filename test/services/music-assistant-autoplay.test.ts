import { HomeAssistant } from 'custom-card-helpers';
import { describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import type { MediaPlayer } from '../../src/model/media-player';

function player(platform: string, attributes: Record<string, unknown> = {}): MediaPlayer {
  return { id: 'media_player.ma_kok', attributes: { platform, ...attributes } } as unknown as MediaPlayer;
}

function serviceWithEntities() {
  const callService = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callService = callService;
  hass.states = {};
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
    'media_player.hall': { entity_id: 'media_player.hall', device_id: 'dev2', platform: 'music_assistant', labels: [] },
  };
  return { service: new MusicAssistantService(hass), callService, hass };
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

  it('resolves the queue owner switch when grouped under another player', () => {
    const { service, hass } = serviceWithEntities();
    hass.states = {
      'media_player.ma_kok': {
        entity_id: 'media_player.ma_kok',
        state: 'playing',
        attributes: { active_queue: 'pl_hall', group_members: ['media_player.hall', 'media_player.ma_kok'] },
      },
      'media_player.hall': {
        entity_id: 'media_player.hall',
        state: 'playing',
        attributes: { active_queue: 'pl_hall', group_members: ['media_player.hall', 'media_player.ma_kok'] },
      },
    } as unknown as HomeAssistant['states'];
    expect(service.getAutoplaySwitchEntityId(player('music_assistant', { active_queue: 'pl_hall' }))).toBe('switch.hall_autoplay');
  });

  it('hides autoplay when the queue owner cannot be identified', () => {
    const { service } = serviceWithEntities();
    expect(service.getAutoplaySwitchEntityId(player('music_assistant', { active_queue: 'pl_unknown' }))).toBeUndefined();
  });

  it('toggles the switch', async () => {
    const { service, callService } = serviceWithEntities();
    await service.toggleAutoplay(player('music_assistant'));
    expect(callService).toHaveBeenCalledExactlyOnceWith('switch', 'toggle', { entity_id: 'switch.ma_kok_autoplay' });
  });
});
