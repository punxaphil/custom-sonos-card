import { expect, it } from 'vitest';
import { COMMON_SCHEMA, SECTIONS_SCHEMA } from '../../src/editor/schema/common-schema';

it('exposes sections as a modern multi-select at the top of the Common tab', () => {
  const sections = SECTIONS_SCHEMA.find((entry) => entry.name === 'sections') as {
    selector?: { select?: { multiple?: boolean; options?: { value: string; label: string }[] } };
  };
  expect(sections.selector?.select?.multiple).toBe(true);
  expect(sections.selector?.select?.options?.map((option) => option.value)).toContain('player');
  expect(SECTIONS_SCHEMA.map((entry) => entry.name)).toContain('startSection');
  expect(COMMON_SCHEMA.map((entry) => entry.name)).not.toContain('sections');
});
