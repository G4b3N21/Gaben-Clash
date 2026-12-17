const STORAGE_KEY = 'gaben_clash_data_v1';

let state = {
  week: '21.12.2026',
  changesSinceExport: 0,
  ownGuild: {
    name: 'Ð3VŁ Chilligans',
    server: '158',
    members: [] // { id, name, atk, def, total }
  },
  enemies: [], // { id, name, server, top: [], mid: [], bot: [] } -> { name, total }
  rounds: {
    r1: { enemyId: '', top: [], mid: [], bot: [] },
    r2: { enemyId: '', top: [], mid: [], bot: [] },
    r3: { enemyId: '', top: [], mid: [], bot: [] },
    r4: { enemyId: '', top: [], mid: [], bot: [] },
    r5: { enemyId: '', top: [], mid: [], bot: [] }
  },
  resultsText: '',
  history: [], // { name, server, lastSeenWeek }
  archives: [] // max 10 weeks snapshot
};

let activeTab = 'r1';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...state, ...parsed };
    }
  } catch (e) {
    console.error('Load error', e);
  }
}

function saveState(countChange = true) {
  if (countChange) {
    state.changesSinceExport = (state.changesSinceExport || 0) + 1;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  updateExportIndicator();
}

function updateExportIndicator() {
  const warn = state.changesSinceExport >= 25;
  document.getElementById('exportBanner').style.display = warn ? 'flex' : 'none';
  document.getElementById('optionBadge').style.display = warn ? 'block' : 'none';
}

function fmtNum(n) {
  return Math.round(n || 0).toLocaleString('hu-HU');
}

function fmtK(n) {
  return Math.round((n || 0) / 1000) + 'K';
}

function esc(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

function updateWeek(val) {
  state.week = val.trim();
  saveState();
  render();
}

function openOptionModal() {
  document.getElementById('optOwnName').value = state.ownGuild.name;
  document.getElementById('optOwnServer').value = state.ownGuild.server;
  const sel = document.getElementById('archiveSelect');
  sel.innerHTML = state.archives.length
    ? state.archives.map((a, idx) => `<option value="${idx}">Week: ${esc(a.week)} (${esc(a.savedAt)})</option>`).join('')
    : '<option value="">Nincs még archivált hét</option>';
  document.getElementById('optionModal').classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

function saveOwnGuildInfo() {
  state.ownGuild.name = document.getElementById('optOwnName').value.trim() || 'My Guild';
  state.ownGuild.server = document.getElementById('optOwnServer').value.trim();
  saveState();
  closeModal('optionModal');
  render();
}

function exportData() {
  state.changesSinceExport = 0;
  saveState(false);
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GabenClash_${state.week.replace(/[^a-zA-Z0-9.-]/g, '_')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      state = { ...state, ...imported, changesSinceExport: 0 };
      saveState(false);
      closeModal('optionModal');
      render();
      alert('Sikeres importálás!');
    } catch (err) {
      alert('Hibás JSON fájl!');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function archiveAndNewWeek() {
  if (!confirm('Biztosan lezárod a hetet? A jelenlegi hét bekerül az Archívumba, az ellenfelek és a körök törlődnek (a saját klánod és a History megmarad).')) return;
  const snapshot = JSON.parse(JSON.stringify({
    week: state.week,
    savedAt: new Date().toLocaleDateString('hu-HU'),
    ownGuild: state.ownGuild,
    enemies: state.enemies,
    rounds: state.rounds,
    resultsText: state.resultsText
  }));
  state.archives.unshift(snapshot);
  if (state.archives.length > 10) state.archives.pop();

  state.enemies = [];
  ['r1', 'r2', 'r3', 'r4', 'r5'].forEach(r => {
    state.rounds[r] = { enemyId: '', top: [], mid: [], bot: [] };
  });
  state.resultsText = '';
  saveState();
  closeModal('optionModal');
  render();
}

function loadFromArchive() {
  const idx = document.getElementById('archiveSelect').value;
  if (idx === '' || !state.archives[idx]) return;
  if (!confirm('Betöltöd a kiválasztott archivált hetet? A jelenlegi nem mentett változások felülíródnak.')) return;
  const arch = JSON.parse(JSON.stringify(state.archives[idx]));
  state.week = arch.week;
  state.ownGuild = arch.ownGuild;
  state.enemies = arch.enemies;
  state.rounds = arch.rounds;
  state.resultsText = arch.resultsText;
  saveState(false);
  closeModal('optionModal');
  render();
}
function addToHistory(name, server) {
  if (!name) return;
  const cleanName = name.trim();
  const cleanSrv = (server || '').trim();
  const existing = state.history.find(h => h.name.toLowerCase() === cleanName.toLowerCase() && h.server === cleanSrv);
  if (existing) {
    existing.lastSeenWeek = state.week;
  } else {
    state.history.unshift({ name: cleanName, server: cleanSrv, lastSeenWeek: state.week });
  }
}

// Pl: Bella (777K / 828K) -> atk: 777000, def: 828000, total: 1605000
function parseOwnMembersText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const parsed = [];
  lines.forEach((line, idx) => {
    const m = line.match(/^(.+?)\s*\(\s*([\d.,]+)\s*k?\s*\/\s*([\d.,]+)\s*k?\s*\)/i);
    if (m) {
      const name = m[1].replace(/=\s*[\d.,]+k?/i, '').trim();
      const atk = Math.round(parseFloat(m[2].replace(',', '.')) * 1000);
      const def = Math.round(parseFloat(m[3].replace(',', '.')) * 1000);
      parsed.push({
        id: 'm_' + Date.now() + '_' + idx,
        name,
        atk,
        def,
        total: atk + def
      });
    }
  });
  parsed.sort((a, b) => a.total - b.total);
  return parsed;
}

// Pl: dtronn = 502076 (megtartja a bemásolt sorrendet!)
function parseEnemyLaneText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const list = [];
  lines.forEach(line => {
    const m = line.match(/^(.+?)\s*[=:-]\s*([\d\s.,]+)(k)?$/i);
    if (m) {
      const name = m[1].trim();
      let numStr = m[2].replace(/\s+/g, '').replace(',', '.');
      let val = parseFloat(numStr);
      if (m[3]) val = val * 1000;
      list.push({ name, total: Math.round(val) });
    }
  });
  return list;
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  render();
}

function assignPlayer(roundKey, memberId, lane) {
  const r = state.rounds[roundKey];
  ['top', 'mid', 'bot'].forEach(l => {
    r[l] = r[l].filter(id => id !== memberId);
  });
  if (lane && r[lane]) {
    if (r[lane].length >= 10) {
      alert('Ebben a sávban már megvan a maximum 10 játékos!');
      return;
    }
    r[lane].push(memberId);
  }
  saveState();
  render();
}

function setRoundEnemy(roundKey, enemyId) {
  state.rounds[roundKey].enemyId = enemyId;
  saveState();
  render();
}

function copyFromPrevRound(roundKey) {
  const map = { r2: 'r1', r3: 'r2', r4: 'r3', r5: 'r4' };
  const prev = map[roundKey];
  if (!prev) return;
  if (!confirm(`Átmásolod a saját sávbeosztást a ${prev.toUpperCase()} fordulóból?`)) return;
  state.rounds[roundKey].top = [...state.rounds[prev].top];
  state.rounds[roundKey].mid = [...state.rounds[prev].mid];
  state.rounds[roundKey].bot = [...state.rounds[prev].bot];
  saveState();
  render();
}

function renderRound(roundKey) {
  const r = state.rounds[roundKey];
  const enemy = state.enemies.find(e => e.id === r.enemyId) || null;
  const memberMap = {};
  state.ownGuild.members.forEach(m => memberMap[m.id] = m);

  const assignedIds = new Set([...r.top, ...r.mid, ...r.bot]);
  const bench = state.ownGuild.members
    .filter(m => !assignedIds.has(m.id))
    .sort((a, b) => a.total - b.total);

  const lanes = [
    { key: 'top', label: 'Top Lane' },
    { key: 'mid', label: 'Middle Lane' },
    { key: 'bot', label: 'Bottom Lane' }
  ];

  let html = `
    <div class="card">
      <div class="card-header">
        <span class="card-title">${roundKey.toUpperCase()} Tervező</span>
        ${roundKey !== 'r1' ? `<button class="btn btn-sm" onclick="copyFromPrevRound('${roundKey}')">📋 Másolás előző körből</button>` : ''}
      </div>
      <label>Ellenfél kiválasztása a sávok összehasonlításához:</label>
      <select onchange="setRoundEnemy('${roundKey}', this.value)">
        <option value="">-- Válassz ellenfelet (vagy hagyd üresen) --</option>
        ${state.enemies.map(e => `<option value="${e.id}" ${e.id === r.enemyId ? 'selected' : ''}>${esc(e.name)} ${e.server ? '(' + esc(e.server) + ')' : ''}</option>`).join('')}
      </select>
    </div>
  `;

  lanes.forEach(ln => {
    const ownList = r[ln.key].map(id => memberMap[id]).filter(Boolean).sort((a, b) => a.total - b.total);
    const ownTotal = ownList.reduce((s, m) => s + m.total, 0);
    const ownAtk = ownList.reduce((s, m) => s + m.atk, 0);
    const ownDef = ownList.reduce((s, m) => s + m.def, 0);

    const enemyList = enemy ? (enemy[ln.key] || []) : [];
    const enemyTotal = enemyList.reduce((s, p) => s + p.total, 0);
    const diff = ownTotal - enemyTotal;

    html += `
      <div class="lane-box">
        <div class="lane-header">
          <span>${ln.label} (${ownList.length}/10)</span>
          ${enemy ? `<span class="diff-badge ${diff >= 0 ? 'diff-win' : 'diff-lose'}">${diff >= 0 ? '+' : ''}${fmtNum(diff)}</span>` : ''}
        </div>
        <div class="lane-stats">
          <span>Saját: <b>${fmtNum(ownTotal)}</b> (⚔️${fmtK(ownAtk)} / 🛡️${fmtK(ownDef)})</span>
          ${enemy ? `<span>| Ellenfél: <b>${fmtNum(enemyTotal)}</b> (${enemyList.length} fő)</span>` : ''}
        </div>
        <div class="grid-2 round-split">
          <div>
            <div style="font-size:11px; color:var(--accent); margin-bottom:4px; font-weight:600;">${esc(state.ownGuild.name)}</div>
            ${ownList.length ? ownList.map((m, i) => `
              <div class="player-row">
                <div class="player-info">
                  <span><b>${i + 1}. ${esc(m.name)}</b> — ${fmtNum(m.total)}</span>
                  <span class="player-sub">⚔️ ${fmtK(m.atk)} / 🛡️ ${fmtK(m.def)}</span>
                </div>
                <div class="player-actions">
                  ${ln.key !== 'top' ? `<button class="btn btn-sm" onclick="assignPlayer('${roundKey}','${m.id}','top')">T</button>` : ''}
                  ${ln.key !== 'mid' ? `<button class="btn btn-sm" onclick="assignPlayer('${roundKey}','${m.id}','mid')">M</button>` : ''}
                  ${ln.key !== 'bot' ? `<button class="btn btn-sm" onclick="assignPlayer('${roundKey}','${m.id}','bot')">B</button>` : ''}
                  <button class="btn btn-sm btn-danger" onclick="assignPlayer('${roundKey}','${m.id}','')">✕</button>
                </div>
              </div>
            `).join('') : '<div style="font-size:11px; color:var(--muted); padding:6px;">Még nincs beosztott játékos</div>'}
          </div>
          <div>
            <div style="font-size:11px; color:#f87171; margin-bottom:4px; font-weight:600;">${enemy ? esc(enemy.name) : 'Ellenfél nincs kiválasztva'}</div>
            ${enemy ? (enemyList.length ? enemyList.map((p, i) => `
              <div class="player-row">
                <div class="player-info">
                  <span><b>${i + 1}. ${esc(p.name)}</b></span>
                </div>
                <span style="font-weight:600;">${fmtNum(p.total)}</span>
              </div>
            `).join('') : '<div style="font-size:11px; color:var(--muted); padding:6px;">Nincs adat ebben a sávban</div>') : '<div style="font-size:11px; color:var(--muted); padding:6px;">Válassz ellenfelet fent</div>'}
          </div>
        </div>
      </div>
    `;
  });

  html += `
    <div class="card">
      <div class="card-header">
        <span class="card-title">Kispad / Szabad játékosok (${bench.length} fő)</span>
      </div>
      ${bench.length ? bench.map(m => `
        <div class="player-row">
          <div class="player-info">
            <span><b>${esc(m.name)}</b> — ${fmtNum(m.total)}</span>
            <span class="player-sub">⚔️ ${fmtK(m.atk)} / 🛡️ ${fmtK(m.def)}</span>
          </div>
          <div class="player-actions">
            <button class="btn btn-sm btn-accent" onclick="assignPlayer('${roundKey}','${m.id}','top')">Top</button>
            <button class="btn btn-sm btn-accent" onclick="assignPlayer('${roundKey}','${m.id}','mid')">Mid</button>
            <button class="btn btn-sm btn-accent" onclick="assignPlayer('${roundKey}','${m.id}','bot')">Bot</button>
          </div>
        </div>
      `).join('') : '<div style="font-size:12px; color:var(--muted);">Mindenki be van osztva (vagy még nincs feltöltve a saját klán a Guilds fülön).</div>'}
    </div>
  `;

  return html;
}
function renderGuilds() {
  const ownTotal = state.ownGuild.members.reduce((s, m) => s + m.total, 0);
  let html = `
    <div class="card">
      <div class="card-header">
        <span class="card-title">🛡️ ${esc(state.ownGuild.name)} ${state.ownGuild.server ? '(' + esc(state.ownGuild.server) + ')' : ''}</span>
        <button class="btn btn-sm btn-accent" onclick="openOwnMembersModal()">Members (${state.ownGuild.members.length})</button>
      </div>
      <div style="font-size:12px; color:var(--muted);">
        Összerő: <b style="color:var(--text)">${fmtNum(ownTotal)}</b> | Formátum: <code>Név (756K / 741K)</code>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">⚔️ Ellenfél Klánok (Heti csoport)</span>
        <button class="btn btn-sm btn-accent" onclick="openNewEnemyModal()">+ New Guild</button>
      </div>
      ${state.enemies.length ? state.enemies.map(e => {
        const tSum = (e.top || []).reduce((s, p) => s + p.total, 0);
        const mSum = (e.mid || []).reduce((s, p) => s + p.total, 0);
        const bSum = (e.bot || []).reduce((s, p) => s + p.total, 0);
        return `
          <div class="lane-box" style="margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <b>${esc(e.name)}</b> ${e.server ? `<span style="color:var(--muted)">(${esc(e.server)})</span>` : ''}
                <div style="font-size:11px; color:var(--muted); margin-top:2px;">
                  T: ${fmtNum(tSum)} | M: ${fmtNum(mSum)} | B: ${fmtNum(bSum)}
                </div>
              </div>
              <div style="display:flex; gap:5px;">
                <button class="btn btn-sm btn-accent" onclick="openEnemyMembersModal('${e.id}')">Members</button>
                <button class="btn btn-sm btn-danger" onclick="deleteEnemy('${e.id}')">🗑️</button>
              </div>
            </div>
          </div>
        `;
      }).join('') : '<div style="font-size:12px; color:var(--muted);">Még nincs hozzáadva ellenfél ezen a héten. Nyomj a <b>+ New Guild</b> gombra!</div>'}
    </div>
  `;
  return html;
}

function openOwnMembersModal() {
  document.getElementById('membersModalTitle').innerText = `${state.ownGuild.name} — Members`;
  const existingLines = state.ownGuild.members.map(m => `${m.name} (${Math.round(m.atk / 1000)}K / ${Math.round(m.def / 1000)}K)`).join('\n');
  document.getElementById('membersModalBody').innerHTML = `
    <label>Másold be a tagokat (pl. <code>Bella (777K / 828K)</code>):</label>
    <textarea id="ownMembersTextarea" style="min-height:220px;" placeholder="Bella (777K / 828K)&#10;TibzOo (756K / 788K)">${esc(existingLines)}</textarea>
    <button class="btn btn-accent" style="margin-top:10px; width:100%;" onclick="saveOwnMembers()">Mentés és sorbarendezés</button>
  `;
  document.getElementById('membersModal').classList.add('open');
}

function saveOwnMembers() {
  const txt = document.getElementById('ownMembersTextarea').value;
  state.ownGuild.members = parseOwnMembersText(txt);
  const validIds = new Set(state.ownGuild.members.map(m => m.id));
  ['r1', 'r2', 'r3', 'r4', 'r5'].forEach(r => {
    ['top', 'mid', 'bot'].forEach(l => {
      state.rounds[r][l] = state.rounds[r][l].filter(id => validIds.has(id));
    });
  });
  saveState();
  closeModal('membersModal');
  render();
}

function openNewEnemyModal() {
  document.getElementById('membersModalTitle').innerText = '+ New Guild (Ellenfél)';
  document.getElementById('membersModalBody').innerHTML = `
    <label>Guild Name</label>
    <input type="text" id="newEnemyName" placeholder="pl. Fairy Tail">
    <label>Server (opcionális)</label>
    <input type="text" id="newEnemyServer" placeholder="pl. 83">
    <button class="btn btn-accent" style="margin-top:12px; width:100%;" onclick="createEnemy()">Létrehozás</button>
  `;
  document.getElementById('membersModal').classList.add('open');
}

function createEnemy() {
  const name = document.getElementById('newEnemyName').value.trim();
  const server = document.getElementById('newEnemyServer').value.trim();
  if (!name) return alert('Add meg a klán nevét!');
  const id = 'en_' + Date.now();
  state.enemies.push({ id, name, server, top: [], mid: [], bot: [] });
  addToHistory(name, server);
  saveState();
  closeModal('membersModal');
  render();
  openEnemyMembersModal(id);
}

function openEnemyMembersModal(enemyId) {
  const enemy = state.enemies.find(e => e.id === enemyId);
  if (!enemy) return;
  document.getElementById('membersModalTitle').innerText = `${enemy.name} — Sávok`;
  const toTxt = (arr) => (arr || []).map(p => `${p.name} = ${p.total}`).join('\n');
  document.getElementById('membersModalBody').innerHTML = `
    <div style="font-size:11px; color:var(--muted); margin-bottom:6px;">
      Formátum: <code>dtronn = 502076</code> (A sorrend pontosan úgy marad, ahogy bemásolod!)
    </div>
    <label>Top Lane</label>
    <textarea id="enTopTxt" placeholder="dtronn = 502076">${esc(toTxt(enemy.top))}</textarea>
    <label>Middle Lane</label>
    <textarea id="enMidTxt" placeholder="kriogen = 767576">${esc(toTxt(enemy.mid))}</textarea>
    <label>Bottom Lane</label>
    <textarea id="enBotTxt" placeholder="Armari = 931095">${esc(toTxt(enemy.bot))}</textarea>
    <button class="btn btn-accent" style="margin-top:10px; width:100%;" onclick="saveEnemyMembers('${enemy.id}')">Mentés</button>
  `;
  document.getElementById('membersModal').classList.add('open');
}

function saveEnemyMembers(enemyId) {
  const enemy = state.enemies.find(e => e.id === enemyId);
  if (!enemy) return;
  enemy.top = parseEnemyLaneText(document.getElementById('enTopTxt').value);
  enemy.mid = parseEnemyLaneText(document.getElementById('enMidTxt').value);
  enemy.bot = parseEnemyLaneText(document.getElementById('enBotTxt').value);
  saveState();
  closeModal('membersModal');
  render();
}

function deleteEnemy(enemyId) {
  if (!confirm('Törlöd ezt az ellenfelet az aktuális hétről?')) return;
  state.enemies = state.enemies.filter(e => e.id !== enemyId);
  ['r1', 'r2', 'r3', 'r4', 'r5'].forEach(r => {
    if (state.rounds[r].enemyId === enemyId) state.rounds[r].enemyId = '';
  });
  saveState();
  render();
}

let resultsFilter = '';

function renderResults() {
  const lines = (state.resultsText || '').split('\n').map(l => l.trim()).filter(Boolean);
  const q = resultsFilter.toLowerCase();
  const filteredHtml = lines.map(line => {
    if (/^round\s*\d+/i.test(line)) {
      return `<div class="match-round">${esc(line)}</div>`;
    }
    if (q && !line.toLowerCase().includes(q)) return '';
    return `<div class="match-line">${esc(line)}</div>`;
  }).join('');

  return `
    <div class="card">
      <div class="card-header">
        <span class="card-title">🏆 Fordulók Eredményei</span>
      </div>
      <label>Másold be a fordulók eredményeit:</label>
      <textarea id="resultsInput" style="min-height:130px;" placeholder="Round 4&#10;Ð3VŁ Chilligans (158) 1 : 2 Fairy Tail (83)&#10;Fearless Raiders (873) 0 : 3 The Family (31)">${esc(state.resultsText)}</textarea>
      <button class="btn btn-accent" style="margin-top:8px; width:100%;" onclick="saveResultsText()">Eredmények mentése</button>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">🔍 Keresés a meccsek között</span>
      </div>
      <input type="text" placeholder="Klán neve (pl. Fairy Tail)..." value="${esc(resultsFilter)}" oninput="resultsFilter=this.value; renderResultsListOnly()">
      <div id="resultsPreviewList" style="margin-top:10px;">
        ${filteredHtml || '<div style="font-size:12px; color:var(--muted);">Nincs megjeleníthető eredmény.</div>'}
      </div>
    </div>
  `;
}

function renderResultsListOnly() {
  const lines = (state.resultsText || '').split('\n').map(l => l.trim()).filter(Boolean);
  const q = resultsFilter.toLowerCase();
  const container = document.getElementById('resultsPreviewList');
  if (!container) return;
  container.innerHTML = lines.map(line => {
    if (/^round\s*\d+/i.test(line)) return `<div class="match-round">${esc(line)}</div>`;
    if (q && !line.toLowerCase().includes(q)) return '';
    return `<div class="match-line">${esc(line)}</div>`;
  }).join('') || '<div style="font-size:12px; color:var(--muted);">Nincs találat.</div>';
}

function saveResultsText() {
  const txt = document.getElementById('resultsInput').value;
  state.resultsText = txt;
  txt.split('\n').forEach(line => {
    const matches = [...line.matchAll(/([A-Za-z0-9À-ž\s\-_ŁÐ]+?)\s*\((\d+)\)/g)];
    matches.forEach(m => {
      const gName = m[1].trim();
      const gSrv = m[2].trim();
      if (gName && gName.toLowerCase() !== state.ownGuild.name.toLowerCase()) {
        addToHistory(gName, gSrv);
      }
    });
  });
  saveState();
  render();
}

let historyFilter = '';

function renderHistory() {
  const q = historyFilter.toLowerCase();
  const list = state.history.filter(h =>
    h.name.toLowerCase().includes(q) || (h.server && h.server.includes(q))
  );

  return `
    <div class="card">
      <div class="card-header">
        <span class="card-title">📚 Guild History (${state.history.length} klán)</span>
      </div>
      <input type="text" placeholder="Keresés név vagy szerverszám alapján..." value="${esc(historyFilter)}" oninput="historyFilter=this.value; renderHistoryListOnly()">
      <div id="historyListContainer" style="margin-top:10px;">
        ${list.length ? list.map((h, idx) => `
          <div class="player-row">
            <div class="player-info">
              <span><b>${esc(h.name)}</b> ${h.server ? `<span style="color:var(--accent)">(${esc(h.server)})</span>` : ''}</span>
              <span class="player-sub">Utolsó találkozás: ${esc(h.lastSeenWeek || '-')}</span>
            </div>
            <button class="btn btn-sm btn-danger" onclick="deleteHistoryItem(${idx})">✕</button>
          </div>
        `).join('') : '<div style="font-size:12px; color:var(--muted);">Még nincs rögzített klán az adatbázisban.</div>'}
      </div>
    </div>
  `;
}

function renderHistoryListOnly() {
  const q = historyFilter.toLowerCase();
  const container = document.getElementById('historyListContainer');
  if (!container) return;
  const list = state.history.filter(h =>
    h.name.toLowerCase().includes(q) || (h.server && h.server.includes(q))
  );
  container.innerHTML = list.length ? list.map((h, idx) => `
    <div class="player-row">
      <div class="player-info">
        <span><b>${esc(h.name)}</b> ${h.server ? `<span style="color:var(--accent)">(${esc(h.server)})</span>` : ''}</span>
        <span class="player-sub">Utolsó találkozás: ${esc(h.lastSeenWeek || '-')}</span>
      </div>
      <button class="btn btn-sm btn-danger" onclick="deleteHistoryItem(${idx})">✕</button>
    </div>
  `).join('') : '<div style="font-size:12px; color:var(--muted);">Nincs találat.</div>';
}

function deleteHistoryItem(idx) {
  if (!confirm('Törlöd ezt a klánt a History listából?')) return;
  state.history.splice(idx, 1);
  saveState();
  render();
}

function render() {
  document.getElementById('weekInput').value = state.week;
  const main = document.getElementById('appMain');
  if (['r1', 'r2', 'r3', 'r4', 'r5'].includes(activeTab)) {
    main.innerHTML = renderRound(activeTab);
  } else if (activeTab === 'guilds') {
    main.innerHTML = renderGuilds();
  } else if (activeTab === 'results') {
    main.innerHTML = renderResults();
  } else if (activeTab === 'history') {
    main.innerHTML = renderHistory();
  }
}

loadState();
updateExportIndicator();
render();

