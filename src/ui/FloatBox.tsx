import { useState, type ReactNode } from 'react';
import { readStored, writeStored } from './storage';

/**
 * A box floating over the map. The small round button on its corner folds it
 * away (to its title, or to `collapsed` when given); the choice is remembered.
 */
export function FloatBox({
  id,
  title,
  className = '',
  collapsed,
  children,
}: {
  id: string;
  title?: string;
  className?: string;
  collapsed?: ReactNode;
  children: ReactNode;
}) {
  const key = `ukraine-wargame:float:${id}`;
  const [open, setOpen] = useState(() => readStored(key) !== 'closed');
  const toggle = () =>
    setOpen((o) => {
      writeStored(key, o ? 'closed' : 'open');
      return !o;
    });
  return (
    <section className={`float-box ${className} ${open ? '' : 'folded'}`}>
      <button className="float-toggle" onClick={toggle} title={open ? 'Fold away' : 'Open'} aria-label={open ? `Fold ${title ?? id}` : `Open ${title ?? id}`}>
        {open ? '−' : '+'}
      </button>
      {title && (
        <h3 className="float-head" onClick={open ? undefined : toggle}>
          {title}
        </h3>
      )}
      {open ? children : collapsed && <div className="float-folded" onClick={toggle}>{collapsed}</div>}
    </section>
  );
}
