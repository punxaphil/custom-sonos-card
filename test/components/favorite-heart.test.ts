import { afterEach, describe, expect, it, vi } from 'vitest';
import Store from '../../src/model/store';
import { MediaPlayer } from '../../src/model/media-player';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import { SearchResults } from '../../src/sections/search/search-results';
import { SearchBrowseView } from '../../src/sections/search/search-browse-view';
import '../../src/sections/search/search-results';
import '../../src/sections/search/search-browse-view';
import '../../src/upstream/ha-media-player-browse';

const PLAYLIST = { title: 'Värdig Sommar', uri: 'library://playlist/42', mediaType: 'playlist' as const, favorite: false };

function createStore(): Store {
  const store: Store = Object.create(Store.prototype);
  store.config = { type: 'custom:maxi-media-player', entityPlatform: 'music_assistant' };
  store.activePlayer = new MediaPlayer(
    {
      entity_id: 'media_player.ma_kok',
      state: 'idle',
      attributes: {},
      last_changed: '',
      last_updated: '',
      context: { id: '', parent_id: null, user_id: null },
    },
    store.config,
  );
  return store;
}

describe('favourite heart in search and media browser', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows a heart on a playlist in the search list and grid, and toggling it does not open the playlist', async () => {
    const service: MusicAssistantService = Object.create(MusicAssistantService.prototype);
    vi.spyOn(service, 'addToFavorites').mockResolvedValue(true);

    for (const viewMode of ['list', 'grid'] as const) {
      const element = document.createElement('sonos-search-results') as SearchResults;
      element.store = createStore();
      element.results = [{ ...PLAYLIST }];
      element.viewMode = viewMode;
      element.musicAssistantService = service;
      element.massQueueConfigEntryId = 'queue-entry';
      const onBrowse = vi.fn();
      const onUpdated = vi.fn();
      element.addEventListener('browse-collection', onBrowse);
      element.addEventListener('results-updated', onUpdated);
      document.body.appendChild(element);
      await element.updateComplete;

      const heart =
        viewMode === 'list'
          ? element.shadowRoot!.querySelector('sonos-media-row')!.shadowRoot!.querySelector<HTMLButtonElement>('.badge-toggle')
          : element.shadowRoot!.querySelector<HTMLButtonElement>('.grid-favorite');
      expect(heart, viewMode).not.toBeNull();
      expect(heart!.getAttribute('aria-pressed')).toBe('false');
      heart!.click();
      await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled());
      expect(service.addToFavorites).toHaveBeenCalledWith('queue-entry', expect.objectContaining({ uri: PLAYLIST.uri, favorite: false }));
      expect(onUpdated.mock.calls[0][0].detail[0].favorite).toBe(true);
      expect(onBrowse).not.toHaveBeenCalled();
      element.remove();
    }
  });

  it('shows hearts on the opened playlist and its tracks in the search browse view', async () => {
    const store = createStore();
    const service: MusicAssistantService = Object.create(MusicAssistantService.prototype);
    vi.spyOn(service, 'getCachedCollectionItems').mockReturnValue(undefined);
    vi.spyOn(service, 'getCollectionItems').mockResolvedValue({
      items: [{ title: 'Song', uri: 'library://track/1', mediaType: 'track', favorite: false }],
      truncated: false,
    });
    vi.spyOn(service, 'addToFavorites').mockResolvedValue(true);

    const element = document.createElement('sonos-search-browse-view') as SearchBrowseView;
    element.store = store;
    element.musicAssistantService = service;
    element.massQueueConfigEntryId = 'queue-entry';
    element.item = { ...PLAYLIST };
    const onFavoriteUpdated = vi.fn();
    element.addEventListener('favorite-updated', onFavoriteUpdated);
    document.body.appendChild(element);
    await vi.waitFor(() => expect(element.shadowRoot!.querySelector('sonos-media-row')).not.toBeNull());

    const headerHeart = element.shadowRoot!.querySelector<HTMLElement>('.header-favorite')!;
    expect(headerHeart).not.toBeNull();
    headerHeart.click();
    await vi.waitFor(() => expect(onFavoriteUpdated).toHaveBeenCalledWith(expect.objectContaining({ detail: { uri: PLAYLIST.uri, favorite: true } })));

    const row = element.shadowRoot!.querySelector('sonos-media-row')!;
    await (row as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const rowHeart = row.shadowRoot!.querySelector<HTMLButtonElement>('.badge-toggle')!;
    expect(rowHeart).not.toBeNull();
    rowHeart.click();
    await vi.waitFor(() => expect(service.addToFavorites).toHaveBeenCalledWith('queue-entry', expect.objectContaining({ uri: 'library://track/1' })));
  });

  it.each(['list', 'grid'] as const)('shows hearts on Music Assistant items in the media browser %s, but not on folders', async (layout) => {
    // The browse list/grid is virtualized and jsdom reports no size, so
    // no rows mount there; render the row/tile templates directly.
    const { render } = await import('lit');
    const browse = document.createElement('sonos-ha-media-player-browse') as HTMLElement & {
      hass: unknown;
      showFavorites: boolean;
      favoriteUris: Set<string>;
      favoriteLoadingUris: Set<string>;
      _currentItem: unknown;
      _renderListItem: (child: unknown) => unknown;
      _renderGridItem: (child: unknown) => unknown;
    };
    browse.hass = { localize: () => '', states: {}, themes: { darkMode: false } };
    browse.showFavorites = true;
    browse.favoriteUris = new Set(['library://playlist/100']);
    browse.favoriteLoadingUris = new Set();
    const children = [
      {
        title: 'Värdig Sommar',
        media_class: 'playlist',
        media_content_type: 'music',
        media_content_id: 'library://playlist/42',
        can_play: true,
        can_expand: true,
        thumbnail: 'https://example.com/playlist.jpg',
      },
      {
        title: 'Sommar',
        media_class: 'playlist',
        media_content_type: 'music',
        media_content_id: 'library://playlist/100',
        can_play: true,
        can_expand: true,
        thumbnail: 'https://example.com/sommar.jpg',
      },
      {
        title: 'Playlists',
        media_class: 'directory',
        media_content_type: 'music_assistant',
        media_content_id: 'playlists',
        can_play: false,
        can_expand: true,
      },
    ];
    browse._currentItem = { title: 'Playlists', media_class: 'directory', children };
    const onToggle = vi.fn();
    browse.addEventListener('favorite-toggle', onToggle);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const renderItem = layout === 'list' ? browse._renderListItem : browse._renderGridItem;
    render(
      children.map((child) => renderItem(child)),
      container,
    );

    const hearts = [...container.querySelectorAll<HTMLElement>(layout === 'list' ? '.list-favorite' : '.grid-favorite')];
    expect(hearts).toHaveLength(2);
    expect(hearts[0].classList.contains('is-favorite')).toBe(false);
    expect(hearts[1].classList.contains('is-favorite')).toBe(true);
    hearts[0].click();
    expect(onToggle).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { item: expect.objectContaining({ media_content_id: 'library://playlist/42' }) } }),
    );
  });
});
