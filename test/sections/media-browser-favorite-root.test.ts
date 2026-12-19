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
// jsdom has no Element.scrollTo; the upstream browse component calls it.
Element.prototype.scrollTo ??= () => undefined;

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
    hass: { callWS: () => new Promise(() => undefined), localize: () => '' },
    activePlayer: { id: 'media_player.kok', name: 'Kök', members: [{ id: 'media_player.kok', name: 'Kök' }] },
    predefinedGroups: [],
  };
}

async function tick(el: LitElement) {
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
}

async function openFavorite(el: MediaBrowser, item = { title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist' }) {
  const favorites = el.shadowRoot!.querySelector('sonos-favorites')!;
  favorites.dispatchEvent(new CustomEvent('favorite-browse', { detail: item }));
  await tick(el);
  return el.shadowRoot!.querySelector('sonos-media-browser-browser') as MediaBrowserBrowser;
}

it('back from a favorite opened via Favorites returns to Favorites, not the browser tree', async () => {
  const el = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  el.store = mockStore() as never;
  document.body.append(el);
  await tick(el);

  let wentToFavorites = false;
  el.addEventListener('go-to-favorites', () => (wentToFavorites = true));

  el.navigateToFavorite({ title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist' } as never);
  // No root parent entry: fetching it only competed with the favorite (#923).
  expect(el.navigateIds).toHaveLength(1);
  expect(el.navigateIds[0].media_content_id).toBe('pl1');

  // Drill one level deeper, as media-browsed would report it.
  const browse = el.shadowRoot!.querySelector('sonos-ha-media-player-browse')!;
  browse.dispatchEvent(
    new CustomEvent('media-browsed', {
      detail: { ids: [...el.navigateIds, { media_content_id: 'album1', media_content_type: 'album', title: 'Album' }], current: { title: 'Album' } },
    }),
  );
  await tick(el);
  expect(el.navigateIds).toHaveLength(2);

  const back = () => (el.shadowRoot!.querySelector('.header sonos-icon-button') as HTMLElement).click();
  back();
  await tick(el);
  // Still inside the favorite; back pops one level.
  expect(el.navigateIds.map((id) => id.media_content_id)).toEqual(['pl1']);
  expect(wentToFavorites).toBe(false);
  back();
  await tick(el);
  // Origin-aware: back at the favorite goes to Favorites, and the
  // remembered browser path is reset so Browse Media opens the root.
  expect(wentToFavorites).toBe(true);
  expect(el.navigateIds).toHaveLength(1);
  expect(el.navigateIds[0].media_content_id).toBeUndefined();
});

it('header entry after a favorite visit shows the main browser, not the album', async () => {
  const config = { mediaBrowser: { favorites: { expandOnTap: true } } };
  const el = document.createElement('sonos-media-browser') as MediaBrowser;
  el.store = mockStore(config) as never;
  document.body.append(el);
  await tick(el);

  let browser = await openFavorite(el);
  expect(browser.navigateIds.map((id) => id.media_content_id)).toEqual(['pl1']);

  // Back at the favorite returns straight to Favorites.
  const back = () => (browser.shadowRoot!.querySelector('.header sonos-icon-button') as HTMLElement).click();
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

it('favorite, then Favorites star, then Browse Media does not reopen the favorite', async () => {
  const config = { mediaBrowser: { favorites: { expandOnTap: true } } };
  const el = document.createElement('sonos-media-browser') as MediaBrowser;
  el.store = mockStore(config) as never;
  document.body.append(el);
  await tick(el);

  let browser = await openFavorite(el);
  expect(browser.navigateIds.map((id) => id.media_content_id)).toEqual(['pl1']);

  // Leave via the Favorites star in the browser header.
  const star = browser.shadowRoot!.querySelector('sonos-icon-button[title="Favorites"]') as HTMLElement;
  star.click();
  await tick(el);
  expect(el.shadowRoot!.querySelector('sonos-favorites')).not.toBeNull();

  // Browse Media must open the browser's usual path, not the favorite
  // remembered from the visit.
  const browseButton = el.shadowRoot!.querySelector('sonos-icon-button[title="Browse Media"]') as HTMLElement;
  browseButton.click();
  await tick(el);
  browser = el.shadowRoot!.querySelector('sonos-media-browser-browser') as MediaBrowserBrowser;
  expect(browser.navigateIds).toHaveLength(1);
  expect(browser.navigateIds[0].media_content_id).toBeUndefined();
});

it('shows the Music Assistant header heart and enables row hearts inside an opened item', async () => {
  const config = { entityPlatform: 'music_assistant' };
  const store = mockStore(config);
  store.hass = {
    localize: () => '',
    callWS: async (msg: { type: string }) => {
      if (msg.type === 'config_entries/get') {
        return [
          { domain: 'music_assistant', state: 'loaded', entry_id: 'ma-entry' },
          { domain: 'mass_queue', state: 'loaded', entry_id: 'mq-entry' },
        ];
      }
      return { response: { items: [{ uri: 'library://playlist/1' }] } };
    },
  } as never;
  const el = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  el.store = store as never;
  document.body.append(el);
  await tick(el);

  el.navigateToFavorite({ title: 'My Playlist', media_content_id: 'library://playlist/1', media_content_type: 'playlist' } as never);
  await tick(el);
  await tick(el);
  const browse = el.shadowRoot!.querySelector('sonos-ha-media-player-browse')!;
  browse.dispatchEvent(
    new CustomEvent('media-browsed', {
      detail: {
        ids: el.navigateIds,
        current: { title: 'My Playlist', media_content_id: 'library://playlist/1', media_content_type: 'playlist', children: [] },
      },
    }),
  );
  await tick(el);

  const titles = [...el.shadowRoot!.querySelectorAll('sonos-icon-button')].map((b) => b.getAttribute('title'));
  expect(titles).toContain('Remove from favorites');
  expect((browse as unknown as { showFavorites: boolean }).showFavorites).toBe(true);
});

it('opening a favorite navigates once, not twice (#923)', async () => {
  const config = { mediaBrowser: { favorites: { expandOnTap: true } } };
  const el = document.createElement('sonos-media-browser') as MediaBrowser;
  el.store = mockStore(config) as never;
  document.body.append(el);
  await tick(el);

  let navigations = 0;
  const original = MediaBrowserBrowser.prototype.navigateToFavorite;
  MediaBrowserBrowser.prototype.navigateToFavorite = function (item: never) {
    navigations++;
    return original.call(this, item);
  };
  try {
    const browser = await openFavorite(el);
    await tick(el);
    expect(browser.navigateIds.map((id) => id.media_content_id)).toEqual(['pl1']);
    expect(navigations).toBe(1);
    // A repeat navigation to the favorite already shown is a no-op and
    // keeps the same navigateIds array, so nothing refetches.
    const before = browser.navigateIds;
    browser.navigateToFavorite({ title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist' } as never);
    expect(browser.navigateIds).toBe(before);
  } finally {
    MediaBrowserBrowser.prototype.navigateToFavorite = original;
  }
});

function maStore(config: unknown, state: { massQueueLoaded: boolean }) {
  const store = mockStore(config);
  store.hass = {
    localize: () => '',
    callService: async () => ({}),
    callWS: async (msg: { type: string }) => {
      if (msg.type === 'config_entries/get') {
        return [
          { domain: 'music_assistant', state: 'loaded', entry_id: 'ma-entry' },
          ...(state.massQueueLoaded ? [{ domain: 'mass_queue', state: 'loaded', entry_id: 'mq-entry' }] : []),
        ];
      }
      return { response: { items: [{ uri: 'library://playlist/1' }] } };
    },
  } as never;
  return store;
}

it('retries mass_queue discovery when the cached entry id is empty', async () => {
  const config = { entityPlatform: 'music_assistant' };
  const state = { massQueueLoaded: false };
  const first = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  first.store = maStore(config, state) as never;
  document.body.append(first);
  await tick(first);
  await tick(first);
  expect((first as unknown as { massQueueConfigEntryId: string }).massQueueConfigEntryId).toBe('');
  first.remove();

  // mass_queue loads later; the next mount must discover it instead of
  // trusting the cached empty id forever.
  state.massQueueLoaded = true;
  const second = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  second.store = maStore(config, state) as never;
  document.body.append(second);
  await tick(second);
  await tick(second);
  expect((second as unknown as { massQueueConfigEntryId: string }).massQueueConfigEntryId).toBe('mq-entry');
});

it('a heart toggle survives a remount within the cache TTL', async () => {
  const config = { entityPlatform: 'music_assistant' };
  const state = { massQueueLoaded: true };
  const first = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  first.store = maStore(config, state) as never;
  document.body.append(first);
  await tick(first);
  await tick(first);
  expect((first as unknown as { favoriteUris: Set<string> }).favoriteUris.has('library://playlist/1')).toBe(true);

  // Unfavourite via the header heart.
  first.navigateToFavorite({ title: 'My Playlist', media_content_id: 'library://playlist/1', media_content_type: 'playlist' } as never);
  await tick(first);
  await tick(first);
  const browse = first.shadowRoot!.querySelector('sonos-ha-media-player-browse')!;
  browse.dispatchEvent(
    new CustomEvent('media-browsed', {
      detail: {
        ids: first.navigateIds,
        current: { title: 'My Playlist', media_content_id: 'library://playlist/1', media_content_type: 'playlist', children: [] },
      },
    }),
  );
  await tick(first);
  const heart = [...first.shadowRoot!.querySelectorAll('sonos-icon-button')].find((b) => b.getAttribute('title') === 'Remove from favorites') as HTMLElement;
  heart.click();
  await tick(first);
  await tick(first);
  expect((first as unknown as { favoriteUris: Set<string> }).favoriteUris.has('library://playlist/1')).toBe(false);
  first.remove();

  // Remount within the TTL: the cached set must reflect the toggle, not
  // the pre-toggle snapshot (the mock get_library still returns it).
  const second = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  second.store = maStore(config, state) as never;
  document.body.append(second);
  await tick(second);
  await tick(second);
  expect((second as unknown as { favoriteUris: Set<string> }).favoriteUris.has('library://playlist/1')).toBe(false);
});

async function openBrowsedItem(config: unknown, current: Record<string, unknown>) {
  const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
  const store = maStore(config, { massQueueLoaded: true });
  (store.hass as unknown as { callService: unknown }).callService = async (domain: string, service: string, data: Record<string, unknown>) => {
    calls.push({ domain, service, data });
    return {};
  };
  const el = document.createElement('sonos-media-browser-browser') as MediaBrowserBrowser;
  el.store = store as never;
  document.body.append(el);
  await tick(el);
  await tick(el);
  el.navigateToFavorite({ title: current.title, media_content_id: current.media_content_id, media_content_type: current.media_content_type } as never);
  await tick(el);
  const browse = el.shadowRoot!.querySelector('sonos-ha-media-player-browse')!;
  browse.dispatchEvent(
    new CustomEvent('media-browsed', {
      detail: {
        ids: el.navigateIds,
        current: { children: [], ...current },
      },
    }),
  );
  await tick(el);
  return { el, calls };
}

it('shows the header play menu with Start Radio for a Music Assistant album and plays radio mode', async () => {
  const { el, calls } = await openBrowsedItem(
    { entityPlatform: 'music_assistant' },
    { title: 'Album', media_content_id: 'library://album/88', media_content_type: 'album' },
  );
  const menu = el.shadowRoot!.querySelector('sonos-play-menu') as unknown as { hasSelection: boolean; showRadio: boolean } & HTMLElement;
  expect(menu).not.toBeNull();
  expect(menu.hasSelection).toBe(true);
  expect(menu.showRadio).toBe(true);

  let selected = false;
  el.addEventListener('item-selected', () => (selected = true));
  menu.dispatchEvent(new CustomEvent('play-menu-action', { detail: { enqueue: 'play', radioMode: true } }));
  await tick(el);
  expect(calls).toEqual([
    {
      domain: 'music_assistant',
      service: 'play_media',
      data: { entity_id: 'media_player.kok', media_id: ['library://album/88'], enqueue: 'play', radio_mode: true },
    },
  ]);
  expect(selected).toBe(true);
});

it('hides the header play menu on the Sonos platform and for podcast/radio items', async () => {
  const sonos = await openBrowsedItem({}, { title: 'Album', media_content_id: 'library://album/88', media_content_type: 'album' });
  expect(sonos.el.shadowRoot!.querySelector('sonos-play-menu')).toBeNull();
  sonos.el.remove();

  const podcast = await openBrowsedItem(
    { entityPlatform: 'music_assistant' },
    { title: 'Podcast', media_content_id: 'library://podcast/1', media_content_type: 'podcast' },
  );
  expect(podcast.el.shadowRoot!.querySelector('sonos-play-menu')).toBeNull();
  podcast.el.remove();

  const radio = await openBrowsedItem(
    { entityPlatform: 'music_assistant' },
    { title: 'Radio', media_content_id: 'library://radio/1', media_content_type: 'radio' },
  );
  expect(radio.el.shadowRoot!.querySelector('sonos-play-menu')).toBeNull();
});

it('hides and rejects the header play menu when currentItem is stale after navigation', async () => {
  const { el, calls } = await openBrowsedItem(
    { entityPlatform: 'music_assistant' },
    { title: 'Album', media_content_id: 'library://album/88', media_content_type: 'album' },
  );
  const menu = el.shadowRoot!.querySelector('sonos-play-menu')!;
  expect(menu).not.toBeNull();

  // Navigated elsewhere, browse result not in yet: currentItem is still
  // the album, but it is no longer the navigation target.
  el.navigateIds = [{ media_content_id: 'library://playlist/2', media_content_type: 'playlist', title: 'Other' }];
  await tick(el);
  expect(el.shadowRoot!.querySelector('sonos-play-menu')).toBeNull();

  // Even a queued action from the old menu must not play the stale item.
  menu.dispatchEvent(new CustomEvent('play-menu-action', { detail: { enqueue: 'replace' } }));
  await tick(el);
  expect(calls).toEqual([]);
});
