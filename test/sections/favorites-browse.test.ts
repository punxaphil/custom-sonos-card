import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
import { Favorites } from '../../src/sections/media-browser/favorites/favorites';

if (!customElements.get('sonos-favorites')) {
  customElements.define('sonos-favorites', Favorites);
}

afterEach(() => {
  document.body.replaceChildren();
});

async function renderFavorites() {
  const playMedia = vi.fn(async () => undefined);
  const el = document.createElement('sonos-favorites') as LitElement & { store: unknown };
  el.store = {
    config: {},
    activePlayer: { id: 'media_player.kok' },
    mediaBrowseService: {
      findSpotifyPlaylist: async (_player: unknown, title: string) =>
        title === 'Soft Complete'
          ? { title, media_content_id: 'spotify://x/spotify:playlist:1', media_content_type: 'spotify://playlist', can_expand: true }
          : null,
      getFavorites: async () => [
        { title: 'My Playlist', media_content_id: 'pl1', media_content_type: 'playlist', can_play: true, can_expand: true },
        { title: 'Radio', media_content_id: 'r1', media_content_type: 'music', can_play: true },
      ],
    },
    mediaControlService: { playMedia, setSource: vi.fn(async () => undefined) },
  };
  document.body.append(el);
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  return { el, playMedia };
}

it('opens expandable favorites in the browser instead of playing', async () => {
  const { el, playMedia } = await renderFavorites();
  const browsed: unknown[] = [];
  el.addEventListener('favorite-browse', (e) => browsed.push((e as CustomEvent).detail));
  const icons = el.shadowRoot!.querySelector('sonos-favorites-icons') as LitElement;
  icons.dispatchEvent(new CustomEvent('item-selected', { detail: { title: 'My Playlist', media_content_id: 'pl1', can_expand: true } }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(browsed).toHaveLength(1);
  expect(playMedia).not.toHaveBeenCalled();
});

it('still plays non-expandable favorites', async () => {
  const { el, playMedia } = await renderFavorites();
  const icons = el.shadowRoot!.querySelector('sonos-favorites-icons') as LitElement;
  icons.dispatchEvent(new CustomEvent('item-selected', { detail: { title: 'Radio', media_content_id: 'r1', media_content_type: 'music' } }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(playMedia).toHaveBeenCalledOnce();
});

it('opens a non-expandable Sonos playlist favorite via its Spotify playlist', async () => {
  const { el, playMedia } = await renderFavorites();
  const browsed: { media_content_id?: string }[] = [];
  el.addEventListener('favorite-browse', (e) => browsed.push((e as CustomEvent).detail));
  const icons = el.shadowRoot!.querySelector('sonos-favorites-icons') as LitElement;
  icons.dispatchEvent(
    new CustomEvent('item-selected', {
      detail: {
        title: 'Soft Complete',
        media_class: 'playlist',
        media_content_id: 'FV:2/73',
        media_content_type: 'favorite_item_id',
        can_play: true,
        can_expand: false,
      },
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(browsed[0]?.media_content_id).toContain('spotify:playlist');
  expect(playMedia).not.toHaveBeenCalled();
});
