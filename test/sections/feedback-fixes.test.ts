import { LitElement } from 'lit';
import { afterEach, expect, it } from 'vitest';
import { Queue } from '../../src/sections/queue/queue-section';

if (!customElements.get('sonos-queue')) {
  customElements.define('sonos-queue', Queue);
}
import '../../src/components/media-row';

afterEach(() => {
  document.body.replaceChildren();
});

it('uses the Music Assistant queue when the player platform is music_assistant, even without entityPlatform config', async () => {
  const el = document.createElement('sonos-queue') as LitElement & { store: unknown };
  el.store = { config: {}, activePlayer: { attributes: { platform: 'music_assistant' } } };
  document.body.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('sonos-queue-mass')).not.toBeNull();
});

it('renders search subtitle on the second line in two-line mode', async () => {
  const el = document.createElement('sonos-media-row') as LitElement & {
    store: unknown;
    item: unknown;
    twoLine: boolean;
    subtitle: string;
  };
  el.store = { config: {} };
  el.item = { title: 'Song Title', thumbnail: '' };
  el.twoLine = true;
  el.subtitle = 'The Artist';
  document.body.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.queue-title')?.textContent).toContain('Song Title');
  expect(el.shadowRoot!.querySelector('.queue-artist')?.textContent).toContain('The Artist');
});

it('does not parse search titles without subtitle as artist - title', async () => {
  const el = document.createElement('sonos-media-row') as LitElement & {
    store: unknown;
    item: unknown;
    twoLine: boolean;
    subtitle: string;
  };
  el.store = { config: {} };
  el.item = { title: 'Road Trip - Summer', thumbnail: '' };
  el.twoLine = true;
  el.subtitle = '';
  document.body.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.queue-title')?.textContent).toContain('Road Trip - Summer');
});
