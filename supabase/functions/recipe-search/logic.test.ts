// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import { fakeCaller } from '../_shared/fakes.ts';
import { Input, parseResults, searchRecipes } from './logic.ts';

const card = (url: string, title: string, img = 'https://www.valdemarsro.dk/wp-content/a.jpg') =>
  `<div class="post-list-item" data-terms=""><div class="post-list-item-image lazyload" data-src="${img}"><a href="${url}"><img src="${img}"/></a></div>` +
  `<span class="post-list-item-title" style="x"><a href="${url}">${title}</a></span></div>`;

Deno.test('the input is one to six short ingredients', () => {
  assert.equal(Input.safeParse({ ingredients: ['oksekød', 'ris'] }).success, true);
  assert.equal(Input.safeParse({ ingredients: [] }).success, false);
  assert.equal(Input.safeParse({ ingredients: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }).success, false);
  assert.equal(Input.safeParse({ ingredients: ['x'.repeat(41)] }).success, false);
});

Deno.test('cards give title, address and photo; duplicates and off-site links are dropped', () => {
  const html = '<p>x</p>' + card('https://www.valdemarsro.dk/beef-ramen/', 'Beef &amp; Ramen') + card('https://www.valdemarsro.dk/beef-ramen/', 'Again') +
    card('https://evil.example/x/', 'Off site') + card('https://www.valdemarsro.dk/chili/', 'Chili', 'https://evil.example/a.jpg');
  assert.deepEqual(parseResults(html), [
    { title: 'Beef & Ramen', url: 'https://www.valdemarsro.dk/beef-ramen/', image: 'https://www.valdemarsro.dk/wp-content/a.jpg' },
    { title: 'Chili', url: 'https://www.valdemarsro.dk/chili/', image: null },
  ]);
});

Deno.test('the search asks the site for all ingredients and caps the list', async () => {
  let asked = '';
  const html = Array.from({ length: 40 }, (_, i) => card(`https://www.valdemarsro.dk/r${i}/`, `R${i}`)).join('');
  const out = await searchRecipes(fakeCaller(), { ingredients: ['oksekød', 'ris'] }, {
    web: { resolve: () => Promise.resolve(['93.184.216.34']), fetch: (u) => { asked = u.toString(); return Promise.resolve(new Response(html, { headers: { 'content-type': 'text/html' } })); } },
  });
  assert.equal(asked, 'https://www.valdemarsro.dk/?s=oksek%C3%B8d%20ris');
  assert.equal(out.results.length, 24);
});
