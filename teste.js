// node teste.js : confere se cada passo dos roteiros e cada altura acha um nome real na lista dos parques.
const { PARQUES, ROTEIROS, DICAS, CATEGORIAS, ALTURAS, PLANO, normal, combina, alturaDe } = require('./dados.js');
const assert = require('assert');
const FORA = ['fast furious']; // já não aparecem na lista oficial; o app avisa no passo
(async () => {
  assert.equal(normal('Rock ’n’ Roller™ Café'), 'rock n roller cafe');
  assert.equal(alturaDe('mk', 'TRON Lightcycle / Run'), 48);
  assert.equal(alturaDe('mk', 'Haunted Mansion'), 0);
  const chaves = ['', 'disney', 'universal', ...PARQUES.map(p => p.k)];
  for (const [p, c, t, v, s] of DICAS) assert(chaves.includes(p) && CATEGORIAS[c] && t && v.length === 11 && s >= 0, t);
  for (const d of PLANO.dias) assert(!d[2] || ROTEIROS[d[2]], d[0]);
  const falhas = [];
  for (const p of PARQUES) {
    const { children } = await (await fetch(`https://api.themeparks.wiki/v1/entity/${p.id}/children`)).json();
    for (const x of ROTEIROS[p.k].passos) {
      if (!x.m || FORA.includes(x.m)) continue;
      const n = children.filter(c => combina(c.name, x.m)).map(c => normal(c.name)).sort((a, b) => a.length - b.length);
      // Brinquedo precisa achar um só nome; show e comida podem ter variações de temporada.
      if (!n.length || (!x.k && !n.every(y => y.startsWith(n[0])))) falhas.push(`${p.k}: ${x.m} -> ${n.join(' / ') || 'nada'}`);
    }
    for (const a of Object.keys(ALTURAS[p.k] || {})) {
      const n = children.filter(c => normal(c.name).includes(a));
      if (n.length !== 1) falhas.push(`${p.k} altura: ${a} -> ${n.map(x => x.name).join(' / ') || 'nada'}`);
    }
  }
  assert.deepEqual(falhas, []);
  console.log('ok');
})();
