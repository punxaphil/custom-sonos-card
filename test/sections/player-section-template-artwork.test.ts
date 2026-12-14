import { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../../src/sections/player/player-section';

if (!customElements.get('sonos-player-template-test')) {
  customElements.define('sonos-player-template-test', Player);
}

type TemplateCallback = (result: string) => void;

function createPlayer() {
  const callbacks: TemplateCallback[] = [];
  const unsubscribes: ReturnType<typeof vi.fn>[] = [];
  const subscribeTemplate = vi.fn((_template: string, callback: TemplateCallback) => {
    callbacks.push(callback);
    const unsubscribe = vi.fn();
    unsubscribes.push(unsubscribe);
    return Promise.resolve(unsubscribe);
  });
  const activePlayer = {
    id: 'media_player.kitchen',
    name: 'Kitchen',
    members: [] as unknown[],
    attributes: {
      media_album_name: 'My Radio',
      media_title: 'Song',
      entity_picture: '/api/media_player_proxy/original.jpg',
    },
    isPlaying: () => true,
    getCurrentTrack: () => 'Song',
    getVolume: () => 50,
    isGroupMuted: () => false,
    isMemberMuted: () => false,
    ignoreVolume: false,
  };
  activePlayer.members = [activePlayer];
  const store = {
    config: {
      player: {
        artwork: {
          overrides: [
            {
              mediaAlbumNameEquals: 'My Radio',
              imageUrl: "{{ state_attr('sensor.my_radio_now_playing', 'entity_picture') }}",
            },
          ],
        },
      },
    },
    activePlayer,
    predefinedGroups: [],
    hidePower: () => true,
    hassService: { subscribeTemplate, musicAssistantService: { isMusicAssistantPlayer: () => false } },
  };
  const el = document.createElement('sonos-player-template-test') as unknown as LitElement & {
    store: unknown;
    resolvedImageUrl?: string;
  };
  el.store = store;
  return { el, store, activePlayer, callbacks, unsubscribes, subscribeTemplate };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('templated artwork overrides imageUrl', () => {
  it('keeps following template results while the same override stays active', async () => {
    const { el, callbacks, subscribeTemplate } = createPlayer();
    document.body.append(el);
    await el.updateComplete;

    expect(subscribeTemplate).toHaveBeenCalledTimes(1);
    callbacks[0]('https://example.com/first.jpg');
    await el.updateComplete;
    expect(el.resolvedImageUrl).toBe('https://example.com/first.jpg');

    // A new cover for the next song arrives on the same subscription,
    // without the template string (or the override) changing.
    callbacks[0]('https://example.com/second.jpg');
    await el.updateComplete;
    expect(el.resolvedImageUrl).toBe('https://example.com/second.jpg');
    expect(subscribeTemplate).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes when the override stops matching and on disconnect', async () => {
    const { el, activePlayer, callbacks, unsubscribes } = createPlayer();
    document.body.append(el);
    await el.updateComplete;
    callbacks[0]('https://example.com/first.jpg');
    await el.updateComplete;

    activePlayer.attributes.media_album_name = 'Something Else';
    el.requestUpdate();
    await el.updateComplete;
    expect(unsubscribes[0]).toHaveBeenCalledTimes(1);
    expect(el.resolvedImageUrl).toBeUndefined();

    activePlayer.attributes.media_album_name = 'My Radio';
    el.requestUpdate();
    await el.updateComplete;
    expect(callbacks).toHaveLength(2);

    el.remove();
    expect(unsubscribes[1]).toHaveBeenCalledTimes(1);
  });
});
