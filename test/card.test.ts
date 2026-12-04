import { HomeAssistant } from 'custom-card-helpers';
import { LitElement } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Card } from '../src/card';
import { SESSION_STORAGE_PLAYER_ID } from '../src/constants';
import { Groups } from '../src/sections/groups/groups-section';
import { CardConfig, Section } from '../src/types';

customElements.define('test-sonos-card', Card);
customElements.define('sonos-groups', Groups);

const FIRST_PLAYER = 'media_player.first';
const SECOND_PLAYER = 'media_player.second';
const THIRD_PLAYER = 'media_player.third';
const PLAYER_IDS = [FIRST_PLAYER, SECOND_PLAYER, THIRD_PLAYER];

describe.each(['custom:sonos-card', 'custom:maxi-media-player'])('%s configuration player selection', (type) => {
  let card: Card;
  let config: CardConfig;

  beforeEach(() => {
    card = document.createElement('test-sonos-card') as Card;
    config = { type, entities: PLAYER_IDS, entityId: FIRST_PLAYER };
    card.hass = {
      states: Object.fromEntries(PLAYER_IDS.map((id) => [id, { entity_id: id, state: 'idle', attributes: { friendly_name: id } }])),
      entities: Object.fromEntries(PLAYER_IDS.map((id) => [id, { platform: 'sonos' }])),
    } as unknown as HomeAssistant;
    card.setConfig(config);
    card.render();
  });

  afterEach(() => {
    card.remove();
    window.history.replaceState(null, '', window.location.pathname);
    window.sessionStorage.clear();
  });

  function expectSelectedPlayer(playerId: string) {
    card.render();
    expect(card.activePlayerId).toBe(playerId);
    expect(card.store.activePlayer.id).toBe(playerId);
  }

  function selectPlayer(playerId: string) {
    card.activePlayerListener(new CustomEvent('active-player', { detail: { entityId: playerId } }));
    expectSelectedPlayer(playerId);
  }

  it('switches players when the configured entityId changes', () => {
    card.setConfig({ ...config, entityId: SECOND_PLAYER });
    expectSelectedPlayer(SECOND_PLAYER);
  });

  it.each([
    { colors: {}, selectedColor: '', unselectedColor: '' },
    { colors: { backgroundColor: 'red' }, selectedColor: 'red', unselectedColor: 'red' },
    { colors: { selectedBackgroundColor: 'green' }, selectedColor: 'green', unselectedColor: '' },
    { colors: { backgroundColor: 'red', selectedBackgroundColor: 'green' }, selectedColor: 'green', unselectedColor: 'red' },
    { colors: { backgroundColor: 'red', selectedBackgroundColor: '   ' }, selectedColor: 'red', unselectedColor: 'red' },
  ])('updates group selection and applies the configured colors: $colors', async ({ colors, selectedColor, unselectedColor }) => {
    card.setConfig({ ...config, sections: [Section.GROUPS], doNotRememberSelectedPlayer: true, groups: colors });
    document.body.append(card);
    await card.updateComplete;

    const groups = card.shadowRoot?.querySelector<Groups>('sonos-groups');
    await groups?.updateComplete;
    const rows = [...(groups?.shadowRoot?.querySelectorAll<LitElement>('ha-list-base sonos-group') ?? [])];
    expect(rows).toHaveLength(PLAYER_IDS.length);
    await Promise.all(rows.map((row) => row.updateComplete));
    const buttons = rows.map((row) => row.shadowRoot?.querySelector<HTMLElement>('ha-list-item-button'));
    const first = buttons.find((button) => button?.textContent?.includes(FIRST_PLAYER));
    const second = buttons.find((button) => button?.textContent?.includes(SECOND_PLAYER));

    expect(first?.getAttribute('aria-current')).toBe('true');
    expect(second?.getAttribute('aria-current')).toBe('false');
    expect(first?.style.backgroundColor).toBe(selectedColor);
    expect(second?.style.backgroundColor).toBe(unselectedColor);

    second?.click();
    await card.updateComplete;
    await groups?.updateComplete;
    await Promise.all(rows.map((row) => row.updateComplete));

    expect(card.activePlayerId).toBe(SECOND_PLAYER);
    expect(first?.getAttribute('aria-current')).toBe('false');
    expect(second?.getAttribute('aria-current')).toBe('true');
    expect(first?.style.backgroundColor).toBe(unselectedColor);
    expect(second?.style.backgroundColor).toBe(selectedColor);
  });

  it('honors consecutive entityId changes before rendering', () => {
    card.setConfig({ ...config, entityId: SECOND_PLAYER });
    card.setConfig({ ...config, entityId: THIRD_PLAYER });
    expectSelectedPlayer(THIRD_PLAYER);
  });

  it('selects an entityId added after initialization', () => {
    card.setConfig({ ...config, entityId: undefined });
    card.setConfig({ ...config, entityId: SECOND_PLAYER });
    expectSelectedPlayer(SECOND_PLAYER);
  });

  it('preserves manual selection when the configured entityId is unchanged', () => {
    selectPlayer(THIRD_PLAYER);
    card.setConfig({ ...config, title: 'Updated title' });
    expectSelectedPlayer(THIRD_PLAYER);
  });

  it('allows manual selection after a configured entityId change', () => {
    card.setConfig({ ...config, entityId: SECOND_PLAYER });
    expectSelectedPlayer(SECOND_PLAYER);
    selectPlayer(THIRD_PLAYER);
    card.setConfig({ ...config, entityId: SECOND_PLAYER, title: 'Updated title' });
    expectSelectedPlayer(THIRD_PLAYER);
  });

  it.each([undefined, ''])('preserves selection when entityId is removed or empty (%s)', (entityId) => {
    selectPlayer(THIRD_PLAYER);
    card.setConfig({ ...config, entityId });
    expectSelectedPlayer(THIRD_PLAYER);
  });

  it('preserves manual selection when entityId remains absent', () => {
    card.setConfig({ ...config, entityId: undefined });
    selectPlayer(THIRD_PLAYER);
    card.setConfig({ ...config, entityId: undefined, title: 'Updated title' });
    expectSelectedPlayer(THIRD_PLAYER);
  });

  it.each([false, true])('overrides remembered selection on entityId changes (session storage: %s)', (storePlayerInSessionStorage) => {
    window.history.replaceState(null, '', `#${THIRD_PLAYER}`);
    window.sessionStorage.setItem(SESSION_STORAGE_PLAYER_ID, THIRD_PLAYER);
    card.setConfig({ ...config, entityId: SECOND_PLAYER, storePlayerInSessionStorage });
    expectSelectedPlayer(SECOND_PLAYER);
    expect(window.location.hash).toBe(`#${THIRD_PLAYER}`);
    expect(window.sessionStorage.getItem(SESSION_STORAGE_PLAYER_ID)).toBe(THIRD_PLAYER);
  });

  it.each([false, true])('preserves initial remembered selection (session storage: %s)', (storePlayerInSessionStorage) => {
    window.history.replaceState(null, '', `#${THIRD_PLAYER}`);
    window.sessionStorage.setItem(SESSION_STORAGE_PLAYER_ID, THIRD_PLAYER);
    card = document.createElement('test-sonos-card') as Card;
    card.hass = {
      states: { [THIRD_PLAYER]: { entity_id: THIRD_PLAYER, state: 'idle', attributes: {} } },
      entities: { [THIRD_PLAYER]: { platform: 'sonos' } },
    } as unknown as HomeAssistant;
    card.setConfig({ ...config, storePlayerInSessionStorage });
    expectSelectedPlayer(THIRD_PLAYER);
  });
});
