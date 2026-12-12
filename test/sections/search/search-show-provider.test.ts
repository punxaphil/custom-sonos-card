import { LitElement } from 'lit';
import { afterEach, expect, it } from 'vitest';
import '../../../src/components/media-row';
import { providerLabel } from '../../../src/sections/search/search-utils';

afterEach(() => {
  document.body.replaceChildren();
});

it('labels known providers and strips instance suffixes', () => {
  expect(providerLabel('spotify')).toBe('Spotify');
  expect(providerLabel('ytmusic')).toBe('YouTube Music');
  expect(providerLabel('spotify--a1b2c3')).toBe('Spotify');
  expect(providerLabel('apple_music')).toBe('Apple Music');
  expect(providerLabel('some_new_provider')).toBe('Some New Provider');
  expect(providerLabel(undefined)).toBeUndefined();
  expect(providerLabel('')).toBeUndefined();
});

it('renders the provider outside the truncated title so ellipsis cannot hide it', async () => {
  const row = document.createElement('sonos-media-row') as LitElement & {
    store: unknown;
    item: unknown;
    providerLabel?: string;
  };
  row.store = { config: {} };
  row.item = { title: 'A very long title that fills the whole row', media_content_id: 'x', media_content_type: 'track' };
  row.providerLabel = 'YouTube Music';
  document.body.append(row);
  await row.updateComplete;

  const label = row.shadowRoot!.querySelector('.provider-label');
  expect(label?.textContent).toBe('YouTube Music');
  expect(row.shadowRoot!.querySelector('ha-list-item-button')?.contains(label)).toBe(false);
});
