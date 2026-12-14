import type { MusicAssistantMediaType } from '../sections/search/search.types';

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
