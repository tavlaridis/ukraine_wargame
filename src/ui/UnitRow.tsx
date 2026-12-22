import type { Unit } from '../engine/types';
import { BadgeIcon, SIDE_COLOURS, TypeSymbol } from './Counter';

const TYPE_LABEL: Record<Unit['type'], string> = {
  armour: 'Armour',
  mech: 'Mechanised',
  motor: 'Motor rifle / motorised',
  airborne: 'Airborne / air assault',
  marines: 'Marines',
  territorial: 'Territorial Defence',
  guard: 'National Guard',
};

export function UnitRow({
  unit,
  checked,
  selectable,
  inSupply,
  encircled,
  onToggle,
}: {
  unit: Unit;
  checked: boolean;
  selectable: boolean;
  inSupply: boolean;
  encircled: boolean;
  onToggle: () => void;
}) {
  const c = SIDE_COLOURS[unit.side];
  const tags = [
    unit.acted && 'acted',
    unit.tired && 'tired',
    unit.dugIn && 'dug in',
    !inSupply ? 'OUT OF SUPPLY' : encircled && 'ENCIRCLED',
  ].filter(Boolean);
  return (
    <li className={`unit-row ${selectable ? '' : 'disabled'}`} onClick={selectable ? onToggle : undefined}>
      {selectable && <input type="checkbox" checked={checked} readOnly />}
      <svg width={46} height={22}>
        <rect width={46} height={22} rx={3} fill={c.fill} />
        <BadgeIcon badge={unit.badge} x={3} y={3} s={16} />
        <TypeSymbol unit={unit} x={22} y={5} w={20} h={12} stroke={c.text} />
      </svg>
      <div className="unit-info">
        <div className="unit-name">{unit.name}</div>
        <div className="unit-stats">
          {TYPE_LABEL[unit.type]}
          {tags.length > 0 && <span className="tags"> · {tags.join(', ')}</span>}
        </div>
        <div className="unit-stats unit-adm">
          Att {unit.attack} · Def {unit.defence} · MP {unit.mp}
        </div>
      </div>
      <HpCounter steps={unit.steps} max={unit.maxSteps} />
    </li>
  );
}

/** Remaining strength steps (hit points): filled boxes left, hollow boxes lost. */
function HpCounter({ steps, max }: { steps: number; max: number }) {
  const level = steps / max > 0.6 ? 'full' : steps / max > 0.3 ? 'worn' : 'low';
  return (
    <div className={`hp ${level}`} title={`Strength: ${steps} of ${max} steps. Each loss in combat removes one; at 0 the unit is destroyed.`}>
      <span className="hp-label">HP</span>
      <span className="hp-pips">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={i < steps ? 'on' : ''} />
        ))}
      </span>
      <span className="hp-num">
        {steps}/{max}
      </span>
    </div>
  );
}
