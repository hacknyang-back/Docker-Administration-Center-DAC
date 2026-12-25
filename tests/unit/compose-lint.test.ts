import { describe, it, expect } from 'vitest';
import { lintCompose } from '../../packages/lint/compose';

describe('lintCompose', () => {
  it('accepts a normal file', () => { expect(lintCompose('name: a\nservices:\n  web:\n    image: nginx\n    ports:\n      - "127.0.0.1:8080:80"\n')).toEqual([]); });
  it('flags version, unknown keys, numeric ports, tabs, syntax errors', () => {
    const d = lintCompose('version: "3"\nservices:\n  web:\n    image: nginx\n    port:\n      - 8080\n    ports:\n      - 80:80\n');
    expect(d.find((x) => x.msg.includes('legacy'))?.line).toBe(1);
    expect(d.find((x) => x.msg.includes('"port"'))?.line).toBe(5);
    expect(d.some((x) => x.msg.includes('60진수') && x.line === 8)).toBe(true);
    expect(lintCompose('services:\n\tweb: {}\n').some((x) => x.severity === 'error')).toBe(true);
    expect(lintCompose('services:\n  web: [\n').some((x) => x.severity === 'error')).toBe(true);
  });
});
