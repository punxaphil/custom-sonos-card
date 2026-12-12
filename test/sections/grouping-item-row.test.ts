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

it('shows the entity custom icon with a check badge when selected', async () => {
  const root = await renderRow('mdi:sofa', true);
  expect(root.querySelector('.icon.custom')?.getAttribute('icon')).toBeNull();
  expect((root.querySelector('.icon.custom') as HTMLElement & { icon: string }).icon).toBe('mdi:sofa');
  expect(root.querySelector('.check-badge')).not.toBeNull();
});

it('shows the custom icon without badge when not selected', async () => {
  const root = await renderRow('mdi:sofa', false);
  expect(root.querySelector('.icon.custom')).not.toBeNull();
  expect(root.querySelector('.check-badge')).toBeNull();
});

it('falls back to the checkbox circle without a custom icon', async () => {
  const root = await renderRow(undefined, true);
  expect(root.querySelector('.icon.custom')).toBeNull();
  expect((root.querySelector('.icon') as HTMLElement & { icon: string }).icon).toBe('mdi:check-circle');
});
