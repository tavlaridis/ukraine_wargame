import { WEATHER_INFO } from '../engine/rules';

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="rules" onClick={(e) => e.stopPropagation()}>
        <h2>How to play</h2>
        <p>
          24 February 2022. Russia has fourteen days to win a decisive victory before Ukraine stabilises and the war becomes a
          battle of attrition. Two players share this screen and pass it back and forth.
        </p>
        <h3>Victory</h3>
        <ul>
          <li>
            <b>Russia</b> wins at any dusk if it holds every <b>Donetsk & Luhansk objective (◆)</b> <i>and</i> either{' '}
            <b>Kyiv (★)</b> or <b>every port (⚓)</b>.
          </li>
          <li>
            <b>Ukraine</b> wins if Russia has not done so by the end of day 14 (9 March).
          </li>
        </ul>
        <h3>A day</h3>
        <ul>
          <li>Dawn: weather is rolled, reinforcements and Territorial Defence brigades appear.</li>
          <li>
            Actions: the side with the initiative acts first, then the sides alternate. One action = pick units on one location
            and move them, attack with them, or move and then attack. Each unit acts once per day.
          </li>
          <li>Dusk: units out of supply lose a step (unless in a city), rested units recover, victory is checked.</li>
        </ul>
        <h3>Weather and initiative</h3>
        <ul>
          {Object.values(WEATHER_INFO).map((w) => (
            <li key={w.label}>
              <b>{w.label}</b>: {w.actions} actions each. {w.note}
            </li>
          ))}
          <li>
            The side with the initiative gets +1 action per point. It starts at Russia +3. Taking cities and destroying units
            pull it your way; failed attacks, losses and supply problems push it away. It drifts toward Ukraine on days 4, 8 and
            11 as the shock wears off.
          </li>
        </ul>
        <h3>Movement</h3>
        <ul>
          <li>Highway costs 1 MP, road 2, minor road 3, river crossing 3. Units moving together use the slowest unit's MP.</li>
          <li>Moving next to an enemy unit, or into an enemy-held city, ends movement. Max 3 units per location.</li>
          <li>Airborne units can make one air assault per game (clear or overcast weather): up to 3 links away, not into a city.</li>
        </ul>
        <h3>Combat</h3>
        <ul>
          <li>
            Attack strength vs defence strength gives an odds column (hover a red target to see it). One die decides losses
            and whether the defender retreats. If the location is emptied, the attackers advance into it.
          </li>
          <li>Cities ×1.5 defence, Kyiv/Kharkiv/Odesa/Dnipro ×2, river crossings ×1.5. City defenders ignore retreat results unless attacked at 3:1 or better (4:1 for major cities), so a city falls only when its garrison is destroyed or overwhelmed.</li>
          <li>Russia gets +1 column of air support in clear weather. Units that attacked are tired (half attack) until they rest a day.</li>
          <li>Ukrainian units that do not move for a whole day dig in (−1 column to attack them). From day 6, Western anti-tank
            weapons give −1 column against Russian armour and mechanised attacks.</li>
        </ul>
        <h3>Supply</h3>
        <ul>
          <li>
            Russian units must be within 4 links of a border depot; Ukrainian units need a path to the western rear or a
            held major city. Supply cannot pass enemy units or enemy-held cities, so bypassed cities choke the advance.
          </li>
          <li>Out-of-supply units cannot attack.</li>
        </ul>
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
