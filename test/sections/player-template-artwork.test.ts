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
});

it('keeps the template subscription open and follows pushed artwork results', async () => {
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
  let push: ((result: string) => void) | undefined;
  const unsubscribe = vi.fn();
  const subscribeTemplate = vi.fn(async (_template: string, onResult: (result: string) => void) => {
    push = onResult;
    return unsubscribe;
  });
  const el = document.createElement('sonos-player') as LitElement & { store: unknown };
  el.store = {
    config: {
      player: {
        artwork: { overrides: [{ mediaAlbumNameEquals: 'My Radio', imageUrl: "{{ state_attr('sensor.radio', 'entity_picture') }}" }] },
      },
    },
    activePlayer: {
      id: 'media_player.kok',
      members: [],
      isPlaying: () => false,
      isPaused: () => true,
      attributes: { media_album_name: 'My Radio', entity_picture: '/local/radio.png', volume_level: 0.5 },
    },
    hassService: { subscribeTemplate },
  };
  document.body.append(el);
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(subscribeTemplate).toHaveBeenCalledOnce();

  push!('https://example.com/cover1.jpg');
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  const artwork = el.shadowRoot!.querySelector('.artwork') as HTMLElement;
  expect(artwork.getAttribute('style')).toContain('cover1.jpg');

  push!('https://example.com/cover2.jpg');
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  expect(artwork.getAttribute('style')).toContain('cover2.jpg');
  expect(unsubscribe).not.toHaveBeenCalled();

  el.remove();
  vi.unstubAllGlobals();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
