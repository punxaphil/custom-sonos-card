import { LitElement } from 'lit';
import { afterEach, expect, it } from 'vitest';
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

it('does not show volume buttons in grouping rows by default', async () => {
  const { root } = await renderRowWithConfig({});
  const volume = root.querySelector('sonos-volume') as HTMLElement & { showUpDownButtons: boolean };
  expect(volume.showUpDownButtons).toBe(false);
});

it('shows volume buttons in grouping rows when showVolumeUpAndDownButtons is on', async () => {
  const { root } = await renderRowWithConfig({ player: { showVolumeUpAndDownButtons: true } });
  const volume = root.querySelector('sonos-volume') as HTMLElement & { showUpDownButtons: boolean; name: string; updateMembers: boolean };
  expect(volume.showUpDownButtons).toBe(true);
  expect(volume.name).toBe('Kitchen');
  expect(volume.updateMembers).toBe(false);
});

it('hides grouping volumes including buttons when grouping.hideVolumes is on', async () => {
  const { root } = await renderRowWithConfig({
    player: { showVolumeUpAndDownButtons: true },
    grouping: { hideVolumes: true },
  });
  const volume = root.querySelector('sonos-volume') as HTMLElement;
  expect(volume.hidden).toBe(true);
});
