// Runs the real app.jsx (without mounting React) and checks its chemistry data and progress rules.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const esbuild = require("esbuild");

const DAY = 86400000;
const NAMES = [
  "PE", "ITEMS", "RXN", "ACHIEVEMENTS", "CHALLENGES", "QUIZ_QUESTIONS", "REAL_LIFE_ITEMS", "REAL_LIFE_RXNS",
  "getAllCampaignMissions", "parseElectronShells", "balanceChemicalEquation", "calcTitrationPH", "findReaction",
  "withDailyActivity", "getEffectiveStreak", "loadChemleStats", "getChemleDayNumber", "getDailyChemleElement",
  "pickQuizQuestions", "maybeShowInterstitial"
];

const source = fs.readFileSync(path.join(__dirname, "../src/app.jsx"), "utf8").replace(/const root = ReactDOM[\s\S]*$/, "");
const compiled = esbuild.transformSync(source, { loader: "jsx", target: "es2020" }).code +
  "\n;globalThis.app = {" + NAMES.join(",") + "};";

let app, store, ads, now;

beforeEach(function() {
  now = new Date(2026, 11, 30, 12).getTime();
  store = {};
  ads = { loads: 0, ready: false };
  class FakeDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(now); }
    static now() { return now; }
  }
  const context = {
    Date: FakeDate, console, navigator: {}, THREE: {}, document: {},
    addEventListener() {}, setTimeout() { return 1; }, clearTimeout() {},
    React: { Component: class {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    Android: {
      isProUser: () => false,
      isInterstitialReady: () => ads.ready,
      preloadInterstitialAd: () => { ads.loads++; },
      showInterstitialAd: () => true
    }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(compiled, context);
  app = context.app;
});

const keyOf = (r) => r.r.slice().sort().join("+");

test("reactions use known chemicals and are unique", function() {
  const ids = new Set(app.ITEMS.map((i) => i.id));
  const keys = app.RXN.map(keyOf);
  app.RXN.forEach((r) => r.r.forEach((id) => assert.ok(ids.has(id), r.name + ": " + id)));
  assert.equal(new Set(keys).size, keys.length);
  const realIds = new Set(app.REAL_LIFE_ITEMS.map((i) => i.id));
  app.REAL_LIFE_RXNS.forEach((r) => r.r.forEach((id) => assert.ok(realIds.has(id), r.name + ": " + id)));
});

test("every quest, case and reaction badge can be completed", function() {
  const keys = app.RXN.map(keyOf);
  app.CHALLENGES.forEach((c) => assert.ok(keys.includes(c.target), c.id + " " + c.target));
  app.getAllCampaignMissions().filter((m) => m.rxnKey).forEach((m) => assert.ok(keys.includes(m.rxnKey), m.id));
  app.ACHIEVEMENTS.filter((a) => !a.id.startsWith("mole_")).forEach((a) => assert.ok(a.check(keys), a.id));
});

test("electron shells add up to the atomic number", function() {
  assert.equal(app.PE.length, 118);
  app.PE.forEach(function(e) {
    if (e[7] === "[Rn]") return; // configuration not listed for the superheavy elements
    assert.equal(app.parseElectronShells(e[7]).reduce((a, b) => a + b, 0), e[0], e[2]);
  });
  assert.equal(app.parseElectronShells(app.PE[81][7]).join(), "2,8,18,32,18,4");
});

test("equation balancer and titration curve", function() {
  assert.equal(app.balanceChemicalEquation("KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2").balanced,
    "2KMnO4 + 16HCl -> 2KCl + 2MnCl2 + 8H2O + 5Cl2");
  assert.ok(app.balanceChemicalEquation("H2 -> O2").error);
  assert.equal(app.calcTitrationPH(20), 7);
});

test("daily streak grows, pauses for today and breaks after a missed day", function() {
  let career = { dailyChecklist: {} };
  assert.equal(app.getEffectiveStreak(career), 0);
  career = app.withDailyActivity(career);
  assert.equal(app.withDailyActivity(career), career);
  now += DAY;
  assert.equal(app.getEffectiveStreak(career), 1);
  career = app.withDailyActivity(career);
  now += DAY; // 1 January
  career = app.withDailyActivity(career);
  assert.equal(app.getEffectiveStreak(career), 3);
  now += 2 * DAY;
  assert.equal(app.getEffectiveStreak(career), 0);
  assert.equal(app.getEffectiveStreak(app.withDailyActivity(career)), 1);
});

test("Chemle streak needs a win yesterday or today", function() {
  const day = app.getChemleDayNumber();
  store.labcraft_chemle_stats = JSON.stringify({ played: 5, won: 5, currentStreak: 5, maxStreak: 5 });
  assert.equal(app.loadChemleStats().currentStreak, 0);
  store["labcraft_chemle_day_" + (day - 1)] = JSON.stringify([{ n: app.getDailyChemleElement(day - 1).n }]);
  assert.equal(app.loadChemleStats().currentStreak, 5);
});

test("quiz answers are valid and every question can appear", function() {
  app.QUIZ_QUESTIONS.forEach((q) => assert.ok(q.a in q.opts, q.q));
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const quiz = app.pickQuizQuestions();
    assert.equal(new Set(quiz).size, 10);
    quiz.forEach((q) => seen.add(q.q));
  }
  assert.equal(seen.size, app.QUIZ_QUESTIONS.length);
});

test("a failed interstitial load is retried", function() {
  for (let i = 0; i < 4; i++) app.maybeShowInterstitial(false);
  assert.equal(ads.loads, 3);
  ads.ready = true;
  app.maybeShowInterstitial(false);
  assert.equal(ads.loads, 3);
});
