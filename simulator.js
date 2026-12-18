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

// Szimmetrikus 2+1 Optimalizáló (két egyforma erejű erős sáv + keverés-álló optimalizálás)
function findBest2Plus1Lineup(members, enemy) {
  const sorted = [...members].sort((a, b) => a.total - b.total);
  const totalCount = sorted.length;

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
    const candidates = [];

    // 1. Kígyó-elosztás (alapból közel egyforma erejű két sáv)
    const snake1 = [], snake2 = [];
    strongPool.forEach((p, idx) => {
      if (idx % 4 === 0 || idx % 4 === 3) snake1.push(p);
      else snake2.push(p);
    });
    candidates.push({ [l1]: snake1, [l2]: snake2, [combo.sac]: sacrificePool });

    // 2. 150 olyan variáció generálása, ahol a két támadó sáv összereje 2% különbségen belül van!
    let attempts = 0;
    while (candidates.length < 150 && attempts < 3000) {
      attempts++;
      const shuffledStrong = [...strongPool].sort(() => Math.random() - 0.5);
      const group1 = shuffledStrong.slice(0, strongPerLane);
      const group2 = shuffledStrong.slice(strongPerLane);

      const sum1 = group1.reduce((s, p) => s + p.total, 0);
      const sum2 = group2.reduce((s, p) => s + p.total, 0);
      const diffRatio = Math.abs(sum1 - sum2) / Math.max(1, (sum1 + sum2) / 2);

      // Csak akkor fogadjuk el jelöltnek, ha a két támadó sáv ereje szinte hajszálra megegyezik!
      if (diffRatio <= 0.02) {
        candidates.push({
          [l1]: group1,
          [l2]: group2,
          [combo.sac]: sacrificePool
        });
      }
    }

    // Értékelés: 50%-ban az ismert sávok ellen, 50%-ban forgatott/kevert ellenfél-sávok ellen!
    candidates.forEach(cand => {
      const knownRes = evaluateLineup(cand, enemy, 200, false);
      const shuffleRes = evaluateLineup(cand, enemy, 200, true);
      const combinedScore = (knownRes.winRate * 0.5) + (shuffleRes.winRate * 0.5);

      if (!bestResult || combinedScore > bestResult.combinedScore) {
        bestResult = {
          lineup: cand,
          combinedScore,
          sacLane: combo.sac
        };
      }
    });
  });

  // Győztes felállás pontos újraszámolása
  if (bestResult) {
    bestResult.stats = evaluateLineup(bestResult.lineup, enemy, 3000, false);
    bestResult.shuffleStats = evaluateLineup(bestResult.lineup, enemy, 2500, true);
  }

  return bestResult;
}
