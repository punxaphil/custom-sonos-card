import { ArtworkBackgroundConfig, ArtworkConfig, PlayerConfig } from '../types';

/**
 * Normalizes the player artwork configuration into player.artwork.
 * Deprecated top-level artwork options are mapped to their new location;
 * explicitly configured new options win over deprecated ones.
 */
export function normalizePlayerConfig(player: PlayerConfig | undefined): PlayerConfig | undefined {
  if (!player) {
    return player;
  }
  const { artwork } = player;
  const rest = { ...player };
  delete rest.artwork;
  delete rest.artworkAsBackground;
  delete rest.artworkAsBackgroundBlur;
  delete rest.artworkBorderRadius;
  delete rest.artworkHostname;
  delete rest.artworkMinHeight;
  delete rest.backgroundOverlayColor;
  delete rest.controlsAndHeaderBackgroundOpacity;
  delete rest.fallbackArtwork;
  delete rest.hideArtwork;
  delete rest.mediaArtworkOverrides;

  const background = normalizeArtworkBackground(player);
  const normalizedArtwork: ArtworkConfig = {
    hide: artwork?.hide ?? player.hideArtwork,
    borderRadius: artwork?.borderRadius ?? player.artworkBorderRadius,
    hostname: artwork?.hostname ?? player.artworkHostname,
    minHeight: artwork?.minHeight ?? player.artworkMinHeight,
    fallback: artwork?.fallback ?? player.fallbackArtwork,
    overrides: artwork?.overrides ?? player.mediaArtworkOverrides,
    ...(background !== undefined ? { background } : {}),
  };
  const hasArtwork = Object.values(normalizedArtwork).some((value) => value !== undefined);
  return { ...rest, ...(hasArtwork ? { artwork: normalizedArtwork } : {}) };
}

function normalizeArtworkBackground(player: PlayerConfig): ArtworkBackgroundConfig | undefined {
  const deprecated = typeof player.artworkAsBackground === 'object' ? player.artworkAsBackground : undefined;
  const current = typeof player.artwork?.background === 'object' ? player.artwork.background : undefined;
  if (player.artwork?.background === false || current?.enabled === false) {
    return undefined;
  }
  const blur = current?.blur ?? player.artworkAsBackgroundBlur;
  const enabled = player.artwork?.background === true || !!current || player.artworkAsBackground === true || !!deprecated || (blur ?? 0) > 0;
  if (!enabled) {
    return undefined;
  }
  return {
    blur,
    overlayColor: current?.overlayColor ?? player.backgroundOverlayColor,
    overlayOpacity: current?.overlayOpacity ?? player.controlsAndHeaderBackgroundOpacity,
    overlayCoverCard: current?.overlayCoverCard ?? deprecated?.coverCard,
    extendToFooter: current?.extendToFooter ?? deprecated?.extendToFooter,
  };
}
