import { describe, expect, it } from 'vitest';
import { CalibrationSchema } from '../../shared/schema/calibration';
import { placeActor } from '../../shared/staging/ground';
import { placeholderCalibration } from '../../web/engine/missingCalibration';

const bg = { width: 2048, height: 1119, ground: { horizonY: 500, floorY: 1119 } } as Parameters<typeof placeActor>[2];

describe('stand-in calibration (Cubism 2 model without its runtime)', () => {
  it('is a valid calibration that is never marked verified', () => {
    const cal = placeholderCalibration('g001_gbp_casual');
    expect(CalibrationSchema.parse(cal)).toEqual(cal);
    expect(cal.verified).toBe(false);
    expect([cal.headSign, cal.bodySign, cal.eyeSign]).toEqual([0, 0, 0]);
  });

  it('stands on the ground with the head above the body centre', () => {
    const pl = placeActor(placeholderCalibration('x'), { slot: 0, depth: 0.3 }, bg);
    expect(pl.bodyBox.y + pl.bodyBox.h).toBeCloseTo(pl.feet.y, 6);
    expect(pl.headCenter.x).toBeCloseTo(pl.feet.x, 6);
    expect(pl.headBox.y).toBeLessThan(pl.bodyBox.y + pl.bodyBox.h / 4);
  });
});
