import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/sections/player/player-controls';

const NOW = new Date('2026-01-01T12:00:00Z');

describe('fast forward and rewind', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  async function clickSeek(button: 'rewind' | 'forward', playing: boolean, position: number, secondsSinceUpdate: number) {
    const seek = vi.fn();
    const element = document.createElement('sonos-player-controls') as HTMLElement & { store: unknown; updateComplete: Promise<void> };
    element.store = {
      config: { player: { showFastForwardAndRewindButtons: true } },
      activePlayer: {
        attributes: { media_position: position, media_position_updated_at: new Date(NOW.getTime() - secondsSinceUpdate * 1000).toISOString() },
        isPlaying: () => playing,
      },
      hidePower: () => true,
      hassService: { musicAssistantService: { isMusicAssistantPlayer: () => false } },
      mediaControlService: { seek },
    };
    document.body.appendChild(element);
    await element.updateComplete;
    const playButton = element.shadowRoot!.querySelector('.big-icon')!;
    const target = button === 'rewind' ? playButton.previousElementSibling : playButton.nextElementSibling;
    target!.dispatchEvent(new Event('click'));
    return seek.mock.calls[0][1];
  }

  it('seeks from the current position while playing', async () => {
    expect(await clickSeek('forward', true, 10, 60)).toBe(85);
    expect(await clickSeek('rewind', true, 10, 60)).toBe(55);
  });

  it('ignores the time since the last update while paused', async () => {
    expect(await clickSeek('forward', false, 10, 60)).toBe(25);
  });

  it('does not rewind past the start', async () => {
    expect(await clickSeek('rewind', false, 5, 0)).toBe(0);
  });
});
