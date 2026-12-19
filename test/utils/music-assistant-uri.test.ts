import { expect, it } from 'vitest';
import { canStartMusicAssistantRadio, getMusicAssistantFavoriteMediaType, resolveMusicAssistantProvider } from '../../src/utils/music-assistant-uri';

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

it('recognises favouritable Music Assistant uris from browse items', () => {
  expect(getMusicAssistantFavoriteMediaType('library://playlist/88')).toBe('playlist');
  expect(getMusicAssistantFavoriteMediaType('spotify--instance://album/abc')).toBe('album');
  expect(getMusicAssistantFavoriteMediaType('library://radio/3')).toBe('radio');
});

it('rejects folders, media sources and non-favouritable types', () => {
  expect(getMusicAssistantFavoriteMediaType('playlists')).toBeUndefined();
  expect(getMusicAssistantFavoriteMediaType('media-source://media_source/local/.')).toBeUndefined();
  expect(getMusicAssistantFavoriteMediaType('library://podcast_episode/3')).toBeUndefined();
  expect(getMusicAssistantFavoriteMediaType('FV:2/73')).toBeUndefined();
  expect(getMusicAssistantFavoriteMediaType(undefined)).toBeUndefined();
});

it('allows Start Radio only for track, album, artist and playlist uris', () => {
  expect(canStartMusicAssistantRadio('library://album/88')).toBe(true);
  expect(canStartMusicAssistantRadio('spotify--instance://artist/abc')).toBe(true);
  expect(canStartMusicAssistantRadio('library://playlist/1')).toBe(true);
  expect(canStartMusicAssistantRadio('library://track/1')).toBe(true);
  // Favouritable, but no similar-tracks seed: search hides radio too.
  expect(canStartMusicAssistantRadio('library://podcast/1')).toBe(false);
  expect(canStartMusicAssistantRadio('library://radio/1')).toBe(false);
  expect(canStartMusicAssistantRadio('library://audiobook/1')).toBe(false);
  expect(canStartMusicAssistantRadio('FV:2/73')).toBe(false);
  expect(canStartMusicAssistantRadio('albums')).toBe(false);
  expect(canStartMusicAssistantRadio(undefined)).toBe(false);
});
