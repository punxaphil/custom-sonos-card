import { expect, it } from 'vitest';
import { providerLabel, toMediaPlayerItem } from '../../../src/sections/search/search-utils';
import { SearchResultItem } from '../../../src/sections/search/search.types';

const track: SearchResultItem = {
  title: 'U2 - One',
  subtitle: '(Achtung Baby)',
  uri: 'spotify://track/1',
  mediaType: 'track',
  provider: 'spotify',
};

it('labels known providers and strips instance suffixes', () => {
  expect(providerLabel('spotify')).toBe('Spotify');
  expect(providerLabel('ytmusic')).toBe('YouTube Music');
  expect(providerLabel('spotify--a1b2c3')).toBe('Spotify');
  expect(providerLabel('apple_music')).toBe('Apple Music');
  expect(providerLabel('some_new_provider')).toBe('Some New Provider');
  expect(providerLabel(undefined)).toBeUndefined();
  expect(providerLabel('')).toBeUndefined();
});

it('appends the provider to the row title only when enabled', () => {
  expect(toMediaPlayerItem(track).title).toBe('U2 - One (Achtung Baby)');
  expect(toMediaPlayerItem(track, false).title).toBe('U2 - One (Achtung Baby)');
  expect(toMediaPlayerItem(track, true).title).toBe('U2 - One (Achtung Baby) · Spotify');
  expect(toMediaPlayerItem({ ...track, subtitle: undefined, provider: 'ytmusic' }, true).title).toBe('U2 - One YouTube Music');
  expect(toMediaPlayerItem({ ...track, provider: undefined }, true).title).toBe('U2 - One (Achtung Baby)');
});
