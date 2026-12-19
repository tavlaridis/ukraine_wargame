import { LAST_DAY, WEATHER_INFO, weatherWeights } from '../engine/rules';
import type { GameState, Weather } from '../engine/types';

const KINDS: Weather[] = ['clear', 'overcast', 'rain', 'mud'];

/** Small drawn icon for each weather type, so it reads the same on every system (no emoji). */
export function WeatherIcon({ weather, size = 28 }: { weather: Weather; size?: number }) {
  const cloud = (fill: string) => (
    <path d="M9 23h15a5 5 0 0 0 0-10 7 7 0 0 0-13.4-1.6A5.5 5.5 0 0 0 9 23z" fill={fill} stroke="#00000033" strokeWidth="1" />
  );
  return (
    <svg className="weather-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      {weather === 'clear' && (
        <g>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4;
            return (
              <line
                key={i}
                x1={16 + Math.cos(a) * 10}
                y1={16 + Math.sin(a) * 10}
                x2={16 + Math.cos(a) * 14}
                y2={16 + Math.sin(a) * 14}
                stroke="#f0a400"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="16" cy="16" r="7" fill="#ffc107" stroke="#e09000" strokeWidth="1.2" />
        </g>
      )}
      {weather === 'overcast' && (
        <g>
          <path d="M14 14h11a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.5-1.2A4.2 4.2 0 0 0 14 14z" fill="#b0b5ba" />
          {cloud('#8d949b')}
        </g>
      )}
      {weather === 'rain' && (
        <g>
          {cloud('#6f7f8f')}
          {[10, 16, 22].map((x) => (
            <line key={x} x1={x} y1="25" x2={x - 2} y2="30" stroke="#2f7fd0" strokeWidth="2" strokeLinecap="round" />
          ))}
        </g>
      )}
      {weather === 'mud' && (
        <g>
          <path d="M3 24c3-4 6-2 9-4s7-3 10-1 5 1 7 3v4H3z" fill="#7a5a32" />
          <ellipse cx="11" cy="25" rx="4" ry="1.4" fill="#a3825a" />
          <ellipse cx="22" cy="24.5" rx="3" ry="1.1" fill="#a3825a" />
          {/* tank-track ruts */}
          {[8, 12, 16, 20, 24].map((x) => (
            <rect key={x} x={x} y="20" width="2" height="2" fill="#4e3a1f" transform={`rotate(-12 ${x} 21)`} />
          ))}
          {[11, 17, 23].map((x) => (
            <line key={x} x1={x} y1="6" x2={x - 2} y2="12" stroke="#2f7fd0" strokeWidth="1.6" strokeLinecap="round" />
          ))}
        </g>
      )}
    </svg>
  );
}

/** Chance of each weather tomorrow, from the same weights the engine rolls with. */
export function weatherOutlook(day: number): { weather: Weather; pct: number }[] {
  const w = weatherWeights(day);
  const total = w.reduce((a, b) => a + b, 0);
  return KINDS.map((weather, i) => ({ weather, pct: Math.round((w[i] / total) * 100) })).filter((o) => o.pct > 0);
}

/** Floating card on the left: today's weather, what it does, and the odds for tomorrow. */
export function WeatherCard({ state }: { state: GameState }) {
  const info = WEATHER_INFO[state.weather];
  const outlook = state.day < LAST_DAY ? weatherOutlook(state.day + 1) : [];
  return (
    <section className={`weather-card wx-${state.weather}`} aria-label="Weather">
      <div className="wx-head">
        <WeatherIcon weather={state.weather} size={40} />
        <div>
          <div className="wx-kicker">Today's weather</div>
          <div className="wx-label">{info.label}</div>
        </div>
        <div className="wx-actions" title="Actions each side gets today before initiative and difficulty">
          <b>{info.actions}</b>
          <span>actions
            <br />
            each</span>
        </div>
      </div>
      <ul className="wx-effects">
        {info.effects.map((e) => (
          <li key={e.text} className={e.tone}>
            {e.text}
          </li>
        ))}
      </ul>
      {outlook.length > 0 && (
        <div className="wx-outlook" title="Chance of each weather tomorrow. The odds turn wetter as March goes on.">
          <span className="wx-outlook-label">Tomorrow</span>
          {outlook.map((o) => (
            <span key={o.weather} className="wx-chance">
              <WeatherIcon weather={o.weather} size={15} />
              {o.pct}%
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

/** Compact badge shown when the weather card is folded away, with the effects on hover. */
export function WeatherBadge({ state }: { state: GameState }) {
  const info = WEATHER_INFO[state.weather];
  const title = `${info.label}: ${info.actions} actions each.\n` + info.effects.map((e) => `• ${e.text}`).join('\n');
  return (
    <div className={`weather-badge wx-${state.weather}`} title={title}>
      <WeatherIcon weather={state.weather} size={30} />
      <div>
        <b>{info.short}</b>
        <span>{info.actions} actions each</span>
      </div>
    </div>
  );
}

/** Light tint over the map so the weather is felt at a glance. Pointer-transparent. */
export function WeatherSky({ weather }: { weather: Weather }) {
  if (weather === 'clear') return null;
  return <div className={`weather-sky wx-${weather}`} aria-hidden="true" />;
}
