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
        throw new Error('A user with user id or name johan is not available.');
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
        throw new Error('A user with user id or name Admin is not available.');
      }
      return { response: { radio: [RADIO] } };
    });

    const results = await service.search('mass-entry', 'Hitradio', 'radio');

    expect(results.map((r) => r.uri)).toEqual(['library://radio/5']);
    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({ service: 'search', service_data: expect.objectContaining({ username: 'Admin' }) }));
  });

  it('keeps a valid username after a transient failure instead of switching accounts', async () => {
    const { service, callWS } = makeService('johan', 'Admin');
    let failuresLeft = 1;
    callWS.mockImplementation(async () => {
      if (failuresLeft-- > 0) {
        throw new Error('Connection lost');
      }
      return { response: { radio: [RADIO] } };
    });

    await expect(service.search('mass-entry', 'Hitradio', 'radio')).rejects.toThrow('Connection lost');
    // No silent retry as the service account for the failed call.
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(service.usernameFallbackActive).toBe(false);

    const results = await service.search('mass-entry', 'Hitradio', 'radio');
    expect(results.map((r) => r.uri)).toEqual(['library://radio/5']);
    const retryCall = callWS.mock.calls[callWS.mock.calls.length - 1][0];
    expect(retryCall.service_data.username).toBe('Admin');
  });

  it('keeps the username when both the user call and a retry would fail transiently', async () => {
    const { service, callWS } = makeService('Admin');
    callWS.mockRejectedValue(new Error('WebSocket closed'));

    await expect(service.getFavoriteUris('mass-entry', ['radio'])).resolves.toEqual(new Set());
    expect(service.usernameFallbackActive).toBe(false);
    expect(callWS.mock.calls.every(([request]) => request.service_data.username === 'Admin')).toBe(true);
  });

  it('restores the service-account fallback into a fresh instance for scoped refreshes', async () => {
    const { service, callWS } = makeService('johan');
    callWS.mockImplementation(async (request) => ({
      response: {
        items: !request.service_data.username && request.service_data.media_type === 'radio' ? [RADIO] : [],
      },
    }));

    // First instance resolves the fallback from the empty user result.
    expect(await service.getFavoriteUris('mass-entry')).toEqual(new Set(['library://radio/5']));
    expect(service.usernameFallbackActive).toBe(true);
    expect(service.resolvedUsername).toBe('johan');

    // A fresh instance (browser reopened) with the fallback restored
    // must not query the user's empty set on a scoped refresh.
    const { service: reopened, callWS: reopenedCallWS } = makeService('johan');
    reopened.restoreUsernameFallback();
    reopenedCallWS.mockImplementation(async (request) => ({
      response: {
        items: !request.service_data.username && request.service_data.media_type === 'radio' ? [RADIO] : [],
      },
    }));
    expect(await reopened.getFavoriteUris('mass-entry', ['radio'])).toEqual(new Set(['library://radio/5']));
    expect(reopenedCallWS.mock.calls.every(([request]) => request.service_data.username === undefined)).toBe(true);
  });
});
