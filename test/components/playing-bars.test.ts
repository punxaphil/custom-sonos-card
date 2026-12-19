import { LitElement } from 'lit';
import { expect, it } from 'vitest';
import '../../src/components/playing-bars';

it('animates transform instead of height so Safari does not re-layout every frame', async () => {
  const bars = document.createElement('sonos-playing-bars') as LitElement & { show: boolean };
  bars.show = true;
  document.body.append(bars);
  await bars.updateComplete;

  const styles = (bars.constructor as typeof LitElement).styles!.toString();
  expect(styles).toContain('transform: scaleY(0.15)');
  expect(styles).toContain('transform: scaleY(1)');
  expect(styles).toContain('transform-origin: bottom');
  expect(styles).not.toMatch(/@keyframes sound \{[^}]*height/);
  bars.remove();
});
