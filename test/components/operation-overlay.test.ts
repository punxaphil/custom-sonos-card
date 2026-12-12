import { expect, it } from 'vitest';
import '../../src/components/operation-overlay';
import { OperationOverlay } from '../../src/components/operation-overlay';

it('shows a floating progress pill with a spinner, not a dark overlay covering the list', async () => {
  const overlay = document.createElement('sonos-operation-overlay') as OperationOverlay;
  overlay.progress = { current: 0, total: 1, label: 'Moving' };
  document.body.append(overlay);
  await overlay.updateComplete;

  expect(overlay.shadowRoot!.querySelector('ha-spinner')).not.toBeNull();
  expect(overlay.shadowRoot!.querySelector('.operation-progress-text')?.textContent).toBe('Moving...');
  expect(overlay.shadowRoot!.querySelector('.operation-overlay-content')).not.toBeNull();

  const styles = String(OperationOverlay.styles);
  expect(styles).not.toContain('rgba(0, 0, 0, 0.85)');
  expect(styles).toContain('pointer-events: none');
});
