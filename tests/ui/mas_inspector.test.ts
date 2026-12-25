import { describe, expect, it } from 'vitest';
import { buildMasCarton, computeScratchCoverage } from '../../src/ui/sim3d/MasInspector';

describe('MasInspector carton & scratch logic', () => {
  it('builds a counterfeit carton with Fifth Line batch prefix, red flags, and 38353 alert', () => {
    const fake = buildMasCarton({
      productId: 'prd_malaguard_forte',
      unitCost: 1100,
      day: 14,
      isCounterfeit: true,
    });
    expect(fake.isCounterfeit).toBe(true);
    expect(fake.batchCode.startsWith('5L-IDM-')).toBe(true);
    expect(fake.smsReply).toContain('ALERT');
    expect(fake.redFlags.length).toBeGreaterThanOrEqual(2);
    expect(fake.productName).toBe('Malaguard Forte');
  });

  it('builds a genuine carton with authentic NAFDAC-A4 prefix and zero red flags', () => {
    const real = buildMasCarton({
      productId: 'prd_painaway_500',
      unitCost: 600,
      day: 5,
      isCounterfeit: false,
    });
    expect(real.isCounterfeit).toBe(false);
    expect(real.batchCode.startsWith('NAFDAC-A4-')).toBe(true);
    expect(real.smsReply).toContain('38353 OK');
    expect(real.redFlags).toEqual([]);
  });

  it('computes scratch coverage accurately from RGBA pixel buffers', () => {
    // 4 pixels (16 bytes): all opaque -> 0% scratched
    const opaque = new Uint8ClampedArray([
      200, 200, 200, 255,
      200, 200, 200, 255,
      200, 200, 200, 255,
      200, 200, 200, 255,
    ]);
    expect(computeScratchCoverage(opaque)).toBe(0);

    // 2 of 4 pixels scratched transparent -> 50% scratched
    const half = new Uint8ClampedArray([
      0, 0, 0, 0,
      0, 0, 0, 10,
      200, 200, 200, 255,
      200, 200, 200, 255,
    ]);
    expect(computeScratchCoverage(half)).toBeCloseTo(0.5, 4);
  });
});
