import { expect, it } from 'vitest';
import { normalizePlayerConfig } from '../../src/utils/player-config';

it('warns once per deprecated option', async () => {
  const { vi } = await import('vitest');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  normalizePlayerConfig({ artworkHostname: 'http://host' });
  normalizePlayerConfig({ artworkHostname: 'http://host' });
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('player.artworkHostname is deprecated, use player.artwork.hostname'));
  warn.mockRestore();
});

it('maps deprecated artwork options into player.artwork', () => {
  expect(
    normalizePlayerConfig({
      hideArtwork: true,
      artworkBorderRadius: 10,
      artworkHostname: 'http://host',
      artworkMinHeight: 8,
      fallbackArtwork: 'fallback.png',
      mediaArtworkOverrides: [{ mediaTitleEquals: 'TV', imageUrl: 'tv.png' }],
      artworkAsBackground: { coverCard: true, extendToFooter: true },
      artworkAsBackgroundBlur: 12,
      backgroundOverlayColor: 'rgba(0,0,0,0.3)',
      controlsAndHeaderBackgroundOpacity: 0.7,
      hideHeader: true,
    }),
  ).toEqual({
    hideHeader: true,
    artwork: {
      hide: true,
      borderRadius: 10,
      hostname: 'http://host',
      minHeight: 8,
      fallback: 'fallback.png',
      overrides: [{ mediaTitleEquals: 'TV', imageUrl: 'tv.png' }],
      asBackground: { blur: 12, overlayColor: 'rgba(0,0,0,0.3)', overlayOpacity: 0.7, overlayCoverCard: true, extendToFooter: true },
    },
  });
});

it('lets new artwork options win over deprecated ones', () => {
  expect(
    normalizePlayerConfig({
      artworkMinHeight: 8,
      artworkAsBackgroundBlur: 12,
      artwork: { minHeight: 4, asBackground: { blur: 3 } },
    })?.artwork,
  ).toMatchObject({ minHeight: 4, asBackground: { blur: 3 } });
});

it('keeps blur implying background and leaves other config untouched', () => {
  expect(normalizePlayerConfig({ artworkAsBackgroundBlur: 10 })?.artwork?.asBackground).toMatchObject({ blur: 10 });
  expect(normalizePlayerConfig({ hideHeader: true })).toEqual({ hideHeader: true });
  expect(normalizePlayerConfig(undefined)).toBeUndefined();
});

it('lets explicit background false win over deprecated options', () => {
  expect(normalizePlayerConfig({ artworkAsBackground: true, artwork: { asBackground: false } })?.artwork?.asBackground).toBeUndefined();
  expect(normalizePlayerConfig({ artworkAsBackgroundBlur: 10, artwork: { asBackground: { enabled: false } } })?.artwork?.asBackground).toBeUndefined();
});

it('maps deprecated keys nested inside artwork.asBackground', () => {
  expect(
    normalizePlayerConfig({
      artwork: { asBackground: { artworkAsBackground: true, artworkAsBackgroundBlur: 10, overlayCoverCard: true } },
    })?.artwork?.asBackground,
  ).toMatchObject({ blur: 10, overlayCoverCard: true });
});

it('maps artwork.background alias to asBackground', () => {
  expect(normalizePlayerConfig({ artwork: { background: { blur: 5 } } })?.artwork?.asBackground).toMatchObject({ blur: 5 });
});
