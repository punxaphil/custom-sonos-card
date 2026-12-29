import { HomeAssistant } from 'custom-card-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';

const RADIO = { name: 'Hitradio', uri: 'library://radio/5', item_id: '5', provider: 'library', favorite: true };

function makeService(userName?: string, configuredUsername?: string) {
  const callWS = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callWS = callWS;
  if (userName) {
    hass.user = { name: userName } as HomeAssistant['user'];
  }
  return { service: new MusicAssistantService(hass, configuredUsername), callWS };
}

describe('Music Assistant username (per-user favorites, #950)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('reads favorites as the signed-in Home Assistant user by default', async () => {
    const { service, callWS } = makeService('Admin');
    callWS.mockImplementation(async (request) => ({
      response: { items: request.service_data.media_type === 'radio' ? [RADIO] : [] },
    }));

    const favorites = await service.getFavorites('mass-entry');

    expect(favorites.map((f) => f.media_content_id)).toEqual(['library://radio/5']);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'get_library',
        service_data: { config_entry_id: 'mass-entry', favorite: true, media_type: 'radio', limit: 0, username: 'Admin' },
      }),
    );
  });

  it('prefers the configured username over the Home Assistant user name', async () => {
    const { service, callWS } = makeService('johan', 'Admin');
    callWS.mockResolvedValue({ response: { items: [RADIO] } });

    await service.getFavoriteUris('mass-entry', ['radio']);

    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({ service_data: expect.objectContaining({ username: 'Admin' }) }));
  });

  it('sends no username when neither config nor a signed-in user name exists', async () => {
    const { service, callWS } = makeService();
    callWS.mockResolvedValue({ response: { items: [RADIO] } });

    await service.getFavorites('mass-entry', ['radio']);

    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        service_data: { config_entry_id: 'mass-entry', favorite: true, media_type: 'radio', limit: 0 },
      }),
    );
  });

  it('retries without username when the user does not exist in Music Assistant', async () => {
    const { service, callWS } = makeService('johan');
    callWS.mockImplementation(async (request) => {
      if (request.service_data.username) {
        throw new Error('user not found');
      }
      return { response: { items: request.service_data.media_type === 'radio' ? [RADIO] : [] } };
    });

    const favorites = await service.getFavorites('mass-entry');

    expect(favorites.map((f) => f.media_content_id)).toEqual(['library://radio/5']);
  });

  it('falls back to the service account when an auto-detected user has no favorites', async () => {
    const { service, callWS } = makeService('johan');
    callWS.mockImplementation(async (request) => ({
      response: {
        items: !request.service_data.username && request.service_data.media_type === 'radio' ? [RADIO] : [],
      },
    }));

    const favorites = await service.getFavorites('mass-entry');
    const uris = await service.getFavoriteUris('mass-entry');

    expect(favorites.map((f) => f.media_content_id)).toEqual(['library://radio/5']);
    expect(uris).toEqual(new Set(['library://radio/5']));
  });

  it('keeps scoped heart refreshes on the service account after the empty-result fallback', async () => {
    const { service, callWS } = makeService('johan');
    callWS.mockImplementation(async (request) => ({
      response: {
        items: !request.service_data.username && request.service_data.media_type === 'radio' ? [RADIO] : [],
      },
    }));

    expect(await service.getFavoriteUris('mass-entry')).toEqual(new Set(['library://radio/5']));
    // A later scoped refresh must not flip back to the user's empty set.
    expect(await service.getFavoriteUris('mass-entry', ['radio'])).toEqual(new Set(['library://radio/5']));
    const scopedCall = callWS.mock.calls[callWS.mock.calls.length - 1][0];
    expect(scopedCall.service_data.username).toBeUndefined();
  });

  it('does not fall back when a configured username has no favorites', async () => {
    const { service, callWS } = makeService('johan', 'Admin');
    callWS.mockImplementation(async (request) => ({
      response: { items: request.service_data.username ? [] : [RADIO] },
    }));

    expect(await service.getFavorites('mass-entry')).toEqual([]);
    // One call per media type, all as the configured user.
    expect(callWS).toHaveBeenCalledTimes(6);
    expect(callWS.mock.calls.every(([request]) => request.service_data.username === 'Admin')).toBe(true);
  });

  it('searches as the resolved user and retries without username on failure', async () => {
    const { service, callWS } = makeService('Admin');
    callWS.mockImplementation(async (request) => {
      if (request.service_data.username) {
        throw new Error('user not found');
      }
      return { response: { radio: [RADIO] } };
    });

    const results = await service.search('mass-entry', 'Hitradio', 'radio');

    expect(results.map((r) => r.uri)).toEqual(['library://radio/5']);
    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({ service: 'search', service_data: expect.objectContaining({ username: 'Admin' }) }));
  });
});
