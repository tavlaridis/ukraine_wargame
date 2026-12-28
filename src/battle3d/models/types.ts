import type { Object3D } from 'three';

/** A model on the battle screen's 3D battlefield. */
export interface BattleModel {
  id: string;
  /** Builds the model in metres, standing on y = 0 and facing +x. */
  create(): Object3D;
  weapon: 'cannon' | 'autocannon' | 'rifles';
  /** Where shots leave the model. Measured from the turret, for models that have one. */
  muzzles: [x: number, y: number, z: number][];
}
