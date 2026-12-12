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
