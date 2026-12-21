import { beforeEach, describe, expect, it, vi } from 'vitest';
import MediaControlService from '../../src/services/media-control-service';
import HassService from '../../src/services/hass-service';
import type { MediaPlayer } from '../../src/model/media-player';
import type { CardConfig } from '../../src/types';

describe('volume step size', () => {
  const callMediaService = vi.fn().mockResolvedValue(undefined);
  const hassService = Object.create(HassService.prototype) as HassService;
  hassService.callMediaService = callMediaService;

  function playerAt(volume: number): MediaPlayer {
    const player = {
      id: 'media_player.kok',
      ignoreVolume: false,
      getVolume: () => volume,
    } as unknown as MediaPlayer;
    player.members = [player];
    return player;
  }

  function service(config: Partial<CardConfig>) {
    return new MediaControlService(hassService, { type: 'custom:sonos-card', ...config });
  }

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('uses player.volumeStepSize, next to showVolumeUpAndDownButtons', async () => {
    await service({ player: { showVolumeUpAndDownButtons: true, volumeStepSize: 1 } }).volumeUp(playerAt(50), false);

    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('volume_set', { entity_id: 'media_player.kok', volume_level: 0.51 });
  });

  it('still uses the top-level volumeStepSize', async () => {
    await service({ volumeStepSize: 2 }).volumeDown(playerAt(50), false);

    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('volume_set', { entity_id: 'media_player.kok', volume_level: 0.48 });
  });

  it('lets player.volumeStepSize win when both are set', async () => {
    await service({ volumeStepSize: 5, player: { volumeStepSize: 1 } }).volumeUp(playerAt(50), false);

    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('volume_set', { entity_id: 'media_player.kok', volume_level: 0.51 });
  });

  it('falls back to the integration default step when neither is set', async () => {
    await service({}).volumeUp(playerAt(50), false);

    expect(callMediaService).toHaveBeenCalledExactlyOnceWith('volume_up', { entity_id: 'media_player.kok' });
  });
});
