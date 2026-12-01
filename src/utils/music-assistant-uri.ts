import type { MusicAssistantMediaType } from '../sections/search/search.types';

export function getMusicAssistantItemIdentity(uri: string, mediaType: MusicAssistantMediaType) {
  const match = /^([\w-]+):\/\/([^/]+)\/(.+)$/.exec(uri);
  if (!match || match[2] !== mediaType) {
    return undefined;
  }
  return { provider: match[1], item_id: match[3] };
}
