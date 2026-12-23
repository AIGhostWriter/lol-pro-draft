// ============================================================
// PRO DRAFT — Solo Queue Broadcast Overlay (display only)
// Bans & picks come from the real League Client (LCU).
// ============================================================

const $ = (id) => document.getElementById(id);

const POS_LABEL = { top: 'TOP', jungle: 'JUNGLE', middle: 'MID', bottom: 'BOT', utility: 'SUPPORT' };
const LANES = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const LANE_TAGS = {
  top: ['Fighter', 'Tank'],
  jungle: ['Fighter', 'Assassin', 'Tank'],
  middle: ['Mage', 'Assassin'],
  bottom: ['Marksman'],
  utility: ['Support']
};
const SPELL_KEYS = {
  1: 'SummonerBoost', 3: 'SummonerExhaust', 4: 'SummonerFlash', 6: 'SummonerHaste',
  7: 'SummonerHeal', 11: 'SummonerSmite', 12: 'SummonerTeleport', 13: 'SummonerMana',
  14: 'SummonerDot', 21: 'SummonerBarrier', 32: 'SummonerSnowball'
};
const CDRAGON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global';

const state = {
  started: false,
  mode: 'live',
  ddVersion: '15.24.1',
  champs: new Map(),
  champsByKey: new Map(),
  config: { teamBlueName: 'BLUE', teamRedName: 'RED', draftFormat: 'tournament' },
  draftFormat: 'tournament', // 'tournament' | 'soloq'
  simMatch: null,
  bgmMeta: null,
  voEnabled: true,
  customLogos: {},

  lcuConnected: false,
  lcuInChamp: false,
  lastLcuPayload: null,

  session: null,
  gameKey: null,
  view: null,
  seen: new Set(),
  banQueue: [],
  banQueueTimer: null,
  lastLock: null,
  featKey: null,
  splashUrl: null,
  timerKey: null,
  anchor: null,

  sim: null,
  simTimer: null
};

const bgm = new window.TournamentBgmEngine();

// ============================================================
// Asset helpers
// ============================================================
const champ = (id) => state.champs.get(id);
const iconUrl = (c) => `https://ddragon.leagueoflegends.com/cdn/${state.ddVersion}/img/champion/${c.key}.png`;
const spellUrl = (id) => (SPELL_KEYS[id] ? `https://ddragon.leagueoflegends.com/cdn/${state.ddVersion}/img/spell/${SPELL_KEYS[id]}.png` : '');

function skinNum(c, skinId) {
  if (!skinId || Math.floor(skinId / 1000) !== c.id) return 0;
  return skinId % 1000;
}
// Portrait loading art fits tall broadcast cards perfectly
const loadingUrl = (c, skinId) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c.key}_${skinNum(c, skinId)}.jpg`;
const loadingFallback = (c) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c.key}_0.jpg`;
// Wide splash for the featured stage
const wideUrl = (c, skinId) => `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.key}_${skinNum(c, skinId)}.jpg`;
const wideFallback = (c) => `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.key}_0.jpg`;

function brandMarkup(league) {
  if (state.customLogos[league]) return `<img src="${state.customLogos[league]}" alt="${league}" />`;
  const b = window.LEAGUE_BRANDING[league] || window.LEAGUE_BRANDING.LCK;
  return b.svg;
}

function setCrests(league) {
  const html = brandMarkup(league);
  const topEl = $('topCrest');
  if (topEl) topEl.innerHTML = html;
  const coreLeague = $('coreLeagueText');
  if (coreLeague) coreLeague.textContent = (league || 'LCK').toUpperCase();
}

function probeCustomLogos() {
  ['LCK', 'LPL', 'MSI', 'Worlds'].forEach((lg) => {
    const img = new Image();
    img.onload = () => {
      state.customLogos[lg] = img.src;
      if ((document.body.dataset.league || 'LCK') === lg) setCrests(lg);
    };
    img.src = `/logos/${lg}.png`;
  });
}

function playVo(champId, isBan = false) {
  if (!state.voEnabled || !champId) return;
  const folder = isBan ? 'champion-ban-vo' : 'champion-choose-vo';
  // Spawn a separate Audio instance per action so consecutive voices never cut off
  const vo = new Audio(`${CDRAGON}/ko_kr/v1/${folder}/${champId}.ogg`);
  vo.volume = 0.8;
  vo.play().catch(() => {});
}

// ============================================================
// Data loading
// ============================================================
async function loadChampions() {
  try {
    const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json();
    if (Array.isArray(versions) && versions[0]) state.ddVersion = versions[0];
  } catch {}
  $('patchText').textContent = `PATCH ${state.ddVersion.split('.').slice(0, 2).join('.')}`;

  try {
    const [ko, en] = await Promise.all(
      ['ko_KR', 'en_US'].map((l) =>
        fetch(`https://ddragon.leagueoflegends.com/cdn/${state.ddVersion}/data/${l}/champion.json`).then((r) => r.json())
      )
    );
    for (const c of Object.values(en.data)) {
      const k = ko.data[c.id];
      const obj = {
        id: +c.key,
        key: c.id,
        en: c.name,
        ko: k ? k.name : c.name,
        title: k ? k.title : c.title,
        tags: c.tags
      };
      state.champs.set(+c.key, obj);
      state.champsByKey.set(c.id.toLowerCase(), obj);
    }
  } catch (e) {
    console.error('[DDragon] champion load failed', e);
  }
}

function syncMatchBranding() {
  if (state.mode === 'sim' && state.simMatch) {
    $('blueTeamName').textContent = state.simMatch.blueTeam;
    $('redTeamName').textContent = state.simMatch.redTeam;
    $('coreTag').textContent = state.simMatch.event;
  } else {
    $('blueTeamName').textContent = state.config.teamBlueName || 'BLUE';
    $('redTeamName').textContent = state.config.teamRedName || 'RED';
    $('coreTag').textContent = 'DRAFT STAGE';
  }
}

async function loadConfigAndBgm() {
  try {
    const [cfg, meta] = await Promise.all([
      fetch('/api/config').then((r) => r.json()),
      fetch('/api/bgm/list').then((r) => r.json())
    ]);
    state.config = cfg;
    state.bgmMeta = meta;

    syncMatchBranding();
    $('inputBlueName').value = cfg.teamBlueName || 'BLUE';
    $('inputRedName').value = cfg.teamRedName || 'RED';
    $('inputLockfilePath').value = cfg.lockfilePath || '';

    state.draftFormat = cfg.draftFormat === 'soloq' ? 'soloq' : 'tournament';
    updateFormatButtons();

    const enabled = cfg.enabledLeagues || ['LCK', 'LPL', 'MSI', 'Worlds'];
    bgm.setEnabledLeagues(enabled);
    document.querySelectorAll('#bgmLeagueToggles .league-pill').forEach((b) => {
      b.classList.toggle('active', enabled.includes(b.dataset.league));
    });
    bgm.setTracks(meta);
    renderBgmModalLists();
  } catch (e) {
    console.error('[Config] load failed', e);
  }
}

// ============================================================
// HUD construction
// ============================================================
function buildHud() {
  const cardHtml = (i) => `
    <div class="card" data-i="${i}">
      <img class="img" alt="" />
      <div class="shade"></div>
      <div class="me-tag">YOU</div>
      <div class="spells"><img class="sp1" src="" alt="" /><img class="sp2" src="" alt="" /></div>
      <div class="label">
        <div class="pos"></div>
        <div class="cname"></div>
        <div class="pname"></div>
      </div>
      <div class="bar"></div>
    </div>`;
  $('blueSlots').innerHTML = [0, 1, 2, 3, 4].map(cardHtml).join('');
  $('redSlots').innerHTML = [0, 1, 2, 3, 4].map(cardHtml).join('');
}

// ============================================================
// Session -> view model (works for real LCU and preview sim)
// ============================================================
function buildView(s) {
  const myTeam = s.myTeam || [];
  const their = s.theirTeam || [];
  const first = myTeam[0];
  const myBlue = first ? (first.team ? first.team === 1 : first.cellId < 5) : true;
  const blueTeam = myBlue ? myTeam : their;
  let redTeam = myBlue ? their : myTeam;
  // In some queues/patches, LCU returns theirTeam as [] during champ select;
  // reconstruct the 5 enemy slots from actions so the 5 cards always render.
  if (redTeam.length === 0) {
    const myCells = new Set(myTeam.map((p) => p.cellId));
    const enemyCells = [...new Set(actions.map((a) => a.actorCellId).filter((c) => !myCells.has(c)))].sort((a, b) => a - b);
    const base = myTeam[0]?.cellId >= 5 ? 0 : 5;
    redTeam = Array.from({ length: 5 }, (_, i) => ({
      cellId: enemyCells[i] ?? base + i,
      team: myBlue ? 2 : 1,
      assignedPosition: '',
      championId: 0,
      championPickIntent: 0,
      spell1Id: 0,
      spell2Id: 0,
      selectedSkinId: 0
    }));
  }
  const blueCells = new Set(blueTeam.map((p) => p.cellId));
  const redCells = new Set(redTeam.map((p) => p.cellId));
  const isBlueCell = (cell) => (blueCells.has(cell) ? true : redCells.has(cell) ? false : cell < 5);

  const actions = (s.actions || []).flat();
  const active = actions.filter((a) => a.isInProgress && !a.completed);

  const locked = new Map();
  for (const a of actions) if (a.type === 'pick' && a.completed && a.championId > 0) locked.set(a.actorCellId, a.championId);

  // Bans
  const blueBans = [];
  const redBans = [];
  for (const a of actions) {
    if (a.type !== 'ban') continue;
    const arr = isBlueCell(a.actorCellId) ? blueBans : redBans;
    if (a.completed) arr.push({ champId: a.championId, done: true });
    else if (a.isInProgress) arr.push({ champId: a.championId || 0, done: false, active: true });
  }
  const sortBans = (arr) => arr.sort((x, y) => Number(y.done) - Number(x.done));
  sortBans(blueBans);
  sortBans(redBans);
  // Fallback: LCU reveals ban lists here once the ban phase ends
  const revealed = (arr, ids) => {
    if (!arr.some((b) => b.done && b.champId > 0) && Array.isArray(ids) && ids.length) {
      arr.length = 0;
      ids.forEach((id) => arr.push({ champId: id, done: true }));
    }
  };
  revealed(myBlue ? blueBans : redBans, s.bans?.myTeamBans);
  revealed(myBlue ? redBans : blueBans, s.bans?.theirTeamBans);

  const mapPlayer = (p, idx, isAlly) => {
    const act = active.find((a) => a.actorCellId === p.cellId);
    const lockId = locked.get(p.cellId) || 0;
    const finalId = s.timer?.phase === 'FINALIZATION' ? p.championId || 0 : 0;
    const champId = lockId || finalId;
    const hoverId = champId ? 0 : (p.championId || (act && act.type === 'pick' ? act.championId : 0) || p.championPickIntent || 0);
    // Show role directly if provided (e.g., TOP/JUNGLE/MID in tournament), else PICK N
    const roleHint = POS_LABEL[(p.assignedPosition || '').toLowerCase()] || '';
    const pickLabel = roleHint || `PICK ${idx + 1}`;
    return {
      cellId: p.cellId,
      champId,
      hoverId,
      pos: pickLabel,
      name: (p.gameName || p.summonerName || '').trim(),
      isMe: p.cellId === s.localPlayerCellId,
      active: Boolean(act),
      activeType: act ? act.type : null,
      // Only show spells for allies when the client actually provides them; hide for enemies
      s1: isAlly && p.spell1Id > 0 ? p.spell1Id : 0,
      s2: isAlly && p.spell2Id > 0 ? p.spell2Id : 0,
      skinId: p.selectedSkinId || 0
    };
  };

  // Detect SoloQ simultaneous ban format vs Tournament 3+2 format from session actions
  const isSoloqSession = (s.actions?.[0]?.length || 0) > 2;
  $('hud').classList.toggle('format-soloq', isSoloqSession);

  // Phase label: distinguish Phase 1 vs Phase 2 in Tournament Draft
  const doneBans = [...blueBans, ...redBans].filter((b) => b.done).length;
  const donePicks = locked.size;
  const tp = s.timer?.phase;
  let phase = 'PICK';
  if (tp === 'PLANNING') phase = 'PLANNING';
  else if (tp === 'FINALIZATION') phase = 'FINAL';
  else if (active.some((a) => a.type === 'ban')) phase = isSoloqSession ? 'BAN_SOLO' : (doneBans >= 6 ? 'BAN2' : 'BAN1');
  else phase = isSoloqSession ? 'PICK_SOLO' : (donePicks >= 6 ? 'PICK2' : 'PICK1');

  const blueActive = active.some((a) => isBlueCell(a.actorCellId));
  const redActive = active.some((a) => !isBlueCell(a.actorCellId));

  const activeBan = (s.actions || []).flat().find((a) => a.type === 'ban' && a.isInProgress && !a.completed && a.championId > 0);
  const banHover = activeBan ? { champId: activeBan.championId, side: isBlueCell(activeBan.actorCellId) ? 'blue' : 'red' } : null;

  return {
    blue: blueTeam.map((p, idx) => mapPlayer(p, idx, myBlue)),
    red: redTeam.map((p, idx) => mapPlayer(p, idx, !myBlue)),
    blueBans,
    redBans,
    banHover,
    isBlueCell,
    isSoloq: isSoloqSession,
    phase,
    blueActive,
    redActive,
    infinite: Boolean(s.timer?.isInfinite)
  };
}

// ============================================================
// Rendering
// ============================================================
function render(s) {
  const v = buildView(s);
  state.view = v;

  // Detect new pick/ban locks
  const flashCells = new Set();
  const newlyCompletedBans = [];
  for (const a of (s.actions || []).flat()) {
    if (!a.completed || !(a.championId > 0) || state.seen.has(a.id)) continue;
    state.seen.add(a.id);
    const blue = v.isBlueCell(a.actorCellId);
    const team = blue ? v.blue : v.red;
    const p = team.find((x) => x.cellId === a.actorCellId);
    if (a.type === 'pick') {
      // Clear any leftover ban queue once picks begin locking
      clearBanQueue();
      state.lastLock = {
        type: 'pick',
        champId: a.championId,
        side: blue ? 'blue' : 'red',
        pos: p?.pos || '',
        name: p?.name || '',
        skinId: p?.skinId || 0,
        at: performance.now()
      };
      flashCells.add(a.actorCellId);
      playVo(a.championId, false);
    } else if (a.type === 'ban') {
      newlyCompletedBans.push({
        type: 'ban',
        champId: a.championId,
        side: blue ? 'blue' : 'red',
        pos: 'BANNED',
        name: '',
        skinId: 0
      });
    }
  }

  if (newlyCompletedBans.length > 0) {
    if (v.isSoloq) {
      // In SoloQ: wait until all 10 bans are collected, then play ban animations sequentially
      const banGroup = s.actions?.[0] || [];
      const allBansDone = banGroup.length > 0 && banGroup.every((a) => a.completed);
      if (allBansDone) {
        const blueList = v.blueBans.filter((b) => b.done && b.champId > 0).map((b) => ({
          type: 'ban', champId: b.champId, side: 'blue', pos: 'BANNED', name: '', skinId: 0
        }));
        const redList = v.redBans.filter((b) => b.done && b.champId > 0).map((b) => ({
          type: 'ban', champId: b.champId, side: 'red', pos: 'BANNED', name: '', skinId: 0
        }));
        // Interleave Blue & Red bans in order: B1, R1, B2, R2, ...
        const ordered = [];
        const maxLen = Math.max(blueList.length, redList.length);
        for (let i = 0; i < maxLen; i++) {
          if (blueList[i]) ordered.push(blueList[i]);
          if (redList[i]) ordered.push(redList[i]);
        }
        enqueueBanSequence(ordered);
      } else {
        // Hold off until all 10 are collected (don't mark completed bans as seen prematurely)
        for (const a of banGroup) {
          if (a.completed) state.seen.delete(a.id);
        }
      }
    } else {
      // Tournament Draft: play each ban immediately one by one
      const lastBan = newlyCompletedBans[newlyCompletedBans.length - 1];
      state.lastLock = { ...lastBan, at: performance.now() };
      playVo(lastBan.champId, true);
    }
  }

  renderBans('blueBans', v.blueBans);
  renderBans('redBans', v.redBans);
  renderTeam('blueSlots', v.blue, 'blue', flashCells);
  renderTeam('redSlots', v.red, 'red', flashCells);

  const chip = {
    PLANNING: 'INTENT',
    BAN_SOLO: 'BAN PHASE',
    PICK_SOLO: 'PICK PHASE',
    BAN1: 'BAN PHASE 1',
    PICK1: 'PICK PHASE 1',
    BAN2: 'BAN PHASE 2',
    PICK2: 'PICK PHASE 2',
    FINAL: 'FINAL'
  }[v.phase] || 'DRAFT';
  $('phaseChip').textContent = chip;

  // Top layer turn indicators (◀ BLUE PICK / RED BAN ▶)
  const actWord = v.phase.startsWith('BAN') ? 'BAN' : 'PICK';
  $('turnBlue').classList.toggle('active', v.blueActive);
  $('turnRed').classList.toggle('active', v.redActive);
  $('turnBlueText').textContent = v.blueActive ? `BLUE ${actWord}` : 'BLUE';
  $('turnRedText').textContent = v.redActive ? `RED ${actWord}` : 'RED';

  const t = s.timer || {};
  const key = `${t.phase}|${t.adjustedTimeLeftInPhase}|${t.internalNowInEpochMs}`;
  if (key !== state.timerKey) {
    state.timerKey = key;
    state.anchor = {
      left: t.adjustedTimeLeftInPhase || 0,
      total: t.totalTimeInPhase || 30000,
      at: performance.now()
    };
  }
  updateDebugPanel(s);
}

function renderBans(id, bans) {
  let html = '';
  for (let i = 0; i < 5; i++) {
    const b = bans[i];
    const c = b && b.champId > 0 ? champ(b.champId) : null;
    if (!b) { html += '<div class="ban"></div>'; continue; }
    const cls = ['ban', b.done ? 'done' : 'pending', b.active ? 'active' : '', b.done && !c ? 'hidden-ban' : ''].join(' ');
    html += `<div class="${cls}">${c ? `<img src="${iconUrl(c)}" alt="${c.en}" />` : ''}</div>`;
  }
  const el = $(id);
  if (el.dataset.html !== html) {
    el.dataset.html = html;
    el.innerHTML = html;
  }
}

function renderTeam(id, players, side, flashCells) {
  const cards = $(id).children;
  for (let i = 0; i < 5; i++) {
    const el = cards[i];
    const p = players[i];
    if (!p) { resetCard(el, side, i); continue; }

    const showId = p.champId || p.hoverId;
    const c = showId ? champ(showId) : null;
    const key = c ? `${c.id}-${p.champId ? p.skinId : 0}` : '';
    const img = el.querySelector('.img');
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      if (c) {
        img.onerror = () => { img.onerror = null; img.src = loadingFallback(c); };
        img.src = loadingUrl(c, p.champId ? p.skinId : 0);
      } else {
        img.removeAttribute('src');
      }
    }

    el.classList.toggle('has', Boolean(c));
    el.classList.toggle('hover', Boolean(c) && !p.champId);
    el.classList.toggle('locked', Boolean(p.champId));
    el.classList.toggle('active', p.active);
    el.classList.toggle('picking', p.active && p.activeType === 'pick' && !c);
    el.classList.toggle('me', p.isMe);

    el.querySelector('.pos').textContent = p.pos || `PICK ${i + 1}`;
    let name = '';
    if (c) name = c.en;
    else if (p.active && p.activeType === 'pick') name = 'PICKING';
    else if (p.active && p.activeType === 'ban') name = 'BANNING';
    el.querySelector('.cname').textContent = name;
    el.querySelector('.pname').textContent = p.name || (c ? c.ko : '');

    const s1Url = spellUrl(p.s1);
    const s2Url = spellUrl(p.s2);
    el.querySelector('.sp1').src = s1Url;
    el.querySelector('.sp2').src = s2Url;
    el.querySelector('.spells').classList.toggle('hidden', !s1Url && !s2Url);

    if (flashCells.has(p.cellId)) {
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 750);
    }
  }
}

function resetCard(el, side, i) {
  el.dataset.key = '';
  el.querySelector('.img').removeAttribute('src');
  el.className = 'card';
  el.querySelector('.pos').textContent = `PICK ${i + 1}`;
  el.querySelector('.cname').textContent = '';
  el.querySelector('.pname').textContent = '';
  el.querySelector('.sp1').src = '';
  el.querySelector('.sp2').src = '';
}

function renderIdle() {
  clearBanQueue();
  state.view = null;
  state.anchor = null;
  state.lastLock = null;
  renderBans('blueBans', []);
  renderBans('redBans', []);
  [...$('blueSlots').children].forEach((el, i) => resetCard(el, 'blue', i));
  [...$('redSlots').children].forEach((el, i) => resetCard(el, 'red', i));
  $('phaseChip').textContent = 'STANDBY';
  $('turnBlue').classList.remove('active');
  $('turnRed').classList.remove('active');
  $('turnBlueText').textContent = 'BLUE';
  $('turnRedText').textContent = 'RED';
  $('timerNumber').textContent = '--';
  $('timerNumber').classList.remove('urgent');
  $('tLeft').style.width = '50%';
  $('tRight').style.width = '50%';
  $('tLeft').classList.add('idle');
  $('tRight').classList.add('idle');
}

// ============================================================
// Featured stage (big splash / phase hero)
// ============================================================
function computeFeatured() {
  const v = state.view;
  if (!v) {
    const sub = state.mode === 'live' && !state.lcuConnected ? 'LEAGUE CLIENT NOT DETECTED' : 'QUEUE UP IN THE LEAGUE CLIENT';
    return { type: 'phase', title: 'WAITING FOR DRAFT', sub, key: `idle-${sub}` };
  }
  const L = state.lastLock;
  const lockDur = L?.type === 'ban' ? (state.banQueue.length > 0 ? 1100 : 2000) : 4200;
  if (L && performance.now() - L.at < lockDur) return { ...L, key: `L${L.type}-${L.champId}-${L.at}` };

  // In SoloQ simultaneous ban phase, don't spoil individual ban hovers — show collected count until all 10 finish
  if (v.phase === 'BAN_SOLO') {
    const banActs = (state.session?.actions?.[0] || []);
    const doneCnt = banActs.filter((a) => a.completed).length;
    return { type: 'phase', title: 'BAN PHASE', sub: `COLLECTING BANS · ${doneCnt} / ${banActs.length || 10}`, key: `P-BANSOLO-${doneCnt}` };
  }

  if (v.banHover) {
    return { type: 'ban-hover', champId: v.banHover.champId, side: v.banHover.side, pos: 'BANNING', name: '', skinId: 0, key: `BH${v.banHover.champId}` };
  }

  const all = [...v.blue.map((p) => ({ ...p, side: 'blue' })), ...v.red.map((p) => ({ ...p, side: 'red' }))];
  const hov = all.find((p) => p.active && p.activeType === 'pick' && p.hoverId);
  if (hov) return { type: 'hover', champId: hov.hoverId, side: hov.side, pos: hov.pos, name: hov.name, skinId: 0, key: `H${hov.hoverId}` };

  const blueName = state.config.teamBlueName || 'BLUE';
  const redName = state.config.teamRedName || 'RED';
  let title = 'CHAMPION SELECT';
  let sub = '';
  if (v.phase === 'PLANNING') { title = 'DECLARE INTENT'; sub = 'CHAMPION SELECT'; }
  else if (v.phase === 'BAN_SOLO' || v.phase === 'BAN1' || v.phase === 'BAN2') {
    title = v.phase === 'BAN_SOLO' ? 'BAN PHASE' : v.phase === 'BAN1' ? 'BAN PHASE 1' : 'BAN PHASE 2';
    sub = v.blueActive && !v.redActive ? `${blueName} IS BANNING` : v.redActive && !v.blueActive ? `${redName} IS BANNING` : 'BOTH TEAMS ARE BANNING';
  } else if (v.phase === 'PICK_SOLO' || v.phase === 'PICK1' || v.phase === 'PICK2') {
    title = v.phase === 'PICK_SOLO' ? 'PICK PHASE' : v.phase === 'PICK1' ? 'PICK PHASE 1' : 'PICK PHASE 2';
    sub = v.blueActive && !v.redActive ? `${blueName} IS ON THE CLOCK` : v.redActive && !v.blueActive ? `${redName} IS ON THE CLOCK` : 'DRAFT IN PROGRESS';
  } else if (v.phase === 'FINAL') { title = 'READY FOR BATTLE'; sub = 'GOOD LUCK · HAVE FUN'; }
  return { type: 'phase', title, sub, key: `P-${title}-${sub}` };
}

function playBanSplit(url, fallback) {
  const wrap = $('banSplit');
  const imgL = $('banImgLeft');
  const imgR = $('banImgRight');
  clearSplash();

  const applySrc = (src) => {
    imgL.src = src;
    imgR.src = src;
    wrap.classList.remove('hidden', 'play');
    void wrap.offsetWidth;
    wrap.classList.add('play');
  };

  const probe = new Image();
  probe.onerror = () => { if (fallback) applySrc(fallback); };
  probe.onload = () => applySrc(url);
  probe.src = url;
}

function hideBanSplit() {
  const wrap = $('banSplit');
  wrap.classList.add('hidden');
  wrap.classList.remove('play');
}

function applyFeatured(f) {
  if (f.key === state.featKey) return;
  state.featKey = f.key;
  const stage = $('stage');

  const c = f.champId ? champ(f.champId) : null;
  if ((f.type === 'lock' || f.type === 'pick' || f.type === 'hover' || f.type === 'ban' || f.type === 'ban-hover') && c) {
    stage.classList.remove('mode-phase');
    stage.classList.add('mode-feature');

    if (f.type === 'ban') {
      playBanSplit(wideUrl(c, 0), wideFallback(c));
    } else {
      hideBanSplit();
      // Keep full color during ban deliberation too, only dim pick hovers
      $('featSplash').classList.toggle('hovering', f.type === 'hover');
      showSplash(wideUrl(c, f.skinId), wideFallback(c), f.side);
    }

    const ft = $('featText');
    ft.className = `feat-text side-${f.side}`;
    const stamp = $('featStamp');
    stamp.textContent = f.type === 'ban' ? 'BANNED' : f.type === 'ban-hover' ? 'BANNING' : f.type === 'lock' ? 'LOCKED IN' : 'PICKING';
    stamp.className = `feat-stamp ${f.type === 'ban' ? 'ban' : f.type === 'lock' ? 'lock' : 'hover'}`;
    const team = f.side === 'blue'
      ? (state.simMatch && state.mode === 'sim' ? state.simMatch.blueTeam : state.config.teamBlueName || 'BLUE')
      : (state.simMatch && state.mode === 'sim' ? state.simMatch.redTeam : state.config.teamRedName || 'RED');
    $('featTag').textContent = (f.type === 'ban' || f.type === 'ban-hover') ? team : [team, f.pos].filter(Boolean).join(' · ');
    $('featName').textContent = c.en;
    $('featSub').textContent = `${c.ko} · ${c.title}${f.name ? `   |   ${f.name}` : ''}`;
    ft.classList.remove('pop');
    void ft.offsetWidth;
    ft.classList.add('pop');
  } else {
    hideBanSplit();
    stage.classList.add('mode-phase');
    stage.classList.remove('mode-feature');
    clearSplash();
    $('phaseTitle').textContent = f.title || 'CHAMPION SELECT';
    $('phaseSub').textContent = f.sub || '';
  }
}

function showSplash(url, fallback, side) {
  const wrap = $('featSplash');
  if (state.splashUrl === url) return;
  state.splashUrl = url;
  const img = new Image();
  img.className = `feat-img ${side}`;
  img.alt = '';
  let triedFallback = false;
  img.onerror = () => {
    if (!triedFallback && fallback) { triedFallback = true; img.src = fallback; }
  };
  img.onload = () => {
    if (state.splashUrl !== url) return;
    [...wrap.children].forEach((o) => {
      o.classList.add('out');
      setTimeout(() => o.remove(), 800);
    });
    wrap.appendChild(img);
    requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('in')));
  };
  img.src = url;
}

function clearSplash() {
  state.splashUrl = null;
  [...$('featSplash').children].forEach((o) => {
    o.classList.add('out');
    setTimeout(() => o.remove(), 800);
  });
}

// ============================================================
// Frame loop: smooth timer interpolation + featured updates
// ============================================================
let lastTimerText = '';
let lastFeatCheck = 0;
function frame(now) {
  const a = state.anchor;
  const v = state.view;
  if (a && v) {
    const left = Math.max(0, a.left - (now - a.at));
    const sec = Math.ceil(left / 1000);
    const text = v.infinite ? '--' : String(sec).padStart(2, '0');
    if (text !== lastTimerText) {
      lastTimerText = text;
      $('timerNumber').textContent = text;
      $('timerNumber').classList.toggle('urgent', !v.infinite && sec <= 5 && sec > 0);
    }
    const ratio = a.total > 0 ? Math.min(1, left / a.total) : 0;
    const pct = `${(ratio * 50).toFixed(2)}%`;
    const both = !v.blueActive && !v.redActive;
    $('tLeft').style.width = v.blueActive || both ? pct : '50%';
    $('tRight').style.width = v.redActive || both ? pct : '50%';
    $('tLeft').classList.toggle('idle', !v.blueActive && !both);
    $('tRight').classList.toggle('idle', !v.redActive && !both);
  }
  if (now - lastFeatCheck > 200) {
    lastFeatCheck = now;
    applyFeatured(computeFeatured());
  }
  requestAnimationFrame(frame);
}

// ============================================================
// Session handling (live + preview)
// ============================================================
function sessionKey(s) {
  return s.gameId ? `g${s.gameId}` : s.chatDetails?.multiUserChatId || s.chatDetails?.chatRoomName || 'cs';
}

function clearBanQueue() {
  state.banQueue = [];
  if (state.banQueueTimer) {
    clearTimeout(state.banQueueTimer);
    state.banQueueTimer = null;
  }
}

function enqueueBanSequence(items) {
  clearBanQueue();
  if (!items || items.length === 0) return;
  state.banQueue = [...items];
  const stepNext = () => {
    if (state.banQueue.length === 0) {
      state.banQueueTimer = null;
      return;
    }
    const next = state.banQueue.shift();
    state.lastLock = { ...next, at: performance.now() };
    playVo(next.champId, true);
    state.banQueueTimer = setTimeout(stepNext, 1050);
  };
  stepNext();
}

function onSession(s) {
  const key = sessionKey(s);
  const isNew = key !== state.gameKey;
  state.session = s;
  if (isNew) {
    clearBanQueue();
    state.gameKey = key;
    state.lastLock = null;
    // Seed already-completed actions so joining mid-draft doesn't spam VO
    state.seen = new Set((s.actions || []).flat().filter((a) => a.completed).map((a) => a.id));
    if (state.started) startShow();
  }
  render(s);
}

let pendingIntroTrack = null;

function startShow() {
  bgm.stop();
  const track = bgm.pickRandomTrack(true);
  pendingIntroTrack = track || null;
  playIntro(track?.league || 'LCK', track);
}

function handleLcuPayload(p) {
  state.lcuConnected = p.connected;
  state.lcuInChamp = p.inChampSelect;
  if (state.mode !== 'live') return updateStatus();

  if (p.inChampSelect && p.session) {
    onSession(p.session);
  } else if (state.session) {
    state.session = null;
    state.gameKey = null;
    bgm.fadeOutAndStop(1200);
    renderIdle();
  }
  updateStatus();
}

function connectLcu() {
  const es = new EventSource('/api/lcu/stream');
  es.onmessage = (ev) => {
    const p = JSON.parse(ev.data);
    state.lastLcuPayload = p;
    handleLcuPayload(p);
  };
}

function updateStatus() {
  const dot = $('lcuDot');
  const txt = $('lcuStatusText');
  if (state.mode === 'sim') {
    dot.className = 'status-dot sim';
    txt.textContent = '미리보기 (가상 밴픽)';
  } else if (state.lcuConnected) {
    dot.className = 'status-dot online';
    txt.textContent = state.lcuInChamp ? 'LCU 연결 · 밴픽 중계 중' : 'LCU 연결 · 챔피언 선택 대기';
  } else {
    dot.className = 'status-dot offline';
    txt.textContent = '롤 클라이언트 미연결';
  }
}

function setMode(mode) {
  stopSim();
  state.mode = mode;
  state.session = null;
  state.gameKey = null;
  $('btnLiveMode').classList.toggle('active', mode === 'live');
  $('btnSimMode').classList.toggle('active', mode === 'sim');
  $('btnSimRestart').classList.toggle('hidden', mode !== 'sim');
  renderIdle();
  if (mode === 'live') {
    state.simMatch = null;
    syncMatchBranding();
    bgm.pause();
    if (state.lastLcuPayload) handleLcuPayload(state.lastLcuPayload);
  } else {
    startSim();
  }
  updateStatus();
}

// ============================================================
// Preview simulator (real Worlds/LCK pro match drafts)
// ============================================================
function stopSim() {
  if (state.simTimer) clearInterval(state.simTimer);
  state.simTimer = null;
  state.sim = null;
}

function champIdByKey(key) {
  if (!key) return 0;
  return state.champsByKey.get(key.toLowerCase())?.id || 0;
}

function updateFormatButtons() {
  $('btnFormatTourney').classList.toggle('active', state.draftFormat === 'tournament');
  $('btnFormatSolo').classList.toggle('active', state.draftFormat === 'soloq');
  $('hud').classList.toggle('format-soloq', state.draftFormat === 'soloq');
}

async function setDraftFormat(fmt) {
  state.draftFormat = fmt === 'soloq' ? 'soloq' : 'tournament';
  updateFormatButtons();
  await postConfig({ draftFormat: state.draftFormat });
  if (state.mode === 'sim') startSim();
}

function startSim() {
  stopSim();
  if (state.draftFormat === 'soloq') {
    startSoloqSim();
  } else {
    startTournamentSim();
  }
}

function startSoloqSim() {
  state.simMatch = null;
  syncMatchBranding();
  $('coreTag').textContent = 'RANKED SOLO / DUO';

  const mk = (base, team, isEnemy) => LANES.map((lane, i) => ({
    cellId: base + i,
    team,
    assignedPosition: isEnemy ? '' : lane,
    _simLane: lane,
    championId: 0,
    championPickIntent: 0,
    spell1Id: 0,
    spell2Id: 0,
    selectedSkinId: 0,
    gameName: ''
  }));
  const meBlue = Math.random() < 0.5;
  const blue = mk(0, 1, !meBlue);
  const red = mk(5, 2, meBlue);
  const local = (meBlue ? 0 : 5) + Math.floor(Math.random() * 5);

  let id = 1;
  const banGroup = Array.from({ length: 10 }, (_, c) => ({ id: id++, actorCellId: c, championId: 0, type: 'ban', completed: false, isInProgress: false }));
  const waves = [[0], [5, 6], [1, 2], [7, 8], [3, 4], [9]];
  const pickGroups = waves.map((cells) => cells.map((c) => ({ id: id++, actorCellId: c, championId: 0, type: 'pick', completed: false, isInProgress: false })));

  const s = {
    gameId: Date.now(),
    localPlayerCellId: local,
    myTeam: meBlue ? blue : red,
    theirTeam: meBlue ? red : blue,
    actions: [banGroup, ...pickGroups],
    bans: { myTeamBans: [], theirTeamBans: [] },
    timer: { phase: 'BAN_PICK', adjustedTimeLeftInPhase: 30000, totalTimeInPhase: 30000, internalNowInEpochMs: Date.now(), isInfinite: false }
  };

  state.sim = { s, gi: -1, groupStart: 0, plans: new Map(), finalStart: 0, all: [...blue, ...red], isSoloq: true };
  state.gameKey = null;
  onSession(s);
  setTimeout(() => { if (state.sim && state.sim.s === s) nextSimGroup(); }, 3900);
  state.simTimer = setInterval(tickSim, 200);
}

function startTournamentSim() {
  stopSim();
  const matches = window.PRO_MATCHES || [];
  let pool = matches;
  if (state.simMatch && matches.length > 1) {
    pool = matches.filter((m) => m.id !== state.simMatch.id);
  }
  const match = pool[Math.floor(Math.random() * pool.length)];
  state.simMatch = match || null;
  syncMatchBranding();

  const spells = (lane) => (lane === 'jungle' ? [11, 4] : lane === 'top' ? [12, 4] : lane === 'bottom' ? [7, 4] : lane === 'utility' ? [3, 4] : [14, 4]);
  const mk = (base, team, players) => LANES.map((lane, i) => ({
    cellId: base + i,
    team,
    assignedPosition: players?.[i]?.lane || lane,
    _simLane: players?.[i]?.lane || lane,
    championId: 0,
    championPickIntent: 0,
    spell1Id: spells(lane)[0],
    spell2Id: spells(lane)[1],
    selectedSkinId: 0,
    gameName: players?.[i]?.name || `${team === 1 ? 'BLUE' : 'RED'} ${i + 1}`
  }));
  const blue = mk(0, 1, match?.bluePlayers);
  const red = mk(5, 2, match?.redPlayers);

  let id = 1;
  const tournamentActions = match
    ? match.actions.map((grp) =>
        grp.map((item) => ({
          id: id++,
          actorCellId: item.cell,
          championId: 0,
          type: item.type,
          _targetChampId: champIdByKey(item.key),
          completed: false,
          isInProgress: false
        }))
      )
    : [];

  const s = {
    gameId: Date.now(),
    localPlayerCellId: -1,
    myTeam: blue,
    theirTeam: red,
    actions: tournamentActions,
    bans: { myTeamBans: [], theirTeamBans: [] },
    timer: { phase: 'BAN_PICK', adjustedTimeLeftInPhase: 30000, totalTimeInPhase: 30000, internalNowInEpochMs: Date.now(), isInfinite: false }
  };

  state.sim = { s, gi: -1, groupStart: 0, plans: new Map(), finalStart: 0, all: [...blue, ...red] };
  state.gameKey = null;
  onSession(s);
  setTimeout(() => { if (state.sim && state.sim.s === s) nextSimGroup(); }, 3900);
  state.simTimer = setInterval(tickSim, 200);
}

function simUsed() {
  const used = new Set();
  for (const a of state.sim.s.actions.flat()) if (a.championId) used.add(a.championId);
  for (const plan of state.sim.plans.values()) if (plan.finalChamp) used.add(plan.finalChamp);
  return used;
}

function simPickPool(lane, isBan, excludeSet) {
  let pool = [...state.champs.values()].filter((c) => !excludeSet.has(c.id) && (isBan || !lane || c.tags.some((t) => LANE_TAGS[lane].includes(t))));
  if (!pool.length) pool = [...state.champs.values()].filter((c) => !excludeSet.has(c.id));
  return pool;
}

function nextSimGroup() {
  const sim = state.sim;
  sim.gi++;
  const group = sim.s.actions[sim.gi];
  if (!group) {
    sim.s.timer = { phase: 'FINALIZATION', adjustedTimeLeftInPhase: 30000, totalTimeInPhase: 30000, internalNowInEpochMs: Date.now(), isInfinite: false };
    sim.finalStart = performance.now();
    return;
  }
  sim.groupStart = performance.now();
  sim.plans.clear();

  // Deliberate across 0..2 decoy hovers, then lock in the actual pro-match champion!
  const reserved = simUsed();
  // Also reserve all future scripted picks/bans in this match so decoys never steal them
  for (const actItem of sim.s.actions.flat()) {
    if (actItem._targetChampId) reserved.add(actItem._targetChampId);
  }
  for (const a of group) {
    a.isInProgress = true;
    const isBan = a.type === 'ban';
    const player = sim.all.find((p) => p.cellId === a.actorCellId);
    const pool = simPickPool(player?._simLane || player?.assignedPosition, isBan, reserved);

    const decoyCount = Math.floor(Math.random() * 3); // 0..2 decoy thoughts before final pro pick/ban
    const candidates = [];
    for (let k = 0; k < decoyCount && pool.length > 0; k++) {
      const idx = Math.floor(Math.random() * pool.length);
      const picked = pool.splice(idx, 1)[0];
      candidates.push(picked.id);
    }
    const finalChamp = a._targetChampId || (pool[0]?.id || 103);
    candidates.push(finalChamp);
    reserved.add(finalChamp);

    let cursor = isBan ? 1500 + Math.random() * 1300 : 1400 + Math.random() * 1200;
    const hovers = [];
    for (let k = 0; k < candidates.length; k++) {
      hovers.push({ at: cursor, champ: candidates[k], done: false });
      cursor += isBan ? 1700 + Math.random() * 1100 : 1800 + Math.random() * 1200;
    }
    const lockAt = Math.min(28000, cursor + (isBan ? 1300 + Math.random() * 1000 : 1400 + Math.random() * 1100));
    sim.plans.set(a.id, { hovers, finalChamp, lockAt });
  }
}

function tickSim() {
  const sim = state.sim;
  if (!sim) return;
  const s = sim.s;
  const now = performance.now();

  if (s.timer.phase === 'FINALIZATION') {
    const left = Math.max(0, 30000 - (now - sim.finalStart));
    s.timer.adjustedTimeLeftInPhase = left;
    s.timer.internalNowInEpochMs = Date.now();
    if (left === 0) {
      stopSim();
      bgm.fadeOutAndStop(1400);
    }
    onSession(s);
    return;
  }

  const group = s.actions[sim.gi];
  if (group && sim.groupStart !== Infinity) {
    const elapsed = now - sim.groupStart;
    const localTeamCells = new Set(s.myTeam.map((p) => p.cellId));
    for (const a of group) {
      if (a.completed) continue;
      const plan = sim.plans.get(a.id);
      if (!plan) continue;
      const player = sim.all.find((p) => p.cellId === a.actorCellId);

      // In SoloQ mode, enemy hovers remain hidden; in Tournament mode, both sides are visible
      const showHover = !sim.isSoloq || localTeamCells.has(a.actorCellId);
      for (const h of plan.hovers) {
        if (!h.done && elapsed >= h.at) {
          h.done = true;
          if (showHover) {
            a.championId = h.champ;
            if (a.type === 'pick') player.championId = h.champ;
          }
        }
      }

      if (plan.finalChamp && elapsed >= plan.lockAt) {
        const hideEnemyBan = sim.isSoloq && a.type === 'ban' && !localTeamCells.has(a.actorCellId);
        a.championId = hideEnemyBan ? 0 : plan.finalChamp;
        a.completed = true;
        a.isInProgress = false;
        if (a.type === 'pick') player.championId = plan.finalChamp;
      }
    }
    s.timer.adjustedTimeLeftInPhase = Math.max(0, 30000 - elapsed);
    s.timer.internalNowInEpochMs = Date.now();
    if (group.every((a) => a.completed)) {
      let delayMs = 650;
      if (sim.isSoloq && sim.gi === 0) {
        for (const a of group) {
          if (a.type === 'ban' && a.championId === 0) {
            const plan = sim.plans.get(a.id);
            if (plan?.finalChamp) a.championId = plan.finalChamp;
          }
        }
        // Give time for all 10 SoloQ bans to animate sequentially before Pick 1 starts
        delayMs = 11200;
      }
      s.timer.adjustedTimeLeftInPhase = 30000;
      sim.groupStart = Infinity;
      setTimeout(() => { if (state.sim === sim) nextSimGroup(); }, delayMs);
    }
  }
  onSession(s);
}

// ============================================================
// Cinematic intro: slogan -> league logo -> logo flies into HUD
// ============================================================
let introTimers = [];
const T = (ms, fn) => introTimers.push(setTimeout(fn, ms));

function layoutRect(el) {
  let x = 0;
  let y = 0;
  let n = el;
  while (n) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function finishIntro() {
  introTimers.forEach(clearTimeout);
  introTimers = [];
  if (pendingIntroTrack) {
    const t = pendingIntroTrack;
    pendingIntroTrack = null;
    bgm.playTrack(t);
  }
  $('intro').className = 'intro hidden';
  const logo = $('introLogo');
  logo.className = 'intro-logo crest';
  logo.style.transform = '';
  document.body.classList.remove('pre-intro', 'intro-running');
}

function playIntro(league, trackForLogoReveal = null) {
  introTimers.forEach(clearTimeout);
  introTimers = [];
  $('settingsModal').classList.add('hidden');
  pendingIntroTrack = trackForLogoReveal;

  const brand = window.LEAGUE_BRANDING[league] || window.LEAGUE_BRANDING.LCK;
  document.body.dataset.league = league;
  setCrests(league);

  const pool = window.LEAGUE_SLOGANS?.[league] || window.LEAGUE_SLOGANS?.Worlds || [{ text: 'MAKE SOME NOISE', sub: 'CHAMPION SELECT' }];
  const picked = pool[Math.floor(Math.random() * pool.length)];
  $('introKicker').textContent = `${picked.sub} · DRAFT STAGE`;
  $('introSlogan').innerHTML = picked.text
    .split(/\s+/)
    .map((w, i) => `<span class="slogan-mask"><span class="slogan-word" style="--wi:${i}">${w}</span></span>`)
    .join('');
  $('introSub').textContent = brand.subtitle;

  const logo = $('introLogo');
  logo.innerHTML = brandMarkup(league);
  const intro = $('intro');
  intro.className = 'intro';
  document.body.classList.add('pre-intro', 'intro-running');
  void intro.offsetWidth;
  intro.classList.add('s1');

  T(1500, () => {
    intro.classList.add('s2');
    logo.classList.add('in');
    // Start BGM right when the league icon appears!
    if (pendingIntroTrack) {
      const t = pendingIntroTrack;
      pendingIntroTrack = null;
      bgm.playTrack(t);
    }
  });

  T(2500, () => {
    intro.classList.add('s3');
    const r = layoutRect($('topCrest'));
    const dx = r.x + r.w / 2 - window.innerWidth / 2;
    const dy = r.y + r.h / 2 - window.innerHeight / 2;
    const sc = r.w / logo.offsetWidth;
    logo.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${sc})`;
    document.body.classList.remove('pre-intro');
  });

  T(3450, () => {
    document.body.classList.remove('intro-running');
    intro.classList.add('done');
    logo.classList.add('gone');
  });

  T(3900, finishIntro);
}

// ============================================================
// UI events
// ============================================================
let dockTimer = null;
function pokeDock() {
  document.body.classList.add('show-dock');
  clearTimeout(dockTimer);
  dockTimer = setTimeout(() => {
    if (!$('dock').matches(':hover')) document.body.classList.remove('show-dock');
  }, 2500);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

function bindEvents() {
  $('startGate').addEventListener('click', () => {
    state.started = true;
    $('startGate').classList.add('hidden');
    if (state.session) startShow();
    pokeDock();
  });

  document.addEventListener('mousemove', (e) => { if (e.clientY < 90) pokeDock(); });
  $('dock').addEventListener('mouseleave', () => pokeDock());

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      setMode('sim');
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'f') toggleFullscreen();
    if (k === 'i') {
      bgm.stop();
      const track = bgm.currentTrack || bgm.pickRandomTrack(false);
      playIntro(track?.league || document.body.dataset.league || 'LCK', track);
    }
    if (k === 's') setMode('sim');
    if (k === 'l') setMode('live');
    if (k === 'h') document.body.classList.toggle('show-dock');
    if (k === 'd') toggleDebugPanel();
  });

  $('intro').addEventListener('click', finishIntro);
  $('btnLiveMode').addEventListener('click', () => setMode('live'));
  $('btnSimMode').addEventListener('click', () => setMode('sim'));
  $('btnSimRestart').addEventListener('click', () => setMode('sim'));
  $('btnFormatTourney').addEventListener('click', () => setDraftFormat('tournament'));
  $('btnFormatSolo').addEventListener('click', () => setDraftFormat('soloq'));
  $('btnDebugToggle').addEventListener('click', () => toggleDebugPanel());
  $('btnCloseDebug').addEventListener('click', () => toggleDebugPanel(false));
  $('btnReplayIntro').addEventListener('click', () => {
    bgm.stop();
    const track = bgm.currentTrack || bgm.pickRandomTrack(false);
    playIntro(track?.league || document.body.dataset.league || 'LCK', track);
  });
  $('btnFullscreen').addEventListener('click', toggleFullscreen);

  document.querySelectorAll('.dbg-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.dbg-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isSteps = tab.dataset.tab === 'steps';
      $('dbgTabSteps').classList.toggle('hidden', !isSteps);
      $('dbgTabJson').classList.toggle('hidden', isSteps);
      if (!isSteps && state.session) {
        $('dbgJsonEditor').value = JSON.stringify(state.session, null, 2);
      }
    });
  });

  $('dbgStepBtns').addEventListener('click', (e) => {
    const btn = e.target.closest('.dbg-btn');
    if (btn?.dataset.step) injectDebugStep(btn.dataset.step);
  });

  $('btnDbgPull').addEventListener('click', () => {
    $('dbgJsonError').classList.add('hidden');
    if (state.session) $('dbgJsonEditor').value = JSON.stringify(state.session, null, 2);
  });

  $('btnDbgInject').addEventListener('click', () => {
    const errEl = $('dbgJsonError');
    errEl.classList.add('hidden');
    try {
      const parsed = JSON.parse($('dbgJsonEditor').value);
      stopSim();
      state.mode = 'sim';
      $('btnLiveMode').classList.remove('active');
      $('btnSimMode').classList.add('active');
      $('btnSimRestart').classList.remove('hidden');
      updateStatus();
      state.gameKey = sessionKey(parsed);
      onSession(parsed);
    } catch (err) {
      errEl.textContent = `JSON 오류: ${err.message}`;
      errEl.classList.remove('hidden');
    }
  });

  bgm.onTrackChange = (track, playing) => {
    if (!track) return;
    $('bgmLeagueBadge').textContent = track.league;
    $('bgmTrackTitle').textContent = track.title;
    $('npText').textContent = `♪ NOW PLAYING · ${track.league.toUpperCase()} · ${track.title}`;
    $('btnBgmPlay').textContent = playing ? '⏸' : '▶';
    $('eqBars').classList.toggle('playing', playing);
    setCrests(track.league);
  };
  $('btnBgmPlay').addEventListener('click', () => bgm.togglePlayPause());
  $('btnBgmRandom').addEventListener('click', () => bgm.playRandom());
  $('bgmVolume').addEventListener('input', (e) => bgm.setVolume(Number(e.target.value) / 100));
  $('btnVoToggle').addEventListener('click', () => {
    state.voEnabled = !state.voEnabled;
    $('btnVoToggle').classList.toggle('active', state.voEnabled);
    $('btnVoToggle').textContent = state.voEnabled ? '🔊' : '🔇';
  });

  $('bgmLeagueToggles').addEventListener('click', async (e) => {
    const pill = e.target.closest('.league-pill');
    if (!pill) return;
    pill.classList.toggle('active');
    const enabled = [...document.querySelectorAll('#bgmLeagueToggles .league-pill.active')].map((p) => p.dataset.league);
    if (!enabled.length) { pill.classList.add('active'); return; }
    bgm.setEnabledLeagues(enabled);
    await postConfig({ enabledLeagues: enabled });
  });

  // Settings modal
  $('btnSettings').addEventListener('click', () => { loadConfigAndBgm(); $('settingsModal').classList.remove('hidden'); });
  $('btnCloseModal').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
  $('btnOpenBgmFolder').addEventListener('click', () => fetch('/api/bgm/open-folder', { method: 'POST' }));
  $('btnRefreshBgm').addEventListener('click', loadConfigAndBgm);

  $('btnAddYtTrack').addEventListener('click', async () => {
    const league = $('ytLeagueSelect').value;
    const title = $('ytTitleInput').value.trim() || `${league} Champ Select BGM`;
    const ytId = extractYouTubeId($('ytUrlInput').value.trim());
    if (!ytId) { alert('올바른 YouTube URL 또는 11자리 영상 ID를 입력해 주세요.'); return; }
    const tracks = [...(state.config.youtubeTracks || []).filter((t) => t.youtubeId), { id: `yt-${Date.now()}`, league, title, youtubeId: ytId }];
    await postConfig({ youtubeTracks: tracks });
    $('ytTitleInput').value = '';
    $('ytUrlInput').value = '';
    await loadConfigAndBgm();
  });

  $('btnSaveSettings').addEventListener('click', async () => {
    await postConfig({
      teamBlueName: $('inputBlueName').value.trim() || 'BLUE',
      teamRedName: $('inputRedName').value.trim() || 'RED',
      lockfilePath: $('inputLockfilePath').value.trim()
    });
    await loadConfigAndBgm();
    state.featKey = null;
    $('settingsModal').classList.add('hidden');
  });
}

function postConfig(body) {
  return fetch('/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function extractYouTubeId(input) {
  if (!input) return null;
  if (/^[\w-]{11}$/.test(input)) return input;
  const m = input.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return m ? m[1] : null;
}

function renderBgmModalLists() {
  if (!state.bgmMeta) return;
  $('bgmDirPath').textContent = state.bgmMeta.bgmDir;
  const local = state.bgmMeta.localTracks || [];
  $('localTracksList').innerHTML = local.length
    ? local.map((t) => `<div class="track-item"><span><strong>[${t.league}]</strong> ${t.title}</span><button class="btn-secondary" onclick="window._previewLocal('${encodeURIComponent(t.id)}')">▶ 재생</button></div>`).join('')
    : '<div class="track-item"><span>아직 로컬 파일이 없습니다. [📂 폴더 열기]로 리그별 폴더에 MP3를 넣어주세요. (없으면 내장 신스 BGM 재생)</span></div>';

  const yt = (state.config.youtubeTracks || []).filter((t) => t.youtubeId);
  $('ytTracksList').innerHTML = yt.length
    ? yt.map((t) => `<div class="track-item"><span><strong>[${t.league}]</strong> ${t.title} (${t.youtubeId})</span><button class="del-btn" onclick="window._delYt('${t.id}')">삭제</button></div>`).join('')
    : '<div class="track-item"><span>등록된 YouTube 트랙이 없습니다.</span></div>';
}

window._previewLocal = (encId) => {
  const id = decodeURIComponent(encId);
  const t = state.bgmMeta?.localTracks.find((x) => x.id === id);
  if (t) bgm.playTrack(t);
};
window._delYt = async (id) => {
  await postConfig({ youtubeTracks: (state.config.youtubeTracks || []).filter((t) => t.id !== id) });
  await loadConfigAndBgm();
};

// ============================================================
// Debugger Panel (LCU Session Inspector & Step Injector)
// ============================================================
function toggleDebugPanel(force) {
  const panel = $('debugPanel');
  const open = typeof force === 'boolean' ? force : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  $('btnDebugToggle').classList.toggle('active', open);
  if (open && state.session) {
    updateDebugPanel(state.session);
    $('dbgJsonEditor').value = JSON.stringify(state.session, null, 2);
  }
}

function updateDebugPanel(s) {
  const panel = $('debugPanel');
  if (!panel || panel.classList.contains('hidden') || !s) return;

  const tl = $('dbgTimeline');
  tl.innerHTML = (s.actions || []).map((grp, i) => {
    const active = grp.some((a) => a.isInProgress && !a.completed);
    const done = grp.length > 0 && grp.every((a) => a.completed);
    const first = grp[0];
    const kind = first?.type === 'ban' ? 'BAN' : 'PICK';
    const side = first ? (first.actorCellId < 5 ? 'BLUE' : 'RED') : '';
    const summary = grp.map((a) => {
      const c = a.championId > 0 ? champ(a.championId)?.en || a.championId : '?';
      return `${a.actorCellId}:${c}`;
    }).join(' ');
    const cls = active ? 'active' : done ? 'done' : '';
    const status = active ? 'IN PROGRESS' : done ? 'DONE' : 'PENDING';
    return `<div class="dbg-row ${cls}"><span>#${i + 1} ${side} ${kind} (${status})</span><span>${summary.slice(0, 24)}</span></div>`;
  }).join('');

  if (!$('dbgTabJson').classList.contains('hidden') && document.activeElement !== $('dbgJsonEditor')) {
    $('dbgJsonEditor').value = JSON.stringify(s, null, 2);
  }
}

function injectDebugStep(step) {
  stopSim();
  state.mode = 'sim';
  $('btnLiveMode').classList.remove('active');
  $('btnSimMode').classList.add('active');
  $('btnSimRestart').classList.remove('hidden');
  updateStatus();

  const B_PICKS = [266, 64, 103, 222, 412];
  const R_PICKS = [897, 234, 268, 145, 111];
  const B_BANS = [157, 238, 122, 555, 777];
  const R_BANS = [91, 84, 119, 350, 25];

  const stepOrder = ['ban1', 'b1', 'r12', 'b23', 'r3', 'ban2', 'r4', 'b45', 'r5', 'final'];
  const idx = stepOrder.indexOf(step);

  const myTeam = LANES.map((lane, i) => ({
    cellId: i,
    team: 1,
    assignedPosition: lane,
    championId: 0,
    championPickIntent: 0,
    spell1Id: lane === 'jungle' ? 11 : 4,
    spell2Id: lane === 'top' ? 12 : lane === 'bottom' ? 7 : 14,
    selectedSkinId: B_PICKS[i] * 1000,
    gameName: `BLUE_${i + 1}`
  }));

  const theirTeam = LANES.map((lane, i) => ({
    cellId: 5 + i,
    team: 2,
    assignedPosition: lane,
    championId: 0,
    championPickIntent: 0,
    spell1Id: 0,
    spell2Id: 0,
    selectedSkinId: R_PICKS[i] * 1000,
    gameName: `RED_${i + 1}`
  }));

  let id = 1;
  // Phase 1 Bans (B, R, B, R, B, R) -> stepIdx 0
  const ban1Defs = [
    { cell: 0, champ: B_BANS[0] }, { cell: 5, champ: R_BANS[0] },
    { cell: 1, champ: B_BANS[1] }, { cell: 6, champ: R_BANS[1] },
    { cell: 2, champ: B_BANS[2] }, { cell: 7, champ: R_BANS[2] }
  ];
  const ban1Groups = ban1Defs.map((b, bi) => [{
    id: id++,
    actorCellId: b.cell,
    championId: idx > 0 ? b.champ : (idx === 0 && bi < 5 ? b.champ : 0),
    type: 'ban',
    completed: idx > 0 || (idx === 0 && bi < 5),
    isInProgress: idx === 0 && bi === 5
  }]);

  // Phase 1 Picks -> stepIdx 1..4
  const pick1Waves = [
    { cells: [0], stepIdx: 1 },
    { cells: [5, 6], stepIdx: 2 },
    { cells: [1, 2], stepIdx: 3 },
    { cells: [7], stepIdx: 4 }
  ];

  // Phase 2 Bans (R, B, R, B) -> stepIdx 5
  const ban2Defs = [
    { cell: 8, champ: R_BANS[3] }, { cell: 3, champ: B_BANS[3] },
    { cell: 9, champ: R_BANS[4] }, { cell: 4, champ: B_BANS[4] }
  ];
  const ban2Groups = ban2Defs.map((b, bi) => [{
    id: id++,
    actorCellId: b.cell,
    championId: idx > 5 ? b.champ : (idx === 5 && bi < 3 ? b.champ : 0),
    type: 'ban',
    completed: idx > 5 || (idx === 5 && bi < 3),
    isInProgress: idx === 5 && bi === 3
  }]);

  // Phase 2 Picks -> stepIdx 6..8
  const pick2Waves = [
    { cells: [8], stepIdx: 6 },
    { cells: [3, 4], stepIdx: 7 },
    { cells: [9], stepIdx: 8 }
  ];

  const makePickGroups = (waves) => waves.map((w) =>
    w.cells.map((c) => {
      const done = idx > w.stepIdx;
      const active = idx === w.stepIdx;
      const champId = c < 5 ? B_PICKS[c] : R_PICKS[c - 5];
      if (done || active) {
        const p = c < 5 ? myTeam[c] : theirTeam[c - 5];
        p.championId = champId;
      }
      return {
        id: id++,
        actorCellId: c,
        championId: done || active ? champId : 0,
        type: 'pick',
        completed: done,
        isInProgress: active
      };
    })
  );

  const actions = [
    ...ban1Groups,
    ...makePickGroups(pick1Waves),
    ...ban2Groups,
    ...makePickGroups(pick2Waves)
  ];

  const session = {
    gameId: 999001,
    localPlayerCellId: 2,
    myTeam,
    theirTeam,
    actions,
    bans: {
      myTeamBans: idx > 5 ? B_BANS : idx > 0 ? B_BANS.slice(0, 3) : [],
      theirTeamBans: idx > 5 ? R_BANS : idx > 0 ? R_BANS.slice(0, 3) : []
    },
    timer: {
      phase: step === 'final' ? 'FINALIZATION' : 'BAN_PICK',
      adjustedTimeLeftInPhase: 28000,
      totalTimeInPhase: 30000,
      internalNowInEpochMs: Date.now(),
      isInfinite: false
    }
  };

  if (!state.gameKey) state.gameKey = 'debug-999001';
  state.seen = new Set(session.actions.flat().filter((a) => a.completed).map((a) => a.id));
  state.session = session;
  render(session);
  $('dbgJsonEditor').value = JSON.stringify(session, null, 2);
}

// ============================================================
// Boot
// ============================================================
async function init() {
  buildHud();
  bindEvents();
  setCrests('LCK');
  probeCustomLogos();
  renderIdle();
  updateStatus();
  requestAnimationFrame(frame);
  await Promise.all([loadChampions(), loadConfigAndBgm()]);
  connectLcu();
}

init();
