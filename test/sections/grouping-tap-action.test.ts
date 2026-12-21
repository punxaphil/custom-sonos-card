import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
import { Grouping } from '../../src/sections/grouping/grouping-section';
import { PredefinedGroup, TapAction } from '../../src/types';

customElements.define('sonos-grouping', Grouping);

const tapAction = { action: 'perform-action', perform_action: 'script.quiet_evening' };

afterEach(() => {
  document.body.replaceChildren();
});

async function tapGroup(tapAction?: TapAction) {
  const player = { id: 'media_player.kitchen', name: 'Kitchen', attributes: {}, members: [], hasMember: () => true };
  const group = { name: 'Quiet Evening', entities: [{ player }], tapAction } as unknown as PredefinedGroup;
  const activatePredefinedGroup = vi.fn();
  const onHassAction = vi.fn();
  const section = document.createElement('sonos-grouping') as Grouping;
  section.store = {
    hass: { localize: () => '' },
    config: { grouping: { skipApplyButton: true } },
    activePlayer: player,
    allMediaPlayers: [player],
    allGroups: [player],
    predefinedGroups: [group],
    getJoinedPlayerIds: () => [player.id],
    getJoinedAndNotJoinedCounts: () => ({ joinedCount: 1, notJoinedCount: 0 }),
    mediaControlService: { activatePredefinedGroup },
  } as unknown as Grouping['store'];
  document.body.append(section);
  document.body.addEventListener('hass-action', onHassAction, { once: true });
  await section.updateComplete;
  const actions = section.shadowRoot!.querySelector('sonos-grouping-actions') as LitElement;
  await actions.updateComplete;
  const button = actions.shadowRoot!.querySelector('sonos-grouping-button:not(.select-all):not(.select-none)') as HTMLElement;
  button.click();
  document.body.removeEventListener('hass-action', onHassAction);
  return { activatePredefinedGroup, onHassAction };
}

it('runs the tap action instead of grouping the players', async () => {
  const { activatePredefinedGroup, onHassAction } = await tapGroup(tapAction);
  expect(onHassAction).toHaveBeenCalledOnce();
  expect(onHassAction.mock.calls[0][0].detail).toEqual({ config: { tap_action: tapAction }, action: 'tap' });
  expect(activatePredefinedGroup).not.toHaveBeenCalled();
});

it('groups the players when no tap action is set', async () => {
  const { activatePredefinedGroup, onHassAction } = await tapGroup();
  expect(activatePredefinedGroup).toHaveBeenCalled();
  expect(onHassAction).not.toHaveBeenCalled();
});
