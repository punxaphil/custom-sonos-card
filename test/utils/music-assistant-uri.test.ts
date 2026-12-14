import { expect, it } from 'vitest';
import { resolveMusicAssistantProvider } from '../../src/utils/music-assistant-uri';

it('keeps a real provider as-is', () => {
  expect(resolveMusicAssistantProvider({ provider: 'spotify', uri: 'spotify://track/1' })).toBe('spotify');
});

it('falls back to provider_mappings for library items', () => {
  expect(
    resolveMusicAssistantProvider({
      provider: 'library',
      provider_mappings: [{ provider_domain: 'ytmusic' }],
      uri: 'library://track/1',
    }),
  ).toBe('ytmusic');
});

it('falls back to the uri scheme', () => {
  expect(resolveMusicAssistantProvider({ provider: 'library', uri: 'spotify://track/1' })).toBe('spotify');
  expect(resolveMusicAssistantProvider({ uri: 'ytmusic://album/2' })).toBe('ytmusic');
});

it('returns undefined when only library is known', () => {
  expect(resolveMusicAssistantProvider({ provider: 'library', uri: 'library://track/1' })).toBeUndefined();
  expect(resolveMusicAssistantProvider({})).toBeUndefined();
});
