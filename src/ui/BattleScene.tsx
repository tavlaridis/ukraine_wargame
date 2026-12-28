import { useEffect, useRef, useState } from 'react';
import type { Battlefield, FieldSetup, FieldState } from '../battle3d/battlefield';
import { reducedMotion } from './motion';

// The 3D battlefield at the top of the battle screen. three.js is only fetched when it is
// needed, and a browser that cannot draw 3D simply shows the battle screen without it.

const load = () => import('../battle3d/battlefield');

/** Fetches and builds the models ahead of time, so the first battle does not have to wait. */
export function prepareBattleScene(): void {
  load().then((m) => m.prepareModels(), () => {});
}

export function BattleScene({
  setup,
  state,
  names,
}: {
  /** How the battle starts. Only the first value is used. */
  setup: FieldSetup;
  state: FieldState;
  /** Short name of each unit by id, shown at its feet. */
  names: ReadonlyMap<string, string>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<Battlefield | null>(null);
  const [failed, setFailed] = useState(false);
  const [labels, setLabels] = useState<{ id: string; x: number; y: number }[]>([]);

  useEffect(() => {
    let open: Battlefield | null = null;
    let left = false;
    const placeLabels = () => open && setLabels(open.labels());
    load().then(
      ({ getBattlefield }) => {
        if (left) return;
        open = getBattlefield();
        if (!open || !host.current) return setFailed(true);
        open.open(host.current, setup, reducedMotion());
        setField(open);
        placeLabels();
      },
      () => setFailed(true),
    );
    window.addEventListener('resize', placeLabels);
    return () => {
      left = true;
      window.removeEventListener('resize', placeLabels);
      open?.close();
    };
    // Once per battle screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    field?.update(state);
  }, [field, state]);

  if (failed) return null;
  // A label goes once its unit has moved off.
  const moved = (id: string) =>
    state.units.get(id)?.retreated || ((state.captured || (setup.withdrawal && !state.firing)) && setup.attackers.some((u) => u.id === id));
  return (
    <div className="bscene" ref={host} aria-hidden="true">
      {labels.map(({ id, x, y }) => (
        <span
          key={id}
          className={`bscene-label ${moved(id) ? 'gone' : ''}`}
          data-side={[...setup.attackers, ...setup.defenders].find((u) => u.id === id)?.side}
          style={{ left: `${x * 100}%`, top: `${Math.min(y * 100, 91)}%` }}
        >
          {names.get(id)}
        </span>
      ))}
    </div>
  );
}
