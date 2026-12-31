#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}

const root = path.join(__dirname, '..');
const world = fs.readFileSync(path.join(root, 'swap-shop/barter/world/index.html'), 'utf8');
const kenya = fs.readFileSync(path.join(root, 'swap-shop/barter/history/kenya/index.html'), 'utf8');
const story = fs.readFileSync(path.join(root, 'swap-shop/barter/world/story/index.html'), 'utf8');
const submit = fs.readFileSync(path.join(root, 'swap-shop/barter/world/submit/index.html'), 'utf8');
const moderate = fs.readFileSync(path.join(root, 'swap-shop/barter/world/moderate/index.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'assets/swap-shop/barter/world.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/swap-shop/barter/world.css'), 'utf8');
const catalog = fs.readFileSync(path.join(root, 'assets/swap-shop/barter/world-countries.js'), 'utf8');
const map = fs.readFileSync(path.join(root, 'assets/swap-shop/barter/world-map.svg'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'workers/trd-swap-barter/src/world.js'), 'utf8');
const landing = fs.readFileSync(path.join(root, 'swap-shop/barter/index.html'), 'utf8');
const sitemap = fs.readFileSync(path.join(root, 'sitemaps/world.xml'), 'utf8');

assert(world.includes('World History Map'), 'world landing names the map');
assert(world.includes('hreflang="x-default"'), 'world landing has x-default');
assert(world.includes('CollectionPage'), 'world landing has CollectionPage');
assert(kenya.includes('Kenya histories'), 'kenya page has a unique title');
assert(kenya.includes('BreadcrumbList'), 'kenya page has breadcrumbs');
assert(kenya.includes('data-label="sourced"'), 'kenya page can filter Sourced');
assert(story.includes('wh-story'), 'story page mount exists');
assert(submit.includes('wh-submit'), 'submit page mount exists');
assert(moderate.includes('World moderation'), 'moderation page exists');
assert(js.includes('Anonymous contributor'), 'entries default to anonymous contributor');
assert(js.includes('Other accounts disagree'), 'disputed box is present');
assert(js.includes('Personal account: this is the writer'), 'personal account note is present');
assert(js.includes('wrong_or_misleading'), 'report reasons include misleading');
assert(js.includes('Sample'), 'sample badge is present');
assert(catalog.includes('"slug":"kenya"') || catalog.includes('"slug": "kenya"'), 'kenya is in the country catalog');
assert(map.includes('/swap-shop/barter/history/kenya/'), 'map links Kenya');
assert(map.includes('wh-plain'), 'map has plain non-interactive shapes');
assert(worker.includes('rate limited') || worker.includes('worldsub'), 'world submissions are rate limited');
assert(worker.includes('sent_back'), 'moderators can send entries back');
assert(landing.includes('/swap-shop/barter/world/'), 'Exchange landing links to World');
assert(sitemap.includes('/swap-shop/barter/history/kenya/'), 'sitemap lists Kenya');
assert(css.includes('--rx-ruby') || fs.readFileSync(path.join(root, 'assets/swap-shop/barter/exchange.css'), 'utf8').includes('--rx-ruby'), 'Exchange ruby theme remains');
assert(world.includes('onair.js'), 'World page keeps the ON AIR script');
assert(!/#E4C98A|#D0AF6C/.test(css), 'World CSS has no gold tokens');

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all passed');
