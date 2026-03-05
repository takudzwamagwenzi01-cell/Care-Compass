import { describe, it, expect } from 'vitest';

function avg(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

describe('KPI utils', () => {
  it('avg returns null for empty', () => {
    expect(avg([])).toBeNull();
  });
  it('avg computes correctly', () => {
    expect(avg([1,2,3])).toBe(2);
  });
});
