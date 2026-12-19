import { LitElement } from 'lit';
import { afterEach, expect, it, vi } from 'vitest';
import '../../src/sections/grouping/grouping-item-row';

afterEach(() => {
  document.body.replaceChildren();
});

async function renderRow(icon: string | undefined, isSelected: boolean) {
  const row = document.createElement('sonos-grouping-item-row') as LitElement & { store: unknown; item: unknown };
  row.store = { config: {} };
  row.item = {
    name: 'Kitchen',
    icon: isSelected ? 'check-circle' : 'checkbox-blank-circle-outline',
    isSelected,
    isModified: false,
    isDisabled: false,
    player: { attributes: { icon } },
  };
  document.body.append(row);
  await row.updateComplete;
  return row.shadowRoot!;
}

it('keeps the checkbox circle and shows the custom icon next to it', async () => {
  const root = await renderRow('mdi:sofa', true);
  const icons = [...root.querySelectorAll('.icon')] as (HTMLElement & { icon: string })[];
  expect(icons.map((icon) => icon.icon)).toEqual(['mdi:check-circle', 'mdi:sofa']);
});

it('shows only the checkbox circle without a custom icon', async () => {
  const root = await renderRow(undefined, false);
  const icons = [...root.querySelectorAll('.icon')] as (HTMLElement & { icon: string })[];
  expect(icons.map((icon) => icon.icon)).toEqual(['mdi:checkbox-blank-circle-outline']);
});

it('hides custom icons when grouping.showCustomIcons is false', async () => {
  const row = document.createElement('sonos-grouping-item-row') as LitElement & { store: unknown; item: unknown };
  row.store = { config: { grouping: { showCustomIcons: false } } };
  row.item = {
    name: 'Kitchen',
    icon: 'check-circle',
    isSelected: true,
    isModified: false,
    isDisabled: false,
    player: { attributes: { icon: 'mdi:sofa' } },
  };
  document.body.append(row);
  await row.updateComplete;
  const icons = [...row.shadowRoot!.querySelectorAll('.icon')] as (HTMLElement & { icon: string })[];
  expect(icons.map((icon) => icon.icon)).toEqual(['mdi:check-circle']);
});

async function renderRowWithConfig(config: unknown, mediaControlService: unknown = {}) {
  const row = document.createElement('sonos-grouping-item-row') as LitElement & { store: unknown; item: unknown };
  const player = { attributes: {}, ignoreVolume: false };
  row.store = { config, mediaControlService };
  row.item = {
    name: 'Kitchen',
    icon: 'check-circle',
    isSelected: true,
    isModified: false,
    isDisabled: false,
    player,
  };
  document.body.append(row);
  await row.updateComplete;
  return { root: row.shadowRoot!, player };
}

it('hides volume buttons in grouping rows by default', async () => {
  const { root } = await renderRowWithConfig({});
  const buttons = [...root.querySelectorAll('.volume-button')] as HTMLElement[];
  expect(buttons).toHaveLength(2);
  expect(buttons.every((button) => button.hidden)).toBe(true);
});

it('shows volume buttons in grouping rows when showVolumeUpAndDownButtons is on and steps only that player', async () => {
  const volumeDown = vi.fn(async () => undefined);
  const volumeUp = vi.fn(async () => undefined);
  const { root, player } = await renderRowWithConfig({ player: { showVolumeUpAndDownButtons: true } }, { volumeDown, volumeUp });
  const buttons = [...root.querySelectorAll('.volume-button')] as HTMLElement[];
  expect(buttons.every((button) => !button.hidden)).toBe(true);
  expect(buttons.map((button) => button.getAttribute('title'))).toEqual(['Decrease volume for Kitchen', 'Increase volume for Kitchen']);

  buttons[0].click();
  buttons[1].click();
  expect(volumeDown).toHaveBeenCalledWith(player, false);
  expect(volumeUp).toHaveBeenCalledWith(player, false);
});

it('sizes volume buttons with volumeSliderHeight like the volumes section', async () => {
  const { root } = await renderRowWithConfig({
    player: { showVolumeUpAndDownButtons: true },
    volumeSliderHeight: 2,
  });
  const buttons = [...root.querySelectorAll('.volume-button')] as HTMLElement[];
  for (const button of buttons) {
    expect(button.style.height).toBe('2rem');
    expect(button.style.getPropertyValue('--icon-button-size')).toBe('2rem');
    expect(button.style.getPropertyValue('--icon-size')).toBe('1.5rem');
  }
});

it('hides volume buttons when grouping volumes are hidden', async () => {
  const { root } = await renderRowWithConfig({
    player: { showVolumeUpAndDownButtons: true },
    grouping: { hideVolumes: true },
  });
  const buttons = [...root.querySelectorAll('.volume-button')] as HTMLElement[];
  expect(buttons.every((button) => button.hidden)).toBe(true);
});
