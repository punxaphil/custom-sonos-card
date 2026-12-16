import { describe, expect, it } from 'vitest';
import { browseItemDisplay, filterOutIgnoredMediaSources, MediaBrowserFilter, validStartPage } from '../../src/utils/media-browse-utils';

interface TestItem {
  media_content_id?: string;
  title?: string;
}

describe('filterOutIgnoredMediaSources', () => {
  const baseItems: TestItem[] = [
    { media_content_id: 'media-source://spotify/playlists', title: 'Playlists' },
    { media_content_id: 'media-source://radio/stations', title: 'Radio stations' },
    { media_content_id: 'media-source://podcasts', title: 'Podcasts' },
    { media_content_id: 'media-source://albums', title: 'Albums' },
    { media_content_id: 'media-source://audiobooks', title: 'Audiobooks' },
    { media_content_id: 'media-source://radio-browser', title: 'Radio Browser' },
  ];

  it('should filter out ignored media sources by default', () => {
    const items: TestItem[] = [
      ...baseItems,
      { media_content_id: 'media-source://tts', title: 'TTS' },
      { media_content_id: 'media-source://camera', title: 'Camera' },
      { media_content_id: 'media-source://image', title: 'Image' },
      { media_content_id: 'media-source://image_upload', title: 'Image Upload' },
    ];

    const result = filterOutIgnoredMediaSources(items);

    expect(result).toHaveLength(6);
    expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts', 'Albums', 'Audiobooks', 'Radio Browser']);
  });

  describe('showOnlyItems filter (whitelist)', () => {
    it('should show only specified items', () => {
      const filter: MediaBrowserFilter = {
        showOnlyItems: ['Playlists', 'Radio stations', 'Podcasts'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(3);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts']);
    });

    it('should be case-insensitive', () => {
      const filter: MediaBrowserFilter = {
        showOnlyItems: ['PLAYLISTS', 'radio STATIONS'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(2);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations']);
    });

    it('should return empty array when no items match', () => {
      const filter: MediaBrowserFilter = {
        showOnlyItems: ['Non-existent'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(0);
    });
  });

  describe('hideItems filter (blacklist)', () => {
    it('should hide specified items', () => {
      const filter: MediaBrowserFilter = {
        hideItems: ['Radio Browser', 'Audiobooks'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(4);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts', 'Albums']);
    });

    it('should be case-insensitive', () => {
      const filter: MediaBrowserFilter = {
        hideItems: ['RADIO BROWSER', 'audiobooks'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(4);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts', 'Albums']);
    });

    it('should return all items when none match', () => {
      const filter: MediaBrowserFilter = {
        hideItems: ['Non-existent'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(6);
    });
  });

  describe('combined filters', () => {
    it('showOnlyItems takes precedence over hideItems', () => {
      const filter: MediaBrowserFilter = {
        showOnlyItems: ['Playlists', 'Radio stations', 'Podcasts'],
        hideItems: ['Playlists'], // hideItems is ignored when showOnlyItems is set
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      // showOnlyItems takes full precedence, hideItems is ignored
      expect(result).toHaveLength(3);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts']);
    });

    it('should handle empty showOnlyItems and apply hideItems only', () => {
      const filter: MediaBrowserFilter = {
        showOnlyItems: [],
        hideItems: ['Radio Browser', 'Audiobooks'],
      };

      const result = filterOutIgnoredMediaSources(baseItems, filter);

      expect(result).toHaveLength(4);
      expect(result.map((i) => i.title)).toEqual(['Playlists', 'Radio stations', 'Podcasts', 'Albums']);
    });
  });

  it('should handle items without title', () => {
    const items: TestItem[] = [
      { media_content_id: 'media-source://spotify/playlists', title: 'Playlists' },
      { media_content_id: 'media-source://unknown' }, // No title
    ];

    const filter: MediaBrowserFilter = {
      showOnlyItems: ['Playlists'],
    };

    const result = filterOutIgnoredMediaSources(items, filter);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Playlists');
  });

  it('should not filter when no filter is provided', () => {
    const result = filterOutIgnoredMediaSources(baseItems);

    expect(result).toHaveLength(6);
  });

  it('should not filter when filter has undefined values', () => {
    const filter: MediaBrowserFilter = {
      showOnlyItems: undefined,
      hideItems: undefined,
    };

    const result = filterOutIgnoredMediaSources(baseItems, filter);

    expect(result).toHaveLength(6);
  });
});

describe('browseItemDisplay', () => {
  it('leaves title untouched without options', () => {
    expect(browseItemDisplay({ title: 'Artist - Song', media_content_id: 'spotify://track/1' }, {})).toEqual({ title: 'Artist - Song' });
  });

  it('parses artist to second line and provider from uri scheme', () => {
    expect(
      browseItemDisplay({ title: 'Artist - Song', media_class: 'track', media_content_id: 'spotify://track/1' }, { twoLineItems: true, showProvider: true }),
    ).toEqual({
      title: 'Song',
      subtitle: 'Artist',
      provider: 'Spotify',
    });
  });

  it('shows no provider for library or media-source ids', () => {
    expect(browseItemDisplay({ title: 'Album', media_content_id: 'library://album/1' }, { showProvider: true }).provider).toBeUndefined();
    expect(browseItemDisplay({ title: 'Albums', media_content_id: 'media-source://albums' }, { showProvider: true }).provider).toBeUndefined();
  });

  it('falls back to content type scheme and keeps titles without separator whole', () => {
    expect(browseItemDisplay({ title: 'Road Trip - Summer', media_content_type: 'ytmusic://playlist' }, { showProvider: true })).toEqual({
      title: 'Road Trip - Summer',
      provider: 'YouTube Music',
    });
  });
});

describe('browseItemDisplay artist parsing', () => {
  it('does not parse playlist titles as artist', () => {
    expect(
      browseItemDisplay({ title: 'Road Trip - Summer', media_class: 'playlist', media_content_id: 'spotify://playlist/1' }, { twoLineItems: true }),
    ).toEqual({ title: 'Road Trip - Summer' });
  });

  it('does not parse artist titles as artist', () => {
    expect(browseItemDisplay({ title: 'Earth - Wind & Fire', media_class: 'artist' }, { twoLineItems: true })).toEqual({
      title: 'Earth - Wind & Fire',
    });
  });

  it('parses artist from album titles', () => {
    expect(
      browseItemDisplay(
        { title: 'The Artist - The Album', media_class: 'album', media_content_id: 'spotify://album/1' },
        { twoLineItems: true, showProvider: true },
      ),
    ).toEqual({ title: 'The Album', subtitle: 'The Artist', provider: 'Spotify' });
  });

  it('parses artist from album content type uri', () => {
    expect(browseItemDisplay({ title: 'The Artist - The Album', media_content_type: 'spotify://album' }, { twoLineItems: true })).toEqual({
      title: 'The Album',
      subtitle: 'The Artist',
    });
    expect(browseItemDisplay({ title: 'The Artist - The Album', media_content_type: 'album' }, { twoLineItems: true })).toEqual({
      title: 'The Album',
      subtitle: 'The Artist',
    });
  });

  it('keeps album titles without separator whole', () => {
    expect(browseItemDisplay({ title: 'The Album', media_class: 'album' }, { twoLineItems: true })).toEqual({ title: 'The Album' });
  });
});

describe('validStartPage', () => {
  it('accepts a start page with content id and type', () => {
    const startPage = { name: 'Albums', media_content_id: 'spotify://albums', media_content_type: 'spotify://library' };
    expect(validStartPage(startPage)).toEqual(startPage);
  });

  it('rejects missing or incomplete start pages', () => {
    expect(validStartPage(undefined)).toBeUndefined();
    expect(validStartPage({ name: 'Albums', media_content_id: '', media_content_type: 'spotify://library' })).toBeUndefined();
    expect(validStartPage({ name: 'Albums', media_content_id: 'spotify://albums', media_content_type: '' })).toBeUndefined();
  });
});
