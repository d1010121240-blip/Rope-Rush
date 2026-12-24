// Rope Rush — Corner-Wrapping Elastic Tether Speedrun Platformer
// Built strictly around the locked-in design doc:
// - Mouse-only, unlimited range + subtle aim reticle & corner/peg snap assist
// - Real corner-wrapping rope stack with tetherball angular-momentum acceleration
// - Elastic cord tension stretch + visual glow
// - Release velocity x 1.2x speed kick + ZERO-GRAVITY coast until next swing or surface contact
// - Instant zero-delay reset on spikes/void with checkpoints
// - Smooth scrolling camera with momentum look-ahead & dynamic speed zoom-out
// - Overwhelming visual & Foley audio juice

(() => {
  const TILE = 78; // Spacious world tile size — every cave shaft & arch feels huge relative to the player!
  const GRAVITY = 1280;
  const FIXED_DT = 1 / 60;
  const SUBSTEPS = 6;
  const PLAYER_RADIUS = 19;
  const RELEASE_KICK = 1.2;
  const ZERO_G_MIN_SPEED = 420; // Only trigger zero-G coast when releasing fast!
  const ZERO_G_KICK = 1.85; // Faster exhilarating launch when entering zero-G!
  const MAX_SPEED = 2900;
  const SPRING_K = 28; // Elastic tether stiffness when stretched
  const SPRING_DAMP = 0.08;
  const WRAP_BOOST_CLAMP = 1.38; // Per-wrap acceleration boost cap
  const SNAP_RADIUS = 150; // Generous grapple-point & corner aim assist radius in world px

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const elTimer = document.getElementById("timer");
  const elBest = document.getElementById("bestTime");
  const elZeroG = document.getElementById("zeroGBadge");
  const elBananaHud = document.getElementById("bananaHud");
  const elBananaCount = document.getElementById("bananaCount");
  const elCourseLabel = document.getElementById("courseLabel");
  const elHint = document.getElementById("hint");
  const elTitle = document.getElementById("titleOverlay");
  const elCourseOverlay = document.getElementById("courseOverlay");
  const elCourseGrid = document.getElementById("courseGrid");
  const elFinishOverlay = document.getElementById("finishOverlay");
  const elFinishTitle = document.getElementById("finishTitle");
  const elFinishTime = document.getElementById("finishTime");
  const elFinishBest = document.getElementById("finishBest");
  const elFinishWraps = document.getElementById("finishWraps");
  const elNewRecord = document.getElementById("newRecord");

  const audio = new RopeAudio();

  // ---- Load sliced pixel art assets ----
  const ASSET_NAMES = [
    "g_tl", "g_tm", "g_tm2", "g_tr",
    "g_ml", "g_mc", "g_mr",
    "g_bl", "g_bm", "g_br",
    "plat_l", "plat_m", "plat_r",
    "pil_t", "pil_m", "pil_b",
    "peg", "bounce", "dirt", "spike_1", "spike_2",
    "checkpoint", "goal",
    "player_idle", "player_curl", "player_swing", "player_leap",
    "peg_moss", "vine_curtain", "stalactite", "stalagmite",
    "bush", "flower", "gem", "boost", "door", "crate", "crack_rock",
    "vine_a", "vine_b", "vine_c",
    "in_ul", "in_ur", "in_dl", "in_dr"
  ];
  const img = {};
  const IMG_V = "?v=20";
  let assetsLoaded = 0;
  for (const name of ASSET_NAMES) {
    const im = new Image();
    im.onload = () => { assetsLoaded++; };
    im.src = `assets/clean/${name}.png${IMG_V}`;
    img[name] = im;
  }

  // Easy 1-line switch! Set to "runner" to instantly switch back to the original runner sprite.
  const CHARACTER_MODE = "monkey";

  // Load 31-frame expanded player animation sheet (6 animations!)
  const ANIM_COUNTS = { idle: 5, run: 6, jump: 5, swing: 5, fly: 5, land: 5 };
  const animImgs = {};
  for (const [anim, count] of Object.entries(ANIM_COUNTS)) {
    animImgs[anim] = [];
    for (let i = 0; i < count; i++) {
      const im = new Image();
      im.src = `assets/clean/anim/${anim}_${i}.png${IMG_V}`;
      animImgs[anim].push(im);
    }
  }

  // Load 36-frame Fat Monkey animation sheets + 10 fruit sprites
  const MONKEY_COUNTS = { idle: 5, run: 5, jump: 5, swing: 5, fly: 5, eat: 6, smash: 5 };
  const monkeyImgs = {};
  for (const [anim, count] of Object.entries(MONKEY_COUNTS)) {
    monkeyImgs[anim] = [];
    for (let i = 0; i < count; i++) {
      const im = new Image();
      im.src = `assets/clean/monkey/${anim}_${i}.png${IMG_V}`;
      monkeyImgs[anim].push(im);
    }
  }
  const FRUIT_NAMES = ["banana", "banana_bunch", "apple", "mango", "watermelon", "grapes", "pineapple", "cherries", "crate", "fruit_block"];
  const fruitImgs = {};
  for (const nm of FRUIT_NAMES) {
    const im = new Image();
    im.src = `assets/clean/fruit/${nm}.png${IMG_V}`;
    fruitImgs[nm] = im;
  }

  // 32 Smashable Pixel-Art Rock/Crate Blocks + Matching Ore Drops (15 standard + 16 rare crystal ores + Star Ore!)
  const ORE_TIERS = [
    { key: "wood",       label: "Wood",       rockFile: "00_wood",       blockFile: "00_crate",      top: "#c48448", left: "#9c6230", right: "#7d4b20" },
    { key: "dirt",       label: "Dirt",       rockFile: "00_dirt",       blockFile: "01_dirt",       top: "#a86b42", left: "#855030", right: "#633820" },
    { key: "stone",      label: "Stone",      rockFile: "01_stone",      blockFile: "02_stone",      top: "#a69c8e", left: "#82786c", right: "#61584f" },
    { key: "coal",       label: "Coal",       rockFile: "02_coal",       blockFile: "03_coal",       top: "#4e5057", left: "#36383e", right: "#24252a" },
    { key: "clay",       label: "Clay",       rockFile: "03_clay",       blockFile: "04_clay",       top: "#cf7851", left: "#a65836", right: "#804024" },
    { key: "copper",     label: "Copper",     rockFile: "04_copper",     blockFile: "05_copper",     top: "#df884a", left: "#b36330", right: "#8a471f" },
    { key: "iron",       label: "Iron",       rockFile: "05_iron",       blockFile: "06_iron",       top: "#6c8499", left: "#4d6478", right: "#374959" },
    { key: "moss_stone", label: "Moss Brick", rockFile: "06_moss_stone", blockFile: "07_moss_brick", top: "#82a856", left: "#697d56", right: "#4c5c3e" },
    { key: "sandstone",  label: "Sandstone",  rockFile: "07_sandstone",  blockFile: "08_sandstone",  top: "#e8c474", left: "#c49c50", right: "#997636" },
    { key: "silver",     label: "Silver",     rockFile: "08_silver",     blockFile: "09_silver",     top: "#c4cbd4", left: "#939ca8", right: "#6b737f" },
    { key: "amber",      label: "Amber",      rockFile: "09_amber",      blockFile: "10_amber",      top: "#f5a536", left: "#cc7a19", right: "#9e570c" },
    { key: "jade",       label: "Jade",       rockFile: "10_jade",       blockFile: "11_jade",       top: "#4ec27d", left: "#32995d", right: "#207042" },
    { key: "amethyst",   label: "Amethyst",   rockFile: "11_amethyst",   blockFile: "12_amethyst",   top: "#a76ee6", left: "#7f48bd", right: "#5c2e91" },
    { key: "ruby",       label: "Ruby",       rockFile: "12_ruby",       blockFile: "13_ruby",       top: "#e34f5e", left: "#b52e3c", right: "#871b26" },
    { key: "gold",       label: "Gold",       rockFile: "14_gold",       blockFile: "14_gold",       top: "#f7ce45", left: "#cfa01d", right: "#a37a0d" },
    // 16 brand-new distinct pixel-art crystal ores between Gold and Star Ore!
    { key: "cobalt",     label: "Cobalt",     rockFile: "ext_00_cobalt",    blockFile: "ext_00_cobalt",    top: "#3878ed", left: "#1f4ca3", right: "#7ab8ff" },
    { key: "turquoise",  label: "Turquoise",  rockFile: "ext_01_turquoise", blockFile: "ext_01_turquoise", top: "#26bdb6", left: "#17807c", right: "#7ff2ec" },
    { key: "coral",      label: "Coral",      rockFile: "ext_02_coral",     blockFile: "ext_02_coral",     top: "#e86f5e", left: "#b04338", right: "#ffb3a6" },
    { key: "topaz",      label: "Topaz",      rockFile: "ext_03_topaz",     blockFile: "ext_03_topaz",     top: "#eba423", left: "#b57310", right: "#ffe073" },
    { key: "obsidian",   label: "Obsidian",   rockFile: "ext_04_obsidian",  blockFile: "ext_04_obsidian",  top: "#403252", left: "#241c2e", right: "#7d6899" },
    { key: "pearl",      label: "Pearl",      rockFile: "ext_05_pearl",     blockFile: "ext_05_pearl",     top: "#ddd9eb", left: "#a5a2b5", right: "#ffffff" },
    { key: "quartz",     label: "Quartz",     rockFile: "ext_06_quartz",    blockFile: "ext_06_quartz",    top: "#cfdce6", left: "#98a8b5", right: "#f5fbff" },
    { key: "opal",       label: "Opal",       rockFile: "ext_07_opal",      blockFile: "ext_07_opal",      top: "#9ce8d6", left: "#4fb3a2", right: "#ffc7f5" },
    { key: "sapphire",   label: "Sapphire",   rockFile: "ext_08_sapphire",  blockFile: "ext_08_sapphire",  top: "#2b52db", left: "#18308a", right: "#7aa0ff" },
    { key: "emerald",    label: "Emerald",    rockFile: "ext_09_emerald",   blockFile: "ext_09_emerald",   top: "#27b055", left: "#167536", right: "#7af5a0" },
    { key: "peridot",    label: "Peridot",    rockFile: "ext_10_peridot",   blockFile: "ext_10_peridot",   top: "#94cf34", left: "#5d8f18", right: "#d6ff80" },
    { key: "garnet",     label: "Garnet",     rockFile: "ext_11_garnet",    blockFile: "ext_11_garnet",    top: "#ab263f", left: "#6b1526", right: "#f0657f" },
    { key: "platinum",   label: "Platinum",   rockFile: "ext_12_platinum",  blockFile: "ext_12_platinum",  top: "#b5c2d1", left: "#7c8999", right: "#eef6ff" },
    { key: "mythril",    label: "Mythril",    rockFile: "ext_13_mythril",   blockFile: "ext_13_mythril",   top: "#52bad9", left: "#2b7ea1", right: "#b5f2ff" },
    { key: "solarite",   label: "Solarite",   rockFile: "ext_14_solarite",  blockFile: "ext_14_solarite",  top: "#f57c22", left: "#bd4c0d", right: "#ffe866" },
    { key: "aether",     label: "Aether",     rockFile: "ext_15_aether",    blockFile: "ext_15_aether",    top: "#9b59ed", left: "#642db3", right: "#e7c7ff" },
    // Ultimate tier 32!
    { key: "star_ore",   label: "Star Ore",   rockFile: "15_star_ore",      blockFile: "15_star_ore",      top: "#9be8ff", left: "#b088f9", right: "#6266d6" }
  ];
  const blockImgs = [];
  const oreImgs = [];
  for (const t of ORE_TIERS) {
    const bi = new Image();
    bi.src = `assets/clean/blocks/${t.blockFile}.png${IMG_V}`;
    blockImgs.push(bi);
    const oi = new Image();
    oi.src = `assets/clean/rocks/${t.rockFile}.png${IMG_V}`;
    oreImgs.push(oi);
  }

  // Persistent ore inventory & 3D monument voxels (stored per save slot)
  let suppressSlotPersist = false;
  function maybePersistSlot() {
    if (!suppressSlotPersist && typeof persistActiveSlot === "function" && typeof saveSlots !== "undefined" && saveSlots[activeSlot] && saveSlots[activeSlot].started) {
      persistActiveSlot();
    }
  }
  const ORE_STORAGE = "rope_rush_ores_v1";
  let oreState = { counts: Array(16).fill(0), voxels: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(ORE_STORAGE) || "null");
    if (saved && Array.isArray(saved.counts) && Array.isArray(saved.voxels)) {
      oreState = saved;
    }
  } catch {}
  function saveOreState() {
    maybePersistSlot();
  }

  // Precompute a crisp 3D isometric stepped monument blueprint (~96 voxels, pyramid + pedestal + spire!)
  const MONUMENT_SLOTS = [];
  // Base 5x5 (y=0)
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) MONUMENT_SLOTS.push({ x, y: 0, z });
  // Tier 2: 4x4ish centered 3x3 + corner pillars (y=1)
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (Math.abs(x) <= 1 || Math.abs(z) <= 1) MONUMENT_SLOTS.push({ x, y: 1, z });
  }
  // Tier 3: 3x3 (y=2)
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) MONUMENT_SLOTS.push({ x, y: 2, z });
  // Tier 4: cross (y=3)
  MONUMENT_SLOTS.push({ x: 0, y: 3, z: 0 }, { x: 1, y: 3, z: 0 }, { x: -1, y: 3, z: 0 }, { x: 0, y: 3, z: 1 }, { x: 0, y: 3, z: -1 });
  // Tier 5-6: spire (y=4, 5, 6)
  MONUMENT_SLOTS.push({ x: 0, y: 4, z: 0 }, { x: 0, y: 5, z: 0 }, { x: 0, y: 6, z: 0 });
  let buildTimer = 0;

  // 9 Voxel Monuments — steeply escalating material costs (400 -> 20,000!) & coinRate (0.25/s -> 4.00/s)
  const MONUMENTS = [
    { id: "banana",     label: "Banana",     file: "banana.jpg",     total: 400,   coinRate: 0.25 },
    { id: "castle",     label: "Castle",     file: "castle.jpg",     total: 850,   coinRate: 0.45 },
    { id: "ship",       label: "Ship",       file: "ship.jpg",       total: 1500,  coinRate: 0.75 },
    { id: "volcano",    label: "Volcano",    file: "volcano.jpg",    total: 2500,  coinRate: 1.15 },
    { id: "lighthouse", label: "Lighthouse", file: "lighthouse.jpg", total: 4000,  coinRate: 1.65 },
    { id: "rocket",     label: "Rocket",     file: "rocket.jpg",     total: 6200,  coinRate: 2.25 },
    { id: "treehouse",  label: "Treehouse",  file: "",               total: 9500,  coinRate: 2.90 },
    { id: "windmill",   label: "Windmill",   file: "",               total: 14000, coinRate: 3.45 },
    { id: "pyramid",    label: "Pyramid",    file: "",               total: 20000, coinRate: 4.00 },
  ];
  const monumentImgs = {};
  for (const m of MONUMENTS) {
    if (!m.file) continue;
    const im = new Image();
    im.src = `assets/monuments/${m.file}`;
    monumentImgs[m.id] = im;
  }
  function makeEmptyMonProgress() {
    const obj = {};
    for (const m of MONUMENTS) obj[m.id] = 0;
    return obj;
  }
  let activeMonumentIdx = 0;
  let monProgress = makeEmptyMonProgress();
  const MON_STORAGE = "rope_rush_monuments_v1";
  try {
    const saved = JSON.parse(localStorage.getItem(MON_STORAGE) || "null");
    if (saved) monProgress = { ...monProgress, ...saved };
  } catch {}
  function saveMonProgress() {
    maybePersistSlot();
  }

  if (!Array.isArray(oreState.counts)) oreState.counts = [];
  while (oreState.counts.length < ORE_TIERS.length) oreState.counts.push(0);

  // Monkey Coins economy + Banked Pending Coins + Shop (Upgrades, Skins & Accessories) + Achievements
  const COINS_STORAGE = "rope_rush_coins_v1";
  const PENDING_STORAGE = "rope_rush_pending_coins_v1";
  const SHOP_STORAGE = "rope_rush_shop_v1";
  const ACH_STORAGE = "rope_rush_ach_v1";
  const elCoinHud = document.getElementById("coinHud");
  const elCoinCount = document.getElementById("coinCount");
  const elAchToast = document.getElementById("achToast");
  const elAchToastText = document.getElementById("achToastText");

  let monkeyCoins = 0;
  let totalCoinsEarned = 0;
  let pendingCoins = 0;
  let courseMedals = {};
  let endlessMode = false;
  let endlessDepth = 1;
  let endlessDist = 0;
  let endlessStyle = 0;
  let endlessCombo = 1;
  let endlessComboTimer = 0;
  const ENDLESS_COMBO_DURATION = 3.8;
  let endlessPeakSpeed = 0;
  let endlessChunksBuilt = 0;
  let endlessRngState = 1337;
  let bestEndlessDepth = 0;
  let currentEndlessDef = null;
  const elEndlessHud = document.getElementById("endlessHud");
  const elEndlessDistVal = document.getElementById("endlessDistVal");
  const elEndlessSpeedVal = document.getElementById("endlessSpeedVal");
  const elEndlessStyleVal = document.getElementById("endlessStyleVal");
  const elStyleComboHud = document.getElementById("styleComboHud");
  const elStyleRankVal = document.getElementById("styleRankVal");
  const elStyleMeterFill = document.getElementById("styleMeterFill");
  const elComboMultVal = document.getElementById("comboMultVal");
  const elComboMeterFill = document.getElementById("comboMeterFill");
  const btnFinishEndless = document.getElementById("btnFinishEndless");

  const STYLE_RANKS = [
    { rank: "C",   min: 0,    next: 200 },
    { rank: "B",   min: 200,  next: 550 },
    { rank: "A",   min: 550,  next: 1100 },
    { rank: "S",   min: 1100, next: 2000 },
    { rank: "SS",  min: 2000, next: 3500 },
    { rank: "SSS", min: 3500, next: 3500 },
  ];

  function addEndlessStyle(pts, bumpCombo = true) {
    if (!endlessMode || pts <= 0) return;
    endlessStyle += pts * endlessCombo;
    if (bumpCombo) {
      endlessCombo = Math.min(10, endlessCombo + 1);
      endlessComboTimer = ENDLESS_COMBO_DURATION;
    }
  }

  function updateStyleComboUI() {
    const s = Math.floor(endlessStyle);
    if (elEndlessStyleVal) elEndlessStyleVal.textContent = String(s);
    let tier = STYLE_RANKS[0];
    for (let i = STYLE_RANKS.length - 1; i >= 0; i--) {
      if (s >= STYLE_RANKS[i].min) { tier = STYLE_RANKS[i]; break; }
    }
    const pct = tier.next > tier.min
      ? Math.max(0, Math.min(100, ((s - tier.min) / (tier.next - tier.min)) * 100))
      : 100;
    if (elStyleRankVal) elStyleRankVal.textContent = tier.rank;
    if (elStyleMeterFill) elStyleMeterFill.style.width = `${pct.toFixed(1)}%`;
    if (elComboMultVal) elComboMultVal.textContent = `x${endlessCombo}`;
    const cPct = endlessCombo > 1
      ? Math.max(0, Math.min(100, (endlessComboTimer / ENDLESS_COMBO_DURATION) * 100))
      : 0;
    if (elComboMeterFill) elComboMeterFill.style.width = `${cPct.toFixed(1)}%`;
  }
  try { monkeyCoins = parseInt(localStorage.getItem(COINS_STORAGE) || "0", 10) || 0; } catch {}
  try { pendingCoins = parseFloat(localStorage.getItem(PENDING_STORAGE) || "0") || 0; } catch {}
  totalCoinsEarned = monkeyCoins;

  // 5 Permanent Multi-Level Power Upgrades (Lv. 0 -> Lv. 5)
  const UPGRADES = [
    { id: "belly",  label: "Belly Slam",    desc: "+15% Smash Tower layer power per level",         prices: [80, 240, 620, 1450, 3200] },
    { id: "reel",   label: "Turbo Reel",    desc: "+12% rope reel-in & swing speed per level",      prices: [75, 220, 560, 1300, 2900] },
    { id: "bounty", label: "Banana Bounty", desc: "Extra bananas & coins from every fruit stone",   prices: [90, 280, 720, 1650, 3600] },
    { id: "ore",    label: "Ore Fortune",   desc: "+25% mined ores per smashed rock layer",         prices: [100, 300, 780, 1800, 4000] },
    { id: "vault",  label: "Golden Vault",  desc: "+25% passive monument coin rate per level",      prices: [120, 350, 900, 2100, 4600] },
  ];

  // 5 Distinct Monkey Bodies x 2 Variations Each = 10 Skins (4 brand-new full AI spritesheets + Classic!)
  const SKINS = [
    { id: "classic",         sheet: "classic",   label: "Classic Monkey", price: 0,    filter: "none", preview: "assets/clean/monkey/idle_0.png" },
    { id: "classic_gold",    sheet: "classic",   label: "Golden Monkey",  price: 80,   filter: "sepia(0.85) saturate(2.6) hue-rotate(8deg) brightness(1.16)", preview: "assets/clean/monkey/idle_0.png" },
    { id: "yeti",            sheet: "yeti",      label: "Snow Yeti",      price: 180,  filter: "none", preview: "assets/clean/skins/yeti/idle_0.png" },
    { id: "yeti_frost",      sheet: "yeti",      label: "Glacier Yeti",   price: 320,  filter: "hue-rotate(42deg) saturate(1.6) brightness(1.04)", preview: "assets/clean/skins/yeti/idle_0.png" },
    { id: "gorilla",         sheet: "gorilla",   label: "Silverback",     price: 520,  filter: "none", preview: "assets/clean/skins/gorilla/idle_0.png" },
    { id: "gorilla_kong",    sheet: "gorilla",   label: "Jungle Kong",    price: 800,  filter: "sepia(0.55) hue-rotate(65deg) saturate(1.7) brightness(1.08)", preview: "assets/clean/skins/gorilla/idle_0.png" },
    { id: "astronaut",       sheet: "astronaut", label: "Space Ape",      price: 1200, filter: "none", preview: "assets/clean/skins/astronaut/idle_0.png" },
    { id: "astronaut_solar", sheet: "astronaut", label: "Nebula Astro",   price: 1800, filter: "hue-rotate(195deg) saturate(1.45) brightness(1.05)", preview: "assets/clean/skins/astronaut/idle_0.png" },
    { id: "ninja",           sheet: "ninja",     label: "Jungle Ninja",   price: 2600, filter: "none", preview: "assets/clean/skins/ninja/idle_0.png" },
    { id: "ninja_crimson",   sheet: "ninja",     label: "Crimson Shinobi",price: 3800, filter: "hue-rotate(135deg) saturate(1.85) brightness(1.12)", preview: "assets/clean/skins/ninja/idle_0.png" },
  ];
  const skinFrames = {};
  for (const shName of ["yeti", "gorilla", "astronaut", "ninja"]) {
    skinFrames[shName] = {};
    for (const row of ["idle", "run", "jump", "swing", "fly"]) {
      skinFrames[shName][row] = [];
      for (let i = 0; i < 5; i++) {
        const im = new Image();
        im.src = `assets/clean/skins/${shName}/${row}_${i}.png${IMG_V}`;
        skinFrames[shName][row].push(im);
      }
    }
  }

  const ACCESSORIES = [
    { id: "none",    label: "None",         price: 0,    img: "" },
    { id: "bandana", label: "Red Bandana",  price: 60,   img: "assets/clean/ui/bandana.png?v=21" },
    { id: "shades",  label: "Cool Shades",  price: 150,  img: "assets/clean/ui/shades.png?v=21" },
    { id: "pirate",  label: "Pirate Hat",   price: 320,  img: "assets/clean/ui/pirate.png?v=21" },
    { id: "crown",   label: "Golden Crown", price: 700,  img: "assets/clean/ui/crown.png?v=21" },
    { id: "viking",  label: "Viking Helm",  price: 1400, img: "assets/clean/ui/viking.png?v=21" },
    { id: "halo",    label: "Angel Halo",   price: 2800, img: "assets/clean/ui/halo.png?v=21" },
  ];
  const accImgs = {};
  for (const ac of ACCESSORIES) {
    if (!ac.img) continue;
    const im = new Image();
    im.src = ac.img;
    accImgs[ac.id] = im;
  }
  function makeEmptyShopState() {
    return { ownedSkins: ["classic"], ownedAcc: ["none"], skin: "classic", acc: "none", upgrades: {} };
  }
  let shopState = makeEmptyShopState();
  function upgLv(id) {
    return (shopState && shopState.upgrades && Number(shopState.upgrades[id])) || 0;
  }
  try {
    const ss = JSON.parse(localStorage.getItem(SHOP_STORAGE) || "null");
    if (ss) shopState = { ...shopState, ...ss, upgrades: { ...(ss.upgrades || {}) } };
  } catch {}
  function saveShopState() {
    maybePersistSlot();
  }

  const ACHIEVEMENTS = [
    { id: "first_smash", title: "First Smash",      desc: "Smash your first banana stone (+15 coins)" },
    { id: "feast",       title: "Banana Feast",     desc: "Collect 15 bananas in a single run (+15 coins)" },
    { id: "deep_diver",  title: "Deep Diver",       desc: "Smash through 5 rock layers in one drop (+15 coins)" },
    { id: "core_break",  title: "Core Breaker",     desc: "Smash through 12 rock layers in one drop (+15 coins)" },
    { id: "builder",     title: "Master Builder",   desc: "Complete your first 3D monument (+15 coins)" },
    { id: "architect",   title: "Grand Architect",  desc: "Complete 3 different 3D monuments (+15 coins)" },
    { id: "explorer",    title: "World Explorer",   desc: "Explore a completed 3D monument (+15 coins)" },
    { id: "rich",        title: "Coin Collector",   desc: "Earn 100 total Monkey Coins (+15 coins)" },
    { id: "stylish",     title: "Stylish Monkey",   desc: "Buy a skin or accessory in the Shop (+15 coins)" },
    { id: "legend",       title: "Cave Legend",      desc: "Clear 10 different courses (+15 coins)" },
    { id: "all_bronze",   title: "Bronze Sweep",     desc: "Bronze (<20s) or better on all 20 courses (+15 coins)" },
    { id: "all_silver",   title: "Silver Sweep",     desc: "Silver (<15s) or better on all 20 courses (+15 coins)" },
    { id: "all_gold",     title: "Gold Sweep",       desc: "Gold (<10s) or better on all 20 courses (+15 coins)" },
    { id: "all_titanium", title: "Titanium Legend",  desc: "Titanium (<5s) on all 20 courses (+15 coins)" },
    { id: "endless_5",    title: "Deep Spelunker",   desc: "Reach 250m in Endless Cave (+15 coins)" },
  ];
  let unlockedAch = {};
  try {
    const ua = JSON.parse(localStorage.getItem(ACH_STORAGE) || "null");
    if (ua && typeof ua === "object") unlockedAch = ua;
  } catch {}
  function saveAchievements() {
    maybePersistSlot();
  }

  let achToastTimer = 0;
  function unlockAchievement(id) {
    if (unlockedAch[id]) return;
    const def = ACHIEVEMENTS.find(a => a.id === id);
    if (!def) return;
    unlockedAch[id] = true;
    saveAchievements();
    addMonkeyCoins(15, true);
    if (elAchToast && elAchToastText) {
      elAchToastText.textContent = `Achievement unlocked: ${def.title} (+15 coins)`;
      elAchToast.classList.remove("hidden");
      achToastTimer = 3.4;
    }
    audio.playGoal();
  }

  let coinPopTimer = 0;
  function updateCoinHUD() {
    if (elCoinCount) elCoinCount.textContent = String(monkeyCoins);
  }
  function saveMonkeyCoins() {
    updateCoinHUD();
    maybePersistSlot();
  }
  function addMonkeyCoins(amount, fromAch = false) {
    if (amount <= 0) return;
    monkeyCoins += amount;
    totalCoinsEarned += amount;
    saveMonkeyCoins();
    if (elCoinHud) {
      elCoinHud.classList.add("pop");
      coinPopTimer = 0.16;
    }
    if (!fromAch && totalCoinsEarned >= 100) unlockAchievement("rich");
  }
  updateCoinHUD();

  let monExplore = false;
  let exploreCam = { x: 0, y: 10, z: 18, yaw: 0.55, pitch: 0.42, dist: 62, zoom: 3.1, dragX: null };
  let isoMonkey = { x: 0, y: 6, z: 18, vy: 0, rotY: Math.PI, moving: false, grounded: true };
  let isoCoins = [];
  let isoCoinTimer = 0;
  // Bottom-up shuffled reveal order so each monument builds upward like a real construction site!
  const MON_ORDER = [];
  for (let r = 9; r >= 0; r--) {
    const rowCols = [0,1,2,3,4,5,6,7,8,9];
    rowCols.sort((a, b) => Math.abs(a - 4.5) - Math.abs(b - 4.5) + Math.sin(r * 7 + a * 3.1) * 1.4 - Math.sin(r * 7 + b * 3.1) * 1.4);
    for (const c of rowCols) MON_ORDER.push({ r, c });
  }
  let monTabRects = [];
  let monYaw = 0.65;
  let monPopTimer = 0;
  let monConfetti = [];
  let monStream = [];
  function spawnMonConfetti(cx, cy) {
    const palette = ["#ffd93b", "#ff7a45", "#4fc3dc", "#88c952", "#e04a3f", "#ffffff"];
    for (let i = 0; i < 48; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 260;
      monConfetti.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 140,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length],
        life: 0.9 + Math.random() * 0.7,
        maxLife: 1.6,
      });
    }
  }

  // ---- Handcrafted Courses ----
  // Legend:
  // # = solid grass/stone terrain
  // P = 1x1 anchor peg (same physics, spiral carved look)
  // B = bouncy coral pad (2 tiles wide when placed as "BB", or 1 tile bounce)
  // ^ = spikes (bottom-mounted hazard)
  // S = player spawn
  // C = checkpoint flag
  // G = golden finish flag
  const COURSES = [
    {
      name: "Tutorial Cave",
      desc: "Learn to run, swing, wrap, bounce & launch!",
      isTutorial: true,
      map: [
        "############################################################",
        "############################################################",
        "###......................................................###",
        "###......................................................###",
        "###......................................................###",
        "###....................P.................................###",
        "###......................................................###",
        "###...................................###................###",
        "###...................................###......P.........###",
        "###......................................................###",
        "###......................................................###",
        "###..S.............................................G.....###",
        "###.#####..........BB.............BB.............######..###",
        "###.#####...BB...######...BB....######...BB......######..###",
        "############################################################",
        "############################################################"
      ]
    },
    {
      name: "1 · The Sketch Cave",
      desc: "Wide drop shaft, sweeping rock arch, bounce chamber",
      map: [
        "##############################################################",
        "##############################################################",
        "####..........################################################",
        "####..........################################################",
        "####...S......###...........................................##",
        "####..........###...........................................##",
        "####..........###...........................................##",
        "####..........###...........................................##",
        "####..........###...........................................##",
        "########......###.......P................P..................##",
        "########......###.......##.............###..................##",
        "########......###.......##.............###..................##",
        "########......###.......##.....BB......###..........G.......##",
        "########......###.......##...######....###........######....##",
        "########................##...######....###........######....##",
        "########................##...######....###........######....##",
        "########................##...######....###........######....##",
        "########................##...######....###........######....##",
        "##############################################################",
        "##############################################################"
      ]
    },
    {
      name: "2 · Stalactite Run",
      desc: "Wide sweeping cavern with hanging stone pillars & pegs",
      map: [
        "################################################################",
        "################################################################",
        "###..........................................................###",
        "###..........................................................###",
        "###....................####..............####................###",
        "###....................####..............####................###",
        "###............P.......####..............####.......P........###",
        "###..........................................................###",
        "###..........................................................###",
        "###..........................................................###",
        "###..........................................................###",
        "###..........................................................###",
        "###..........................................................###",
        "###...S..................BB......C........BB...........G.....###",
        "###.######.............######..######...######.......######..###",
        "###.######.............######..######...######.......######..###",
        "################################################################",
        "################################################################"
      ]
    },
    {
      name: "3 · Twin Chimneys",
      desc: "Two huge shafts built for soaring swings & bounces",
      map: [
        "################################################################",
        "################################################################",
        "###.............######...................######..............###",
        "###.............######...................######..............###",
        "###...S.........######.........P.........######........G.....###",
        "###.............######...................######.....######...###",
        "###.............######...................######.....######...###",
        "###.######..........................................######...###",
        "###.######..........................................######...###",
        "###.######..........................................######...###",
        "###.######............BB...............BB...........######...###",
        "###.######..........######...........######..................###",
        "###.######..........######.....C.....######..................###",
        "###.######..........######...######..######..................###",
        "###.................######...######..######..................###",
        "###.................######...######..######..................###",
        "################################################################",
        "################################################################"
      ]
    },
    {
      name: "4 · Peg Grotto",
      desc: "Open echoing chamber packed with spiral anchor pegs",
      map: [
        "##################################################################",
        "##################################################################",
        "###............................................................###",
        "###............................................................###",
        "###..............P..............P..............P...............###",
        "###............................................................###",
        "###............................................................###",
        "###............................................................###",
        "###............................................................###",
        "###......................P..............P......................###",
        "###............................................................###",
        "###............................................................###",
        "###............................................................###",
        "###...S..............BB.........C.........BB.............G.....###",
        "###.######.........######.....######....######.........######..###",
        "###.######.........######.....######....######.........######..###",
        "##################################################################",
        "##################################################################"
      ]
    },
    {
      name: "5 · Caverns Deep",
      desc: "Massive finale cave — chain pegs, wraps & huge bounces!",
      map: [
        "##########################################################################",
        "##########################################################################",
        "###....................................................................###",
        "###....................................................................###",
        "###..................####.......................####...................###",
        "###..................####.......................####...................###",
        "###..........P.......####...........P...........####.........P.........###",
        "###....................................................................###",
        "###....................................................................###",
        "###....................................................................###",
        "###....................................................................###",
        "###....................................................................###",
        "###....................................................................###",
        "###...S.........BB............C............BB..........BB........G.....###",
        "###.######....######........######.......######......######....######..###",
        "###.######....######........######.......######......######....######..###",
        "##########################################################################",
        "##########################################################################"
      ]
    }
  ];

  // 14 Bespoke, Creative, Wildly Varied Cave Courses (Courses 6..19 — 20 total!)
  function makeCreativeCourse(name, desc, w, h, buildFn) {
    const grid = Array.from({ length: h }, (_, r) =>
      Array.from({ length: w }, (_, c) => (r < 2 || r >= h - 2 || c < 3 || c >= w - 3 ? "#" : "."))
    );
    const set = (r, c, ch) => {
      if (r >= 2 && r < h - 2 && c >= 3 && c < w - 3) grid[r][c] = ch;
    };
    const rect = (r0, c0, r1, c1, ch = "#") => {
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) set(r, c, ch);
    };
    const pad = (r, c, wPad = 5) => {
      rect(r + 1, c - Math.floor(wPad / 2), r + 2, c + Math.floor(wPad / 2), "#");
      set(r, c - 1, "B");
      set(r, c, "B");
    };
    buildFn({ grid, set, rect, pad, w, h });
    COURSES.push({ name, desc, map: grid.map(row => row.join("")) });
  }

  // 6 · Staircase Ascent — climb a massive diagonal mountain cavern!
  makeCreativeCourse("6 · Staircase Ascent", "Climb giant ascending mountain ledges with boost pads!", 84, 26, ({ set, rect, pad, w, h }) => {
    rect(h - 4, 4, h - 3, 11, "#"); set(h - 5, 6, "S");
    const steps = [[19, 17], [16, 29], [13, 41], [10, 53], [8, 65]];
    steps.forEach(([r, c], i) => {
      rect(r + 1, c - 4, h - 3, c + 4, "#");
      set(r, c - 1, "B"); set(r, c, "B");
      if (i === 2) set(r, c + 3, "C");
      set(Math.max(4, r - 6), c + 6, "P");
    });
    rect(7, w - 12, h - 3, w - 5, "#"); set(6, w - 7, "G");
    // Stepped sloping ceiling matching the climb!
    rect(2, 4, 9, 18, "#");
    rect(2, 19, 6, 32, "#");
  });

  // 7 · The Big Plunge — start high on a cliff, dive into a deep chasm & rocket out!
  makeCreativeCourse("7 · The Big Plunge", "Leap off a high cliff, dive deep, and slingshot skyward!", 86, 26, ({ set, rect, pad, w, h }) => {
    rect(7, 4, h - 3, 12, "#"); set(6, 7, "S");
    rect(14, 24, h - 3, 30, "#"); set(13, 27, "B"); set(13, 28, "B");
    set(8, 20, "P"); set(11, 37, "P"); set(9, 52, "P"); set(7, 66, "P");
    // Deep valley floor bounce pads
    pad(h - 5, 42, 6);
    rect(h - 4, 52, h - 3, 58, "#"); set(h - 5, 55, "C");
    pad(h - 5, 65, 6);
    // Mid-air overhang arch to wrap under
    rect(2, 43, 6, 48, "#");
    rect(12, w - 12, h - 3, w - 5, "#"); set(11, w - 7, "G");
  });

  // 8 · Zig-Zag Chimney — vertical S-curve cave weaving right, left, then right!
  makeCreativeCourse("8 · Zig-Zag Chimney", "Weave up a tall S-curve cavern using wall bounces & pegs!", 54, 34, ({ set, rect, pad, w, h }) => {
    // Bottom tier: Left -> Right
    rect(h - 4, 4, h - 3, 12, "#"); set(h - 5, 7, "S");
    pad(h - 5, 22, 6); pad(h - 5, 36, 6);
    set(h - 11, 16, "P"); set(h - 11, 31, "P"); set(h - 11, 44, "P");
    // Shelf 1 (leaves wide right shaft open!)
    rect(h - 14, 4, h - 13, 36, "#");
    pad(h - 5, 44, 6); // mega lift up right shaft!
    set(h - 15, 32, "C");
    // Middle tier: Right -> Left
    pad(h - 15, 22, 5); pad(h - 15, 11, 6);
    set(h - 21, 30, "P"); set(h - 21, 16, "P");
    // Shelf 2 (leaves wide left shaft open!)
    rect(h - 24, 16, h - 23, w - 4, "#");
    set(h - 25, 22, "C");
    pad(h - 25, 32, 5);
    set(6, 26, "P"); set(6, 38, "P");
    // Top exit perch on right
    rect(h - 24, w - 12, h - 23, w - 5, "#"); set(h - 25, w - 7, "G");
  });

  // 9 · Floating Islands — open airy sky cavern with suspended stone islands!
  makeCreativeCourse("9 · Floating Islands", "Chain swings between floating mid-air stone islands!", 92, 22, ({ set, rect, pad, w, h }) => {
    rect(12, 4, 15, 11, "#"); set(11, 7, "S");
    const islands = [[14, 22], [9, 34], [15, 47], [10, 60], [14, 73]];
    islands.forEach(([r, c], i) => {
      rect(r + 1, c - 3, r + 3, c + 3, "#");
      set(r, c, "B"); set(r, c + 1, "B");
      if (i === 2) set(r, c - 2, "C");
      set(Math.max(4, r - 6), c + 6, "P");
    });
    // Safety trampoline floor far below
    for (let c = 16; c <= w - 16; c += 12) pad(h - 4, c, 4);
    rect(11, w - 12, 14, w - 5, "#"); set(10, w - 7, "G");
  });

  // 10 · High Road / Low Road — split tunnel! Fast ceiling pegs vs loot-packed lower valley!
  makeCreativeCourse("10 · High & Low Split", "Take the fast upper peg express or the lower bounce canyon!", 96, 24, ({ set, rect, pad, w, h }) => {
    rect(12, 4, 16, 12, "#"); set(11, 7, "S");
    // Center dividing rock deck splitting upper and lower tunnels cleanly!
    rect(12, 22, 14, 72, "#");
    // Upper express lane (high pegs!)
    for (let c = 26; c <= 68; c += 10) set(5, c, "P");
    set(11, 47, "C");
    // Lower canyon lane (bounces & checkpoints!)
    for (let c = 26; c <= 68; c += 11) pad(h - 4, c, 5);
    set(16, 36, "P"); set(16, 58, "P");
    // Merge launch pads up to exit
    pad(h - 4, 78, 6);
    set(8, 79, "P");
    rect(11, w - 12, 15, w - 5, "#"); set(10, w - 7, "G");
  });

  // 11 · Pinball Bouncers — rapid chain of angled bounce hills & wrap gates!
  makeCreativeCourse("11 · Pinball Grotto", "Ricochet across rapid bounce hills and low hanging wrap blocks!", 94, 21, ({ set, rect, pad, w, h }) => {
    rect(h - 4, 4, h - 3, 10, "#"); set(h - 5, 6, "S");
    for (let i = 0; i < 6; i++) {
      const c = 16 + i * 12;
      const r = h - 5 - (i % 2 === 0 ? 0 : 4);
      rect(r + 1, c - 3, h - 3, c + 3, "#");
      set(r, c - 1, "B"); set(r, c, "B");
      if (i === 3) set(r, c + 2, "C");
      // Hanging wrap blocks in between bounces
      if (i < 5) {
        rect(2, c + 5, 6, c + 7, "#");
        set(9, c + 6, "P");
      }
    }
    rect(h - 5, w - 11, h - 3, w - 5, "#"); set(h - 6, w - 7, "G");
  });

  // 12 · Grand Archways — swing UNDER tall rock pillars, then rocket OVER the next!
  makeCreativeCourse("12 · Grand Archways", "Weave under hanging arches and vault over tall stone towers!", 98, 22, ({ set, rect, pad, w, h }) => {
    rect(h - 5, 4, h - 3, 11, "#"); set(h - 6, 7, "S");
    // Alternating: hanging ceiling arch, then rising floor tower!
    rect(2, 20, 9, 25, "#"); set(11, 22, "P"); pad(h - 4, 16, 5);
    rect(12, 34, h - 3, 39, "#"); set(11, 36, "B"); set(11, 37, "B"); set(5, 36, "P");
    rect(2, 48, 9, 53, "#"); set(11, 50, "P"); set(h - 4, 49, "C"); rect(h - 3, 46, h - 3, 52, "#");
    rect(12, 62, h - 3, 67, "#"); set(11, 64, "B"); set(11, 65, "B"); set(5, 64, "P");
    rect(2, 76, 9, 81, "#"); set(11, 78, "P"); pad(h - 4, 73, 5);
    rect(h - 6, w - 11, h - 3, w - 5, "#"); set(h - 7, w - 7, "G");
  });

  // 13 · Cascade Falls — steep terraced descent building insane speed into a sky sling!
  makeCreativeCourse("13 · Cascade Falls", "Drop down cascading terraces to build crazy momentum!", 94, 28, ({ set, rect, pad, w, h }) => {
    rect(6, 4, h - 3, 12, "#"); set(5, 7, "S");
    const drops = [[9, 22], [13, 35], [17, 48], [21, 61]];
    drops.forEach(([r, c], i) => {
      rect(r + 1, c - 4, h - 3, c + 4, "#");
      set(r, c, "B"); set(r, c + 1, "B");
      if (i === 1) set(r, c - 3, "C");
      set(r - 4, c + 6, "P");
    });
    // Bottom high-speed sling launch up to the elevated exit!
    pad(h - 4, 73, 6);
    set(13, 75, "P"); set(9, 81, "P");
    rect(15, w - 11, h - 3, w - 5, "#"); set(14, w - 7, "G");
  });

  // 14 · Pendulum Dome — one colossal open cathedral with a diamond peg constellation!
  makeCreativeCourse("14 · Pendulum Dome", "A colossal vaulted dome with a constellation of chainable pegs!", 96, 25, ({ set, rect, pad, w, h }) => {
    rect(14, 4, h - 3, 11, "#"); set(13, 7, "S");
    // Curved vaulted dome ceiling corners
    rect(2, 4, 5, 14, "#"); rect(2, w - 15, 5, w - 4, "#");
    // Diamond constellation of pegs across the giant open cathedral!
    const pegs = [[10, 20], [6, 30], [14, 30], [10, 42], [6, 54], [14, 54], [10, 66], [7, 77]];
    pegs.forEach(([r, c]) => set(r, c, "P"));
    // Center island checkpoint + floor safety bounce pads
    rect(h - 5, 45, h - 3, 51, "#"); set(h - 6, 48, "C");
    pad(h - 4, 24, 5); pad(h - 4, 36, 5); pad(h - 4, 60, 5); pad(h - 4, 74, 5);
    rect(14, w - 12, h - 3, w - 5, "#"); set(13, w - 7, "G");
  });

  // 15 · Sky Bridges — suspended floating bridges high in a deep gorge!
  makeCreativeCourse("15 · Sky Bridges", "Swing across high suspended bridges over a bounce-padded gorge!", 100, 24, ({ set, rect, pad, w, h }) => {
    rect(10, 4, 12, 11, "#"); set(9, 7, "S");
    // 4 floating thin sky bridges
    rect(10, 18, 11, 28, "#"); set(9, 23, "B"); set(9, 24, "B");
    rect(8, 38, 9, 49, "#"); set(7, 43, "C");
    rect(11, 59, 12, 70, "#"); set(10, 64, "B"); set(10, 65, "B");
    rect(9, 78, 10, 86, "#");
    // Pegs between bridges
    set(5, 15, "P"); set(4, 33, "P"); set(5, 54, "P"); set(4, 74, "P");
    // Deep canyon floor bounce pads to rocket right back up!
    for (let c = 16; c <= 84; c += 13) pad(h - 4, c, 5);
    rect(10, w - 11, 12, w - 5, "#"); set(9, w - 7, "G");
  });

  // 16 · Wave Tunnel — undulating sine-wave floor & ceiling cave!
  makeCreativeCourse("16 · Wave Tunnel", "Ride a rhythmic sine-wave cave tunnel at blazing speed!", 104, 23, ({ set, rect, pad, w, h }) => {
    rect(13, 4, h - 3, 10, "#"); set(12, 6, "S");
    for (let c = 12; c <= w - 12; c++) {
      const wave = Math.round(Math.sin((c - 12) * 0.16) * 3.2);
      const ceilR = 4 + wave;
      const floorR = h - 6 + wave;
      rect(2, c, ceilR, c, "#");
      rect(floorR, c, h - 3, c, "#");
      if ((c - 12) % 14 === 6) set(ceilR + 3, c, "P");
      if ((c - 12) % 18 === 10) { set(floorR - 1, c, "B"); set(floorR - 1, c + 1, "B"); }
      if (c === 52) set(floorR - 1, c, "C");
    }
    rect(13, w - 11, h - 3, w - 5, "#"); set(12, w - 7, "G");
  });

  // 17 · Twin Towers — climb two giant vertical twin shafts connected by a skyway!
  makeCreativeCourse("17 · Twin Towers", "Bounce up Tower 1, cross the high skyway, and dive down Tower 2!", 86, 28, ({ set, rect, pad, w, h }) => {
    rect(h - 4, 4, h - 3, 12, "#"); set(h - 5, 7, "S");
    // Tower 1 vertical shaft on left (cols 13..28)
    rect(10, 29, h - 3, 55, "#"); // giant central mountain core!
    pad(h - 5, 19, 6);
    rect(19, 13, 20, 19, "#"); set(18, 16, "B"); set(18, 17, "B");
    rect(13, 21, 14, 27, "#"); set(12, 24, "B"); set(12, 25, "B");
    set(15, 22, "P"); set(8, 18, "P");
    // High skyway across top of mountain (y = 9)
    set(9, 42, "C");
    set(5, 36, "P"); set(5, 49, "P");
    // Tower 2 dive shaft on right (cols 56..74)
    set(8, 63, "P"); set(14, 67, "P");
    pad(h - 5, 64, 6);
    rect(h - 4, w - 12, h - 3, w - 5, "#"); set(h - 5, w - 7, "G");
  });

  // 18 · Spiral Climb — climb from the bottom cavern floor all the way to a sky summit!
  makeCreativeCourse("18 · Spiral Climb", "Launch from the cavern floor all the way to a sky perch!", 74, 32, ({ set, rect, pad, w, h }) => {
    rect(h - 4, 4, h - 3, 14, "#"); set(h - 5, 8, "S");
    // Alternating wide climb balconies climbing upward!
    const decks = [[24, 24], [20, 44], [16, 22], [12, 46], [8, 28]];
    decks.forEach(([r, c], i) => {
      rect(r + 1, c - 6, r + 2, c + 6, "#");
      set(r, c - 1, "B"); set(r, c, "B");
      if (i === 2) set(r, c + 4, "C");
      set(r - 4, c + (i % 2 === 0 ? 10 : -10), "P");
    });
    pad(h - 5, 34, 6); pad(h - 5, 56, 6);
    rect(8, w - 14, 10, w - 5, "#"); set(7, w - 8, "G");
  });

  // 19 · Star Core Finale — epic multi-act finale: Cliff Dive + Split Route + Pendulum Dome + Sky Finish!
  makeCreativeCourse("19 · Star Core Finale", "The ultimate 4-act cave speedrun — drop, split, swing & soar!", 126, 26, ({ set, rect, pad, w, h }) => {
    // Act 1: Cliff Dive
    rect(8, 4, h - 3, 12, "#"); set(7, 7, "S");
    set(8, 20, "P"); pad(h - 5, 25, 6);
    // Act 2: High/Low Split
    rect(13, 34, 15, 66, "#");
    set(6, 42, "P"); set(6, 56, "P"); set(12, 50, "C");
    pad(h - 5, 42, 5); pad(h - 5, 58, 5);
    // Act 3: Pendulum Cathedral
    set(7, 76, "P"); set(13, 84, "P"); set(7, 94, "P");
    rect(h - 5, 82, h - 3, 88, "#"); set(h - 6, 85, "C");
    pad(h - 5, 72, 5); pad(h - 5, 98, 6);
    // Act 4: Sky Summit Finale!
    set(6, 106, "P");
    rect(10, w - 12, h - 3, w - 5, "#"); set(9, w - 7, "G");
  });

  // ---- Save / Load Best Times ----
  const STORAGE_KEY = "rope_rush_best_times_v1";
  let bestTimes = {};
  try {
    bestTimes = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch { bestTimes = {}; }
  function saveBestTimes() {
    maybePersistSlot();
  }

  // ---- Game State ----
  let currentCourseIdx = 0;
  let mode = "title"; // "title" | "playing" | "finished"
  let level = null;
  let particles = [];
  let afterimages = [];
  let popups = [];
  let speedLines = [];
  let time = 0;
  let runTimer = 0;
  let timerStarted = false;
  let wrapsCount = 0;
  let hintDismissed = false;
  let hitstop = 0;
  let shakeMag = 0;
  let flashAlpha = 0;
  let lastCheckpoint = null;
  let eatTimer = 0; // Plays 6-frame banana toss intro on course start!
  let smashTimer = 0; // Plays 5-frame belly-slam animation when breaking fruit blocks
  let fatScale = 1.0; // Grows chunkier as monkey eats fruit!
  let fruitsEarned = 0;
  let bananaScore = 0;
  let bananaPopTimer = 0;
  let fallingFruits = [];
  let hudFruits = []; // Fruits flying straight up into the #bananaHud counter!
  let bonus = null; // Active vertical layer-smashing bonus drop state

  // Player state
  const player = {
    x: 0, y: 0,
    vx: 0, vy: 0,
    grounded: false,
    zeroG: false,
    facing: 1,
    scaleX: 1,
    scaleY: 1,
    rot: 0,
    deadTimer: 0,
    coyoteTimer: 0,
    jumpBufferTimer: 0
  };

  // Tether / rope state
  // rope.points = [anchorPoint, wrap1, wrap2, ...] where last element is the active pivot
  const rope = {
    active: false,
    points: [], // each: { x, y, tileX, tileY, side, isPeg }
    restLen: 0,
    currentLen: 0,
    tension: 0,
    latchFlash: 0
  };

  // Camera state
  const cam = {
    x: 0, y: 0,
    zoom: 1,
    targetZoom: 1
  };

  // Mouse input
  const mouse = {
    sx: 0, sy: 0,
    wx: 0, wy: 0,
    down: false,
    aimHit: null // { x, y, nx, ny, tileX, tileY, isPeg, snapped }
  };

  // Keyboard input for walking & jumping to get started
  const keys = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    camLeft: false,
    camRight: false,
    jumpPressed: false
  };

  // ---- Speedrun Par-Time Medals (Bronze <20s, Silver <15s, Gold <10s, Titanium <5s) ----
  const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3, titanium: 4 };
  const MEDAL_REWARDS = { bronze: 10, silver: 20, gold: 40, titanium: 80 };

  function getCoursePars() {
    return { titanium: 5, gold: 10, silver: 15, bronze: 20 };
  }

  function getMedalForTime(idx, sec) {
    if (sec == null) return "none";
    if (sec < 5) return "titanium";
    if (sec < 10) return "gold";
    if (sec < 15) return "silver";
    if (sec < 20) return "bronze";
    return "none";
  }

  function medalIconHTML(tier, size = 24) {
    const palettes = {
      titanium: { outer: "#9fc5e8", inner: "#eaf4ff", star: "#4874a6", ribL: "#3c6ea8", ribR: "#2b5282", tip: "Titanium (<5s)" },
      gold:     { outer: "#f2be35", inner: "#fff2a6", star: "#b57409", ribL: "#d6453a", ribR: "#a82e24", tip: "Gold (<10s)" },
      silver:   { outer: "#b8c4d1", inner: "#f0f4f8", star: "#64748b", ribL: "#4e79a7", ribR: "#365a82", tip: "Silver (<15s)" },
      bronze:   { outer: "#cf834c", inner: "#f5c59f", star: "#7d4219", ribL: "#8c5332", ribR: "#693b21", tip: "Bronze (<20s)" },
      none:     { outer: "#cfc3b0", inner: "#e6dccb", star: "#b5a68e", ribL: "#c4b6a0", ribR: "#b0a28c", tip: "No medal yet (<20s)" },
    };
    const p = palettes[tier] || palettes.none;
    const op = tier === "none" ? ' opacity="0.45"' : "";
    return `<svg class="medal-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="${p.tip}"${op}>`
      + `<title>${p.tip}</title>`
      + `<polygon points="6,1 11,1 13,10 8,10" fill="${p.ribL}"/>`
      + `<polygon points="18,1 13,1 11,10 16,10" fill="${p.ribR}"/>`
      + `<circle cx="12" cy="15" r="8" fill="${p.outer}"/>`
      + `<circle cx="12" cy="15" r="5.6" fill="${p.inner}"/>`
      + `<polygon points="12,10.6 13.3,13.4 16.4,13.8 14.1,15.9 14.7,19 12,17.4 9.3,19 9.9,15.9 7.6,13.8 10.7,13.4" fill="${p.star}"/>`
      + `</svg>`;
  }

  // ---- True Infinite Streaming Endless Cave (Progressive Difficulty + Seamless Chunks!) ----
  function endlessRng() {
    endlessRngState = (endlessRngState * 1664525 + 1013904223) >>> 0;
    return endlessRngState / 4294967296;
  }

  function appendEndlessChunk() {
    if (!level) return;
    const h = level.h;
    const chunkW = 24;
    const startX = level.w;
    const chunkIdx = endlessChunksBuilt++;
    const diff = Math.min(1.0, chunkIdx / 22); // Smooth difficulty ramp 0 -> 1+

    // Extend grid rows with empty air + top/bottom cave shell
    for (let gy = 0; gy < h; gy++) {
      for (let dx = 0; dx < chunkW; dx++) {
        level.grid[gy].push((gy <= 1 || gy >= h - 2) ? 1 : 0);
      }
    }
    level.w += chunkW;
    level.worldW = level.w * TILE;

    const setRect = (y0, x0, y1, x1, val) => {
      for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
        for (let x = Math.max(startX, x0); x <= Math.min(level.w - 1, x1); x++) {
          level.grid[y][x] = val;
        }
      }
    };
    const addPeg = (gx, gy) => {
      if (gy >= 2 && gy <= h - 3 && gx >= startX && gx < level.w) {
        level.grid[gy][gx] = 2;
        level.pegs.push({ gx, gy });
      }
    };
    const addBounce = (gx, gy, span = 2) => {
      if (gy >= 3 && gy <= h - 3 && gx >= startX && gx + span <= level.w) {
        level.bounces.push({ gx, gy, span, squish: 0 });
      }
    };
    const addSpike = (gx, gy) => {
      if (gy >= 3 && gy <= h - 3 && gx >= startX && gx < level.w && level.grid[gy][gx] === 0 && level.grid[gy + 1][gx] === 1) {
        level.spikes.push({ gx, gy });
      }
    };

    const kind = (chunkIdx + Math.floor(endlessRng() * 2)) % 6;

    if (kind === 0) {
      // Wide Swing Abyss — gets wider & adds floor spikes deeper in!
      const pY1 = 4 + Math.floor(endlessRng() * 3);
      const pY2 = 4 + Math.floor(endlessRng() * 3);
      addPeg(startX + 6, pY1);
      addPeg(startX + 16, pY2);
      if (diff > 0.25) {
        for (let dx = 5; dx < chunkW - 5; dx += 3) {
          if (endlessRng() < 0.45 + diff * 0.35) addSpike(startX + dx, h - 3);
        }
      }
      setRect(14, startX + chunkW - 4, h - 2, startX + chunkW - 1, 1);
    } else if (kind === 1) {
      // Bounce Vault — taller walls as difficulty increases!
      const wallTop = Math.max(7, Math.round(10 - diff * 3));
      setRect(15, startX + 1, h - 2, startX + 5, 1);
      addBounce(startX + 2, 14, 2);
      setRect(wallTop, startX + 8, h - 2, startX + 13, 1);
      addPeg(startX + 7, 4);
      addPeg(startX + 18, 5);
      if (diff > 0.35) addSpike(startX + 10, wallTop - 1);
    } else if (kind === 2) {
      // Narrowing Wave Tunnel — corridor tightens gently from 10 tiles down to 6 tiles!
      const halfOpen = Math.max(3, Math.round(5 - diff * 1.8));
      for (let dx = 0; dx < chunkW; dx++) {
        const wave = Math.round(Math.sin((dx / chunkW) * Math.PI * 2 + chunkIdx) * (2 + diff * 1.4));
        const mid = 10 + wave;
        const ceilY = Math.max(2, mid - halfOpen);
        const floorY = Math.min(h - 3, mid + halfOpen);
        setRect(0, startX + dx, ceilY, startX + dx, 1);
        setRect(floorY, startX + dx, h - 1, startX + dx, 1);
        if (dx === 7 || dx === 17) addPeg(startX + dx, Math.max(3, ceilY + 2));
      }
    } else if (kind === 3) {
      // Stalactite Pillars Gauntlet
      const hangH = Math.min(8, Math.round(5 + diff * 3));
      setRect(2, startX + 5, 2 + hangH, startX + 6, 1);
      setRect(12, startX + 12, h - 2, startX + 13, 1);
      setRect(2, startX + 18, 2 + Math.max(4, hangH - 1), startX + 19, 1);
      addPeg(startX + 9, 5);
      addPeg(startX + 16, 6);
      addBounce(startX + 12, 11, 2);
    } else if (kind === 4) {
      // Sky-Hook Floating Islands + Periodic Checkpoint!
      const iy = 11 + Math.floor(endlessRng() * 3);
      setRect(iy, startX + 6, iy + 1, startX + 16, 1);
      addPeg(startX + 4, 4);
      addPeg(startX + 19, 4);
      if (diff > 0.3) {
        addSpike(startX + 4, h - 3);
        addSpike(startX + 18, h - 3);
      }
      if (chunkIdx > 0 && chunkIdx % 2 === 0) {
        const cx = startX + 11;
        const cy = iy - 1;
        level.checkpoints.push({
          gx: cx, gy: cy,
          x: cx * TILE + TILE * 0.5,
          y: cy * TILE + TILE * 0.5,
          activated: false,
          anim: 0
        });
      }
    } else {
      // Drop & Bounce Climb Canyon
      setRect(2, startX + 2, 7, startX + 9, 1);
      setRect(14, startX + 12, h - 2, startX + 16, 1);
      addBounce(startX + 13, 13, 2);
      addPeg(startX + 11, 5);
      addPeg(startX + 20, 4);
      setRect(9, startX + 20, h - 2, startX + 23, 1);
    }

    // Auto-decorate new chunk (vines, stalactites, foliage)
    for (let gy = 1; gy < h - 1; gy++) {
      for (let gx = startX; gx < level.w; gx++) {
        if (level.grid[gy][gx] !== 0) continue;
        const r = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;
        if (level.grid[gy - 1][gx] === 1) {
          if (r < 0.09) {
            const segs = 5 + Math.floor((r * 73) % 4);
            const segLen = 20 + ((r * 37) % 8);
            const rx = gx * TILE + TILE * (0.28 + ((r * 91) % 0.44));
            const ry = gy * TILE;
            const nodes = [];
            for (let s = 0; s <= segs; s++) {
              nodes.push({ x: rx, y: ry + s * segLen, ox: rx, oy: ry + s * segLen });
            }
            level.vines.push({ nodes, segLen, seed: r * 40 });
          } else if (r >= 0.09 && r < 0.16) {
            level.stalactites.push({
              x: gx * TILE + TILE * 0.5,
              y: gy * TILE,
              w: 44 + ((r * 55) % 24),
              h: 64 + ((r * 77) % 44)
            });
          }
        }
        if (level.grid[gy + 1][gx] === 1 && r < 0.11 && !level.spikes.some(s => s.gx === gx && s.gy === gy)) {
          level.foliage.push({
            kind: r < 0.05 ? "bush" : "flower",
            x: gx * TILE + TILE * 0.5,
            y: (gy + 1) * TILE,
            seed: r * 35
          });
        }
      }
    }

    // Spawn 1-3 breakable 2x2 banana fruit stones inside each new Endless chunk!
    if (CHARACTER_MODE === "monkey") {
      if (!level.fruitBlocks) level.fruitBlocks = [];
      const stoneTarget = 1 + (chunkIdx >= 2 ? 1 : 0) + (chunkIdx >= 7 ? 1 : 0);
      let placed = 0;
      for (let tries = 0; tries < 24 && placed < stoneTarget; tries++) {
        const gx = startX + 3 + Math.floor(endlessRng() * (chunkW - 6));
        const gy = 5 + Math.floor(endlessRng() * (h - 9));
        if (level.grid[gy][gx] === 0 && level.grid[gy + 1][gx] === 0 && level.grid[gy][gx + 1] === 0 && level.grid[gy + 1][gx + 1] === 0) {
          const fx = (gx + 1) * TILE;
          const fy = (gy + 1) * TILE;
          if (!level.fruitBlocks.some(b => Math.hypot(b.x - fx, b.y - fy) < TILE * 4)) {
            level.fruitBlocks.push({ x: fx, y: fy, w: TILE * 2, h: TILE * 2, broken: false });
            placed++;
          }
        }
      }
    }
  }

  function loadEndlessCourse() {
    endlessMode = true;
    endlessDepth = 1;
    endlessDist = 0;
    endlessStyle = 0;
    endlessCombo = 1;
    endlessComboTimer = 0;
    endlessPeakSpeed = 0;
    endlessChunksBuilt = 0;
    endlessRngState = (Date.now() & 0xfffffff) || 1337;

    // Cozy 14-tile launch cavern with open right side (no closing wall, no exit door!)
    const h = 20;
    const initW = 14;
    const g = Array.from({ length: h }, (_, y) =>
      Array.from({ length: initW }, (_, x) => (y <= 1 || y >= h - 2 || x <= 1 ? "#" : "."))
    );
    for (let y = 13; y <= h - 2; y++) for (let x = 2; x <= 9; x++) g[y][x] = "#";
    g[12][4] = "S";
    g[5][10] = "P";

    currentEndlessDef = {
      name: "Endless Cave",
      desc: "True infinite procedural cave",
      map: g.map(r => r.join("")),
      isEndless: true,
    };
    loadCourse(currentCourseIdx, false, currentEndlessDef);
    // Place goal unreachable so normal goal-collision never ends Endless early
    level.goal = { gx: -999, gy: -999, x: -999999, y: -999999 };
    // Stream 4 chunks ahead immediately!
    for (let i = 0; i < 4; i++) appendEndlessChunk();
    updateHUD();
  }

  function finishEndlessRun() {
    if (!endlessMode || mode !== "playing") return;
    audio.unlock();
    if (CHARACTER_MODE === "monkey") {
      startBonusDrop();
    } else {
      finishCourse(wrapsCount);
    }
  }

  // ---- Level Parser ----
  function loadCourse(idx, keepCheckpoint = false, customDef = null) {
    if (!customDef) {
      endlessMode = false;
      currentEndlessDef = null;
      currentCourseIdx = idx;
    }
    const def = customDef || COURSES[idx];
    const rows = def.map;
    const h = rows.length;
    const w = Math.max(...rows.map(r => r.length));

    const grid = [];
    const pegs = [];
    const bounces = [];
    const spikes = [];
    const checkpoints = [];
    let spawn = { x: TILE * 2, y: TILE * 8 };
    let goal = { x: (w - 4) * TILE, y: TILE * 8 };

    for (let gy = 0; gy < h; gy++) {
      grid[gy] = [];
      for (let gx = 0; gx < w; gx++) {
        const ch = (rows[gy][gx] || ".");
        if (ch === "#") {
          grid[gy][gx] = 1;
        } else if (ch === "P") {
          grid[gy][gx] = 2;
          pegs.push({ gx, gy });
        } else if (ch === "B") {
          grid[gy][gx] = 0;
          bounces.push({ gx, gy, squish: 0 });
        } else if (ch === "^") {
          grid[gy][gx] = 0;
          spikes.push({ gx, gy });
        } else if (ch === "S") {
          grid[gy][gx] = 0;
          spawn = { x: gx * TILE + TILE * 0.5, y: gy * TILE + TILE * 0.5 };
        } else if (ch === "C") {
          grid[gy][gx] = 0;
          checkpoints.push({ gx, gy, x: gx * TILE + TILE * 0.5, y: gy * TILE + TILE * 0.5, activated: false, anim: 0 });
        } else if (ch === "G") {
          grid[gy][gx] = 0;
          goal = { gx, gy, x: gx * TILE + TILE * 0.5, y: gy * TILE + TILE * 0.5 };
        } else {
          grid[gy][gx] = 0;
        }
      }
    }

    // Group adjacent bounce tiles horizontally for crisp 2-tile pad rendering
    const bounceGroups = [];
    const usedB = new Set();
    for (const b of bounces) {
      const k = `${b.gx},${b.gy}`;
      if (usedB.has(k)) continue;
      const right = bounces.find(o => o.gx === b.gx + 1 && o.gy === b.gy && !usedB.has(`${o.gx},${o.gy}`));
      if (right) {
        usedB.add(k);
        usedB.add(`${right.gx},${right.gy}`);
        bounceGroups.push({ gx: b.gx, gy: b.gy, span: 2, squish: 0 });
      } else {
        usedB.add(k);
        bounceGroups.push({ gx: b.gx, gy: b.gy, span: 1, squish: 0 });
      }
    }

    // Auto-decorate cave deterministically with vines, stalactites, foliage & amber gems!
    const vines = [];
    const stalactites = [];
    const foliage = [];
    const gems = [];
    const hash = (a, b) => Math.abs(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) % 1;

    for (let gy = 1; gy < h - 1; gy++) {
      for (let gx = 1; gx < w - 1; gx++) {
        if (grid[gy][gx] !== 0) continue;
        const r = hash(gx, gy);
        const ceilSolid = grid[gy - 1][gx] === 1;
        const floorSolid = grid[gy + 1][gx] === 1;
        // Ceiling vines & stalactites (tasteful sparse accents, never overcrowded!)
        if (ceilSolid && gy + 3 < h && grid[gy + 1][gx] === 0 && grid[gy + 2][gx] === 0) {
          if (gx % 5 === 0 && r < 0.32) {
            const count = 5 + Math.floor(r * 5); // 5..9 hanging segments
            const segLen = 20;
            const ax = gx * TILE + TILE * 0.5;
            const ay = gy * TILE - 2;
            const nodes = [];
            for (let k = 0; k < count; k++) {
              nodes.push({ x: ax, y: ay + k * segLen, ox: ax, oy: ay + k * segLen });
            }
            vines.push({ x: ax, y: ay, seed: r * 20, segLen, nodes });
          } else if (gx % 6 === 3 && r > 0.72 && !keepCheckpoint) {
            stalactites.push({
              x: gx * TILE + TILE * 0.5,
              y: gy * TILE,
              w: TILE * 0.68,
              h: TILE * (0.7 + (r - 0.72) * 0.85)
            });
          }
        }
        // Floor bushes & flowers (sparse natural accents away from spawn, goal, bounce pads)
        const nearSpecial =
          Math.hypot(gx * TILE + TILE * 0.5 - spawn.x, gy * TILE + TILE * 0.5 - spawn.y) < TILE * 2 ||
          Math.hypot(gx * TILE + TILE * 0.5 - goal.x, gy * TILE + TILE * 0.5 - goal.y) < TILE * 2 ||
          bounceGroups.some(b => Math.abs(b.gx - gx) <= 1 && b.gy === gy);
        if (floorSolid && !nearSpecial && r < 0.14) {
          foliage.push({
            kind: r < 0.06 ? "bush" : "flower",
            x: gx * TILE + TILE * 0.5,
            y: (gy + 1) * TILE,
            seed: r * 35
          });
        }
      }
    }

    level = {
      w, h,
      worldW: w * TILE,
      worldH: h * TILE,
      grid,
      pegs,
      bounces: bounceGroups,
      spikes,
      checkpoints,
      spawn,
      goal,
      vines,
      stalactites,
      foliage
    };

    if (!keepCheckpoint) {
      lastCheckpoint = null;
      runTimer = 0;
      timerStarted = false;
      wrapsCount = 0;
    }

    resetPlayer(false);
    updateHUD();
  }

  function resetPlayer(isDeath = false) {
    const sp = (isDeath && lastCheckpoint) ? lastCheckpoint : level.spawn;
    player.x = sp.x;
    player.y = sp.y;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.zeroG = false;
    player.scaleX = 1;
    player.scaleY = 1;
    player.rot = 0;
    player.deadTimer = 0;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    smashTimer = 0;
    fallingFruits = [];
    if (CHARACTER_MODE === "monkey" && !isDeath && mode === "playing") {
      eatTimer = 1.8; // Hilarious banana toss & swallow intro right on the start ledge!
      fruitsEarned = 0;
      bananaScore = 0;
      fatScale = 1.0;
      hudFruits = [];
      bonus = null;
    } else {
      eatTimer = 0;
    }
    // Later levels pack more and more loot-full 2x2 breakable fruit blocks!
    if (level && !level.fruitBlocks && CHARACTER_MODE === "monkey") {
      level.fruitBlocks = [];
      const targetBlocks = endlessMode
        ? Math.min(18, 3 + Math.floor(endlessDepth * 0.6))
        : (2 + Math.floor(currentCourseIdx / 2.5)); // +1 fruit stone every 2-3 levels
      const added = new Set();
      const tryAdd = (x, y) => {
        if (level.fruitBlocks.length >= targetBlocks) return;
        const key = `${Math.round(x / (TILE * 2))},${Math.round(y / (TILE * 2))}`;
        if (added.has(key)) return;
        if (y < TILE * 2 || y > (level.h - 2) * TILE) return;
        added.add(key);
        level.fruitBlocks.push({ x, y, w: TILE * 2, h: TILE * 2, broken: false });
      };
      // Prioritize bounce arcs, then pegs, then safe mid-tunnel air spots
      for (const b of level.bounces) {
        tryAdd((b.gx + b.span * 0.5) * TILE, (b.gy - 3.2) * TILE);
      }
      for (const p of level.pegs) {
        tryAdd(p.gx * TILE + TILE * 0.5, (p.gy + 3.2) * TILE);
      }
      for (const p of level.pegs) {
        tryAdd((p.gx + 2.5) * TILE, (p.gy + 1.5) * TILE);
      }
    } else if (level && level.fruitBlocks && !isDeath) {
      for (const fb of level.fruitBlocks) fb.broken = false;
    }
    rope.active = false;
    rope.points = [];
    rope.tension = 0;
    afterimages = [];

    if (!isDeath) {
      cam.x = player.x + 120;
      cam.y = player.y - 40;
      cam.zoom = 1;
    }
  }

  function triggerDeath() {
    if (player.deadTimer > 0) return;
    audio.playDeath();
    hitstop = 0.055;
    shakeMag = 14;
    flashAlpha = 0.32;
    spawnBurst(player.x, player.y, 26, "#e85d3a", 460);
    spawnBurst(player.x, player.y, 16, "#fdf6e3", 320);
    rope.active = false;
    rope.points = [];
    mouse.down = false;
    player.deadTimer = 0.24; // Crisp, near-instant restart feel
  }

  function isSolid(gx, gy) {
    if (!level || gx < 0 || gy < 0 || gx >= level.w || gy >= level.h) return false;
    return level.grid[gy][gx] !== 0;
  }

  // ---- Geometry Helpers for Raycasting & Corner Wrapping ----
  function rayAABB(ox, oy, dx, dy, minX, minY, maxX, maxY) {
    let tmin = -Infinity, tmax = Infinity;
    let nx = 0, ny = 0;
    if (Math.abs(dx) > 1e-8) {
      const tx1 = (minX - ox) / dx;
      const tx2 = (maxX - ox) / dx;
      const tnear = Math.min(tx1, tx2);
      const tfar = Math.max(tx1, tx2);
      if (tnear > tmin) {
        tmin = tnear;
        nx = dx > 0 ? -1 : 1;
        ny = 0;
      }
      tmax = Math.min(tmax, tfar);
    } else if (ox < minX || ox > maxX) return null;

    if (Math.abs(dy) > 1e-8) {
      const ty1 = (minY - oy) / dy;
      const ty2 = (maxY - oy) / dy;
      const tnear = Math.min(ty1, ty2);
      const tfar = Math.max(ty1, ty2);
      if (tnear > tmin) {
        tmin = tnear;
        nx = 0;
        ny = dy > 0 ? -1 : 1;
      }
      tmax = Math.min(tmax, tfar);
    } else if (oy < minY || oy > maxY) return null;

    if (tmax < tmin || tmin < 0) return null;
    return { t: tmin, x: ox + dx * tmin, y: oy + dy * tmin, nx, ny };
  }

  function raycastWorld(ox, oy, dx, dy, maxDist = 4000) {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    const ndx = dx / len, ndy = dy / len;
    let best = null;

    // Collect solid tiles in bounding sweep (fast enough for these level sizes)
    for (let gy = 0; gy < level.h; gy++) {
      for (let gx = 0; gx < level.w; gx++) {
        const cell = level.grid[gy][gx];
        if (cell === 0) continue;
        const hit = rayAABB(ox, oy, ndx, ndy, gx * TILE, gy * TILE, (gx + 1) * TILE, (gy + 1) * TILE);
        if (hit && hit.t <= maxDist && hit.t > 6 && (!best || hit.t < best.t)) {
          best = { ...hit, gx, gy, isPeg: cell === 2, snapped: false };
        }
      }
    }
    return best;
  }

  // Generous snap assist toward visible spiral Anchor Pegs and exposed rock corners
  function findAimTarget() {
    const dx = mouse.wx - player.x;
    const dy = mouse.wy - player.y;
    const direct = raycastWorld(player.x, player.y, dx, dy, 4000);

    // 1. Highest priority: snap directly to center of visible spiral Anchor Pegs
    let bestSnap = null;
    let bestDist = SNAP_RADIUS;

    for (const peg of level.pegs) {
      const px = peg.gx * TILE + TILE * 0.5;
      const py = peg.gy * TILE + TILE * 0.5;
      const d = Math.hypot(mouse.wx - px, mouse.wy - py);
      if (d < bestDist) {
        const los = raycastWorld(player.x, player.y, px - player.x, py - player.y, 4000);
        if (los && los.gx === peg.gx && los.gy === peg.gy) {
          bestDist = d;
          bestSnap = { ...los, x: px, y: py, snapped: true, isPeg: true };
        }
      }
    }
    if (bestSnap) return bestSnap;

    // 2. Next priority: snap to nearby exposed rock corners (stalactites & shaft lips)
    let bestCorner = null;
    let bestCornerDist = 64;
    const minGX = Math.max(0, Math.floor((mouse.wx - bestCornerDist) / TILE));
    const maxGX = Math.min(level.w - 1, Math.floor((mouse.wx + bestCornerDist) / TILE));
    const minGY = Math.max(0, Math.floor((mouse.wy - bestCornerDist) / TILE));
    const maxGY = Math.min(level.h - 1, Math.floor((mouse.wy + bestCornerDist) / TILE));

    for (let gy = minGY; gy <= maxGY; gy++) {
      for (let gx = minGX; gx <= maxGX; gx++) {
        if (!isSolid(gx, gy)) continue;
        for (const c of getExposedCorners(gx, gy)) {
          const d = Math.hypot(mouse.wx - c.x, mouse.wy - c.y);
          if (d < bestCornerDist) {
            const los = raycastWorld(player.x, player.y, (c.x - c.ox * 2) - player.x, (c.y - c.oy * 2) - player.y, 4000);
            if (los && los.gx === gx && los.gy === gy) {
              bestCornerDist = d;
              bestCorner = { x: c.x, y: c.y, gx, gy, isPeg: false, snapped: true, isCorner: true };
            }
          }
        }
      }
    }
    if (bestCorner) return bestCorner;

    return direct;
  }

  // Check if segment (ax,ay)->(bx,by) clips a solid tile; return the outermost blocking corner!
  function segmentIntersectsTile(ax, ay, bx, by, minX, minY, maxX, maxY) {
    const dx = bx - ax, dy = by - ay;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-4) return false;
    const hit = rayAABB(ax, ay, dx / dist, dy / dist, minX, minY, maxX, maxY);
    if (!hit) return false;
    // Ignore tiny touches right at the endpoints so anchored pivots don't self-wrap
    return hit.t > 3 && hit.t < dist - 3;
  }

  // Exposed outer corners of a solid tile (corners that don't have adjacent solids on both sides)
  function getExposedCorners(gx, gy) {
    const x0 = gx * TILE, y0 = gy * TILE, x1 = x0 + TILE, y1 = y0 + TILE;
    const out = [];
    if (!isSolid(gx - 1, gy) && !isSolid(gx, gy - 1) && !isSolid(gx - 1, gy - 1)) out.push({ x: x0, y: y0, ox: -1, oy: -1 });
    if (!isSolid(gx + 1, gy) && !isSolid(gx, gy - 1) && !isSolid(gx + 1, gy - 1)) out.push({ x: x1, y: y0, ox: 1, oy: -1 });
    if (!isSolid(gx - 1, gy) && !isSolid(gx, gy + 1) && !isSolid(gx - 1, gy + 1)) out.push({ x: x0, y: y1, ox: -1, oy: 1 });
    if (!isSolid(gx + 1, gy) && !isSolid(gx, gy + 1) && !isSolid(gx + 1, gy + 1)) out.push({ x: x1, y: y1, ox: 1, oy: 1 });
    return out;
  }

  function cross2(ax, ay, bx, by) {
    return ax * by - ay * bx;
  }

  function tryWrapRope() {
    if (!rope.active || rope.points.length === 0) return;
    if (rope.points.length > 18) return; // safety cap

    const pivot = rope.points[rope.points.length - 1];
    const minGX = Math.max(0, Math.floor(Math.min(player.x, pivot.x) / TILE) - 1);
    const maxGX = Math.min(level.w - 1, Math.floor(Math.max(player.x, pivot.x) / TILE) + 1);
    const minGY = Math.max(0, Math.floor(Math.min(player.y, pivot.y) / TILE) - 1);
    const maxGY = Math.min(level.h - 1, Math.floor(Math.max(player.y, pivot.y) / TILE) + 1);

    let chosenCorner = null;
    let bestScore = Infinity;

    for (let gy = minGY; gy <= maxGY; gy++) {
      for (let gx = minGX; gx <= maxGX; gx++) {
        if (!isSolid(gx, gy)) continue;
        // Shrink test box slightly by 1px to avoid false grazes on exact edge
        if (!segmentIntersectsTile(player.x, player.y, pivot.x, pivot.y, gx * TILE + 1, gy * TILE + 1, (gx + 1) * TILE - 1, (gy + 1) * TILE - 1)) {
          continue;
        }
        const corners = getExposedCorners(gx, gy);
        for (const c of corners) {
          // Distance from corner to rope segment
          const vx = pivot.x - player.x, vy = pivot.y - player.y;
          const vlen2 = vx * vx + vy * vy;
          if (vlen2 < 1) continue;
          const t = Math.max(0, Math.min(1, ((c.x - player.x) * vx + (c.y - player.y) * vy) / vlen2));
          const cx = player.x + vx * t, cy = player.y + vy * t;
          const d = Math.hypot(c.x - cx, c.y - cy);
          // Ghost cleanly through nearby corners within 5 tiles of the active pivot!
          if (Math.hypot(c.x - pivot.x, c.y - pivot.y) < 5 * TILE) continue;
          if (d < bestScore && d < TILE * 0.72) {
            bestScore = d;
            chosenCorner = c;
          }
        }
      }
    }

    if (chosenCorner) {
      // Slight 0.6px outward nudge so the wrap vertex sits cleanly outside the solid tile
      const wx = chosenCorner.x + chosenCorner.ox * 0.6;
      const wy = chosenCorner.y + chosenCorner.oy * 0.6;
      const oldLen = Math.hypot(player.x - pivot.x, player.y - pivot.y);
      const segLen = Math.hypot(pivot.x - wx, pivot.y - wy);
      const newLen = Math.max(24, rope.restLen - segLen);

      // Determine winding sign so we know when the player swings back to unwrap
      const vPrevX = pivot.x - wx, vPrevY = pivot.y - wy;
      const vPlayerX = player.x - wx, vPlayerY = player.y - wy;
      const sign = Math.sign(cross2(vPrevX, vPrevY, vPlayerX, vPlayerY)) || 1;

      rope.points.push({ x: wx, y: wy, sign, ox: chosenCorner.ox, oy: chosenCorner.oy });
      rope.restLen = newLen;

      // REAL PHYSICS: Tetherball angular-momentum acceleration on wrap!
      // When free length shrinks suddenly around a corner, speed rockets up!
      const currDist = Math.hypot(player.x - wx, player.y - wy);
      const ratio = Math.min(WRAP_BOOST_CLAMP, Math.max(1.06, Math.sqrt(oldLen / Math.max(28, currDist))));
      player.vx *= ratio;
      player.vy *= ratio;
      const spd = Math.hypot(player.vx, player.vy);
      if (spd > MAX_SPEED) {
        player.vx = (player.vx / spd) * MAX_SPEED;
        player.vy = (player.vy / spd) * MAX_SPEED;
      }

      wrapsCount++;
      addEndlessStyle(35);
      audio.playWrap(rope.points.length - 1);
      shakeMag = Math.max(shakeMag, 4.5);
      hitstop = Math.max(hitstop, 0.014);
      spawnBurst(wx, wy, 10, "#ffd166", 240);
      spawnPopup(wx, wy - 14, "WRAP!", "#fff6d6");
    }
  }

  function tryUnwrapRope() {
    if (!rope.active || rope.points.length <= 1) return;
    const cur = rope.points[rope.points.length - 1];
    const prev = rope.points[rope.points.length - 2];

    const vPrevX = prev.x - cur.x, vPrevY = prev.y - cur.y;
    const vPlayerX = player.x - cur.x, vPlayerY = player.y - cur.y;
    const c = cross2(vPrevX, vPrevY, vPlayerX, vPlayerY);

    // If the player swings back across the line connecting prev->cur, unwrap!
    if (cur.sign * c < -2) {
      const segLen = Math.hypot(prev.x - cur.x, prev.y - cur.y);
      rope.restLen += segLen;
      rope.points.pop();
    }
  }

  // ---- Input Events ----
  function updateMouseWorld() {
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    mouse.wx = (mouse.sx - cx) / cam.zoom + cam.x;
    mouse.wy = (mouse.sy - cy) / cam.zoom + cam.y;
  }

  canvas.addEventListener("mousemove", e => {
    const rect = canvas.getBoundingClientRect();
    mouse.sx = e.clientX - rect.left;
    mouse.sy = e.clientY - rect.top;
  });

  canvas.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    audio.unlock();
    if (mode === "monument") {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      mouse.sx = mx;
      mouse.sy = my;
      if (!monExplore) {
        for (const tab of monTabRects) {
          if (mx >= tab.x && mx <= tab.x + tab.w && my >= tab.y && my <= tab.y + tab.h) {
            activeMonumentIdx = tab.idx;
            audio.playCheckpoint();
            return;
          }
        }
      }
      mouse.down = true;
      return;
    }
    if (mode !== "playing" || player.deadTimer > 0) return;
    const rect = canvas.getBoundingClientRect();
    mouse.sx = e.clientX - rect.left;
    mouse.sy = e.clientY - rect.top;
    updateMouseWorld();
    mouse.down = true;
    fireTether();
  });

  window.addEventListener("mouseup", e => {
    if (e.button !== 0) return;
    if (mouse.down) {
      mouse.down = false;
      releaseTether();
    }
  });

  // Touch support
  canvas.addEventListener("touchstart", e => {
    e.preventDefault();
    audio.unlock();
    if (mode !== "playing" || player.deadTimer > 0) return;
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    mouse.sx = t.clientX - rect.left;
    mouse.sy = t.clientY - rect.top;
    updateMouseWorld();
    mouse.down = true;
    fireTether();
  }, { passive: false });

  canvas.addEventListener("touchmove", e => {
    e.preventDefault();
    const t = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    mouse.sx = t.clientX - rect.left;
    mouse.sy = t.clientY - rect.top;
  }, { passive: false });

  window.addEventListener("touchend", () => {
    if (mouse.down) {
      mouse.down = false;
      releaseTether();
    }
  });

  window.addEventListener("keydown", e => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.up = true;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = true;
    if (e.key === "q" || e.key === "Q") keys.camLeft = true;
    if (e.key === "e" || e.key === "E") keys.camRight = true;
    if (e.key === " ") keys.jump = true;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") {
      if (!e.repeat) keys.jumpPressed = true;
    }
    if (e.key === "r" || e.key === "R") {
      if (mode === "playing" || mode === "finished") {
        elFinishOverlay.classList.add("hidden");
        mode = "playing";
        loadCourse(currentCourseIdx, false);
      }
    }
  });

  window.addEventListener("keyup", e => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.up = false;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = false;
    if (e.key === "q" || e.key === "Q") keys.camLeft = false;
    if (e.key === "e" || e.key === "E") keys.camRight = false;
    if (e.key === " ") keys.jump = false;
  });

  function fireTether() {
    const target = findAimTarget();
    if (!target) return;
    rope.active = true;
    rope.points = [{ x: target.x, y: target.y, sign: 0, isPeg: target.isPeg }];
    const d = Math.hypot(player.x - target.x, player.y - target.y);
    rope.restLen = d;
    rope.currentLen = d;
    rope.tension = 0;
    rope.latchFlash = 1;
    player.zeroG = false; // Chaining into a swing ends zero-G coast!
    player.grounded = false;

    if (!timerStarted) timerStarted = true;
    if (!hintDismissed) {
      hintDismissed = true;
      elHint.classList.add("fade-out");
    }

    // Big explosive swing multiplier when latching out of a run or jump!
    // No inward pull impulse — rope stays strictly fixed at exact click length!
    const enterSpd = Math.hypot(player.vx, player.vy);
    if (enterSpd > 80) {
      player.vx *= 1.45;
      player.vy *= 1.45;
    }

    const postSpd = Math.hypot(player.vx, player.vy);
    if (postSpd > MAX_SPEED) {
      player.vx = (player.vx / postSpd) * MAX_SPEED;
      player.vy = (player.vy / postSpd) * MAX_SPEED;
    }

    audio.playLatch(target.isPeg);
    shakeMag = Math.max(shakeMag, 5.5);
    player.scaleX = 0.78;
    player.scaleY = 1.28;
    spawnBurst(target.x, target.y, 14, target.isPeg ? "#ffd166" : "#f4e6c8", 260);
  }

  function releaseTether() {
    if (!rope.active) return;
    rope.active = false;
    rope.points = [];
    rope.tension = 0;

    const rawSpd = Math.hypot(player.vx, player.vy);
    const triggersZeroG = rawSpd >= ZERO_G_MIN_SPEED;

    const kick = triggersZeroG ? ZERO_G_KICK : RELEASE_KICK;
    player.vx *= kick;
    player.vy *= kick;
    // Slight buoyant upward pop so releases clear ledges cleanly
    player.vy -= 95;
    const spd = Math.hypot(player.vx, player.vy);
    if (spd > MAX_SPEED) {
      player.vx = (player.vx / spd) * MAX_SPEED;
      player.vy = (player.vy / spd) * MAX_SPEED;
    }
    player.zeroG = triggersZeroG;

    audio.playRelease(spd);
    shakeMag = Math.max(shakeMag, Math.min(12, spd / 120));
    if (triggersZeroG) {
      hitstop = 0.028;
      flashAlpha = Math.max(flashAlpha, 0.14);
      spawnBurst(player.x, player.y, 20, "#d6f5ff", 380);
      spawnPopup(player.x, player.y - 22, "ZERO-G!", "#d8f6ff");
    } else {
      spawnBurst(player.x, player.y, 10, "#f5ead6", 200);
    }
    player.scaleX = triggersZeroG ? 1.42 : 1.24;
    player.scaleY = triggersZeroG ? 0.68 : 0.82;
  }

  // ---- Particles & Juice ----
  function spawnBurst(x, y, count, color, speedMax) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 45 + Math.random() * speedMax;
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        size: 3 + Math.random() * 5,
        color,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        grav: 620
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    popups.push({ x, y, text, color, life: 0.55, maxLife: 0.55, vy: -58 });
  }

  // ---- Physics Update ----
  function stepPhysics(dt) {
    if (mode !== "playing") return;

    if (player.deadTimer > 0) {
      player.deadTimer -= dt;
      if (player.deadTimer <= 0) {
        resetPlayer(true);
      }
      return;
    }

    if (timerStarted) runTimer += dt;

    // Coyote time (0.13s grace period after leaving a ledge) + jump buffer (0.10s)
    if (player.grounded) {
      player.coyoteTimer = 0.13;
    } else {
      player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    }
    if (keys.jumpPressed) {
      player.jumpBufferTimer = 0.10;
    } else {
      player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
    }

    // Crisp zero-ice-skate walk & midair control (when not swinging or in Low-G coast)
    const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (!rope.active && !player.zeroG) {
      const maxWalk = 460;
      if (moveDir !== 0) {
        if (!timerStarted) timerStarted = true;
        if (Math.sign(player.vx) !== 0 && Math.sign(player.vx) !== moveDir) {
          // Instant snappy reversal when pressing opposite direction!
          player.vx = moveDir * Math.max(260, Math.min(maxWalk, Math.abs(player.vx)));
        } else if (Math.abs(player.vx) < maxWalk) {
          const accel = player.grounded ? 4200 : 3200;
          player.vx += moveDir * accel * dt;
          if (Math.abs(player.vx) > maxWalk) player.vx = moveDir * maxWalk;
        }
      } else {
        // Releasing left/right immediately zeros vx so midair positioning feels razor-tight!
        player.vx = 0;
      }
      if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        if (!timerStarted) timerStarted = true;
        audio.unlock();
        player.vy = -820;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
        player.scaleX = 0.78;
        player.scaleY = 1.26;
        audio.playThud(0.45);
        spawnBurst(player.x, player.y + PLAYER_RADIUS, 7, "#d9b98b", 120);
      }
    }
    keys.jumpPressed = false;

    const sdt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      // Light low-gravity float during zero-G coast (14% of normal gravity)
      player.vy += (player.zeroG ? GRAVITY * 0.14 : GRAVITY) * sdt;

      // ZERO drag while swinging so your velocity NEVER decays!
      const drag = rope.active ? 1.0 : (player.zeroG ? 0.9997 : 0.999);
      player.vx *= drag;
      player.vy *= drag;

      // Rigid tether that gradually reels shorter & speeds you up while holding + corner wrapping
      if (rope.active && rope.points.length > 0) {
        tryWrapRope();
        tryUnwrapRope();

        const MIN_ROPE_LEN = 90;
        const reelMult = 1 + upgLv("reel") * 0.12;
        const REEL_RATE = 115 * reelMult; // px/sec pulled tighter while holding
        const oldRest = rope.restLen;
        if (rope.restLen > MIN_ROPE_LEN) {
          rope.restLen = Math.max(MIN_ROPE_LEN, rope.restLen - REEL_RATE * sdt);
        }

        const pivot = rope.points[rope.points.length - 1];
        const dx = player.x - pivot.x;
        const dy = player.y - pivot.y;
        const dist = Math.hypot(dx, dy);
        rope.currentLen = rope.restLen;

        if (dist > 1) {
          const nx = dx / dist, ny = dy / dist;
          const preSpeed = Math.hypot(player.vx, player.vy);

          // Exact rigid circle at current reeled length (zero stretch!)
          player.x = pivot.x + nx * rope.restLen;
          player.y = pivot.y + ny * rope.restLen;

          // Tension glow & hum derived from centripetal speed
          rope.tension = Math.min(1.5, (preSpeed * preSpeed / Math.max(48, rope.restLen)) / 1900);

          // Strip ALL radial velocity and keep 100% speed on tangent!
          const radialVel = player.vx * nx + player.vy * ny;
          player.vx -= nx * radialVel;
          player.vy -= ny * radialVel;

          const postSpeed = Math.hypot(player.vx, player.vy);
          if (postSpeed > 1) {
            // Speed up naturally from angular momentum as rope reels shorter + smooth hold drive
            const reelBoost = oldRest > rope.restLen ? Math.min(1.02, oldRest / rope.restLen) : 1.0;
            const targetSpeed = Math.min(MAX_SPEED * (1 + upgLv("reel") * 0.05), preSpeed * reelBoost + 240 * reelMult * sdt);
            const scale = targetSpeed / postSpeed;
            player.vx *= scale;
            player.vy *= scale;
          }

          // Slight extra whip drive when wrapped around corners
          if (rope.points.length > 1) {
            const tx = -ny, ty = nx;
            const tang = player.vx * tx + player.vy * ty;
            player.vx += tx * Math.sign(tang) * 70 * sdt;
            player.vy += ty * Math.sign(tang) * 70 * sdt;
          }
        }
      }

      // Move & collide with solid tiles
      player.x += player.vx * sdt;
      player.y += player.vy * sdt;
      resolveCollisions();

      // Post-step exact rigid clamp: rope is mathematically GUARANTEED === restLen!
      if (rope.active && rope.points.length > 0) {
        const pivot = rope.points[rope.points.length - 1];
        const dx = player.x - pivot.x;
        const dy = player.y - pivot.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const nx = dx / dist, ny = dy / dist;
          const preSpeed = Math.hypot(player.vx, player.vy);
          player.x = pivot.x + nx * rope.restLen;
          player.y = pivot.y + ny * rope.restLen;
          const radialVel = player.vx * nx + player.vy * ny;
          player.vx -= nx * radialVel;
          player.vy -= ny * radialVel;
          const postSpeed = Math.hypot(player.vx, player.vy);
          if (postSpeed > 1) {
            const preserve = preSpeed / postSpeed;
            player.vx *= preserve;
            player.vy *= preserve;
          }
        }
      }
    }

    // Clamp max velocity
    const spd = Math.hypot(player.vx, player.vy);
    if (spd > MAX_SPEED) {
      player.vx = (player.vx / spd) * MAX_SPEED;
      player.vy = (player.vy / spd) * MAX_SPEED;
    }

    // Update facing & squash-stretch recovery
    if (Math.abs(player.vx) > 25) player.facing = player.vx >= 0 ? 1 : -1;
    player.scaleX += (1 - player.scaleX) * Math.min(1, dt * 14);
    player.scaleY += (1 - player.scaleY) * Math.min(1, dt * 14);
    rope.latchFlash = Math.max(0, rope.latchFlash - dt * 5);

    // Subtle rotation matching motion
    if (rope.active && rope.points.length > 0) {
      const p = rope.points[rope.points.length - 1];
      const ang = Math.atan2(player.y - p.y, player.x - p.x) - Math.PI * 0.5;
      player.rot = ang * 0.45;
    } else if (player.zeroG && spd > 200) {
      player.rot = Math.atan2(player.vy, player.vx) * 0.18;
    } else {
      player.rot *= Math.pow(0.05, dt);
    }

    // Check bounce pads
    for (const b of level.bounces) {
      b.squish = Math.max(0, b.squish - dt * 6);
      const bx0 = b.gx * TILE;
      const bx1 = bx0 + b.span * TILE;
      const by0 = b.gy * TILE + 6;
      const by1 = (b.gy + 1) * TILE;
      if (player.x + PLAYER_RADIUS > bx0 && player.x - PLAYER_RADIUS < bx1 &&
          player.y + PLAYER_RADIUS > by0 && player.y - PLAYER_RADIUS < by1) {
        if (player.vy > -260) {
          player.y = by0 - PLAYER_RADIUS;
          player.vy = -Math.max(1220, Math.abs(player.vy) * 1.40);
          player.zeroG = false; // Touching bounce pad ends zero-G coast
          b.squish = 1;
          addEndlessStyle(25);
          player.scaleX = 0.68;
          player.scaleY = 1.42;
          shakeMag = Math.max(shakeMag, 8);
          hitstop = 0.025;
          audio.playBounce();
          spawnBurst((bx0 + bx1) * 0.5, by0, 18, "#ff6b57", 360);
          spawnPopup((bx0 + bx1) * 0.5, by0 - 16, "BOING!", "#ffd6d0");
        }
      }
    }

    // Check spikes (generous inner hitbox so near-misses feel fair & thrilling!)
    for (const sp of level.spikes) {
      const sx0 = sp.gx * TILE + 9;
      const sx1 = (sp.gx + 1) * TILE - 9;
      const sy0 = sp.gy * TILE + 18;
      const sy1 = (sp.gy + 1) * TILE;
      if (player.x + PLAYER_RADIUS > sx0 && player.x - PLAYER_RADIUS < sx1 &&
          player.y + PLAYER_RADIUS > sy0 && player.y - PLAYER_RADIUS < sy1) {
        triggerDeath();
        return;
      }
    }

    // Check checkpoints
    for (const cp of level.checkpoints) {
      cp.anim += dt;
      if (!cp.activated && Math.hypot(player.x - cp.x, player.y - cp.y) < TILE * 0.95) {
        cp.activated = true;
        lastCheckpoint = { x: cp.x, y: cp.y };
        audio.playCheckpoint();
        spawnBurst(cp.x, cp.y - 10, 20, "#68c7f7", 300);
        spawnPopup(cp.x, cp.y - 30, "CHECKPOINT", "#ffffff");
      }
    }

    // Real Verlet rope physics for hanging ceiling vines (breeze + player swoosh!)
    if (level.vines) {
      for (const v of level.vines) {
        const nodes = v.nodes;
        const wind = Math.sin(time * 1.9 + v.seed) * 24 + Math.sin(time * 3.7 + v.seed * 1.7) * 10;
        for (let i = 1; i < nodes.length; i++) {
          const n = nodes[i];
          const vx = (n.x - n.ox) * 0.965;
          const vy = (n.y - n.oy) * 0.965;
          n.ox = n.x;
          n.oy = n.y;
          n.x += vx + wind * dt * dt * 2.2;
          n.y += vy + 680 * dt * dt;

          // Push vine nodes smoothly when player flies through them!
          const pdx = n.x - player.x;
          const pdy = n.y - player.y;
          const pdist = Math.hypot(pdx, pdy);
          if (pdist < PLAYER_RADIUS + 20) {
            n.x += Math.sign(player.vx || (pdx || 1)) * Math.min(10, Math.abs(player.vx) * 0.014 + 2.5);
          }
        }
        // Distance constraint iterations for silky hanging rope feel
        for (let iter = 0; iter < 4; iter++) {
          nodes[0].x = v.x;
          nodes[0].y = v.y;
          for (let i = 0; i < nodes.length - 1; i++) {
            const a = nodes[i];
            const b = nodes[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const diff = (d - v.segLen) / d;
            if (i === 0) {
              b.x -= dx * diff;
              b.y -= dy * diff;
            } else {
              a.x += dx * diff * 0.5;
              a.y += dy * diff * 0.5;
              b.x -= dx * diff * 0.5;
              b.y -= dy * diff * 0.5;
            }
          }
        }
      }
    }

    // Fat Monkey timers & breakable banana-peek fruit blocks!
    if (CHARACTER_MODE === "monkey") {
      if (eatTimer > 0) {
        eatTimer = Math.max(0, eatTimer - dt);
        if (keys.left || keys.right || keys.jumpPressed || rope.active) {
          eatTimer = 0; // Skip intro immediately if player jumps right into action!
        } else if (eatTimer === 0) {
          spawnBurst(player.x, player.y, 16, "#ffd166", 280);
          spawnPopup(player.x, player.y - 38, "POWER UP!", "#ffe46b");
          audio.playCheckpoint();
          player.scaleX = 1.24;
          player.scaleY = 0.84;
        }
      }
      if (smashTimer > 0) smashTimer = Math.max(0, smashTimer - dt);

      if (level.fruitBlocks) {
        const fruitKeys = ["banana", "banana_bunch", "apple", "mango", "watermelon", "grapes", "pineapple", "cherries"];
        for (const fb of level.fruitBlocks) {
          if (fb.broken) continue;
          const hw = (fb.w || TILE) * 0.5 + PLAYER_RADIUS + 8;
          const hh = (fb.h || TILE) * 0.5 + PLAYER_RADIUS + 8;
          if (Math.abs(player.x - fb.x) < hw && Math.abs(player.y - fb.y) < hh) {
            fb.broken = true;
            smashTimer = 0.45;
            hitstop = 0.04;
            shakeMag = 12;
            flashAlpha = 0.22;
            audio.playBounce();
            spawnBurst(fb.x, fb.y, 20, "#c87846", 380);
            spawnBurst(fb.x, fb.y, 12, "#ffd166", 300);
            const bountyLv = upgLv("bounty");
            const coinGain = (Math.random() < 0.5 ? 1 : 2) + bountyLv;
            addMonkeyCoins(coinGain);
            addEndlessStyle(50);
            unlockAchievement("first_smash");
            spawnPopup(fb.x, fb.y - 32, `SMASH! +${coinGain}c`, "#ffe680");
            // Rain more bouncy pixel fruits on later levels & deeper Endless runs!
            const levelScale = endlessMode ? (3 + Math.min(14, Math.floor(endlessDist / 90))) : (currentCourseIdx * 0.65);
            const dropCount = 1 + Math.floor(levelScale) + Math.ceil(bountyLv * 0.6) + (Math.random() < 0.6 ? 1 : 0);
            for (let k = 0; k < dropCount; k++) {
              const a = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
              const spd = 180 + Math.random() * 240;
              fallingFruits.push({
                kind: fruitKeys[Math.floor(Math.random() * fruitKeys.length)],
                x: fb.x, y: fb.y,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd - 120,
                rot: 0,
                vrot: (Math.random() - 0.5) * 8,
                age: 0,
                delay: 0.24 + k * 0.08,
                eaten: false
              });
            }
            fruitsEarned += dropCount;
          }
        }
      }

      // Update raining fruits — after a brief pop, they zip UP into the #bananaHud counter!
      for (let i = fallingFruits.length - 1; i >= 0; i--) {
        const fr = fallingFruits[i];
        fr.age += dt;
        if (fr.age < fr.delay) {
          fr.vy += 860 * dt;
          fr.x += fr.vx * dt;
          fr.y += fr.vy * dt;
          fr.rot += fr.vrot * dt;
          const gx = Math.floor(fr.x / TILE);
          const gy = Math.floor((fr.y + 14) / TILE);
          if (isSolid(gx, gy) && fr.vy > 0) {
            fr.y = gy * TILE - 14;
            fr.vy *= -0.5;
            fr.vx *= 0.78;
          }
        } else {
          // Convert world pos to screen pos & launch into hudFruits!
          const sx = (fr.x - cam.x) * cam.zoom + window.innerWidth * 0.5;
          const sy = (fr.y - cam.y) * cam.zoom + window.innerHeight * 0.5;
          hudFruits.push({
            kind: fr.kind,
            x: sx, y: sy,
            startX: sx, startY: sy,
            t: 0,
            dur: 0.42 + Math.random() * 0.12
          });
          fallingFruits.splice(i, 1);
        }
      }
    }

    // Endless Cave: seamlessly stream new harder chunks ahead & update Speed / Style / Combo / Depth!
    if (endlessMode && level) {
      while (player.x > level.worldW - TILE * 38) {
        appendEndlessChunk();
      }
      const distM = Math.max(0, Math.floor((player.x - level.spawn.x) / (TILE * 0.6)));
      if (distM > endlessDist) {
        endlessStyle += (distM - endlessDist) * 0.5;
        endlessDist = distM;
      }
      const spdPx = Math.hypot(player.vx, player.vy);
      const spdMps = Math.round(spdPx / 18);
      if (spdMps > endlessPeakSpeed) endlessPeakSpeed = spdMps;
      if ((!player.onGround || rope.active) && spdPx > 480) {
        endlessStyle += (spdPx - 440) * 0.04 * endlessCombo * dt;
        if (spdPx > 680 && endlessCombo > 1) {
          endlessComboTimer = Math.min(ENDLESS_COMBO_DURATION, endlessComboTimer + dt * 0.65);
        }
      }
      if (endlessCombo > 1) {
        endlessComboTimer -= dt;
        if (endlessComboTimer <= 0) {
          endlessCombo = 1;
          endlessComboTimer = 0;
        }
      }
    }

    // Check goal flag / exit doorway (skipped in Endless Cave — finish whenever you want via the button!)
    if (!endlessMode && Math.hypot(player.x - level.goal.x, player.y - level.goal.y) < TILE * 1.15) {
      if (CHARACTER_MODE === "monkey") {
        startBonusDrop();
      } else {
        finishCourse();
      }
      return;
    }

    // Out of bounds void reset
    if (player.y > level.worldH + 260) {
      triggerDeath();
      return;
    }

    // Afterimages when blazing fast or zero-G!
    if ((player.zeroG && spd > 220) || spd > 560) {
      afterimages.push({
        x: player.x, y: player.y,
        rot: player.rot,
        scaleX: player.scaleX,
        scaleY: player.scaleY,
        facing: player.facing,
        sprite: rope.active ? "player_swing" : player.zeroG ? "player_leap" : "player_curl",
        alpha: player.zeroG ? 0.42 : 0.28
      });
    }

    // Speed lines
    if (spd > 620) {
      const count = spd > 1000 ? 3 : 1;
      for (let i = 0; i < count; i++) {
        speedLines.push({
          x: cam.x + (Math.random() - 0.5) * (canvas.width / cam.zoom) * 1.2,
          y: cam.y + (Math.random() - 0.5) * (canvas.height / cam.zoom) * 1.2,
          vx: -player.vx * 0.35,
          vy: -player.vy * 0.35,
          len: 28 + Math.random() * 55,
          life: 0.14 + Math.random() * 0.1
        });
      }
    }

    // Update continuous audio loops
    audio.updateContinuous(rope.active, rope.tension, spd, player.zeroG);
  }

  function resolveCollisions() {
    player.grounded = false;
    const minGX = Math.max(0, Math.floor((player.x - PLAYER_RADIUS - 2) / TILE));
    const maxGX = Math.min(level.w - 1, Math.floor((player.x + PLAYER_RADIUS + 2) / TILE));
    const minGY = Math.max(0, Math.floor((player.y - PLAYER_RADIUS - 2) / TILE));
    const maxGY = Math.min(level.h - 1, Math.floor((player.y + PLAYER_RADIUS + 2) / TILE));

    for (let gy = minGY; gy <= maxGY; gy++) {
      for (let gx = minGX; gx <= maxGX; gx++) {
        if (!isSolid(gx, gy)) continue;
        const rx0 = gx * TILE, ry0 = gy * TILE;
        const rx1 = rx0 + TILE, ry1 = ry0 + TILE;
        const closestX = Math.max(rx0, Math.min(player.x, rx1));
        const closestY = Math.max(ry0, Math.min(player.y, ry1));
        const dx = player.x - closestX;
        const dy = player.y - closestY;
        const dist2 = dx * dx + dy * dy;

        if (dist2 < PLAYER_RADIUS * PLAYER_RADIUS) {
          const dist = Math.sqrt(dist2) || 0.0001;
          const overlap = PLAYER_RADIUS - dist;
          const nx = dx / dist, ny = dy / dist;
          player.x += nx * overlap;
          player.y += ny * overlap;

          // Locked-in Q14 rule: touching ANY surface ends zero-G coast!
          if (player.zeroG) {
            player.zeroG = false;
          }

          const vn = player.vx * nx + player.vy * ny;
          if (vn < 0) {
            const impact = Math.abs(vn);
            if (impact > 180) {
              audio.playThud(impact / 700);
              shakeMag = Math.max(shakeMag, Math.min(6, impact / 170));
              spawnBurst(closestX, closestY, 6, "#d9b98b", 150);
              if (Math.abs(ny) > 0.6) {
                player.scaleX = 1.25;
                player.scaleY = 0.78;
              } else {
                player.scaleX = 0.78;
                player.scaleY = 1.25;
              }
            }
            // Slight playful bounce on hard wall slams
            const rest = rope.active ? 0.12 : 0.22;
            player.vx -= (1 + rest) * vn * nx;
            player.vy -= (1 + rest) * vn * ny;
            if (ny < -0.6) {
              player.grounded = true;
            }
          }
        }
      }
    }
  }

  function startBonusDrop() {
    mode = "bonusDrop";
    rope.active = false;
    rope.points = [];
    mouse.down = false;
    audio.updateContinuous(false, 0, 0, false);
    audio.playGoal();
    // Flush any remaining flying fruits right into bananaScore so they count toward smashing!
    bananaScore += fallingFruits.length + hudFruits.length;
    fallingFruits = [];
    hudFruits = [];
    // Fatness directly determines how many of the 32 unique pixel rock layers you smash (3x power per layer!)
    fatScale = Math.min(2.4, 1.0 + bananaScore * 0.05);
    const totalLayers = ORE_TIERS.length; // 32 completely distinct ores!
    const bellyMult = 1 + upgLv("belly") * 0.15;
    const smashPower = Math.min(totalLayers, 1 + Math.floor((bananaScore / 3) * bellyMult));
    const allLayers = ORE_TIERS.map((base, idx) => ({
      ...base,
      idx,
      isDeep: idx >= 15,
      y: 260 + idx * 176,
      broken: false,
    }));
    bonus = {
      y: 0,
      vy: 300,
      camY: 0,
      smashPower,
      brokenCount: 0,
      doneTimer: 0,
      landed: false,
      rubble: [],
      drops: [],
      layers: allLayers
    };
    flashAlpha = 0.25;
    shakeMag = 8;
    updateHUD();
  }

  function updateBonusDrop(dt) {
    if (!bonus) return;
    if (!bonus.landed) {
      bonus.vy += 1950 * dt;
      bonus.y += bonus.vy * dt;
      bonus.camY += (bonus.y - bonus.camY) * Math.min(1, dt * 8);

      for (let i = 0; i < bonus.layers.length; i++) {
        const lay = bonus.layers[i];
        if (lay.broken) continue;
        if (bonus.y + 42 >= lay.y) {
          if (i < bonus.smashPower) {
            // SMASH THROUGH GIANT 2X PIXEL BLOCK LAYER!
            lay.broken = true;
            bonus.brokenCount++;
            const baseGain = 15 + Math.floor(Math.random() * 11); // 15-25 ores (2x on Deep layers!)
            const oreMult = 1 + upgLv("ore") * 0.25;
            const gained = Math.round((lay.isDeep ? baseGain * 2 : baseGain) * oreMult);
            oreState.counts[lay.idx] = (oreState.counts[lay.idx] || 0) + gained;
            saveOreState();
            hitstop = 0.048;
            shakeMag = 14 + Math.min(16, i * 0.9);
            flashAlpha = 0.2;
            audio.playBounce();
            bonus.vy = Math.max(580, bonus.vy * 0.80);
            // Burst a generous shower of matching ore icons!
            const iconBurst = 7;
            for (let d = 0; d < iconBurst; d++) {
              bonus.drops.push({
                idx: lay.idx,
                x: (Math.random() - 0.5) * 260,
                y: lay.y + (Math.random() - 0.5) * 32,
                vx: (Math.random() - 0.5) * 420,
                vy: -260 - Math.random() * 240,
                life: 1.0 + Math.random() * 0.35
              });
            }
            for (let k = 0; k < 28; k++) {
              bonus.rubble.push({
                x: (Math.random() - 0.5) * 420,
                y: lay.y + (Math.random() - 0.5) * 40,
                vx: (Math.random() - 0.5) * 760,
                vy: -180 - Math.random() * 380,
                sz: 14 + Math.random() * 20,
                color: Math.random() > 0.35 ? lay.top : lay.right,
                life: 0.95 + Math.random() * 0.45
              });
            }
          } else {
            // Proud heavy belly-flop stop on the unbreakable rock layer!
            bonus.y = lay.y - 42;
            bonus.vy = 0;
            bonus.landed = true;
            bonus.doneTimer = 0.95;
            shakeMag = 14;
            audio.playThud(1.0);
          }
          break;
        }
      }
      if (!bonus.landed && bonus.brokenCount >= bonus.layers.length) {
        bonus.landed = true;
        bonus.doneTimer = 1.0;
        audio.playGoal();
      }
    } else {
      bonus.doneTimer -= dt;
      if (bonus.doneTimer <= 0) {
        const layers = bonus.brokenCount;
        bonus = null;
        finishCourse(layers);
        return;
      }
    }

    for (let i = bonus.rubble.length - 1; i >= 0; i--) {
      const r = bonus.rubble[i];
      r.vy += 1200 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.life -= dt;
      if (r.life <= 0) bonus.rubble.splice(i, 1);
    }
    for (let i = bonus.drops.length - 1; i >= 0; i--) {
      const d = bonus.drops[i];
      d.vy += 650 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt * 0.85;
      if (d.life <= 0) bonus.drops.splice(i, 1);
    }
  }

  function finishCourse(layersSmashed = wrapsCount) {
    mode = "finished";
    if (layersSmashed >= 5) unlockAchievement("deep_diver");
    if (layersSmashed >= 12) unlockAchievement("core_break");
    rope.active = false;
    rope.points = [];
    mouse.down = false;
    audio.updateContinuous(false, 0, 0, false);
    audio.playGoal();
    shakeMag = 10;
    flashAlpha = 0.28;
    spawnBurst(level.goal.x, level.goal.y - 20, 40, "#ffd166", 480);
    spawnBurst(level.goal.x, level.goal.y - 20, 24, "#7ee081", 380);

    const elFinishMedal = document.getElementById("finishMedal");
    let isNew = false;

    if (endlessMode) {
      const stylePts = Math.floor(endlessStyle);
      const bonusCoins = Math.max(5, Math.floor(endlessDist * 0.14 + stylePts * 0.03));
      addMonkeyCoins(bonusCoins);
      if (endlessDist > bestEndlessDepth) {
        bestEndlessDepth = endlessDist;
        isNew = true;
        maybePersistSlot();
      }
      if (endlessDist >= 250) unlockAchievement("endless_5");
      elFinishTitle.textContent = `Endless · ${endlessDist}m`;
      elFinishTime.textContent = `${endlessDist}m`;
      elFinishBest.textContent = `${bestEndlessDepth}m`;
      elFinishWraps.textContent = String(layersSmashed);
      if (elFinishMedal) {
        elFinishMedal.innerHTML = `<span class="medal-reward">Style ${stylePts} · Peak ${endlessPeakSpeed} m/s · +${bonusCoins}c</span>`;
        elFinishMedal.className = "medal-note";
      }
      elNewRecord.textContent = "New deepest distance";
      elNewRecord.classList.toggle("hidden", !isNew);
      document.getElementById("btnNextCourse").textContent = "Run Endless again";
    } else {
      const prevBest = bestTimes[currentCourseIdx];
      isNew = prevBest == null || runTimer < prevBest;
      if (isNew) {
        bestTimes[currentCourseIdx] = runTimer;
        saveBestTimes();
      }
      if (Object.keys(bestTimes).length >= 10) unlockAchievement("legend");

      // Speedrun par-time medal check (Bronze <20s, Silver <15s, Gold <10s, Titanium <5s)
      const earned = getMedalForTime(currentCourseIdx, runTimer);
      const prevMedal = courseMedals[currentCourseIdx] || "none";
      let medalCoins = 0;
      if (MEDAL_RANK[earned] > MEDAL_RANK[prevMedal]) {
        courseMedals[currentCourseIdx] = earned;
        medalCoins = MEDAL_REWARDS[earned] || 0;
        if (medalCoins > 0) addMonkeyCoins(medalCoins);
        maybePersistSlot();
      }
      const allAtLeast = (rank) => COURSES.every((_, i) => MEDAL_RANK[courseMedals[i] || "none"] >= rank);
      if (allAtLeast(1)) unlockAchievement("all_bronze");
      if (allAtLeast(2)) unlockAchievement("all_silver");
      if (allAtLeast(3)) unlockAchievement("all_gold");
      if (allAtLeast(4)) unlockAchievement("all_titanium");

      if (elFinishMedal) {
        if (earned !== "none") {
          const rewardHtml = medalCoins > 0 ? `<span class="medal-reward">+${medalCoins}</span>` : "";
          elFinishMedal.innerHTML = `${medalIconHTML(earned, 34)}${rewardHtml}`;
          elFinishMedal.className = "medal-note";
        } else {
          elFinishMedal.innerHTML = "";
          elFinishMedal.className = "medal-note hidden";
        }
      }

      elFinishTitle.textContent = currentCourseIdx === COURSES.length - 1 ? "All courses cleared!" : "Course cleared";
      elFinishTime.textContent = formatTime(runTimer);
      elFinishBest.textContent = formatTime(bestTimes[currentCourseIdx]);
      elFinishWraps.textContent = String(layersSmashed);
      elNewRecord.textContent = "New personal best";
      elNewRecord.classList.toggle("hidden", !isNew);
      document.getElementById("btnNextCourse").textContent = currentCourseIdx < COURSES.length - 1 ? "Next course" : "Endless cave";
    }

    elFinishOverlay.classList.remove("hidden");
    updateHUD();
  }

  function formatTime(sec) {
    if (sec == null) return "—";
    return sec.toFixed(2);
  }

  function updateHUD() {
    if (elTimer) elTimer.textContent = formatTime(runTimer);
    const b = bestTimes[currentCourseIdx];
    if (elBest) elBest.textContent = endlessMode ? `${endlessDist}m` : (b != null ? `Best ${formatTime(b)}` : "Best —");
    if (elBananaCount) {
      elBananaCount.textContent = String(bananaScore);
    }
    if (elBananaHud) {
      elBananaHud.classList.toggle("hidden", CHARACTER_MODE !== "monkey");
    }
    const showEndless = endlessMode && mode === "playing";
    if (elEndlessHud) elEndlessHud.classList.toggle("hidden", !showEndless);
    if (elStyleComboHud) elStyleComboHud.classList.toggle("hidden", !showEndless);
    if (btnFinishEndless) btnFinishEndless.classList.toggle("hidden", !showEndless);
    if (showEndless) {
      const spdMps = Math.round(Math.hypot(player.vx, player.vy) / 18);
      if (elEndlessDistVal) elEndlessDistVal.textContent = `${endlessDist}m`;
      if (elEndlessSpeedVal) elEndlessSpeedVal.textContent = `${spdMps} m/s`;
      updateStyleComboUI();
    }
    if (elCourseLabel) elCourseLabel.textContent = endlessMode ? `Endless · ${endlessDist}m` : COURSES[currentCourseIdx].name;
    elZeroG.classList.toggle("hidden", !player.zeroG);
  }

  // ---- Camera Update ----
  function updateCamera(dt) {
    const spd = Math.hypot(player.vx, player.vy);
    const lookX = player.vx * 0.28;
    const lookY = player.vy * 0.14 - 28;
    const tx = player.x + lookX;
    const ty = player.y + lookY;

    cam.x += (tx - cam.x) * Math.min(1, dt * 6.5);
    cam.y += (ty - cam.y) * Math.min(1, dt * 5.8);

    // Dynamic zoom-out at high speed for wide sightlines across the expanded caves!
    const speedZoom = Math.max(0.50, Math.min(0.84, 0.82 - Math.max(0, spd - 280) / 1800));
    cam.targetZoom = speedZoom;
    cam.zoom += (cam.targetZoom - cam.zoom) * Math.min(1, dt * 3.8);
  }

  // ---- Rendering ----
  function lerpHex(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
    const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return `rgb(${r},${g},${bl})`;
  }

  const ENDLESS_BIOMES = [
    { top: "#4eb4df", mid: "#87d6ed", bot: "#e7f3c8", far: "#5ba4b5", near: "#3e7d82", arch: "rgba(38,68,74,0.0)",  mote: "rgba(255,250,232,0.85)" }, // 0m: Sunlit Sky
    { top: "#6e7fa6", mid: "#c79a7e", bot: "#f0d3a1", far: "#6b5d6e", near: "#4d4352", arch: "rgba(44,34,48,0.22)", mote: "rgba(255,235,190,0.65)" }, // 200m: Golden Twilight
    { top: "#27474c", mid: "#376163", bot: "#578073", far: "#223b3e", near: "#192d30", arch: "rgba(18,34,36,0.45)", mote: "rgba(195,235,210,0.45)" }, // 450m: Emerald Depths
    { top: "#2b233d", mid: "#433457", bot: "#634c70", far: "#241d33", near: "#1b1526", arch: "rgba(18,12,28,0.58)", mote: "rgba(225,205,245,0.42)" }, // 800m: Amethyst Abyss
    { top: "#291c1c", mid: "#4a2a24", bot: "#8c4a2e", far: "#261816", near: "#1c1110", arch: "rgba(22,12,10,0.68)", mote: "rgba(255,196,120,0.55)" }, // 1300m+: Volcanic Core
  ];

  function drawBackground(w, h) {
    let topC = "#4eb4df", midC = "#87d6ed", botC = "#e7f3c8", farC = "#5ba4b5", nearC = "#3e7d82", depthLevel = 0;
    let moteC = "rgba(255, 250, 232, 0.85)";
    if (endlessMode) {
      const stage = Math.min(ENDLESS_BIOMES.length - 1, endlessDist / 260);
      const i0 = Math.floor(stage);
      const i1 = Math.min(ENDLESS_BIOMES.length - 1, i0 + 1);
      const f = stage - i0;
      const b0 = ENDLESS_BIOMES[i0], b1 = ENDLESS_BIOMES[i1];
      topC = lerpHex(b0.top, b1.top, f);
      midC = lerpHex(b0.mid, b1.mid, f);
      botC = lerpHex(b0.bot, b1.bot, f);
      farC = lerpHex(b0.far, b1.far, f);
      nearC = lerpHex(b0.near, b1.near, f);
      moteC = b1.mote;
      depthLevel = stage;
    }

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, topC);
    sky.addColorStop(0.55, midC);
    sky.addColorStop(1, botC);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Drifting clouds near surface -> glowing subterranean dust motes deeper down!
    ctx.fillStyle = moteC;
    if (!endlessMode || depthLevel < 1.4) {
      for (let i = 0; i < 8; i++) {
        const cx = (((i * 260 + time * (8 + (i % 3) * 4) - cam.x * 0.12) % (w + 340)) + (w + 340)) % (w + 340) - 170;
        const cy = 65 + (i % 3) * 62 + Math.sin(i * 2.1) * 18;
        const s = 1 + (i % 2) * 0.35;
        ctx.fillRect(Math.round(cx), Math.round(cy), Math.round(64 * s), Math.round(16 * s));
        ctx.fillRect(Math.round(cx + 12 * s), Math.round(cy - 10 * s), Math.round(40 * s), Math.round(12 * s));
        ctx.fillRect(Math.round(cx + 22 * s), Math.round(cy - 18 * s), Math.round(20 * s), Math.round(10 * s));
      }
    } else {
      for (let i = 0; i < 24; i++) {
        const mx = (((i * 137 + time * (10 + (i % 4) * 5) - cam.x * (0.08 + (i % 3) * 0.04)) % (w + 80)) + (w + 80)) % (w + 80) - 40;
        const my = ((i * 89 + Math.sin(time * 1.4 + i) * 24 - time * 14) % h + h) % h;
        const sz = 3 + (i % 3) * 2;
        ctx.fillRect(Math.round(mx), Math.round(my), sz, sz);
      }
    }

    // Extra deep-cavern parallax ceiling arches & giant background pillars as depth increases!
    if (endlessMode && depthLevel > 0.5) {
      ctx.fillStyle = farC;
      ctx.globalAlpha = Math.min(0.65, (depthLevel - 0.5) * 0.35);
      const aOff = (-cam.x * 0.10) % 420;
      for (let x = aOff - 420; x < w + 420; x += 420) {
        ctx.fillRect(Math.round(x + 40), 0, 52, h);
        ctx.fillRect(Math.round(x + 20), 0, 92, 95);
        ctx.fillRect(Math.round(x + 220), 0, 36, 130);
      }
      ctx.globalAlpha = 1;
    }

    // Distant mountain / cavern silhouettes
    ctx.fillStyle = farC;
    const mOff = (-cam.x * 0.16) % 320;
    for (let x = mOff - 320; x < w + 320; x += 320) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 95, h - 220);
      ctx.lineTo(x + 195, h - 135);
      ctx.lineTo(x + 265, h - 205);
      ctx.lineTo(x + 320, h);
      ctx.closePath();
      ctx.fill();
    }

    // Mid-ground ridge / subterranean stone pillars
    ctx.fillStyle = nearC;
    const tOff = (-cam.x * 0.28) % 140;
    for (let x = tOff - 140; x < w + 140; x += 140) {
      ctx.fillRect(Math.round(x + 18), h - 120, 62, 120);
      ctx.fillRect(Math.round(x + 8), h - 98, 82, 98);
      ctx.fillRect(Math.round(x + 32), h - 138, 34, 24);
      ctx.fillRect(Math.round(x + 86), h - 85, 58, 85);
      ctx.fillRect(Math.round(x + 98), h - 102, 34, 20);
    }
  }

  function drawTile(gx, gy) {
    const x = gx * TILE;
    const y = gy * TILE;
    const cell = level.grid[gy][gx];
    if (cell === 2) {
      const pegImg = ((gx + gy) % 2 === 0 && img.peg_moss && img.peg_moss.complete) ? img.peg_moss : img.peg;
      if (pegImg && pegImg.complete) ctx.drawImage(pegImg, x, y, TILE, TILE);
      return;
    }

    const up = isSolid(gx, gy - 1) && level.grid[gy - 1][gx] === 1;
    const dn = isSolid(gx, gy + 1) && level.grid[gy + 1][gx] === 1;
    const lf = isSolid(gx - 1, gy) && level.grid[gy][gx - 1] === 1;
    const rt = isSolid(gx + 1, gy) && level.grid[gy][gx + 1] === 1;

    let sprite = img.g_mc;
    if (!up && !dn && lf && rt) sprite = img.plat_m;
    else if (!up && !dn && !lf && rt) sprite = img.plat_l;
    else if (!up && !dn && lf && !rt) sprite = img.plat_r;
    else if (!lf && !rt && !up && dn) sprite = img.pil_t;
    else if (!lf && !rt && up && dn) sprite = img.pil_m;
    else if (!lf && !rt && up && !dn) sprite = img.pil_b;
    else if (!up && !lf) sprite = img.g_tl;
    else if (!up && !rt) sprite = img.g_tr;
    else if (!up) sprite = ((gx + gy) % 2 === 0 ? img.g_tm : img.g_tm2);
    else if (!dn && !lf) sprite = img.g_bl;
    else if (!dn && !rt) sprite = img.g_br;
    else if (!dn) sprite = img.g_bm;
    else if (!lf) sprite = img.g_ml;
    else if (!rt) sprite = img.g_mr;
    else sprite = img.g_mc;

    if (sprite && sprite.complete) {
      ctx.drawImage(sprite, x, y, TILE + 1, TILE + 1);
    } else {
      ctx.fillStyle = "#5a3b42";
      ctx.fillRect(x, y, TILE + 1, TILE + 1);
    }

    // Seamless real inner concave corners sliced directly from shape_08 cross block!
    if (up && dn && lf && rt) {
      const ul = isSolid(gx - 1, gy - 1) && level.grid[gy - 1][gx - 1] === 1;
      const ur = isSolid(gx + 1, gy - 1) && level.grid[gy - 1][gx + 1] === 1;
      const dl = isSolid(gx - 1, gy + 1) && level.grid[gy + 1][gx - 1] === 1;
      const dr = isSolid(gx + 1, gy + 1) && level.grid[gy + 1][gx + 1] === 1;

      const half = TILE * 0.52;
      if (!ul && img.in_ul && img.in_ul.complete) {
        ctx.drawImage(img.in_ul, 0, 0, 16, 16, x, y, half, half);
      }
      if (!ur && img.in_ur && img.in_ur.complete) {
        ctx.drawImage(img.in_ur, 16, 0, 16, 16, x + TILE - half, y, half, half);
      }
      if (!dl && img.in_dl && img.in_dl.complete) {
        ctx.drawImage(img.in_dl, 0, 16, 16, 16, x, y + TILE - half, half, half);
      }
      if (!dr && img.in_dr && img.in_dr.complete) {
        ctx.drawImage(img.in_dr, 16, 16, 16, 16, x + TILE - half, y + TILE - half, half, half);
      }
    }
  }

  function drawRope() {
    if (!rope.active || rope.points.length === 0) return;

    const tensionNorm = Math.min(1, rope.tension / 1.1);
    const vib = 0;

    // Color shifts warm cream-tan -> amber -> bright coral-gold under heavy tension!
    const r = 248;
    const g = Math.round(230 - tensionNorm * 105);
    const b = Math.round(182 - tensionNorm * 125);
    const ropeColor = `rgb(${r},${g},${b})`;

    // Soft outer dark stroke for ultra crisp readability against bright sky & rock
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      ctx.moveTo(rope.points[0].x, rope.points[0].y);
      for (let i = 1; i < rope.points.length; i++) {
        ctx.lineTo(rope.points[i].x, rope.points[i].y);
      }
      ctx.lineTo(player.x + vib, player.y);

      if (pass === 0) {
        ctx.strokeStyle = "rgba(44, 30, 22, 0.72)";
        ctx.lineWidth = 7 + tensionNorm * 2.5;
      } else {
        ctx.strokeStyle = ropeColor;
        ctx.lineWidth = 3.5 + tensionNorm * 1.2;
      }
      ctx.stroke();
    }

    // Crisp golden anchor node & wrap corner sparks
    for (let i = 0; i < rope.points.length; i++) {
      const p = rope.points[i];
      ctx.fillStyle = i === 0 ? "#ffd166" : "#fff1c1";
      ctx.beginPath();
      ctx.arc(p.x, p.y, i === 0 ? 5.5 + rope.latchFlash * 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a261d";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawAimReticle() {
    if (mode !== "playing" || rope.active || player.deadTimer > 0) return;
    const hit = mouse.aimHit;
    if (!hit) return;

    // Subtle dotted sightline
    ctx.save();
    ctx.strokeStyle = hit.snapped ? "rgba(255, 214, 102, 0.55)" : "rgba(255, 252, 240, 0.32)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(hit.x, hit.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp target dot
    const pulse = 1 + Math.sin(time * 9) * 0.14;
    if (hit.snapped) {
      ctx.strokeStyle = "rgba(255, 214, 102, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, (hit.isPeg ? 15 : 11) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = hit.isPeg || hit.snapped ? "#ffd166" : "#ffffff";
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, 5.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(44, 30, 22, 0.65)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function getActiveMonkeyFrame(row, fi) {
    const sk = SKINS.find(s => s.id === shopState.skin);
    if (sk && sk.sheet && sk.sheet !== "classic" && skinFrames[sk.sheet]) {
      const sh = skinFrames[sk.sheet];
      const targetRow = sh[row] ? row : (row === "smash" ? "jump" : "idle");
      const arr = sh[targetRow];
      if (arr && arr.length) return arr[fi % arr.length];
    }
    const arr = monkeyImgs[row];
    return arr && arr[fi % arr.length];
  }

  function drawPlayerSprite(nameOrImg, x, y, scaleX, scaleY, rot, facing, alpha = 1) {
    const sp = typeof nameOrImg === "string" ? img[nameOrImg] : nameOrImg;
    if (!sp || !sp.complete) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(facing * scaleX, scaleY);
    const drawH = (typeof nameOrImg === "string" && nameOrImg === "player_swing") ? 75 : 64;
    const drawW = Math.round(sp.width * (drawH / sp.height));
    const bellyExpand = (CHARACTER_MODE === "monkey" && bananaScore > 0)
      ? Math.min(0.62, bananaScore * 0.032)
      : 0;

    // Apply equipped Monkey Skin variation filter!
    if (CHARACTER_MODE === "monkey" && shopState.skin) {
      const sk = SKINS.find(s => s.id === shopState.skin);
      if (sk && sk.filter && sk.filter !== "none") ctx.filter = sk.filter;
    }

    let headTopY = -drawH * 0.52;
    if (bellyExpand <= 0.01) {
      ctx.drawImage(sp, -drawW * 0.5, headTopY, drawW, drawH);
    } else {
      // Smooth round circular belly expansion in ALL directions (symmetrical width + vertical fullness, zero spike!)
      const strips = 24;
      const srcH = sp.height / strips;
      const baseDstH = drawH / strips;
      // Compute total expanded height so the sprite stays nicely centered vertically
      let totalH = 0;
      const stripHs = [];
      const stripWs = [];
      for (let i = 0; i < strips; i++) {
        const t = (i + 0.5) / strips;
        let round = 0;
        if (t > 0.36 && t < 0.88) {
          // Smooth semicircular profile: sqrt(1 - u^2) expands like a real round circle, NOT a sharp spike!
          const u = ((t - 0.62) / 0.26);
          round = Math.sqrt(Math.max(0, 1 - u * u)) * bellyExpand;
        }
        const sh = baseDstH * (1 + round * 0.55);
        const sw = drawW * (1 + round * 0.95);
        stripHs.push(sh);
        stripWs.push(sw);
        totalH += sh;
      }
      headTopY = -totalH * 0.52;
      let curY = headTopY;
      for (let i = 0; i < strips; i++) {
        const sw = stripWs[i];
        const sh = stripHs[i];
        // Centered symmetrically so the stomach expands outward in ALL directions!
        ctx.drawImage(sp, 0, i * srcH, sp.width, srcH + 0.5, -sw * 0.5, curY, sw, sh + 0.6);
        curY += sh;
      }
    }

    ctx.filter = "none";

    // Draw equipped REAL AI pixel-art accessory PNG centered forward on his head/face (compensating for tail offset)
    if (CHARACTER_MODE === "monkey" && shopState.acc && shopState.acc !== "none") {
      const aImg = accImgs[shopState.acc];
      if (aImg && aImg.complete) {
        const hy = headTopY;
        const headShiftX = 7;
        if (shopState.acc === "shades") {
          ctx.drawImage(aImg, -15 + headShiftX, hy + 10, 32, 16);
        } else if (shopState.acc === "bandana") {
          ctx.drawImage(aImg, -18 + headShiftX, hy + 2, 36, 18);
        } else if (shopState.acc === "halo") {
          ctx.drawImage(aImg, -16 + headShiftX, hy - 14, 32, 16);
        } else if (shopState.acc === "crown") {
          ctx.drawImage(aImg, -15 + headShiftX, hy - 14, 30, 22);
        } else if (shopState.acc === "pirate") {
          ctx.drawImage(aImg, -22 + headShiftX, hy - 14, 44, 24);
        } else if (shopState.acc === "viking") {
          ctx.drawImage(aImg, -20 + headShiftX, hy - 14, 40, 26);
        }
      }
    }

    ctx.restore();
  }

  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    drawBackground(w, h);

    // Camera + Screen Shake transform
    const sx = (Math.random() - 0.5) * shakeMag;
    const sy = (Math.random() - 0.5) * shakeMag;

    ctx.save();
    ctx.translate(w * 0.5 + sx, h * 0.5 + sy);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Draw visible world tiles (viewport-culled for 60 FPS even at 10,000m in Endless!)
    const halfViewW = (w * 0.5) / Math.max(0.25, cam.zoom) + TILE * 2;
    const gxStart = Math.max(0, Math.floor((cam.x - halfViewW) / TILE));
    const gxEnd = Math.min(level.w - 1, Math.ceil((cam.x + halfViewW) / TILE));
    for (let gy = 0; gy < level.h; gy++) {
      for (let gx = gxStart; gx <= gxEnd; gx++) {
        if (level.grid[gy][gx] !== 0) drawTile(gx, gy);
      }
    }

    // Draw hanging stalactites from ceilings
    if (level.stalactites && img.stalactite && img.stalactite.complete) {
      for (const st of level.stalactites) {
        ctx.drawImage(img.stalactite, st.x - st.w * 0.5, st.y - 2, st.w, st.h);
      }
    }

    // Draw the exact sliced vine_a/vine_b/vine_c sprites bending smoothly along live Verlet rope nodes!
    if (level.vines) {
      const vineKeys = ["vine_a", "vine_b", "vine_c"];
      for (const v of level.vines) {
        const sp = img[vineKeys[Math.floor(v.seed * 10) % 3]];
        if (!sp || !sp.complete) continue;
        const nodes = v.nodes;
        const segs = nodes.length - 1;
        const drawW = sp.width * 0.72;
        const sliceH = sp.height / segs;
        for (let i = 0; i < segs; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const ang = Math.atan2(dy, dx) - Math.PI * 0.5;
          const segDist = Math.hypot(dx, dy);
          ctx.save();
          ctx.translate(a.x, a.y);
          ctx.rotate(ang);
          ctx.drawImage(sp, 0, i * sliceH, sp.width, sliceH + 1, -drawW * 0.5, 0, drawW, segDist + 2);
          ctx.restore();
        }
      }
    }

    // Draw nodding bushes & flowers on grassy ledges
    if (level.foliage) {
      for (const f of level.foliage) {
        const sp = f.kind === "bush" ? img.bush : img.flower;
        if (!sp || !sp.complete) continue;
        ctx.save();
        ctx.translate(f.x, f.y + 2);
        ctx.rotate(Math.sin(time * 2.4 + f.seed) * 0.045);
        const fw = f.kind === "bush" ? 48 : 38;
        const fh = fw * (sp.height / sp.width);
        ctx.drawImage(sp, -fw * 0.5, -fh, fw, fh);
        ctx.restore();
      }
    }

    // Draw bounce pads
    for (const b of level.bounces) {
      const bx = b.gx * TILE;
      const by = b.gy * TILE;
      const bw = b.span * TILE;
      const bh = TILE;
      const sySquish = 1 - b.squish * 0.35;
      const sxSquish = 1 + b.squish * 0.22;
      ctx.save();
      ctx.translate(bx + bw * 0.5, by + bh);
      ctx.scale(sxSquish, sySquish);
      if (img.bounce.complete) ctx.drawImage(img.bounce, -bw * 0.5, -bh, bw, bh);
      ctx.restore();
    }

    // Draw spikes
    for (const sp of level.spikes) {
      if (img.spike_1.complete) {
        ctx.drawImage(img.spike_1, sp.gx * TILE, sp.gy * TILE, TILE, TILE);
      }
    }

    // Draw checkpoints
    for (const cp of level.checkpoints) {
      ctx.save();
      const sway = Math.sin(cp.anim * 4) * (cp.activated ? 0.08 : 0.02);
      ctx.translate(cp.x, cp.y + TILE * 0.5);
      ctx.rotate(sway);
      if (cp.activated) {
        ctx.filter = "brightness(1.25) saturate(1.35)";
      }
      if (img.checkpoint.complete) {
        ctx.drawImage(img.checkpoint, -32, -92, 64, 96);
      }
      ctx.restore();
    }

    // Draw stone exit doorway + animated golden finish flag (hidden in Endless Cave!)
    if (!endlessMode) {
      const g = level.goal;
      const bob = Math.sin(time * 3.5) * 4;
      // Soft sunlit halo behind exit
      ctx.fillStyle = "rgba(255, 224, 112, 0.28)";
      ctx.beginPath();
      ctx.arc(g.x, g.y - 38 + bob * 0.4, 72 + Math.sin(time * 5) * 6, 0, Math.PI * 2);
      ctx.fill();
      if (img.door && img.door.complete) {
        ctx.drawImage(img.door, g.x - 68, g.y - 96, 136, 136);
      }
      if (img.goal.complete) {
        ctx.save();
        ctx.translate(g.x + 28, g.y + 38);
        ctx.rotate(Math.sin(time * 3.8) * 0.05);
        ctx.drawImage(img.goal, -24, -124, 52, 124);
        ctx.restore();
      }
    }

    // Speed lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 2;
    for (const l of speedLines) {
      const m = Math.hypot(l.vx, l.vy) || 1;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x + (l.vx / m) * l.len, l.y + (l.vy / m) * l.len);
      ctx.stroke();
    }

    // Aim reticle & rope
    drawAimReticle();
    drawRope();

    // Afterimages
    for (const a of afterimages) {
      drawPlayerSprite(a.sprite, a.x, a.y, a.scaleX, a.scaleY, a.rot, a.facing, a.alpha);
    }

    // Draw big breakable banana-peek fruit walls (2x wide or 2x tall, Fat Monkey mode)
    if (CHARACTER_MODE === "monkey" && level.fruitBlocks && fruitImgs.fruit_block && fruitImgs.fruit_block.complete) {
      for (const fb of level.fruitBlocks) {
        if (fb.broken) continue;
        const wob = Math.sin(time * 4 + fb.x * 0.02) * 2;
        const fw = fb.w || TILE;
        const fh = fb.h || TILE;
        ctx.drawImage(fruitImgs.fruit_block, fb.x - fw * 0.5, fb.y - fh * 0.5 + wob, fw, fh);
      }
    }

    // Draw raining bouncy fruits (Fat Monkey mode)
    if (CHARACTER_MODE === "monkey" && fallingFruits.length > 0) {
      for (const fr of fallingFruits) {
        const sp = fruitImgs[fr.kind];
        if (!sp || !sp.complete) continue;
        ctx.save();
        ctx.translate(fr.x, fr.y);
        ctx.rotate(fr.rot);
        ctx.drawImage(sp, -27, -27, 54, 54);
        ctx.restore();
      }
    }

    // Draw overflowing wooden fruit crate by the exit (Fat Monkey mode)
    if (CHARACTER_MODE === "monkey" && fruitImgs.crate && fruitImgs.crate.complete) {
      ctx.drawImage(fruitImgs.crate, level.goal.x - 104, level.goal.y - 24, 78, 66);
    }

    // Player sprite (Fat Monkey 36-frame sheets OR original 31-frame runner via CHARACTER_MODE!)
    if (player.deadTimer <= 0) {
      let animImg = null;
      let visualSX = player.scaleX;
      let visualSY = player.scaleY;

      if (CHARACTER_MODE === "monkey") {
        // Keep monkey head/limbs crisp & natural — stomach expands separately below!
        let row = "idle";
        let fi = 0;

        if (eatTimer > 0) {
          row = "eat";
          const prog = 1 - eatTimer / 1.8;
          fi = Math.min(5, Math.floor(prog * 6));
        } else if (smashTimer > 0) {
          row = "smash";
          const prog = 1 - smashTimer / 0.45;
          fi = Math.min(4, Math.floor(prog * 5));
        } else if (rope.active) {
          row = "swing";
          fi = Math.floor(time * 9) % MONKEY_COUNTS.swing;
        } else if (player.zeroG) {
          row = "fly";
          fi = Math.floor(time * 12) % MONKEY_COUNTS.fly;
        } else if (!player.grounded) {
          row = "jump";
          if (player.vy < -320) fi = 1;
          else if (player.vy < -40) fi = 2;
          else if (player.vy < 240) fi = 3;
          else fi = 4;
        } else if (Math.abs(player.vx) > 35) {
          row = "run";
          fi = Math.floor(time * 13) % MONKEY_COUNTS.run;
        } else {
          row = "idle";
          const cyc = Math.floor(time * 4.2) % 9;
          fi = cyc < 5 ? cyc : cyc === 7 ? 2 : 0;
        }
        animImg = getActiveMonkeyFrame(row, fi);
      } else {
        let animRow = "idle";
        let frameIdx = 0;
        if (rope.active) {
          animRow = "swing";
          frameIdx = Math.floor(time * 9) % ANIM_COUNTS.swing;
        } else if (player.zeroG) {
          animRow = "fly";
          frameIdx = Math.floor(time * 12) % ANIM_COUNTS.fly;
        } else if (!player.grounded) {
          animRow = "jump";
          if (player.vy < -320) frameIdx = 1;
          else if (player.vy < -40) frameIdx = 2;
          else if (player.vy < 240) frameIdx = 3;
          else frameIdx = 4;
        } else if (Math.abs(player.vx) > 35) {
          animRow = "run";
          frameIdx = Math.floor(time * 14) % ANIM_COUNTS.run;
        } else if (player.scaleY < 0.9) {
          animRow = "land";
          frameIdx = Math.min(ANIM_COUNTS.land - 1, Math.floor((1 - player.scaleY) * 14));
        } else {
          animRow = "idle";
          const cyc = Math.floor(time * 4.5) % 10;
          frameIdx = cyc < 5 ? cyc : cyc === 8 ? 2 : 0;
        }
        animImg = animImgs[animRow] && animImgs[animRow][frameIdx];
      }

      // Subtle airy outline ring during Low-G coast
      if (player.zeroG) {
        ctx.strokeStyle = "rgba(230, 248, 255, 0.72)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 32 + Math.sin(time * 18) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      drawPlayerSprite(animImg && animImg.complete ? animImg : "player_idle", player.x, player.y, visualSX, visualSY, player.rot, player.facing, 1);
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // In-world diegetic hints for Tutorial Cave
    if (COURSES[currentCourseIdx].isTutorial) {
      const tutSteps = [
        { tx: 7,  ty: 9.2, text: "A / D to run · Space to jump" },
        { tx: 23, ty: 3.8, text: "Hold mouse on the peg to swing →" },
        { tx: 38, ty: 5.8, text: "Let the rope wrap corners for speed!" },
        { tx: 47, ty: 6.8, text: "Release fast for Low-G launch →" }
      ];
      ctx.save();
      ctx.font = "700 15px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      for (const s of tutSteps) {
        const px = s.tx * TILE;
        const py = s.ty * TILE;
        const tw = ctx.measureText(s.text).width;
        ctx.fillStyle = "rgba(44, 30, 22, 0.72)";
        ctx.beginPath();
        ctx.roundRect(px - tw * 0.5 - 12, py - 18, tw + 24, 28, 7);
        ctx.fill();
        ctx.fillStyle = "#fffdf6";
        ctx.fillText(s.text, px, py + 1);
      }
      ctx.restore();
    }

    // Juice popups
    ctx.font = "800 14px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    for (const pop of popups) {
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = "rgba(44, 30, 22, 0.75)";
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // Screen-space fruits zipping UP straight into the #bananaHud counter!
    if (hudFruits.length > 0) {
      for (const hf of hudFruits) {
        const sp = fruitImgs[hf.kind];
        if (!sp || !sp.complete) continue;
        const p = hf.t / hf.dur;
        const sz = 34 * (1 - p * 0.42);
        ctx.drawImage(sp, hf.x - sz * 0.5, hf.y - sz * 0.5, sz, sz);
      }
    }

    // Full-screen Fat Monkey Vertical Pixel-Art Layer-Smashing Bonus Drop!
    if (mode === "bonusDrop" && bonus) {
      const shx = (Math.random() - 0.5) * shakeMag;
      const shy = (Math.random() - 0.5) * shakeMag;
      ctx.save();
      ctx.fillStyle = "#3a252d";
      ctx.fillRect(0, 0, w, h);

      // Thick pixel terracotta shaft walls with GIANT 2x bigger smashable blocks!
      const blockSz = 128;
      const cols = 4;
      const shaftW = cols * blockSz;
      const shaftX = (w - shaftW) * 0.5;
      ctx.fillStyle = "#52333b";
      ctx.fillRect(shaftX, 0, shaftW, h);

      ctx.translate(shx, h * 0.34 - bonus.camY + shy);

      // Tiled side walls using our real sliced rock tiles at exact cave TILE scale
      const wallSz = TILE;
      const startRow = Math.floor((bonus.camY - h) / wallSz);
      const endRow = startRow + Math.ceil((h * 2) / wallSz) + 2;
      for (let r = startRow; r <= endRow; r++) {
        if (img.g_ml && img.g_ml.complete) ctx.drawImage(img.g_ml, shaftX + shaftW, r * wallSz, wallSz, wallSz);
        if (img.g_mr && img.g_mr.complete) ctx.drawImage(img.g_mr, shaftX - wallSz, r * wallSz, wallSz, wallSz);
      }

      // Draw ALL 32 real pixel-art smashable rock/crate block layers (2x bigger!)
      for (let i = 0; i < bonus.layers.length; i++) {
        const lay = bonus.layers[i];
        if (lay.broken) continue;
        const bImg = blockImgs[lay.idx];
        for (let c = 0; c < cols; c++) {
          if (bImg && bImg.complete) {
            ctx.drawImage(bImg, shaftX + c * blockSz, lay.y, blockSz, blockSz);
          } else {
            ctx.fillStyle = lay.top;
            ctx.fillRect(shaftX + c * blockSz, lay.y, blockSz, blockSz);
          }
        }
        // Subtle crisp layer label on the right wall
        ctx.font = "700 15px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "left";
        ctx.fillStyle = "#fff3d6";
        ctx.fillText(lay.label, shaftX + shaftW + 18, lay.y + 70);
      }

      // Draw flying rock rubble
      for (const r of bonus.rubble) {
        ctx.globalAlpha = Math.max(0, r.life);
        ctx.fillStyle = r.color;
        ctx.fillRect(w * 0.5 + r.x - r.sz * 0.5, r.y - r.sz * 0.5, r.sz, r.sz);
      }
      ctx.globalAlpha = 1;

      // Draw popping mined ore nugget icons!
      for (const d of bonus.drops) {
        const oi = oreImgs[d.idx];
        if (oi && oi.complete) {
          ctx.globalAlpha = Math.max(0, d.life);
          ctx.drawImage(oi, w * 0.5 + d.x - 34, d.y - 34, 68, 68);
        }
      }
      ctx.globalAlpha = 1;

      // Draw Fat Monkey plummeting belly-first with crisp pixel-art expanding stomach!
      const frame = getActiveMonkeyFrame("smash", bonus.landed ? 4 : 2);
      if (frame && frame.complete) {
        drawPlayerSprite(frame, w * 0.5, bonus.y, 1.35, 1.35, 0, 1, 1);
      }

      ctx.restore();

      ctx.save();
      ctx.font = "800 22px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff8df";
      ctx.fillText(bonus.landed ? `Smashed ${bonus.brokenCount} / ${bonus.layers.length} layers!` : `Smashing layer ${bonus.brokenCount + 1}...`, w * 0.5, 92);
      ctx.restore();
    }

    // Hold-to-Build 3-Monument Voxel Gallery (Giant Banana, Castle, Pirate Ship!)
    if (mode === "monument") {
      ctx.save();
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, "#4eb4df");
      bgGrad.addColorStop(0.65, "#9bdcf0");
      bgGrad.addColorStop(1, "#e8f2c9");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const mon = MONUMENTS[activeMonumentIdx];
      const built = monProgress[mon.id] || 0;
      const pct = Math.min(100, Math.round((built / mon.total) * 100));
      const totalOre = oreState.counts.reduce((a, b) => a + b, 0);
      const btnMonNextEl = document.getElementById("btnMonNext");
      const btnExploreEl = document.getElementById("btnMonExplore");
      const btnCollectEl = document.getElementById("btnMonCollect");
      const claimable = Math.floor(pendingCoins);

      // FULL-SCREEN ZOOMED-IN 3D VOXEL LEVEL EXPLORATION MODE!
      if (monExplore && built >= mon.total) {
        if (btnMonNextEl) {
          btnMonNextEl.classList.add("hidden");
          btnMonNextEl.classList.remove("blink");
        }
        if (btnCollectEl) btnCollectEl.classList.add("hidden");
        if (btnExploreEl) {
          btnExploreEl.classList.remove("hidden");
          btnExploreEl.textContent = "Exit";
        }
        // Soft sunlit voxel clouds drifting behind the zoomed-in 3D world
        const drawCloud = (x, y, s) => {
          ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
          ctx.fillRect(x, y, s * 3, s);
          ctx.fillRect(x + s * 0.5, y - s * 0.65, s * 2, s * 0.75);
          ctx.fillStyle = "rgba(218, 238, 248, 0.85)";
          ctx.fillRect(x, y + s * 0.7, s * 3, s * 0.3);
        };
        drawCloud(((time * 10) % (w + 200)) - 100, h * 0.14, 30);
        drawCloud(((time * 7 + 420) % (w + 240)) - 120, h * 0.24, 22);

        if (window.VoxelMonuments && window.VoxelMonuments.drawExplore) {
          window.VoxelMonuments.drawExplore(ctx, mon.id, w, h, exploreCam, isoMonkey, isoCoins, time);
        }

        // Clean borderless top-center coin + controls bar
        const pillText = `${mon.label}  ·  ${monkeyCoins} Monkey Coins (+${mon.coinRate}/coin)  ·  WASD move · Space jump · Q/E or drag orbit`;
        ctx.font = "700 13px -apple-system, BlinkMacSystemFont, sans-serif";
        const tw = Math.min(w - 180, ctx.measureText(pillText).width + 32);
        ctx.fillStyle = "rgba(252, 248, 238, 0.90)";
        ctx.beginPath();
        ctx.roundRect(cx - tw * 0.5, 18, tw, 36, 9);
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = "#2c2018";
        ctx.fillText(pillText, cx, 41);

        ctx.restore();
      } else {
      // Sync '>' next-course button blink when out of mined rocks & Collect button when coins ready!
      if (btnMonNextEl) {
        btnMonNextEl.classList.remove("hidden");
        btnMonNextEl.classList.toggle("blink", totalOre === 0);
      }
      if (btnCollectEl) {
        btnCollectEl.classList.toggle("hidden", claimable < 1);
        btnCollectEl.textContent = `Collect +${claimable}`;
      }

      // 9 clean borderless Monument Tabs (single row on wide desktop, 3x3 compact grid otherwise)
      monTabRects = [];
      const tabGap = 6, tabH = 30;
      const singleRow = w >= 1120;
      const colsPerRow = singleRow ? MONUMENTS.length : (w >= 720 ? 5 : 3);
      const tabW = Math.min(118, (w - 170 - (colsPerRow - 1) * tabGap) / colsPerRow);
      const tabY0 = 56;
      const totalRows = Math.ceil(MONUMENTS.length / colsPerRow);
      MONUMENTS.forEach((m, i) => {
        const row = Math.floor(i / colsPerRow);
        const col = i % colsPerRow;
        const rowCount = row === totalRows - 1 ? MONUMENTS.length - row * colsPerRow : colsPerRow;
        const rowWidth = rowCount * tabW + (rowCount - 1) * tabGap;
        const tx = cx - rowWidth * 0.5 + col * (tabW + tabGap);
        const ty = tabY0 + row * (tabH + 6);
        const active = i === activeMonumentIdx;
        const mp = Math.min(100, Math.round(((monProgress[m.id] || 0) / m.total) * 100));
        ctx.fillStyle = active ? "#fffdf8" : "rgba(252, 249, 242, 0.72)";
        ctx.beginPath();
        ctx.roundRect(tx, ty, tabW, tabH, 7);
        ctx.fill();
        ctx.font = active ? "700 11.5px -apple-system, BlinkMacSystemFont, sans-serif" : "600 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = active ? "#2c2420" : "#6e5f55";
        ctx.fillText(`${m.label} · ${mp}%`, tx + tabW * 0.5, ty + 19);
        monTabRects.push({ idx: i, x: tx, y: ty, w: tabW, h: tabH });
      });
      const tabY = tabY0 + (totalRows - 1) * (tabH + 6);

      // Soft floating sunlit voxel clouds in background
      const drawCloud = (x, y, s) => {
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.fillRect(x, y, s * 3, s);
        ctx.fillRect(x + s * 0.5, y - s * 0.65, s * 2, s * 0.75);
        ctx.fillStyle = "rgba(218, 238, 248, 0.85)";
        ctx.fillRect(x, y + s * 0.7, s * 3, s * 0.3);
      };
      drawCloud(((time * 9) % (w + 180)) - 90, h * 0.22, 26);
      drawCloud(((time * 6 + 340) % (w + 220)) - 110, h * 0.34, 20);
      drawCloud(((time * 11 + 680) % (w + 160)) - 80, h * 0.18, 18);

      // 3D Rotating Voxel Monument Stage!
      const stageSize = Math.min(440, h - 220, w - 40);
      const modelCy = tabY + tabH + 22 + stageSize * 0.48 + Math.sin(time * 2.1) * 5;
      const popScale = monPopTimer > 0
        ? 1 + Math.sin(monPopTimer * Math.PI * 2.2) * 0.14 * monPopTimer
        : 1;
      const flash = Math.max(0, Math.min(1, monPopTimer * 1.4));
      const progress = Math.min(1, built / mon.total);

      if (window.VoxelMonuments) {
        window.VoxelMonuments.draw(
          ctx,
          mon.id,
          cx,
          modelCy,
          stageSize,
          monYaw,
          0.34,
          progress,
          popScale,
          flash
        );
      }

      if (btnExploreEl) {
        btnExploreEl.classList.toggle("hidden", built < mon.total);
        btnExploreEl.textContent = "Explore";
      }

      // Draw flying stream of ore pixels into the monument while building!
      for (const s of monStream) {
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - s.size * 0.5, s.y - s.size * 0.5, s.size, s.size);
      }

      // Draw voxel confetti bursts when a monument pops into color!
      for (const p of monConfetti) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Clean progress bar under the 3D monument (borderless warm pill)
      const progW = Math.min(280, w - 80);
      const progH = 10;
      const progX = cx - progW * 0.5;
      const progY = tabY + tabH + stageSize - 26;
      ctx.fillStyle = "rgba(44, 36, 32, 0.18)";
      ctx.beginPath();
      ctx.roundRect(progX, progY, progW, progH, 5);
      ctx.fill();
      if (progress > 0) {
        ctx.fillStyle = progress >= 1 ? "#f2b705" : "#2c2420";
        ctx.beginPath();
        ctx.roundRect(progX, progY, progW * progress, progH, 5);
        ctx.fill();
      }

      // Status line + Monkey Coins earned!
      ctx.font = "700 14px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#2c2420";
      const status = monExplore && built >= mon.total
        ? `WASD / Arrows to walk · Space to jump · +${mon.coinRate} coins/coin · Total: ${monkeyCoins} coins`
        : built >= mon.total
          ? `${mon.label} complete! · +${mon.coinRate} coins/coin · ${monkeyCoins} coins`
          : (totalOre > 0 ? `Hold anywhere to build · ${pct}% · ${totalOre} rocks · ${monkeyCoins} coins` : `Smash cave layers to mine more rocks (${pct}%) · ${monkeyCoins} coins`);
      ctx.fillText(status, cx, progY + 26);

      // Compact 2x16 bottom strip showing ALL 32 unique mined ore icons & counts!
      const cols = 16;
      const slotW = Math.min(50, (w - 40) / cols);
      const startX = (w - slotW * cols) * 0.5;
      const rowH = 38;
      const barY = h - rowH * 2 - 14;
      ctx.fillStyle = "rgba(252, 249, 242, 0.92)";
      ctx.beginPath();
      ctx.roundRect(startX - 8, barY - 6, slotW * cols + 16, rowH * 2 + 12, 10);
      ctx.fill();
      for (let i = 0; i < ORE_TIERS.length; i++) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const sx = startX + col * slotW + slotW * 0.5;
        const sy = barY + row * rowH;
        const cnt = oreState.counts[i] || 0;
        const oi = oreImgs[i];
        ctx.globalAlpha = cnt > 0 ? 1 : 0.25;
        if (oi && oi.complete) ctx.drawImage(oi, sx - 13, sy - 2, 26, 26);
        ctx.globalAlpha = 1;
        ctx.font = "700 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillStyle = cnt > 0 ? "#2c2420" : "#9c8d82";
        ctx.fillText(String(cnt), sx, sy + 33);
      }

      ctx.restore();
      }
    }

    // Subtle slow-mo cool vignette when swinging blazingly fast
    if (timeScale < 0.96) {
      const slowAmt = Math.min(1, (1 - timeScale) / 0.58);
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vig.addColorStop(0, "rgba(210, 240, 255, 0)");
      vig.addColorStop(1, `rgba(28, 72, 108, ${slowAmt * 0.28})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle impact flash
    if (flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 250, 236, ${flashAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // ---- Main Loop ----
  let lastFrame = performance.now();
  let accumulator = 0;
  let timeScale = 1.0;

  function loop(now) {
    const rawDt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    // Dynamic slow-mo when swinging REALLY fast OR soaring in Low-G so you can chain cleanly!
    const curSpd = Math.hypot(player.vx, player.vy);
    let targetScale = 1.0;
    if (mode === "playing" && player.deadTimer <= 0) {
      if (rope.active && curSpd > 720) {
        const t = Math.min(1, (curSpd - 720) / 900);
        targetScale = 1.0 - t * 0.6; // smoothly drops down to 0.40x at blazing swing speed
      } else if (player.zeroG) {
        targetScale = 0.48; // silky slow-mo float while lining up your next grapple!
      }
    }
    timeScale += (targetScale - timeScale) * Math.min(1, rawDt * (targetScale < timeScale ? 11 : 8));
    const GAME_SPEED = 1.22;
    const scaledDt = rawDt * timeScale * GAME_SPEED;
    time += scaledDt;

    // Completed monuments quietly bank Monkey Coins into your vault (0.25/s up to 4.0/s) — press Collect to claim!
    const baseRate = MONUMENTS.reduce((sum, m) => sum + ((monProgress[m.id] || 0) >= m.total ? m.coinRate : 0), 0);
    const totalRate = baseRate * (1 + upgLv("vault") * 0.25);
    if (totalRate > 0) {
      pendingCoins = Math.min(9999, pendingCoins + totalRate * rawDt);
    }
    if (coinPopTimer > 0) {
      coinPopTimer -= rawDt;
      if (coinPopTimer <= 0 && elCoinHud) elCoinHud.classList.remove("pop");
    }
    if (achToastTimer > 0) {
      achToastTimer -= rawDt;
      if (achToastTimer <= 0 && elAchToast) elAchToast.classList.add("hidden");
    }

    if (hitstop > 0) {
      hitstop -= rawDt;
    } else if (mode === "bonusDrop") {
      updateBonusDrop(rawDt);
    } else if (mode === "monument") {
      const mon = MONUMENTS[activeMonumentIdx];
      const isComplete = (monProgress[mon.id] || 0) >= mon.total;
      if (!isComplete) monExplore = false;

      monYaw += rawDt * (monExplore ? 0.14 : (mouse.down ? 1.25 : 0.55));
      if (monPopTimer > 0) monPopTimer = Math.max(0, monPopTimer - rawDt * 1.1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;

      // FULL-SCREEN 3D VOXEL LEVEL EXPLORATION PHYSICS!
      if (monExplore && isComplete && window.VoxelMonuments) {
        const VM = window.VoxelMonuments;
        const mid = mon.id;

        // Camera orbit via Q/E or smooth mouse horizontal drag (mouse.sx — never NaN!)
        if (keys.camLeft) exploreCam.yaw -= rawDt * 1.9;
        if (keys.camRight) exploreCam.yaw += rawDt * 1.9;
        if (mouse.down && typeof mouse.sx === "number") {
          if (exploreCam.dragX !== null) {
            const dx = mouse.sx - exploreCam.dragX;
            if (Number.isFinite(dx)) exploreCam.yaw += dx * 0.0085;
          }
          exploreCam.dragX = mouse.sx;
        } else {
          exploreCam.dragX = null;
        }

        // Camera-aligned isometric WASD / Arrow movement
        let ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        let iz = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
        isoMonkey.moving = ix !== 0 || iz !== 0;

        const canStandAt = (tx, ty, tz) => {
          if (Math.abs(tx) > 32 || Math.abs(tz) > 32) return false;
          const by = Math.floor(ty + 0.05);
          // Check full 4-corner footprint at foot (by), waist (by+1), and head (by+2)!
          return !VM.isFootprintSolid(mid, tx, by, tz, 0.30)
            && !VM.isFootprintSolid(mid, tx, by + 1, tz, 0.30)
            && !VM.isFootprintSolid(mid, tx, by + 2, tz, 0.28);
        };

        if (isoMonkey.moving) {
          const len = Math.hypot(ix, iz);
          ix /= len; iz /= len;
          const cy = Math.cos(exploreCam.yaw);
          const sy = Math.sin(exploreCam.yaw);
          const wx = ix * cy + iz * sy;
          const wz = ix * sy - iz * cy;
          const speed = 13.5;
          const stepX = wx * speed * rawDt;
          const stepZ = wz * speed * rawDt;

          const targetRot = Math.atan2(wx, wz);
          let diff = targetRot - isoMonkey.rotY;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          isoMonkey.rotY += diff * Math.min(1, rawDt * 14);

          const tryMoveAxis = (nx, nz) => {
            if (canStandAt(nx, isoMonkey.y, nz)) {
              isoMonkey.x = nx;
              isoMonkey.z = nz;
              return true;
            }
            // Auto step-up onto stairs, temple steps, bridges & docks (+1 or +2 voxels)!
            if (isoMonkey.grounded) {
              const baseY = Math.floor(isoMonkey.y + 0.05);
              for (let stepUp = 1; stepUp <= 2; stepUp++) {
                const targetY = baseY + stepUp;
                if (canStandAt(nx, targetY, nz) && VM.isFootprintSolid(mid, nx, targetY - 1, nz, 0.34)) {
                  isoMonkey.x = nx;
                  isoMonkey.z = nz;
                  isoMonkey.y = targetY;
                  isoMonkey.vy = 0;
                  return true;
                }
              }
            }
            return false;
          };

          if (!tryMoveAxis(isoMonkey.x + stepX, isoMonkey.z + stepZ)) {
            tryMoveAxis(isoMonkey.x + stepX, isoMonkey.z);
            tryMoveAxis(isoMonkey.x, isoMonkey.z + stepZ);
          }
        }

        // Jump with Space onto ledges, roofs, cottages, towers & ships!
        if (keys.jump && isoMonkey.grounded) {
          isoMonkey.vy = 23.0;
          isoMonkey.grounded = false;
          audio.playBounce();
        }

        // True 3D gravity, head-bonk ceiling check & rock-solid 4-corner footprint floor landing!
        isoMonkey.vy -= 54 * rawDt;
        const nextY = isoMonkey.y + isoMonkey.vy * rawDt;
        if (isoMonkey.vy > 0) {
          const headY = Math.floor(nextY + 2.4);
          if (VM.isFootprintSolid(mid, isoMonkey.x, headY, isoMonkey.z, 0.28)) {
            isoMonkey.vy = 0;
          } else {
            isoMonkey.y = nextY;
          }
          isoMonkey.grounded = false;
        } else {
          let landed = false;
          const startCheck = Math.ceil(isoMonkey.y);
          const endCheck = Math.floor(nextY);
          for (let gy = startCheck; gy >= endCheck; gy--) {
            if (VM.isFootprintSolid(mid, isoMonkey.x, gy - 1, isoMonkey.z, 0.34) && !VM.isFootprintSolid(mid, isoMonkey.x, gy, isoMonkey.z, 0.28)) {
              isoMonkey.y = gy;
              isoMonkey.vy = 0;
              isoMonkey.grounded = true;
              landed = true;
              break;
            }
          }
          if (!landed) {
            isoMonkey.y = nextY;
            isoMonkey.grounded = false;
          }
          if (isoMonkey.y < -4) {
            const sp = VM.getSpawnPoint(mid);
            isoMonkey.x = sp.x; isoMonkey.y = sp.y; isoMonkey.z = sp.z; isoMonkey.vy = 0; isoMonkey.grounded = true;
          }
        }

        // Smooth camera follow zoomed right in on the monkey!
        exploreCam.x += (isoMonkey.x - exploreCam.x) * Math.min(1, rawDt * 7);
        exploreCam.y += (isoMonkey.y + 3.0 - exploreCam.y) * Math.min(1, rawDt * 7);
        exploreCam.z += (isoMonkey.z - exploreCam.z) * Math.min(1, rawDt * 7);

        // Spawn spinning 3D Gold Coins on valid walkable voxel ledges, roofs & hollow interiors!
        isoCoinTimer -= rawDt;
        if (isoCoinTimer <= 0 && isoCoins.length < 14) {
          for (let tries = 0; tries < 10; tries++) {
            const rx = Math.round((Math.random() - 0.5) * 44);
            const rz = Math.round((Math.random() - 0.5) * 44);
            const maxY = Math.random() < 0.35 ? 12 : 48; // 35% chance low/interior, 65% roofs/stairs/decks!
            const sy = VM.getSurfaceY(mid, rx, rz, maxY);
            if (sy >= 2 && VM.isSolid(mid, rx, sy - 1, rz) && !VM.isSolid(mid, rx, sy, rz) && !VM.isSolid(mid, rx, sy + 1, rz)) {
              isoCoins.push({ x: rx, y: sy + 1.1, z: rz, phase: Math.random() * Math.PI * 2 });
              break;
            }
          }
          isoCoinTimer = Math.max(0.25, 1.0 / Math.max(0.25, mon.coinRate));
        }

        // Collect 3D Gold Coins on contact!
        for (let i = isoCoins.length - 1; i >= 0; i--) {
          const c = isoCoins[i];
          if (Math.hypot(isoMonkey.x - c.x, isoMonkey.z - c.z) < 2.2 && Math.abs((isoMonkey.y + 1.2) - c.y) < 2.6) {
            isoCoins.splice(i, 1);
            addMonkeyCoins(1);
            audio.playCheckpoint();
          }
        }
      }

      for (let i = monStream.length - 1; i >= 0; i--) {
        const s = monStream[i];
        s.t += rawDt * s.speed;
        const e = s.t * s.t * (3 - 2 * s.t);
        s.x = s.x0 + (s.tx - s.x0) * e + Math.sin(e * Math.PI) * s.arc;
        s.y = s.y0 + (s.ty - s.y0) * e - Math.sin(e * Math.PI) * 55;
        if (s.t >= 1) monStream.splice(i, 1);
      }
      for (let i = monConfetti.length - 1; i >= 0; i--) {
        const p = monConfetti[i];
        p.x += p.vx * rawDt;
        p.y += p.vy * rawDt;
        p.vy += 420 * rawDt;
        p.life -= rawDt;
        if (p.life <= 0) monConfetti.splice(i, 1);
      }
      if (mouse.down && !isComplete) {
        buildTimer -= rawDt;
        if (buildTimer <= 0) {
          const nextIdx = oreState.counts.findIndex(c => c > 0);
          if (nextIdx !== -1) {
            oreState.counts[nextIdx]--;
            // Spend ores smoothly with a big juicy stream of pixels!
            const value = nextIdx >= 24 ? 5 : nextIdx >= 15 ? 3 : nextIdx >= 8 ? 2 : 1;
            const prog = Math.min(1, (monProgress[mon.id] || 0) / mon.total);
            const oreCol = nextIdx % 16;
            const oreRow = Math.floor(nextIdx / 16);
            const slotW = Math.min(50, (cw - 40) / 16);
            const startX = (cw - slotW * 16) * 0.5 + (oreCol + 0.5) * slotW;
            const startY = ch - 78 + oreRow * 38;
            const targetY = ch * 0.58 - prog * Math.min(260, ch * 0.34);
            const col = ORE_TIERS[nextIdx].top || "#ffd93b";
            for (let k = 0; k < 5; k++) {
              monStream.push({
                x0: startX + (Math.random() - 0.5) * 18,
                y0: startY,
                tx: cw * 0.5 + (Math.random() - 0.5) * 140,
                ty: targetY + (Math.random() - 0.5) * 28,
                x: startX,
                y: startY,
                arc: (Math.random() - 0.5) * 80,
                t: 0,
                speed: 2.6 + Math.random() * 1.4,
                size: 5 + Math.random() * 5,
                color: k % 2 === 0 ? col : (ORE_TIERS[nextIdx].right || "#ffffff"),
              });
            }
            monProgress[mon.id] = Math.min(mon.total, (monProgress[mon.id] || 0) + value);
            saveOreState();
            saveMonProgress();
            audio.playWrap(monProgress[mon.id] % 8);
            buildTimer = 0.019;
            if (monProgress[mon.id] >= mon.total) {
              audio.playGoal();
              flashAlpha = 0.35;
              monPopTimer = 1.0;
              spawnMonConfetti(cw * 0.5, ch * 0.44);
              unlockAchievement("builder");
              const doneCount = MONUMENTS.filter(m => (monProgress[m.id] || 0) >= m.total).length;
              if (doneCount >= 3) unlockAchievement("architect");
            }
          }
        }
      } else {
        buildTimer = 0;
      }
    } else if (mode === "paused") {
      // Freeze physics cleanly while pause menu is open
    } else {
      // Step smoothly EVERY display frame (6 substeps) — zero incremental slow-mo stutter!
      const frameStep = Math.min(0.033, scaledDt);
      if (frameStep > 0) stepPhysics(frameStep);
    }

    // Animate screen-space fruits arcing cleanly into #bananaHud counter!
    if (hudFruits.length > 0 && elBananaHud) {
      const rect = elBananaHud.getBoundingClientRect();
      const tx = rect.left + rect.width * 0.5;
      const ty = rect.top + rect.height * 0.5;
      for (let i = hudFruits.length - 1; i >= 0; i--) {
        const hf = hudFruits[i];
        hf.t += rawDt;
        const p = Math.min(1, hf.t / hf.dur);
        const ease = 1 - Math.pow(1 - p, 3);
        const arcY = Math.sin(p * Math.PI) * -90;
        hf.x = hf.startX + (tx - hf.startX) * ease;
        hf.y = hf.startY + (ty - hf.startY) * ease + arcY;
        if (p >= 1) {
          hudFruits.splice(i, 1);
          bananaScore++;
          if (bananaScore >= 15) unlockAchievement("feast");
          fatScale = Math.min(1.85, 1.0 + bananaScore * 0.04);
          if (elBananaCount) elBananaCount.textContent = String(bananaScore);
          if (elBananaHud) elBananaHud.classList.add("pop");
          bananaPopTimer = 0.14;
          audio.playCheckpoint();
        }
      }
    }
    if (bananaPopTimer > 0) {
      bananaPopTimer -= rawDt;
      if (bananaPopTimer <= 0 && elBananaHud) elBananaHud.classList.remove("pop");
    }

    updateMouseWorld();
    if (mode === "playing" && !rope.active && player.deadTimer <= 0) {
      mouse.aimHit = findAimTarget();
    } else {
      mouse.aimHit = null;
    }

    updateCamera(rawDt);

    // Update FX
    shakeMag *= Math.pow(0.001, rawDt);
    flashAlpha *= Math.pow(0.002, rawDt);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += p.grav * rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.life -= rawDt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = afterimages.length - 1; i >= 0; i--) {
      afterimages[i].alpha -= rawDt * 2.1;
      if (afterimages[i].alpha <= 0) afterimages.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].y += popups[i].vy * rawDt;
      popups[i].life -= rawDt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }
    for (let i = speedLines.length - 1; i >= 0; i--) {
      speedLines[i].x += speedLines[i].vx * rawDt;
      speedLines[i].y += speedLines[i].vy * rawDt;
      speedLines[i].life -= rawDt;
      if (speedLines[i].life <= 0) speedLines.splice(i, 1);
    }

    if (mode === "playing") {
      if (elTimer) elTimer.textContent = formatTime(runTimer);
      elZeroG.classList.toggle("hidden", !player.zeroG);
      if (endlessMode) {
        const spdMps = Math.round(Math.hypot(player.vx, player.vy) / 18);
        if (elEndlessDistVal) elEndlessDistVal.textContent = `${endlessDist}m`;
        if (elEndlessSpeedVal) elEndlessSpeedVal.textContent = `${spdMps} m/s`;
        updateStyleComboUI();
      }
    }

    render();
    requestAnimationFrame(loop);
  }

  // ---- UI Wiring ----
  function renderCourseGrid() {
    const elEndlessMeta = document.getElementById("endlessBestMeta");
    if (elEndlessMeta) {
      elEndlessMeta.textContent = `Infinite streaming cave · Best: ${bestEndlessDepth}m`;
    }
    elCourseGrid.innerHTML = "";
    COURSES.forEach((c, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "course-card" + (!endlessMode && idx === currentCourseIdx ? " active" : "");
      const best = bestTimes[idx];
      const medal = courseMedals[idx] || getMedalForTime(idx, best);
      btn.innerHTML = `
        <div class="course-card-title">${c.name}</div>
        <div class="course-card-desc">${c.desc}</div>
        <div class="course-card-footer">
          <div class="course-card-best">${best != null ? formatTime(best) + "s" : "—"}</div>
          <span class="course-medal-icon">${medalIconHTML(medal, 24)}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        audio.unlock();
        elCourseOverlay.classList.add("hidden");
        elTitle.classList.add("hidden");
        elFinishOverlay.classList.add("hidden");
        mode = "playing";
        loadCourse(idx, false);
      });
      elCourseGrid.appendChild(btn);
    });
  }

  // ---- 3-Slot Save System ----
  const SAVES_KEY = "rope_rush_saves_v1";
  const ACTIVE_SLOT_KEY = "rope_rush_active_slot_v1";
  const elSaveOverlay = document.getElementById("saveOverlay");
  const elSaveSlotGrid = document.getElementById("saveSlotGrid");
  const elSaveTitle = document.getElementById("saveTitle");
  const btnContinue = document.getElementById("btnContinue");
  const btnNewGame = document.getElementById("btnNewGame");
  const btnOpenSaves = document.getElementById("btnOpenSaves");
  const btnPauseSaves = document.getElementById("btnPauseSaves");
  const btnCloseSaves = document.getElementById("btnCloseSaves");
  let saveMenuMode = "manage"; // "manage" | "new"

  function makeEmptySlot() {
    return {
      courseIdx: 0,
      bestTimes: {},
      courseMedals: {},
      bestEndlessDepth: 0,
      oreCounts: new Array(ORE_TIERS.length).fill(0),
      monProgress: makeEmptyMonProgress(),
      activeMonumentIdx: 0,
      monkeyCoins: 0,
      totalCoinsEarned: 0,
      pendingCoins: 0,
      shopState: makeEmptyShopState(),
      unlockedAch: {},
      started: false,
      updatedAt: 0,
    };
  }

  function cloneShopState(ss) {
    const base = makeEmptyShopState();
    if (!ss || typeof ss !== "object") return base;
    return {
      ownedSkins: Array.isArray(ss.ownedSkins) ? [...ss.ownedSkins] : [...base.ownedSkins],
      ownedAcc: Array.isArray(ss.ownedAcc) ? [...ss.ownedAcc] : [...base.ownedAcc],
      skin: typeof ss.skin === "string" ? ss.skin : base.skin,
      acc: typeof ss.acc === "string" ? ss.acc : base.acc,
      upgrades: ss.upgrades && typeof ss.upgrades === "object" ? { ...ss.upgrades } : {},
    };
  }

  function clearLegacyGlobalKeys() {
    try {
      [ORE_STORAGE, MON_STORAGE, COINS_STORAGE, PENDING_STORAGE, SHOP_STORAGE, ACH_STORAGE, STORAGE_KEY].forEach(k => {
        localStorage.removeItem(k);
      });
    } catch {}
  }

  let activeSlot = 0;
  let saveSlots = [makeEmptySlot(), makeEmptySlot(), makeEmptySlot()];
  try {
    const savedActive = parseInt(localStorage.getItem(ACTIVE_SLOT_KEY) || "0", 10);
    if (!Number.isNaN(savedActive) && savedActive >= 0 && savedActive < 3) activeSlot = savedActive;

    const rawSlots = JSON.parse(localStorage.getItem(SAVES_KEY) || "null");
    if (Array.isArray(rawSlots) && rawSlots.length === 3) {
      const hadPerSlotEcon = rawSlots.some(s => s && typeof s.monkeyCoins === "number");
      saveSlots = rawSlots.map(s => {
        const empty = makeEmptySlot();
        if (!s || typeof s !== "object") return empty;
        const oreCounts = new Array(ORE_TIERS.length).fill(0);
        if (Array.isArray(s.oreCounts)) {
          for (let i = 0; i < Math.min(oreCounts.length, s.oreCounts.length); i++) {
            oreCounts[i] = Number(s.oreCounts[i]) || 0;
          }
        }
        return {
          ...empty,
          ...s,
          bestTimes: { ...(s.bestTimes || {}) },
          oreCounts,
          monProgress: { ...makeEmptyMonProgress(), ...(s.monProgress || {}) },
          activeMonumentIdx: Number(s.activeMonumentIdx) || 0,
          monkeyCoins: Number(s.monkeyCoins) || 0,
          totalCoinsEarned: Number(s.totalCoinsEarned ?? s.monkeyCoins) || 0,
          pendingCoins: Number(s.pendingCoins) || 0,
          shopState: cloneShopState(s.shopState),
          unlockedAch: { ...(s.unlockedAch || {}) },
        };
      });
      // One-time migration: move legacy standalone coins/shop/achievements into the most-progressed started slot only
      if (!hadPerSlotEcon) {
        const hasLegacyEcon =
          monkeyCoins > 0 || pendingCoins > 0 ||
          shopState.ownedSkins.length > 1 || shopState.ownedAcc.length > 1 ||
          shopState.skin !== "classic" || shopState.acc !== "none" ||
          Object.keys(unlockedAch).length > 0;
        if (hasLegacyEcon) {
          let bestIdx = -1;
          let bestScore = -1;
          saveSlots.forEach((s, i) => {
            if (!s.started) return;
            const score =
              Object.keys(s.bestTimes || {}).length * 1000 +
              Object.values(s.monProgress || {}).reduce((a, b) => a + b, 0) * 10 +
              (s.oreCounts || []).reduce((a, b) => a + b, 0) +
              (s.courseIdx || 0) * 500;
            if (score > bestScore) { bestScore = score; bestIdx = i; }
          });
          if (bestIdx !== -1) {
            saveSlots[bestIdx].monkeyCoins = monkeyCoins;
            saveSlots[bestIdx].totalCoinsEarned = Math.max(totalCoinsEarned, monkeyCoins);
            saveSlots[bestIdx].pendingCoins = pendingCoins;
            saveSlots[bestIdx].shopState = cloneShopState(shopState);
            saveSlots[bestIdx].unlockedAch = { ...unlockedAch };
          }
        }
        localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots));
        clearLegacyGlobalKeys();
      }
    } else {
      // Migrate existing standalone progress into Slot 1 so nothing is lost!
      const hasLegacy =
        Object.keys(bestTimes || {}).length > 0 ||
        (oreState.counts || []).some(c => c > 0) ||
        Object.values(monProgress || {}).some(v => v > 0) ||
        monkeyCoins > 0 || pendingCoins > 0 ||
        shopState.ownedSkins.length > 1 || shopState.ownedAcc.length > 1 ||
        Object.keys(unlockedAch || {}).length > 0;
      if (hasLegacy) {
        saveSlots[0] = {
          courseIdx: currentCourseIdx || 0,
          bestTimes: { ...(bestTimes || {}) },
          oreCounts: [...oreState.counts],
          monProgress: { ...makeEmptyMonProgress(), ...monProgress },
          activeMonumentIdx: activeMonumentIdx || 0,
          monkeyCoins: monkeyCoins || 0,
          totalCoinsEarned: Math.max(totalCoinsEarned || 0, monkeyCoins || 0),
          pendingCoins: pendingCoins || 0,
          shopState: cloneShopState(shopState),
          unlockedAch: { ...(unlockedAch || {}) },
          started: true,
          updatedAt: Date.now(),
        };
      }
      localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots));
      clearLegacyGlobalKeys();
    }
  } catch {}

  function persistActiveSlot() {
    saveSlots[activeSlot] = {
      courseIdx: currentCourseIdx,
      bestTimes: { ...bestTimes },
      courseMedals: { ...courseMedals },
      bestEndlessDepth: bestEndlessDepth || 0,
      oreCounts: [...oreState.counts],
      monProgress: { ...makeEmptyMonProgress(), ...monProgress },
      activeMonumentIdx: activeMonumentIdx || 0,
      monkeyCoins: monkeyCoins || 0,
      totalCoinsEarned: totalCoinsEarned || 0,
      pendingCoins: Number(pendingCoins.toFixed(2)) || 0,
      shopState: cloneShopState(shopState),
      unlockedAch: { ...unlockedAch },
      started: true,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots));
      localStorage.setItem(ACTIVE_SLOT_KEY, String(activeSlot));
    } catch {}
  }

  function applySlot(idx) {
    activeSlot = idx;
    const s = saveSlots[idx] || makeEmptySlot();
    suppressSlotPersist = true;
    try {
      endlessMode = false;
      currentEndlessDef = null;
      currentCourseIdx = s.courseIdx || 0;
      Object.keys(bestTimes).forEach(k => delete bestTimes[k]);
      Object.assign(bestTimes, s.bestTimes || {});
      courseMedals = { ...(s.courseMedals || {}) };
      // Backfill medals for existing bestTimes if not yet recorded
      for (const [k, t] of Object.entries(bestTimes)) {
        const m = getMedalForTime(Number(k), t);
        if (MEDAL_RANK[m] > MEDAL_RANK[courseMedals[k] || "none"]) courseMedals[k] = m;
      }
      bestEndlessDepth = Number(s.bestEndlessDepth) || 0;
      oreState.counts = new Array(ORE_TIERS.length).fill(0);
      if (Array.isArray(s.oreCounts)) {
        for (let i = 0; i < Math.min(oreState.counts.length, s.oreCounts.length); i++) {
          oreState.counts[i] = Number(s.oreCounts[i]) || 0;
        }
      }
      oreState.voxels = [];
      monProgress = { ...makeEmptyMonProgress(), ...(s.monProgress || {}) };
      activeMonumentIdx = Math.max(0, Math.min(MONUMENTS.length - 1, Number(s.activeMonumentIdx) || 0));
      monExplore = false;
      monkeyCoins = Number(s.monkeyCoins) || 0;
      totalCoinsEarned = Number(s.totalCoinsEarned ?? s.monkeyCoins) || 0;
      pendingCoins = Number(s.pendingCoins) || 0;
      shopState = cloneShopState(s.shopState);
      unlockedAch = { ...(s.unlockedAch || {}) };
      updateCoinHUD();
    } finally {
      suppressSlotPersist = false;
    }
    try { localStorage.setItem(ACTIVE_SLOT_KEY, String(activeSlot)); } catch {}
    refreshContinueButton();
  }

  // Immediately sync in-memory state & HUD to the active save slot on boot
  applySlot(activeSlot);

  function refreshContinueButton() {
    if (!btnContinue) return;
    const s = saveSlots[activeSlot];
    btnContinue.textContent = s && s.started
      ? `Continue · Slot ${activeSlot + 1}`
      : "Start game";
  }

  function slotSummary(s) {
    if (!s || !s.started) return "Empty slot · Ready for a fresh run.";
    const courseName = (COURSES[s.courseIdx] && COURSES[s.courseIdx].name) || "Tutorial";
    const rocks = (s.oreCounts || []).reduce((a, b) => a + b, 0);
    const doneMons = MONUMENTS.filter(m => ((s.monProgress && s.monProgress[m.id]) || 0) >= m.total).length;
    const coins = Number(s.monkeyCoins) || 0;
    return `${courseName}\n${coins} coins · ${rocks} rocks · ${doneMons}/${MONUMENTS.length} monuments`;
  }

  function renderSaveSlots() {
    if (!elSaveSlotGrid) return;
    elSaveSlotGrid.innerHTML = "";
    saveSlots.forEach((s, idx) => {
      const card = document.createElement("div");
      card.className = "save-card" + (idx === activeSlot ? " active" : "");
      const title = document.createElement("div");
      title.className = "save-card-title";
      title.textContent = `Slot ${idx + 1}`;
      const meta = document.createElement("div");
      meta.className = "save-card-meta";
      meta.style.whiteSpace = "pre-line";
      meta.textContent = slotSummary(s);

      const actions = document.createElement("div");
      actions.className = "save-card-actions";

      const mainBtn = document.createElement("button");
      mainBtn.type = "button";
      mainBtn.className = "primary-btn";
      mainBtn.textContent = saveMenuMode === "new" ? (s.started ? "Start over" : "Start here") : (s.started ? "Continue" : "Play");
      mainBtn.addEventListener("click", () => {
        audio.unlock();
        if (saveMenuMode === "new" || !s.started) {
          saveSlots[idx] = { ...makeEmptySlot(), started: true, updatedAt: Date.now() };
          try { localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots)); } catch {}
        }
        applySlot(idx);
        persistActiveSlot();
        if (elSaveOverlay) elSaveOverlay.classList.add("hidden");
        if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
        elTitle.classList.add("hidden");
        mode = "playing";
        loadCourse(currentCourseIdx, false);
      });
      actions.appendChild(mainBtn);

      if (s.started && saveMenuMode !== "new") {
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "secondary-btn";
        resetBtn.textContent = "Reset";
        resetBtn.addEventListener("click", () => {
          audio.unlock();
          saveSlots[idx] = makeEmptySlot();
          try { localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots)); } catch {}
          if (idx === activeSlot) applySlot(idx);
          renderSaveSlots();
        });
        actions.appendChild(resetBtn);
      }

      card.appendChild(title);
      card.appendChild(meta);
      card.appendChild(actions);
      elSaveSlotGrid.appendChild(card);
    });
  }

  const btnMonNext = document.getElementById("btnMonNext");
  const btnMonExplore = document.getElementById("btnMonExplore");
  const btnMonCollect = document.getElementById("btnMonCollect");
  function hideMonNext() {
    if (btnMonNext) {
      btnMonNext.classList.add("hidden");
      btnMonNext.classList.remove("blink");
    }
    if (btnMonExplore) btnMonExplore.classList.add("hidden");
    if (btnMonCollect) btnMonCollect.classList.add("hidden");
    monExplore = false;
  }

  if (btnMonCollect) {
    btnMonCollect.addEventListener("click", () => {
      audio.unlock();
      const claim = Math.floor(pendingCoins);
      if (claim > 0) {
        pendingCoins -= claim;
        addMonkeyCoins(claim);
        audio.playGoal();
        flashAlpha = 0.22;
      }
    });
  }

  // ---- Monkey Shop (Upgrades, Skins & Accessories) ----
  const elShopOverlay = document.getElementById("shopOverlay");
  const elShopCoins = document.getElementById("shopCoinsLabel");
  const elShopUpgrades = document.getElementById("shopUpgradeGrid");
  const elShopSkins = document.getElementById("shopSkinGrid");
  const elShopAcc = document.getElementById("shopAccGrid");
  const btnPauseShop = document.getElementById("btnPauseShop");
  const btnCloseShop = document.getElementById("btnCloseShop");

  function renderShop() {
    if (elShopCoins) elShopCoins.textContent = `${monkeyCoins} coins`;
    if (elShopUpgrades) {
      elShopUpgrades.innerHTML = "";
      UPGRADES.forEach(up => {
        const lv = upgLv(up.id);
        const maxLv = up.prices.length;
        const maxed = lv >= maxLv;
        const price = maxed ? 0 : up.prices[lv];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "upgrade-card" + (maxed ? " maxed" : "");
        btn.innerHTML = `
          <div class="upgrade-title">${up.label}</div>
          <div class="upgrade-desc">${up.desc}</div>
          <div class="upgrade-meta">
            <span>Lv. ${lv}/${maxLv}</span>
            <span>${maxed ? "MAXED" : price + " coins"}</span>
          </div>
        `;
        btn.addEventListener("click", () => {
          audio.unlock();
          if (maxed) {
            audio.playCheckpoint();
            return;
          }
          if (monkeyCoins >= price) {
            monkeyCoins -= price;
            saveMonkeyCoins();
            if (!shopState.upgrades) shopState.upgrades = {};
            shopState.upgrades[up.id] = lv + 1;
            saveShopState();
            audio.playGoal();
            renderShop();
          } else {
            audio.playThud(0.5);
          }
        });
        elShopUpgrades.appendChild(btn);
      });
    }
    if (elShopSkins) {
      elShopSkins.innerHTML = "";
      SKINS.forEach(sk => {
        const owned = shopState.ownedSkins.includes(sk.id);
        const equipped = shopState.skin === sk.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "shop-card" + (equipped ? " equipped" : "");
        const fStyle = sk.filter && sk.filter !== "none" ? ` style="filter:${sk.filter}"` : "";
        btn.innerHTML = `
          <img class="shop-preview-img" src="${sk.preview}" alt="${sk.label}"${fStyle} />
          <span class="shop-card-name">${sk.label}</span>
          <span class="shop-card-price">${equipped ? "Equipped" : (owned ? "Equip" : sk.price + " coins")}</span>
        `;
        btn.addEventListener("click", () => {
          audio.unlock();
          if (owned) {
            shopState.skin = sk.id;
            saveShopState();
            audio.playCheckpoint();
            renderShop();
          } else if (monkeyCoins >= sk.price) {
            monkeyCoins -= sk.price;
            saveMonkeyCoins();
            shopState.ownedSkins.push(sk.id);
            shopState.skin = sk.id;
            saveShopState();
            unlockAchievement("stylish");
            audio.playGoal();
            renderShop();
          } else {
            audio.playThud(0.5);
          }
        });
        elShopSkins.appendChild(btn);
      });
    }
    if (elShopAcc) {
      elShopAcc.innerHTML = "";
      ACCESSORIES.forEach(ac => {
        const owned = shopState.ownedAcc.includes(ac.id);
        const equipped = shopState.acc === ac.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "shop-card" + (equipped ? " equipped" : "");
        const prevHtml = ac.img
          ? `<img class="shop-preview-img" src="${ac.img}" alt="${ac.label}" />`
          : `<span class="shop-swatch" style="background:#e6d8be"></span>`;
        btn.innerHTML = `
          ${prevHtml}
          <span class="shop-card-name">${ac.label}</span>
          <span class="shop-card-price">${equipped ? "Equipped" : (owned ? "Equip" : ac.price + " coins")}</span>
        `;
        btn.addEventListener("click", () => {
          audio.unlock();
          if (owned) {
            shopState.acc = ac.id;
            saveShopState();
            audio.playCheckpoint();
            renderShop();
          } else if (monkeyCoins >= ac.price) {
            monkeyCoins -= ac.price;
            saveMonkeyCoins();
            shopState.ownedAcc.push(ac.id);
            shopState.acc = ac.id;
            saveShopState();
            unlockAchievement("stylish");
            audio.playGoal();
            renderShop();
          } else {
            audio.playThud(0.5);
          }
        });
        elShopAcc.appendChild(btn);
      });
    }
  }

  if (btnPauseShop) {
    btnPauseShop.addEventListener("click", () => {
      audio.unlock();
      if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
      renderShop();
      if (elShopOverlay) elShopOverlay.classList.remove("hidden");
    });
  }
  if (btnCloseShop) {
    btnCloseShop.addEventListener("click", () => {
      if (elShopOverlay) elShopOverlay.classList.add("hidden");
      if (mode === "paused" && elPauseOverlay) elPauseOverlay.classList.remove("hidden");
    });
  }

  // ---- Achievements Overlay ----
  const elAchOverlay = document.getElementById("achOverlay");
  const elAchGrid = document.getElementById("achGrid");
  const elAchHeaderTitle = document.getElementById("achHeaderTitle");
  const btnPauseAch = document.getElementById("btnPauseAch");
  const btnCloseAch = document.getElementById("btnCloseAch");

  function renderAchievements() {
    if (!elAchGrid) return;
    const count = ACHIEVEMENTS.filter(a => unlockedAch[a.id]).length;
    if (elAchHeaderTitle) elAchHeaderTitle.textContent = `Achievements (${count}/${ACHIEVEMENTS.length})`;
    elAchGrid.innerHTML = "";
    ACHIEVEMENTS.forEach(a => {
      const done = !!unlockedAch[a.id];
      const div = document.createElement("div");
      div.className = "ach-card" + (done ? " unlocked" : "");
      div.innerHTML = `
        <span class="ach-star">${done ? "★" : "☆"}</span>
        <div>
          <div class="ach-title">${a.title}</div>
          <div class="ach-desc">${a.desc}</div>
        </div>
      `;
      elAchGrid.appendChild(div);
    });
  }

  if (btnPauseAch) {
    btnPauseAch.addEventListener("click", () => {
      audio.unlock();
      if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
      renderAchievements();
      if (elAchOverlay) elAchOverlay.classList.remove("hidden");
    });
  }
  if (btnCloseAch) {
    btnCloseAch.addEventListener("click", () => {
      if (elAchOverlay) elAchOverlay.classList.add("hidden");
      if (mode === "paused" && elPauseOverlay) elPauseOverlay.classList.remove("hidden");
    });
  }

  if (btnMonExplore) {
    btnMonExplore.addEventListener("click", () => {
      audio.unlock();
      monExplore = !monExplore;
      if (monExplore && window.VoxelMonuments) {
        unlockAchievement("explorer");
        const mon = MONUMENTS[activeMonumentIdx];
        const VM = window.VoxelMonuments;
        const sp = VM.getSpawnPoint(mon.id);
        isoMonkey = { x: sp.x, y: sp.y, z: sp.z, vy: 0, rotY: Math.PI, moving: false, grounded: true };
        exploreCam = { x: sp.x, y: sp.y + 3, z: sp.z, yaw: 0.48, pitch: 0.42, dist: 62, zoom: 3.1, dragX: null };
        isoCoins = [];
        for (let i = 0; i < 6; i++) {
          const rx = Math.round((Math.random() - 0.5) * 44);
          const rz = Math.round((Math.random() - 0.5) * 44);
          const maxY = i < 2 ? 12 : 48;
          const sy = VM.getSurfaceY(mon.id, rx, rz, maxY);
          if (sy >= 2 && VM.isSolid(mon.id, rx, sy - 1, rz) && !VM.isSolid(mon.id, rx, sy, rz) && !VM.isSolid(mon.id, rx, sy + 1, rz)) {
            isoCoins.push({ x: rx, y: sy + 1.1, z: rz, phase: Math.random() * Math.PI * 2 });
          }
        }
        isoCoinTimer = Math.max(0.25, 1.0 / Math.max(0.25, mon.coinRate));
      }
    });
  }

  window.addEventListener("wheel", e => {
    if (mode === "monument" && monExplore) {
      exploreCam.zoom = Math.max(1.75, Math.min(4.8, exploreCam.zoom - Math.sign(e.deltaY) * 0.22));
    }
  }, { passive: true });

  if (btnMonNext) {
    btnMonNext.addEventListener("click", () => {
      audio.unlock();
      hideMonNext();
      elFinishOverlay.classList.add("hidden");
      if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
      bonus = null;
      mode = "playing";
      if (endlessMode) {
        loadEndlessCourse(endlessDepth + 1);
      } else if (currentCourseIdx < COURSES.length - 1) {
        loadCourse(currentCourseIdx + 1, false);
      } else {
        loadEndlessCourse(1);
      }
      persistActiveSlot();
    });
  }

  function openSaveMenu(modeName = "manage") {
    saveMenuMode = modeName;
    if (elSaveTitle) {
      elSaveTitle.textContent = modeName === "new"
        ? "Choose a save to replace"
        : (modeName === "continue" ? "Choose save" : "Save slots");
    }
    renderSaveSlots();
    if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
    if (elSaveOverlay) elSaveOverlay.classList.remove("hidden");
  }

  // Save current slot automatically on page hide/unload
  window.addEventListener("beforeunload", () => {
    if (saveSlots[activeSlot] && saveSlots[activeSlot].started) persistActiveSlot();
  });

  if (btnContinue) {
    btnContinue.addEventListener("click", () => {
      audio.unlock();
      const startedIdxs = saveSlots.map((s, i) => (s && s.started ? i : -1)).filter(i => i !== -1);
      if (startedIdxs.length > 1) {
        openSaveMenu("continue");
        return;
      }
      const target = startedIdxs.length === 1 ? startedIdxs[0] : activeSlot;
      applySlot(target);
      persistActiveSlot();
      elTitle.classList.add("hidden");
      mode = "playing";
      loadCourse(currentCourseIdx, false);
    });
  }

  if (btnNewGame) {
    btnNewGame.addEventListener("click", () => {
      audio.unlock();
      const emptyIdx = saveSlots.findIndex(s => !s || !s.started);
      if (emptyIdx !== -1) {
        saveSlots[emptyIdx] = { ...makeEmptySlot(), started: true, updatedAt: Date.now() };
        try { localStorage.setItem(SAVES_KEY, JSON.stringify(saveSlots)); } catch {}
        applySlot(emptyIdx);
        persistActiveSlot();
        elTitle.classList.add("hidden");
        mode = "playing";
        loadCourse(0, false);
        return;
      }
      // All 3 save slots are full — ask which one to replace!
      openSaveMenu("new");
    });
  }

  if (btnOpenSaves) {
    btnOpenSaves.addEventListener("click", () => {
      audio.unlock();
      openSaveMenu("manage");
    });
  }

  if (btnPauseSaves) {
    btnPauseSaves.addEventListener("click", () => {
      audio.unlock();
      openSaveMenu("manage");
    });
  }

  if (btnCloseSaves) {
    btnCloseSaves.addEventListener("click", () => {
      if (elSaveOverlay) elSaveOverlay.classList.add("hidden");
      if (mode === "paused" && elPauseOverlay) elPauseOverlay.classList.remove("hidden");
    });
  }

  refreshContinueButton();

  const btnPickCourseEl = document.getElementById("btnPickCourse");
  if (btnPickCourseEl) {
    btnPickCourseEl.addEventListener("click", () => {
      audio.unlock();
      renderCourseGrid();
      elCourseOverlay.classList.remove("hidden");
    });
  }

  const elPauseOverlay = document.getElementById("pauseOverlay");
  const btnMon = document.getElementById("btnMonument");

  function openPauseMenu() {
    if (!elPauseOverlay) return;
    if (!elTitle.classList.contains("hidden") || !elFinishOverlay.classList.contains("hidden")) return;
    hideMonNext();
    elCourseOverlay.classList.add("hidden");
    elPauseOverlay.classList.remove("hidden");
    mouse.down = false;
    mode = "paused";
  }

  function closePauseMenu() {
    if (!elPauseOverlay) return;
    elPauseOverlay.classList.add("hidden");
    if (mode === "paused") mode = "playing";
  }

  function openMonumentView() {
    audio.unlock();
    elTitle.classList.add("hidden");
    elCourseOverlay.classList.add("hidden");
    elFinishOverlay.classList.add("hidden");
    if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
    bonus = null;
    mode = "monument";
    mouse.down = false;
    if (btnMon) btnMon.textContent = "Back";
  }

  if (btnMon) {
    btnMon.addEventListener("click", () => {
      audio.unlock();
      if (mode === "monument") {
        bonus = null;
        mode = "playing";
        btnMon.textContent = "Monument";
      } else {
        openMonumentView();
      }
    });
  }

  const btnTitleMon = document.getElementById("btnTitleMonument");
  if (btnTitleMon) btnTitleMon.addEventListener("click", openMonumentView);

  const btnPauseMon = document.getElementById("btnPauseMonument");
  if (btnPauseMon) btnPauseMon.addEventListener("click", openMonumentView);

  const btnFinMon = document.getElementById("btnFinishMonument");
  if (btnFinMon) btnFinMon.addEventListener("click", openMonumentView);

  const btnPause = document.getElementById("btnPause");
  if (btnPause) {
    btnPause.addEventListener("click", () => {
      audio.unlock();
      if (mode === "paused") closePauseMenu();
      else openPauseMenu();
    });
  }

  const btnResume = document.getElementById("btnResume");
  if (btnResume) {
    btnResume.addEventListener("click", () => {
      audio.unlock();
      closePauseMenu();
    });
  }

  const openCoursesHandler = () => {
    audio.unlock();
    elFinishOverlay.classList.add("hidden");
    if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
    bonus = null;
    if (btnMon) btnMon.textContent = "Monument";
    renderCourseGrid();
    elCourseOverlay.classList.remove("hidden");
  };

  const btnCourses = document.getElementById("btnCourses");
  if (btnCourses) btnCourses.addEventListener("click", openCoursesHandler);

  const btnPauseCourses = document.getElementById("btnPauseCourses");
  if (btnPauseCourses) btnPauseCourses.addEventListener("click", openCoursesHandler);

  document.getElementById("btnCloseCourses").addEventListener("click", () => {
    elCourseOverlay.classList.add("hidden");
    if (mode === "paused" && elPauseOverlay) elPauseOverlay.classList.remove("hidden");
  });

  document.getElementById("btnRestart").addEventListener("click", () => {
    audio.unlock();
    elFinishOverlay.classList.add("hidden");
    elCourseOverlay.classList.add("hidden");
    if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
    bonus = null;
    if (btnMon) btnMon.textContent = "Monument";
    mode = "playing";
    if (endlessMode) loadEndlessCourse(endlessDepth);
    else loadCourse(currentCourseIdx, false);
  });

  function startEndlessFromMenu() {
    audio.unlock();
    hideMonNext();
    if (elCourseOverlay) elCourseOverlay.classList.add("hidden");
    if (elPauseOverlay) elPauseOverlay.classList.add("hidden");
    if (elFinishOverlay) elFinishOverlay.classList.add("hidden");
    if (elTitle) elTitle.classList.add("hidden");
    bonus = null;
    mode = "playing";
    loadEndlessCourse(1);
    persistActiveSlot();
  }
  const btnStartEndless = document.getElementById("btnStartEndless");
  if (btnStartEndless) btnStartEndless.addEventListener("click", startEndlessFromMenu);
  const btnPauseEndless = document.getElementById("btnPauseEndless");
  if (btnPauseEndless) btnPauseEndless.addEventListener("click", startEndlessFromMenu);
  if (btnFinishEndless) {
    btnFinishEndless.addEventListener("mousedown", e => e.stopPropagation());
    btnFinishEndless.addEventListener("pointerdown", e => e.stopPropagation());
    btnFinishEndless.addEventListener("click", e => {
      e.stopPropagation();
      finishEndlessRun();
    });
  }

  document.getElementById("btnMute").addEventListener("click", e => {
    audio.unlock();
    audio.setMuted(!audio.muted);
    e.currentTarget.textContent = audio.muted ? "Muted" : "Sound On";
  });

  document.getElementById("btnNextCourse").addEventListener("click", () => {
    audio.unlock();
    elFinishOverlay.classList.add("hidden");
    mode = "playing";
    if (endlessMode) {
      loadEndlessCourse(endlessDepth + 1);
    } else if (currentCourseIdx < COURSES.length - 1) {
      loadCourse(currentCourseIdx + 1, false);
    } else {
      loadEndlessCourse(1);
    }
  });

  document.getElementById("btnRetryCourse").addEventListener("click", () => {
    audio.unlock();
    elFinishOverlay.classList.add("hidden");
    mode = "playing";
    if (endlessMode) loadEndlessCourse(endlessDepth);
    else loadCourse(currentCourseIdx, false);
  });

  window.addEventListener("keydown", e => {
    if (e.code === "Escape" || e.code === "KeyP") {
      if (!elCourseOverlay.classList.contains("hidden")) {
        elCourseOverlay.classList.add("hidden");
        if (mode === "paused" && elPauseOverlay) elPauseOverlay.classList.remove("hidden");
      } else if (mode === "paused") {
        closePauseMenu();
      } else if (mode === "playing" || mode === "monument") {
        if (btnMon) btnMon.textContent = "Monument";
        openPauseMenu();
      }
    }
  });

  // Init first course silently in background behind title overlay
  loadCourse(0, false);
  requestAnimationFrame(loop);
})();
