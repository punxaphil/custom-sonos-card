import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../../src/sections/player/player-header', () => ({}));
vi.mock('../../src/sections/player/player-controls', () => ({}));
vi.mock('../../src/sections/player/player-progress', () => ({}));
vi.mock('../../src/components/volume', () => ({}));
import { Player } from '../../src/sections/player/player-section';

if (!customElements.get('sonos-player')) {
  customElements.define('sonos-player', Player);
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function renderPlayer(playerConfig: Record<string, unknown>) {
  vi.stubGlobal(
    'Image',
    class {
      onload?: () => void;
      onerror?: () => void;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  const el = document.createElement('sonos-player') as LitElement & { store: unknown };
  el.store = {
    config: { player: { artworkAsBackground: playerConfig.artworkAsBackground ?? true } },
    activePlayer: {
      id: 'media_player.kok',
      members: [],
      isPlaying: () => true,
      isPaused: () => false,
      attributes: { entity_picture: '/local/cover.png', volume_level: 0.5 },
    },
    hassService: { subscribeTemplate: vi.fn() },
  };
  document.body.append(el);
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  return el.shadowRoot!.querySelector('.container') as HTMLElement;
}

it('applies full-width and extend-to-footer classes when opted in', async () => {
  const container = await renderPlayer({ artworkAsBackground: { controlsAndHeaderFullWidthBackground: true, extendToFooter: true } });
  expect(container.classList.contains('full-width-background')).toBe(true);
  expect(container.classList.contains('extend-to-footer')).toBe(true);
  expect(container.getAttribute('style')).toContain('--footer-height: 5rem');
});

it('keeps floating boxes by default', async () => {
  const container = await renderPlayer({});
  expect(container.classList.contains('full-width-background')).toBe(false);
  expect(container.classList.contains('extend-to-footer')).toBe(false);
});
