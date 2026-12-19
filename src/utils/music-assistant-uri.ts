import type { MusicAssistantMediaType } from '../sections/search/search.types';

export type MusicAssistantFavoriteMediaType = 'track' | 'album' | 'artist' | 'playlist' | 'radio' | 'podcast';

const FAVORITE_MEDIA_TYPES: MusicAssistantFavoriteMediaType[] = ['track', 'album', 'artist', 'playlist', 'radio', 'podcast'];

// Schemes that look like a Music Assistant uri but are Home Assistant
// media sources, which Music Assistant cannot favourite.
const NON_MUSIC_ASSISTANT_SCHEMES = new Set(['media-source', 'http', 'https', 'tts', 'camera', 'image', 'image_upload']);

/**
 * The Music Assistant media type of a browse/search uri, when the item
 * can be favourited. Browse items carry no media type field, only a
 * title, media class and a uri like library://playlist/88 or
 * spotify--instance://playlist/<id>, so the uri is the source. Folder
 * ids ("playlists"), Sonos ids and media-source ids return undefined.
 */
export function getMusicAssistantFavoriteMediaType(uri: string | undefined): MusicAssistantFavoriteMediaType | undefined {
  const match = /^([\w-]+):\/\/([^/]+)\/.+$/.exec(uri ?? '');
  if (!match || NON_MUSIC_ASSISTANT_SCHEMES.has(match[1])) {
    return undefined;
  }
  return FAVORITE_MEDIA_TYPES.find((mediaType) => mediaType === match[2]);
}

// Media types Music Assistant can start a radio (endless mix) from.
// Podcast and radio items are favouritable but have no similar-tracks
// seed, matching the search view, which hides Start Radio for podcasts.
const RADIO_MEDIA_TYPES: MusicAssistantFavoriteMediaType[] = ['track', 'album', 'artist', 'playlist'];

export function canStartMusicAssistantRadio(uri: string | undefined): boolean {
  const mediaType = getMusicAssistantFavoriteMediaType(uri);
  return !!mediaType && RADIO_MEDIA_TYPES.includes(mediaType);
}

export function getMusicAssistantItemIdentity(uri: string, mediaType: MusicAssistantMediaType) {
  const match = /^([\w-]+):\/\/([^/]+)\/(.+)$/.exec(uri);
  if (!match || match[2] !== mediaType) {
    return undefined;
  }
  return { provider: match[1], item_id: match[3] };
}

/**
 * The provider to show for a Music Assistant item. Library items report
 * provider "library"; the real provider is in provider_mappings, and the
 * uri scheme (spotify://, ytmusic://, ...) carries it as a last resort.
 */
export function resolveMusicAssistantProvider(item: {
  provider?: string;
  provider_mappings?: Array<{ provider_domain: string }>;
  uri?: string;
}): string | undefined {
  if (item.provider && item.provider !== 'library') {
    return item.provider;
  }
  const mapped = item.provider_mappings?.find((mapping) => mapping.provider_domain && mapping.provider_domain !== 'library');
  if (mapped) {
    return mapped.provider_domain;
  }
  const scheme = item.uri?.split('://')[0];
  return scheme && scheme !== 'library' ? scheme : undefined;
}
