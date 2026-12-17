// simulator.js — Gaben Clash Monte Carlo Engine & 2+1 Optimizer

function randNormal(mean, stdDev) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * stdDev;
}

// Ellenfél összerőből becsült Attack / Defense generálása (valós klán-eloszlás alapján: ~53.5% Atk / 46.5% Def)
function estimateEnemyStats(totalPower) {
  const ratio = Math.min(0.65, Math.max(0.42, randNormal(0.535, 0.045)));
  const atk = totalPower * ratio;
  const def = totalPower - atk;
  return { atk, def, total: totalPower };
}

// Egyetlen párbaj szimulációja (Best of 2 + gyorsasági tiebreaker)
function simulateDuel(ownPlayer, enemyPlayer) {
  // Champion 5 frakciókorlát miatti szinergia-ingadozás (~ +/- 10%)
  const ownAtkEff = ownPlayer.atk * randNormal(1.0, 0.085);
  const ownDefEff = ownPlayer.def * randNormal(1.0, 0.085);
  const enAtkEff = enemyPlayer.atk * randNormal(1.0, 0.085);
  const enDefEff = enemyPlayer.def * randNormal(1.0, 0.085);

  const ownAttackWins = ownAtkEff > enDefEff;
  const enemyAttackWins = enAtkEff > ownDefEff;

  if (ownAttackWins && !enemyAttackWins) return true;  // 2:0 saját győzelem
  if (!ownAttackWins && enemyAttackWins) return false; // 0:2 ellenfél győzelem

  // 1:1 vagy 0:0 esetén: aki relatíve gyorsabban/nagyobb fölénnyel nyert
  const ownMargin = ownAtkEff / Math.max(1, enDefEff);
  const enemyMargin = enAtkEff / Math.max(1, ownDefEff);
  const speedNoise = randNormal(1.0, 0.06);
  return (ownMargin * speedNoise) >= enemyMargin;
}

// Egy sáv lejátszása (növekvő erősorrend, max 2 győzelem/játékos)
function simulateLane(ownLaneMembers, enemyLaneMembers) {
  if (!ownLaneMembers.length) return false;
  if (!enemyLaneMembers.length) return true;

  const ownQueue = [...ownLaneMembers].sort((a, b) => a.total - b.total);
  const enemyQueue = enemyLaneMembers.map(e => estimateEnemyStats(e.total));

  let i = 0, j = 0;
  let ownWinsCount = 0;
  let enemyWinsCount = 0;

  while (i < ownQueue.length && j < enemyQueue.length) {
    const ownWon = simulateDuel(ownQueue[i], enemyQueue[j]);
    if (ownWon) {
      ownWinsCount++;
      enemyWinsCount = 0;
      j++; // Ellenfél kiesik
      if (ownWinsCount >= 2) {
        i++; // Saját játékos elérte a max 2 harcot
        ownWinsCount = 0;
      }
    } else {
      enemyWinsCount++;
      ownWinsCount = 0;
      i++; // Saját játékos kiesik
      if (enemyWinsCount >= 2) {
        j++; // Ellenfél elérte a max 2 harcot
        enemyWinsCount = 0;
      }
    }
  }

  return i < ownQueue.length;
}

// Teljes 3 sávos meccs szimulációja N alkalommal
function evaluateLineup(lineup, enemy, iterations = 1500, shuffleEnemy = false) {
  let matchWins = 0;
  let laneWins = { top: 0, mid: 0, bot: 0 };

  const allEnemyPlayers = [
    ...(enemy.top || []),
    ...(enemy.mid || []),
    ...(enemy.bot || [])
  ];

  for (let k = 0; k < iterations; k++) {
    let eTop = enemy.top || [];
    let eMid = enemy.mid || [];
    let eBot = enemy.bot || [];

    // Stressz-teszt: ha az ellenfél generálisa megkeveri a sávokat
    if (shuffleEnemy && allEnemyPlayers.length > 0) {
      const shuffled = [...allEnemyPlayers].sort(() => Math.random() - 0.5);
      const s1 = Math.min(10, Math.ceil(shuffled.length / 3));
      const s2 = Math.min(10, Math.ceil((shuffled.length - s1) / 2));
      eTop = shuffled.slice(0, s1).sort((a, b) => a.total - b.total);
      eMid = shuffled.slice(s1, s1 + s2).sort((a, b) => a.total - b.total);
      eBot = shuffled.slice(s1 + s2).sort((a, b) => a.total - b.total);
    }

    const wTop = simulateLane(lineup.top, eTop);
    const wMid = simulateLane(lineup.mid, eMid);
    const wBot = simulateLane(lineup.bot, eBot);

    if (wTop) laneWins.top++;
    if (wMid) laneWins.mid++;
    if (wBot) laneWins.bot++;

    const totalFlags = (wTop ? 1 : 0) + (wMid ? 1 : 0) + (wBot ? 1 : 0);
    if (totalFlags >= 2) matchWins++;
  }

  return {
    winRate: (matchWins / iterations) * 100,
    topRate: (laneWins.top / iterations) * 100,
    midRate: (laneWins.mid / iterations) * 100,
    botRate: (laneWins.bot / iterations) * 100
  };
}

// 2+1 Optimalizáló algoritmus (2 erős sáv max. 10 fővel + 1 áldozati sáv a leggyengébbekkel)
function findBest2Plus1Lineup(members, enemy) {
  const sorted = [...members].sort((a, b) => a.total - b.total);
  const totalCount = sorted.length;

  // Mennyi ember megy a két támadó sávba (max 10-10) és mennyi az áldozati sávba
  const strongPerLane = Math.min(10, Math.floor(totalCount / 2));
  const strongCount = strongPerLane * 2;
  const sacrificePool = sorted.slice(0, totalCount - strongCount);
  const strongPool = sorted.slice(totalCount - strongCount);

  const laneCombos = [
    { attack: ['top', 'mid'], sac: 'bot' },
    { attack: ['top', 'bot'], sac: 'mid' },
    { attack: ['mid', 'bot'], sac: 'top' }
  ];

  let bestResult = null;

  laneCombos.forEach(combo => {
    const [l1, l2] = combo.attack;

    // 1. Stratégia: Kígyó-elosztás (kiegyensúlyozott két támadó sáv)
    const snake1 = [], snake2 = [];
    strongPool.forEach((p, idx) => {
      if (idx % 4 === 0 || idx % 4 === 3) snake1.push(p);
      else snake2.push(p);
    });

    // 2. Stratégia: Páros-páratlan váltott elosztás
    const alt1 = [], alt2 = [];
    strongPool.forEach((p, idx) => {
      if (idx % 2 === 0) alt1.push(p);
      else alt2.push(p);
    });

    // 3. Stratégia: 60 véletlenszerű variáció a 20 erős emberből
    const candidates = [
      { [l1]: snake1, [l2]: snake2, [combo.sac]: sacrificePool },
      { [l1]: alt1, [l2]: alt2, [combo.sac]: sacrificePool }
    ];

    for (let t = 0; t < 60; t++) {
      const shuffledStrong = [...strongPool].sort(() => Math.random() - 0.5);
      candidates.push({
        [l1]: shuffledStrong.slice(0, strongPerLane),
        [l2]: shuffledStrong.slice(strongPerLane),
        [combo.sac]: sacrificePool
      });
    }

    // Gyors előszűrés (300 szimuláció / jelölt)
    candidates.forEach(cand => {
      const res = evaluateLineup(cand, enemy, 300, false);
      if (!bestResult || res.winRate > bestResult.stats.winRate) {
        bestResult = { lineup: cand, stats: res, sacLane: combo.sac };
      }
    });
  });

  // A győztes felállás pontos újraszámolása 3000 szimulációval + stressz-teszttel
  if (bestResult) {
    bestResult.stats = evaluateLineup(bestResult.lineup, enemy, 3000, false);
    bestResult.shuffleStats = evaluateLineup(bestResult.lineup, enemy, 2000, true);
  }

  return bestResult;
}
