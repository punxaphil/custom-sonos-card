import { LitElement } from 'lit';
import { afterEach, expect, it } from 'vitest';
import { MediaBrowserBrowser } from '../../src/sections/media-browser/browser';
import { MediaBrowser } from '../../src/sections/media-browser/media-browser-section';

// jsdom has no ResizeObserver; the upstream browse component attaches one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

if (!customElements.get('sonos-media-browser-browser')) {
  customElements.define('sonos-media-browser-browser', MediaBrowserBrowser);
}
if (!customElements.get('sonos-media-browser')) {
  customElements.define('sonos-media-browser', MediaBrowser);
}

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

function mockStore(config: unknown = {}) {
  return {
    config,
    hass: { callWS: () => new Promise(() => undefined) },
    activePlayer: { id: 'media_player.kok', name: 'Kök', members: [{ id: 'media_player.kok', name: 'Kök' }] },
    predefinedGroups: [],
  };
}

async function tick(el: LitElement) {
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
}

it('roots the favorite path so back navigation reaches the browser root', async () => {
  const el = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  el.store = mockStore() as never;
  document.body.append(el);
  await tick(el);

  el.navigateToFavorite({ title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist' } as never);
  expect(el.navigateIds).toHaveLength(2);
  expect(el.navigateIds[0].media_content_id).toBeUndefined();
  expect(el.navigateIds[1].media_content_id).toBe('pl1');

  // Drill one level deeper, as media-browsed would report it.
  const browse = el.shadowRoot!.querySelector('sonos-ha-media-player-browse')!;
  browse.dispatchEvent(
    new CustomEvent('media-browsed', {
      detail: { ids: [...el.navigateIds, { media_content_id: 'album1', media_content_type: 'album', title: 'Album' }], current: { title: 'Album' } },
    }),
  );
  await tick(el);
  expect(el.navigateIds).toHaveLength(3);

  const back = () => (el.shadowRoot!.querySelector('.header sonos-icon-button') as HTMLElement).click();
  back();
  await tick(el);
  expect(el.navigateIds.map((id) => id.media_content_id)).toEqual([undefined, 'pl1']);
  back();
  await tick(el);
  // Root of the main browser, not stuck inside the favorite.
  expect(el.navigateIds).toHaveLength(1);
  expect(el.navigateIds[0].media_content_id).toBeUndefined();
});

it('header entry after a favorite visit shows the main browser, not the album', async () => {
  const config = { mediaBrowser: { favorites: { expandOnTap: true } } };
  const el = document.createElement('sonos-media-browser') as MediaBrowser;
  el.store = mockStore(config) as never;
  document.body.append(el);
  await tick(el);

  const favorites = el.shadowRoot!.querySelector('sonos-favorites')!;
  favorites.dispatchEvent(new CustomEvent('favorite-browse', { detail: { title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist' } }));
  await tick(el);
  let browser = el.shadowRoot!.querySelector('sonos-media-browser-browser') as MediaBrowserBrowser;
  expect(browser.navigateIds.map((id) => id.media_content_id)).toEqual([undefined, 'pl1']);

  // Back out to the root, then to favorites.
  const back = () => (browser.shadowRoot!.querySelector('.header sonos-icon-button') as HTMLElement).click();
  back();
  await tick(el);
  expect(browser.navigateIds).toHaveLength(1);
  back();
  await tick(el);
  expect(el.shadowRoot!.querySelector('sonos-favorites')).not.toBeNull();

  // Open the browser from the favorites header: main browser root, and the
  // used pending favorite must not force navigation back into it.
  const browseButton = el.shadowRoot!.querySelector('sonos-icon-button[title="Browse Media"]') as HTMLElement;
  browseButton.click();
  await tick(el);
  browser = el.shadowRoot!.querySelector('sonos-media-browser-browser') as MediaBrowserBrowser;
  expect(browser.navigateIds).toHaveLength(1);
  expect(browser.navigateIds[0].media_content_id).toBeUndefined();
});
