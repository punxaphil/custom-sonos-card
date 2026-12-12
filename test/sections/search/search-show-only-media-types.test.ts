import { afterEach, describe, expect, it, vi } from 'vitest';
import Store from '../../../src/model/store';
import { MediaPlayer } from '../../../src/model/media-player';
import type { MusicAssistantService } from '../../../src/services/music-assistant-service';
import { getAllowedMediaTypes, performMassSearch } from '../../../src/sections/search/search-utils';
import type { SearchHeader } from '../../../src/sections/search/search-header';
import '../../../src/sections/search/search-header';
import type { SearchMediaType } from '../../../src/sections/search/search.types';
import { Search } from '../../../src/sections/search/search-section';
import '../../../src/sections/search/search-section';

customElements.define('test-whitelist-search', Search);

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('getAllowedMediaTypes', () => {
  it('returns all types without a whitelist', () => {
    expect(getAllowedMediaTypes({})).toEqual(['track', 'artist', 'album', 'playlist', 'radio', 'podcast']);
    expect(getAllowedMediaTypes({ showOnlyMediaTypes: [] })).toEqual(['track', 'artist', 'album', 'playlist', 'radio', 'podcast']);
  });

  it('deduplicates whitelist entries', () => {
    expect(getAllowedMediaTypes({ showOnlyMediaTypes: ['album', 'album', 'track'] })).toEqual(['album', 'track']);
  });

  it('returns the whitelist and ignores unknown values', () => {
    expect(getAllowedMediaTypes({ showOnlyMediaTypes: ['album', 'track'] })).toEqual(['album', 'track']);
    expect(getAllowedMediaTypes({ showOnlyMediaTypes: ['bogus' as SearchMediaType] })).toEqual(['track', 'artist', 'album', 'playlist', 'radio', 'podcast']);
  });
});

describe('performMassSearch with a whitelist', () => {
  function fakeService() {
    const searchMultipleTypes = vi.fn(async () => []);
    return { svc: { searchMultipleTypes } as unknown as MusicAssistantService, searchMultipleTypes };
  }

  it('searches only allowed types when nothing is selected', async () => {
    const { svc, searchMultipleTypes } = fakeService();
    await performMassSearch(svc, 'entry', 'amy', new Set(), 'all', 50, ['track', 'album']);
    expect(searchMultipleTypes).toHaveBeenCalledWith('entry', 'amy', ['track', 'album'], 50, 'all');
  });

  it('drops selected types outside the whitelist', async () => {
    const { svc, searchMultipleTypes } = fakeService();
    await performMassSearch(svc, 'entry', 'amy', new Set<SearchMediaType>(['album', 'podcast']), 'all', 50, ['track', 'album']);
    expect(searchMultipleTypes).toHaveBeenCalledWith('entry', 'amy', ['album'], 50, 'all');
  });
});

describe('search header icons with a whitelist', () => {
  function createHeader(showOnlyMediaTypes?: SearchMediaType[]) {
    const header = document.createElement('sonos-search-header') as SearchHeader;
    const store: Store = Object.create(Store.prototype);
    store.config = { type: 'custom:sonos-card' };
    store.activePlayer = new MediaPlayer(
      {
        entity_id: 'media_player.test',
        state: 'idle',
        attributes: {},
        last_changed: '',
        last_updated: '',
        context: { id: '', parent_id: null, user_id: null },
      },
      store.config,
    );
    header.store = store;
    header.mediaTypes = new Set();
    header.showOnlyMediaTypes = showOnlyMediaTypes;
    document.body.append(header);
    return header;
  }

  it('shows only whitelisted media type icons plus the library filter', async () => {
    const header = createHeader(['track', 'album']);
    await header.updateComplete;
    const titles = [...header.shadowRoot!.querySelectorAll('sonos-icon-button')].map((b) => b.getAttribute('title'));
    expect(titles).toContain('Search Tracks');
    expect(titles).toContain('Search Albums');
    expect(titles).not.toContain('Search Artists');
    expect(titles).not.toContain('Search Podcasts');
    expect(titles).toContain('All sources');
  });

  it('shows all media type icons for an all-invalid whitelist', async () => {
    const header = createHeader(['bogus' as SearchMediaType]);
    await header.updateComplete;
    const titles = [...header.shadowRoot!.querySelectorAll('sonos-icon-button')].map((b) => b.getAttribute('title'));
    expect(titles).toContain('Search Artists');
    expect(titles).toContain('Search Podcasts');
  });

  it('shows all media type icons without a whitelist', async () => {
    const header = createHeader(undefined);
    await header.updateComplete;
    const titles = [...header.shadowRoot!.querySelectorAll('sonos-icon-button')].map((b) => b.getAttribute('title'));
    expect(titles).toContain('Search Artists');
    expect(titles).toContain('Search Podcasts');
  });
});

describe('whitelist change on a mounted search section', () => {
  it('prunes selections the new whitelist no longer allows', async () => {
    const element = document.createElement('test-whitelist-search') as Search;
    const storeWith = (showOnlyMediaTypes: SearchMediaType[]): Store => {
      const store: Store = Object.create(Store.prototype);
      store.config = { type: 'custom:sonos-card', search: { showOnlyMediaTypes } };
      return store;
    };
    element.store = storeWith(['album', 'podcast']);
    document.body.append(element);
    await element.updateComplete;

    const internals = element as unknown as { mediaTypes: Set<SearchMediaType>; searchText: string };
    internals.mediaTypes = new Set<SearchMediaType>(['album', 'podcast']);
    internals.searchText = 'amy';

    element.store = storeWith(['album']);
    await element.updateComplete;
    expect([...internals.mediaTypes]).toEqual(['album']);
  });
});
