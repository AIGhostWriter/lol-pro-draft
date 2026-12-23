// ============================================================
// Real Pro Tournament Match Drafts (Worlds & LCK)
// Cell mapping: Blue 0..4 (TOP, JGL, MID, BOT, SUP), Red 5..9 (TOP, JGL, MID, BOT, SUP)
// ============================================================

window.PRO_MATCHES = [
  {
    id: 'worlds-2024-finals-g5',
    event: 'WORLDS 2024 FINALS · GAME 5',
    blueTeam: 'T1',
    redTeam: 'BLG',
    bluePlayers: [
      { lane: 'top', name: 'ZEUS' },
      { lane: 'jungle', name: 'ONER' },
      { lane: 'middle', name: 'FAKER' },
      { lane: 'bottom', name: 'GUMAYUSI' },
      { lane: 'utility', name: 'KERIA' }
    ],
    redPlayers: [
      { lane: 'top', name: 'BIN' },
      { lane: 'jungle', name: 'XUN' },
      { lane: 'middle', name: 'KNIGHT' },
      { lane: 'bottom', name: 'ELK' },
      { lane: 'utility', name: 'ON' }
    ],
    actions: [
      // Phase 1 Bans: B -> R -> B -> R -> B -> R
      [{ cell: 0, type: 'ban', key: 'Varus' }],
      [{ cell: 5, type: 'ban', key: 'Aurora' }],
      [{ cell: 1, type: 'ban', key: 'Ashe' }],
      [{ cell: 6, type: 'ban', key: 'Yone' }],
      [{ cell: 2, type: 'ban', key: 'Skarner' }],
      [{ cell: 7, type: 'ban', key: 'Kalista' }],
      // Phase 1 Picks: B1 -> R1,R2 -> B2,B3 -> R3
      [{ cell: 0, type: 'pick', key: 'Gragas' }],
      [{ cell: 5, type: 'pick', key: 'Jax' }, { cell: 6, type: 'pick', key: 'JarvanIV' }],
      [{ cell: 1, type: 'pick', key: 'XinZhao' }, { cell: 2, type: 'pick', key: 'Galio' }],
      [{ cell: 7, type: 'pick', key: 'Ahri' }],
      // Phase 2 Bans: R -> B -> R -> B
      [{ cell: 8, type: 'ban', key: 'Rakan' }],
      [{ cell: 3, type: 'ban', key: 'MonkeyKing' }],
      [{ cell: 9, type: 'ban', key: 'Renata' }],
      [{ cell: 4, type: 'ban', key: 'Kindred' }],
      // Phase 2 Picks: R4 -> B4,B5 -> R5
      [{ cell: 8, type: 'pick', key: 'Kaisa' }],
      [{ cell: 3, type: 'pick', key: 'Xayah' }, { cell: 4, type: 'pick', key: 'Poppy' }],
      [{ cell: 9, type: 'pick', key: 'Rell' }]
    ]
  },
  {
    id: 'worlds-2022-finals-g5',
    event: 'WORLDS 2022 FINALS · GAME 5',
    blueTeam: 'T1',
    redTeam: 'DRX',
    bluePlayers: [
      { lane: 'top', name: 'ZEUS' },
      { lane: 'jungle', name: 'ONER' },
      { lane: 'middle', name: 'FAKER' },
      { lane: 'bottom', name: 'GUMAYUSI' },
      { lane: 'utility', name: 'KERIA' }
    ],
    redPlayers: [
      { lane: 'top', name: 'KINGEN' },
      { lane: 'jungle', name: 'PYOSIK' },
      { lane: 'middle', name: 'ZEKA' },
      { lane: 'bottom', name: 'DEFT' },
      { lane: 'utility', name: 'BERYL' }
    ],
    actions: [
      // Phase 1 Bans
      [{ cell: 0, type: 'ban', key: 'Akali' }],
      [{ cell: 5, type: 'ban', key: 'Yuumi' }],
      [{ cell: 1, type: 'ban', key: 'Heimerdinger' }],
      [{ cell: 6, type: 'ban', key: 'Lucian' }],
      [{ cell: 2, type: 'ban', key: 'Renata' }],
      [{ cell: 7, type: 'ban', key: 'Lux' }],
      // Phase 1 Picks: B1(Keria Karma) -> R1,R2(Zeka Azir, Deft Caitlyn) -> B2,B3(Faker Viktor, Guma Varus) -> R3(Kingen Aatrox)
      [{ cell: 4, type: 'pick', key: 'Karma' }],
      [{ cell: 7, type: 'pick', key: 'Azir' }, { cell: 8, type: 'pick', key: 'Caitlyn' }],
      [{ cell: 2, type: 'pick', key: 'Viktor' }, { cell: 3, type: 'pick', key: 'Varus' }],
      [{ cell: 5, type: 'pick', key: 'Aatrox' }],
      // Phase 2 Bans
      [{ cell: 8, type: 'ban', key: 'Graves' }],
      [{ cell: 3, type: 'ban', key: 'Kindred' }],
      [{ cell: 9, type: 'ban', key: 'Ashe' }],
      [{ cell: 4, type: 'ban', key: 'Camille' }],
      // Phase 2 Picks: R4(BeryL Bard) -> B4,B5(Oner Viego, Zeus Gwen) -> R5(Pyosik Hecarim)
      [{ cell: 9, type: 'pick', key: 'Bard' }],
      [{ cell: 1, type: 'pick', key: 'Viego' }, { cell: 0, type: 'pick', key: 'Gwen' }],
      [{ cell: 6, type: 'pick', key: 'Hecarim' }]
    ]
  },
  {
    id: 'worlds-2024-semi-g4',
    event: 'WORLDS 2024 SEMIS · GAME 4',
    blueTeam: 'T1',
    redTeam: 'GEN',
    bluePlayers: [
      { lane: 'top', name: 'ZEUS' },
      { lane: 'jungle', name: 'ONER' },
      { lane: 'middle', name: 'FAKER' },
      { lane: 'bottom', name: 'GUMAYUSI' },
      { lane: 'utility', name: 'KERIA' }
    ],
    redPlayers: [
      { lane: 'top', name: 'KIIN' },
      { lane: 'jungle', name: 'CANYON' },
      { lane: 'middle', name: 'CHOVY' },
      { lane: 'bottom', name: 'PEYZ' },
      { lane: 'utility', name: 'LEHENDS' }
    ],
    actions: [
      [{ cell: 0, type: 'ban', key: 'Yone' }],
      [{ cell: 5, type: 'ban', key: 'Kalista' }],
      [{ cell: 1, type: 'ban', key: 'Smolder' }],
      [{ cell: 6, type: 'ban', key: 'Xayah' }],
      [{ cell: 2, type: 'ban', key: 'Aurora' }],
      [{ cell: 7, type: 'ban', key: 'Sylas' }],
      [{ cell: 1, type: 'pick', key: 'Skarner' }],
      [{ cell: 8, type: 'pick', key: 'Ashe' }, { cell: 6, type: 'pick', key: 'Nidalee' }],
      [{ cell: 0, type: 'pick', key: 'Jax' }, { cell: 3, type: 'pick', key: 'Varus' }],
      [{ cell: 5, type: 'pick', key: 'Poppy' }],
      [{ cell: 8, type: 'ban', key: 'Bard' }],
      [{ cell: 3, type: 'ban', key: 'KSante' }],
      [{ cell: 9, type: 'ban', key: 'Orianna' }],
      [{ cell: 4, type: 'ban', key: 'Braum' }],
      [{ cell: 7, type: 'pick', key: 'Tristana' }],
      [{ cell: 2, type: 'pick', key: 'Ahri' }, { cell: 4, type: 'pick', key: 'Pyke' }],
      [{ cell: 9, type: 'pick', key: 'Maokai' }]
    ]
  },
  {
    id: 'lck-2024-summer-finals-g5',
    event: 'LCK 2024 SUMMER FINALS · G5',
    blueTeam: 'GEN',
    redTeam: 'HLE',
    bluePlayers: [
      { lane: 'top', name: 'KIIN' },
      { lane: 'jungle', name: 'CANYON' },
      { lane: 'middle', name: 'CHOVY' },
      { lane: 'bottom', name: 'PEYZ' },
      { lane: 'utility', name: 'LEHENDS' }
    ],
    redPlayers: [
      { lane: 'top', name: 'DORAN' },
      { lane: 'jungle', name: 'PEANUT' },
      { lane: 'middle', name: 'ZEKA' },
      { lane: 'bottom', name: 'VIPER' },
      { lane: 'utility', name: 'DELIGHT' }
    ],
    actions: [
      [{ cell: 0, type: 'ban', key: 'Tristana' }],
      [{ cell: 5, type: 'ban', key: 'Rumble' }],
      [{ cell: 1, type: 'ban', key: 'Sejuani' }],
      [{ cell: 6, type: 'ban', key: 'Nidalee' }],
      [{ cell: 2, type: 'ban', key: 'Maokai' }],
      [{ cell: 7, type: 'ban', key: 'Smolder' }],
      [{ cell: 0, type: 'pick', key: 'KSante' }],
      [{ cell: 5, type: 'pick', key: 'Jax' }, { cell: 6, type: 'pick', key: 'Vi' }],
      [{ cell: 1, type: 'pick', key: 'Skarner' }, { cell: 2, type: 'pick', key: 'Corki' }],
      [{ cell: 7, type: 'pick', key: 'Yone' }],
      [{ cell: 8, type: 'ban', key: 'Alistar' }],
      [{ cell: 3, type: 'ban', key: 'Poppy' }],
      [{ cell: 9, type: 'ban', key: 'Rakan' }],
      [{ cell: 4, type: 'ban', key: 'Blitzcrank' }],
      [{ cell: 8, type: 'pick', key: 'Ziggs' }],
      [{ cell: 3, type: 'pick', key: 'Kaisa' }, { cell: 4, type: 'pick', key: 'Nautilus' }],
      [{ cell: 9, type: 'pick', key: 'Rell' }]
    ]
  }
];
