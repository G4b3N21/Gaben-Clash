const STORAGE_KEY = 'gaben_clash_data_v1';

let state = {
  week: '21.12.2026',
  changesSinceExport: 0,
  ownGuild: {
    name: 'Ð3VŁ Chilligans',
    server: '158',
    members: []
  },
  enemies: [],
  rounds: {
    r1: { enemyId: '', top: [], mid: [], bot: [] },
    r2: { enemyId: '', top: [], mid: [], bot: [] },
    r3: { enemyId: '', top: [], mid: [], bot: [] },
    r4: { enemyId: '', top: [], mid: [], bot: [] },
    r5: { enemyId: '', top: [], mid: [], bot: [] }
  },
  resultsText: '',
  history: [],
  archives: []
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
  return Math.round(n || 0).toLocaleString('en-US');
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
    : '<option value="">No archived weeks yet</option>';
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
      alert('Import successful!');
    } catch (err) {
      alert('Invalid JSON file!');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function archiveAndNewWeek() {
  if (!confirm('Close this week? Current data will be saved to Archive, while enemies and round lineups will reset (your guild members and History are kept).')) return;
  const snapshot = JSON.parse(JSON.stringify({
    week: state.week,
    savedAt: new Date().toLocaleDateString('en-GB'),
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
  if (!confirm('Load selected archived week? Current unsaved changes will be overwritten.')) return;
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
      alert('This lane already has the maximum of 10 players!');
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
  if (!confirm(`Copy your lane lineup from ${prev.toUpperCase()}?`)) return;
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
        <span class="card-title">${roundKey.toUpperCase()} Planner</span>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-sm btn-accent" onclick="openSimModal('${roundKey}')">🎲 AI Sim</button>
          ${roundKey !== 'r1' ? `<button class="btn btn-sm" onclick="copyFromPrevRound('${roundKey}')">📋 Copy Prev</button>` : ''}
        </div>
      </div>

      <label>Select opponent to compare lanes:</label>
      <select onchange="setRoundEnemy('${roundKey}', this.value)">
        <option value="">-- Select Opponent (or leave empty) --</option>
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
          <span>Own: <b>${fmtNum(ownTotal)}</b> (⚔️${fmtK(ownAtk)} / 🛡️${fmtK(ownDef)})</span>
          ${enemy ? `<span>| Enemy: <b>${fmtNum(enemyTotal)}</b> (${enemyList.length})</span>` : ''}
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
            `).join('') : '<div style="font-size:11px; color:var(--muted); padding:6px;">No players assigned yet</div>'}
          </div>
          <div>
            <div style="font-size:11px; color:#f87171; margin-bottom:4px; font-weight:600;">${enemy ? esc(enemy.name) : 'No opponent selected'}</div>
            ${enemy ? (enemyList.length ? enemyList.map((p, i) => `
              <div class="player-row">
                <div class="player-info">
                  <span><b>${i + 1}. ${esc(p.name)}</b></span>
                </div>
                <span style="font-weight:600;">${fmtNum(p.total)}</span>
              </div>
            `).join('') : '<div style="font-size:11px; color:var(--muted); padding:6px;">No data in this lane</div>') : '<div style="font-size:11px; color:var(--muted); padding:6px;">Select an opponent above</div>'}
          </div>
        </div>
      </div>
    `;
  });

  html += `
    <div class="card">
      <div class="card-header">
        <span class="card-title">Bench / Available Players (${bench.length})</span>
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
      `).join('') : '<div style="font-size:12px; color:var(--muted);">All players assigned (or add your guild members in the Guilds tab).</div>'}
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
        Total Power: <b style="color:var(--text)">${fmtNum(ownTotal)}</b> | Format: <code>Name (756K / 741K)</code>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">⚔️ Opponent Guilds (Weekly Group)</span>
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
      }).join('') : '<div style="font-size:12px; color:var(--muted);">No opponents added this week yet. Tap <b>+ New Guild</b> to add one!</div>'}
    </div>
  `;
  return html;
}

function openOwnMembersModal() {
  document.getElementById('membersModalTitle').innerText = `${state.ownGuild.name} — Members`;
  const existingLines = state.ownGuild.members.map(m => `${m.name} (${Math.round(m.atk / 1000)}K / ${Math.round(m.def / 1000)}K)`).join('\n');
  document.getElementById('membersModalBody').innerHTML = `
    <label>Paste guild members (e.g. <code>Bella (777K / 828K)</code>):</label>
    <textarea id="ownMembersTextarea" style="min-height:220px;" placeholder="Bella (777K / 828K)&#10;TibzOo (756K / 788K)">${esc(existingLines)}</textarea>
    <button class="btn btn-accent" style="margin-top:10px; width:100%;" onclick="saveOwnMembers()">Save & Sort</button>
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
  document.getElementById('membersModalTitle').innerText = '+ New Guild (Opponent)';
  document.getElementById('membersModalBody').innerHTML = `
    <label>Guild Name</label>
    <input type="text" id="newEnemyName" placeholder="e.g. Fairy Tail">
    <label>Server (optional)</label>
    <input type="text" id="newEnemyServer" placeholder="e.g. 83">
    <button class="btn btn-accent" style="margin-top:12px; width:100%;" onclick="createEnemy()">Create</button>
  `;
  document.getElementById('membersModal').classList.add('open');
}

function createEnemy() {
  const name = document.getElementById('newEnemyName').value.trim();
  const server = document.getElementById('newEnemyServer').value.trim();
  if (!name) return alert('Please enter the guild name!');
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
  document.getElementById('membersModalTitle').innerText = `${enemy.name} — Lanes`;
  const toTxt = (arr) => (arr || []).map(p => `${p.name} = ${p.total}`).join('\n');
  document.getElementById('membersModalBody').innerHTML = `
    <div style="font-size:11px; color:var(--muted); margin-bottom:6px;">
      Format: <code>dtronn = 502076</code> (Order is kept exactly as pasted!)
    </div>
    <label>Top Lane</label>
    <textarea id="enTopTxt" placeholder="dtronn = 502076">${esc(toTxt(enemy.top))}</textarea>
    <label>Middle Lane</label>
    <textarea id="enMidTxt" placeholder="kriogen = 767576">${esc(toTxt(enemy.mid))}</textarea>
    <label>Bottom Lane</label>
    <textarea id="enBotTxt" placeholder="Armari = 931095">${esc(toTxt(enemy.bot))}</textarea>
    <button class="btn btn-accent" style="margin-top:10px; width:100%;" onclick="saveEnemyMembers('${enemy.id}')">Save</button>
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
  if (!confirm('Delete this opponent from the current week?')) return;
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
        <span class="card-title">🏆 Round Results</span>
      </div>
      <label>Paste round match results:</label>
      <textarea id="resultsInput" style="min-height:130px;" placeholder="Round 4&#10;Ð3VŁ Chilligans (158) 1 : 2 Fairy Tail (83)&#10;Fearless Raiders (873) 0 : 3 The Family (31)">${esc(state.resultsText)}</textarea>
      <button class="btn btn-accent" style="margin-top:8px; width:100%;" onclick="saveResultsText()">Save Results</button>
    </div>

    <div class="card">
      <div class="card-header">
        <span class="card-title">🔍 Filter Matches</span>
      </div>
      <input type="text" placeholder="Guild name (e.g. Fairy Tail)..." value="${esc(resultsFilter)}" oninput="resultsFilter=this.value; renderResultsListOnly()">
      <div id="resultsPreviewList" style="margin-top:10px;">
        ${filteredHtml || '<div style="font-size:12px; color:var(--muted);">No results to display.</div>'}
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
  }).join('') || '<div style="font-size:12px; color:var(--muted);">No matching results.</div>';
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
        <span class="card-title">📚 Guild History (${state.history.length} guilds)</span>
      </div>
      <input type="text" placeholder="Search by guild name or server number..." value="${esc(historyFilter)}" oninput="historyFilter=this.value; renderHistoryListOnly()">
      <div id="historyListContainer" style="margin-top:10px;">
        ${list.length ? list.map((h, idx) => `
          <div class="player-row">
            <div class="player-info">
              <span><b>${esc(h.name)}</b> ${h.server ? `<span style="color:var(--accent)">(${esc(h.server)})</span>` : ''}</span>
              <span class="player-sub">Last seen: ${esc(h.lastSeenWeek || '-')}</span>
            </div>
            <button class="btn btn-sm btn-danger" onclick="deleteHistoryItem(${idx})">✕</button>
          </div>
        `).join('') : '<div style="font-size:12px; color:var(--muted);">No guilds recorded in database yet.</div>'}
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
        <span class="player-sub">Last seen: ${esc(h.lastSeenWeek || '-')}</span>
      </div>
      <button class="btn btn-sm btn-danger" onclick="deleteHistoryItem(${idx})">✕</button>
    </div>
  `).join('') : '<div style="font-size:12px; color:var(--muted);">No matching guilds.</div>';
}

function deleteHistoryItem(idx) {
  if (!confirm('Remove this guild from History?')) return;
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
let lastSimProposal = null;

function openSimModal(roundKey) {
  const r = state.rounds[roundKey];
  const enemy = state.enemies.find(e => e.id === r.enemyId);
  if (!enemy) {
    alert('Please select an opponent first!');
    return;
  }
  if (state.ownGuild.members.length < 3) {
    alert('Please add your guild members in the Guilds tab first!');
    return;
  }

  document.getElementById('simModal').classList.add('open');
  document.getElementById('simModalBody').innerHTML = `
    <div style="text-align:center; padding:20px; color:var(--accent);">
      ⏳ Running 5,000+ Monte Carlo simulations...
    </div>
  `;

  setTimeout(() => {
    const memberMap = {};
    state.ownGuild.members.forEach(m => memberMap[m.id] = m);

    const currentLineup = {
      top: r.top.map(id => memberMap[id]).filter(Boolean),
      mid: r.mid.map(id => memberMap[id]).filter(Boolean),
      bot: r.bot.map(id => memberMap[id]).filter(Boolean)
    };

    const hasCurrent = (currentLineup.top.length + currentLineup.mid.length + currentLineup.bot.length) > 0;
    const currentStats = hasCurrent ? evaluateLineup(currentLineup, enemy, 2500, false) : null;
    const best = findBest2Plus1Lineup(state.ownGuild.members, enemy);
    lastSimProposal = best ? best.lineup : null;

    const formatLaneText = (title, arr) => {
      const sorted = [...arr].sort((a, b) => a.total - b.total);
      return `=== ${title} (${sorted.length}) ===\n` + sorted.map((m, i) => `${i + 1}. ${m.name} (${fmtK(m.atk)} / ${fmtK(m.def)})`).join('\n');
    };

    const copyableText = best ? [
      formatLaneText('TOP LANE', best.lineup.top),
      formatLaneText('MIDDLE LANE', best.lineup.mid),
      formatLaneText('BOTTOM LANE', best.lineup.bot)
    ].join('\n\n') : '';

    document.getElementById('simModalBody').innerHTML = `
      ${currentStats ? `
        <div class="card" style="background:var(--card-alt); margin-bottom:10px;">
          <div style="font-weight:700; margin-bottom:4px;">📊 Current Lineup Win Chance</div>
          <div style="font-size:20px; font-weight:800; color:${currentStats.winRate >= 50 ? 'var(--win)' : 'var(--lose)'};">
            ${currentStats.winRate.toFixed(1)}%
          </div>
          <div style="font-size:11px; color:var(--muted); margin-top:4px;">
            Top: <b>${currentStats.topRate.toFixed(0)}%</b> | Mid: <b>${currentStats.midRate.toFixed(0)}%</b> | Bot: <b>${currentStats.botRate.toFixed(0)}%</b>
          </div>
        </div>
      ` : ''}

      ${best ? `
        <div class="card" style="background:var(--card-alt); border-color:var(--accent);">
          <div style="font-weight:700; color:var(--accent); margin-bottom:4px;">🏆 Recommended 2+1 Lineup</div>
          <div style="font-size:22px; font-weight:800; color:var(--win);">
            ${best.stats.winRate.toFixed(1)}% <span style="font-size:12px; font-weight:400; color:var(--muted);">(vs known lanes)</span>
          </div>
          <div style="font-size:12px; color:var(--warn); margin-top:2px;">
            🎲 If enemy shuffles lanes: <b>${best.shuffleStats.winRate.toFixed(1)}%</b>
          </div>
          <div style="font-size:11px; color:var(--muted); margin-top:6px;">
            Top: <b>${best.stats.topRate.toFixed(0)}%</b> | Mid: <b>${best.stats.midRate.toFixed(0)}%</b> | Bot: <b>${best.stats.botRate.toFixed(0)}%</b>
          </div>

          <button class="btn btn-accent" style="width:100%; margin-top:10px;" onclick="applySimProposal('${roundKey}')">
            ✅ Apply Lineup to ${roundKey.toUpperCase()}
          </button>

          <label style="margin-top:10px;">Copyable Lineup List:</label>
          <textarea readonly style="min-height:160px; font-size:11px;">${esc(copyableText)}</textarea>
        </div>
      ` : ''}
    `;
  }, 50);
}

function applySimProposal(roundKey) {
  if (!lastSimProposal) return;
  state.rounds[roundKey].top = lastSimProposal.top.map(m => m.id);
  state.rounds[roundKey].mid = lastSimProposal.mid.map(m => m.id);
  state.rounds[roundKey].bot = lastSimProposal.bot.map(m => m.id);
  saveState();
  closeModal('simModal');
  render();
}
