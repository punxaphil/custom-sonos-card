import { ArtworkBackgroundConfig, ArtworkConfig, PlayerConfig } from '../types';

/**
 * Normalizes the player artwork configuration into player.artwork.
 * Deprecated top-level artwork options are mapped to their new location;
 * explicitly configured new options win over deprecated ones.
 */
const DEPRECATED_PLAYER_OPTIONS: Record<string, string> = {
  artworkAsBackground: 'player.artwork.asBackground',
  artworkAsBackgroundBlur: 'player.artwork.asBackground.blur',
  artworkBorderRadius: 'player.artwork.borderRadius',
  artworkHostname: 'player.artwork.hostname',
  artworkMinHeight: 'player.artwork.minHeight',
  backgroundOverlayColor: 'player.artwork.asBackground.overlayColor',
  controlsAndHeaderBackgroundOpacity: 'player.artwork.asBackground.overlayOpacity',
  fallbackArtwork: 'player.artwork.fallback',
  hideArtwork: 'player.artwork.hide',
  mediaArtworkOverrides: 'player.artwork.overrides',
};

const warnedDeprecatedOptions = new Set<string>();

function warnDeprecatedPlayerOptions(player: PlayerConfig) {
  for (const [option, replacement] of Object.entries(DEPRECATED_PLAYER_OPTIONS)) {
    if (player[option as keyof PlayerConfig] !== undefined && !warnedDeprecatedOptions.has(option)) {
      warnedDeprecatedOptions.add(option);
      console.warn(`[sonos-card] player.${option} is deprecated, use ${replacement} instead.`);
    }
  }
  // Deprecated keys mistakenly nested inside player.artwork.asBackground
  // are mapped too, so old config keeps working wherever it ended up.
  if (player.artwork?.background !== undefined && !warnedDeprecatedOptions.has('artwork.background')) {
    warnedDeprecatedOptions.add('artwork.background');
    console.warn('[sonos-card] player.artwork.background is deprecated, use player.artwork.asBackground instead.');
  }
  const backgroundValue = player.artwork?.asBackground ?? player.artwork?.background;
  const background = typeof backgroundValue === 'object' ? backgroundValue : undefined;
  const nested: Record<string, string> = {
    artworkAsBackground: 'player.artwork.asBackground.enabled',
    artworkAsBackgroundBlur: 'player.artwork.asBackground.blur',
    backgroundOverlayColor: 'player.artwork.asBackground.overlayColor',
    controlsAndHeaderBackgroundOpacity: 'player.artwork.asBackground.overlayOpacity',
  };
  for (const [option, replacement] of Object.entries(nested)) {
    const key = `background.${option}`;
    if (background?.[option as keyof ArtworkBackgroundConfig] !== undefined && !warnedDeprecatedOptions.has(key)) {
      warnedDeprecatedOptions.add(key);
      console.warn(`[sonos-card] player.artwork.asBackground.${option} is deprecated, use ${replacement} instead.`);
    }
  }
}

export function normalizePlayerConfig(player: PlayerConfig | undefined): PlayerConfig | undefined {
  if (!player) {
    return player;
  }
  warnDeprecatedPlayerOptions(player);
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
    ...(background !== undefined ? { asBackground: background } : {}),
  };
  const hasArtwork = Object.values(normalizedArtwork).some((value) => value !== undefined);
  return { ...rest, ...(hasArtwork ? { artwork: normalizedArtwork } : {}) };
}

function normalizeArtworkBackground(player: PlayerConfig): ArtworkBackgroundConfig | undefined {
  const deprecated = typeof player.artworkAsBackground === 'object' ? player.artworkAsBackground : undefined;
  const currentValue = player.artwork?.asBackground ?? player.artwork?.background;
  const current = typeof currentValue === 'object' ? currentValue : undefined;
  if (player.artwork?.asBackground === false || player.artwork?.background === false || current?.enabled === false) {
    return undefined;
  }
  const blur = current?.blur ?? current?.artworkAsBackgroundBlur ?? player.artworkAsBackgroundBlur;
  const enabled =
    player.artwork?.asBackground === true ||
    player.artwork?.background === true ||
    !!current ||
    player.artworkAsBackground === true ||
    !!deprecated ||
    (blur ?? 0) > 0;
  if (!enabled) {
    return undefined;
  }
  return {
    blur,
    overlayColor: current?.overlayColor ?? current?.backgroundOverlayColor ?? player.backgroundOverlayColor,
    overlayOpacity: current?.overlayOpacity ?? current?.controlsAndHeaderBackgroundOpacity ?? player.controlsAndHeaderBackgroundOpacity,
    overlayCoverCard: current?.overlayCoverCard ?? deprecated?.coverCard,
    extendToFooter: current?.extendToFooter ?? deprecated?.extendToFooter,
  };
}
