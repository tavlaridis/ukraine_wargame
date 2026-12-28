import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SETUP } from '../data/units';
import { allModels, modelsFor } from './models/forUnit';

describe('battle models', () => {
  it.each(allModels.map((model) => [model.id, model] as const))('%s stands on the ground at a sensible size', (_, model) => {
    const object = model.create();
    let triangles = 0;
    let parts = 0;
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      parts++;
      triangles += (part.geometry.index ?? part.geometry.attributes.position).count / 3;
    });
    // The faint shade on the ground reaches a little further than the model.
    object.getObjectByName('contact')?.removeFromParent();
    const bounds = new Box3().setFromObject(object);
    const size = bounds.getSize(new Vector3());
    expect(bounds.min.y).toBeGreaterThan(-0.05);
    expect(bounds.min.y).toBeLessThan(0.05);
    expect(size.x).toBeLessThan(10);
    expect(size.z).toBeLessThan(5);
    // Up to 24 models can be on the field at once.
    expect(triangles).toBeLessThan(6000);
    expect(parts).toBeLessThanOrEqual(5);
  });

  it('gives every unit one model per step, in its own colours', () => {
    for (const { side, unit } of SETUP) {
      const models = modelsFor(unit.type, side, unit.steps);
      expect(models).toHaveLength(unit.steps);
      for (const model of models) expect(model.id.endsWith(side)).toBe(true);
    }
  });

  it('keeps the model that shows what the unit is until last', () => {
    expect(modelsFor('armour', 'RU', 1)[0].id).toBe('tank-RU');
    expect(modelsFor('mech', 'UA', 1)[0].id).toBe('bmp-UA');
    expect(modelsFor('motor', 'UA', 1)[0].id).toBe('btr-UA');
    expect(modelsFor('airborne', 'RU', 1)[0].weapon).toBe('rifles');
  });
});
