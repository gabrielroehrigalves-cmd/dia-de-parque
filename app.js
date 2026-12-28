const API = 'https://api.themeparks.wiki/v1/entity/';
const FUSO = 'America/New_York';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memória cheia ou bloqueada: o app segue sem guardar */ } };
const hora = d => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
const diaOrlando = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: FUSO });
const diaBonito = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const video = (v, s = 0) => `https://youtu.be/${v}${s ? '?t=' + s : ''}`;
const fora = (url, texto, classe = '') => `<a class="${classe}" href="${esc(url)}" target="_blank" rel="noopener">${texto}</a>`;
const rota = l => l ? fora(`https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}&travelmode=walking`, 'Como chegar', 'botao') : '';

const ABAS = {
  agora: ['Agora', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  roteiro: ['Roteiro', '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M8 5h6a4 4 0 0 1 0 8H10a3 3 0 0 0 0 6h6"/>'],
  mapa: ['Mapa', '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>'],
  comer: ['Comer', '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7h-3c0-6 1-11 3-11z"/>'],
  dicas: ['Dicas', '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z"/>'],
  viagem: ['Viagem', '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/>'],
};

const est = {
  parque: PARQUES.find(p => p.k === ler('parque')) || PARQUES[0],
  aba: ABAS[location.hash.slice(1)] ? location.hash.slice(1) : 'agora',
  dados: {}, erro: {}, crianca: ler('crianca', ''), busca: '', cat: '', soParque: false,
};

/* ---------- dados ao vivo ---------- */
const json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.json(); };

async function carregar(p = est.parque) {
  const d = est.dados[p.k] ||= ler('d_' + p.k, {});
  const fixosVelhos = d.dia !== diaOrlando();
  const [vivo, agenda, lugares] = await Promise.allSettled([
    json(API + p.id + '/live'),
    fixosVelhos || !d.agenda ? json(API + p.id + '/schedule') : null,
    fixosVelhos || !d.lugares ? json(API + p.id + '/children') : null,
  ]);
  if (vivo.value) { d.vivo = vivo.value.liveData || []; d.quando = Date.now(); }
  if (agenda.value) d.agenda = agenda.value.schedule || [];
  if (lugares.value) d.lugares = (lugares.value.children || []).map(({ id, name, entityType, location }) => ({ id, name, entityType, location }));
  if (agenda.status === 'fulfilled' && lugares.status === 'fulfilled') d.dia = diaOrlando();
  est.erro[p.k] = [vivo, agenda, lugares].some(x => x.status === 'rejected');
  gravar('d_' + p.k, d);
  if (p === est.parque) desenhar(true);
}

const D = () => est.dados[est.parque.k] || {};
const vivos = () => D().vivo || [];
// Nome mais curto primeiro: evita a versão de festa ou de temporada do mesmo show.
const achar = trechos => vivos().filter(x => combina(x.name, trechos)).sort((a, b) => a.name.length - b.name.length)[0] || null;
const lugar = id => (D().lugares || []).find(x => x.id === id)?.location;
const fila = x => x?.queue?.STANDBY?.waitTime ?? null;
const polEmCm = pol => Math.round(pol * 2.54);
const barrado = nome => { const a = alturaDe(est.parque.k, nome); return a && est.crianca && +est.crianca < Math.floor(a * 2.54) ? a : 0; };
const nivel = m => m <= 25 ? 'curta' : m <= 55 ? 'media' : 'longa';

function expediente() {
  const hoje = diaOrlando(), ag = D().agenda || [];
  const normais = ag.filter(x => x.type === 'OPERATING').sort((a, b) => a.openingTime.localeCompare(b.openingTime));
  // Depois da meia-noite o expediente de ontem pode ainda valer.
  const agora = Date.now();
  const atual = normais.find(x => agora < new Date(x.closingTime) && x.date <= hoje) || normais.find(x => x.date === hoje);
  return {
    atual, prox: normais.find(x => new Date(x.openingTime) > agora),
    extra: ag.filter(x => x.date === (atual?.date || hoje) && x.type !== 'OPERATING'),
    semana: normais.filter(x => x.date >= hoje).slice(0, 10),
  };
}
const sessoes = x => (x?.showtimes || []).filter(s => s.startTime && new Date(s.startTime) > Date.now()).sort((a, b) => new Date(a.startTime) - new Date(b.startTime));

const emCurso = x => (x.showtimes || []).some(s => s.endTime && new Date(s.startTime) <= Date.now() && new Date(s.endTime) > Date.now());
const acabou = x => fila(x) === null && !!x.showtimes?.length && !sessoes(x).length && !emCurso(x);

/* ---------- topo: o dia do parque como trilho de montanha-russa ---------- */
const curva = t => 62 - 34 * Math.sin(t * Math.PI * 1.02 + .15) * (1 - t * .35) - 13 * Math.sin(t * Math.PI * 5.2) * (1 - t * .45);
function topo() {
  const { atual, prox, extra } = expediente(), agora = Date.now(), d = D();
  const abre = atual && +new Date(atual.openingTime), fecha = atual && +new Date(atual.closingTime);
  const aberto = atual && agora >= abre && agora < fecha;
  let frase = 'Carregando horários…';
  if (aberto) frase = `Aberto até ${hora(fecha)}`;
  else if (prox) frase = `Fechado. Abre ${prox.date === diaOrlando() ? 'hoje' : diaBonito(prox.date)} às ${hora(prox.openingTime)}`;
  else if (d.agenda || est.erro[est.parque.k]) frase = 'Horário não informado. Confira no app oficial.';
  const cedo = extra.find(x => /early/i.test(x.description || ''));
  const festa = extra.find(x => x.type === 'TICKETED_EVENT' && !/early/i.test(x.description || ''));
  $('#estado').innerHTML = `<strong>${esc(frase)}</strong>`
    + (cedo && new Date(cedo.closingTime) > agora ? `<span>Hóspede entra às ${hora(cedo.openingTime)}</span>` : '')
    + (festa ? `<span>Evento pago hoje às ${hora(festa.openingTime)}</span>` : '')
    + (d.quando && d.vivo.length ? `<span>${est.erro[est.parque.k] ? 'Sem conexão. Filas das' : 'Filas das'} ${hora(d.quando)}${diaOrlando(d.quando) !== diaOrlando() ? ' de ' + diaBonito(diaOrlando(d.quando)) : ''}</span>` : est.erro[est.parque.k] ? '<span>Sem conexão agora</span>' : '');

  const caixa = $('#trilho'), W = caixa.clientWidth || 340;
  caixa.hidden = !atual || est.aba !== 'agora';
  if (caixa.hidden) return;
  const x = t => 14 + t * (W - 28), y = t => curva(t) + 8;
  const pts = Array.from({ length: 121 }, (_, i) => [x(i / 120), y(i / 120)]);
  const linha = pts.map(([a, b], i) => (i ? 'L' : 'M') + a.toFixed(1) + ' ' + b.toFixed(1)).join('');
  const pos = Math.min(1, Math.max(0, (agora - abre) / (fecha - abre)));
  const incl = Math.atan2(y(Math.min(1, pos + .01)) - y(Math.max(0, pos - .01)), x(Math.min(1, pos + .01)) - x(Math.max(0, pos - .01))) * 180 / Math.PI;
  const n = Math.round(W / 26), pilares = Array.from({ length: n + 1 }, (_, i) => `<path d="M${x(i / n).toFixed(1)} ${y(i / n).toFixed(1)}V104"/>`).join('');
  caixa.innerHTML = `<svg viewBox="0 0 ${W} 126" width="${W}" height="126" role="img" aria-label="Dia do parque, das ${hora(abre)} às ${hora(fecha)}">
    <g class="pilar">${pilares}<path d="M0 104H${W}"/></g><path class="via" d="${linha}"/>
    ${aberto ? `<g class="carro" transform="translate(${x(pos).toFixed(1)} ${y(pos).toFixed(1)}) rotate(${incl.toFixed(1)})"><rect x="-19" y="-15" width="17" height="11" rx="3"/><rect x="1" y="-15" width="17" height="11" rx="3"/><circle cx="-10" cy="-18" r="4"/><circle cx="9" cy="-18" r="4"/></g>` : ''}
    <text x="14" y="121">${hora(abre)}</text><text x="${W - 14}" y="121" text-anchor="end">${hora(fecha)}</text></svg>`;
}

/* ---------- peças ---------- */
const minutos = m => `<span class="min ${nivel(m)}"><b>${m}</b> min</span>`;
function situacao(x) {
  if (!x) return '<span class="min off">sem dado</span>';
  if (x.status === 'DOWN') return '<span class="min off">parou</span>';
  if (x.status === 'REFURBISHMENT') return '<span class="min off">reforma</span>';
  if (x.status === 'CLOSED') return '<span class="min off">fechado</span>';
  if (fila(x) !== null) return minutos(fila(x));
  if (!x.showtimes?.length) return '<span class="min off">aberto</span>';
  const s = sessoes(x);
  return `<span class="min hora">${s.length ? `<b>${hora(s[0].startTime)}</b>` : emCurso(x) ? 'em curso' : 'acabou'}</span>`;
}
const avisoAltura = nome => {
  const a = alturaDe(est.parque.k, nome);
  if (!a) return '';
  return barrado(nome) ? `<span class="alerta">Criança de ${esc(est.crianca)} cm não entra (mínimo ${polEmCm(a)} cm)</span>` : `<span>Mínimo ${polEmCm(a)} cm</span>`;
};
function filaPaga(q = {}) {
  const l = [];
  if (q.SINGLE_RIDER) l.push(q.SINGLE_RIDER.waitTime != null ? `Single rider: ${q.SINGLE_RIDER.waitTime} min` : 'Tem single rider');
  if (q.PAID_RETURN_TIME) l.push(`Lightning Lane avulso ${esc(q.PAID_RETURN_TIME.price?.formatted || '')}${q.PAID_RETURN_TIME.state === 'AVAILABLE' && q.PAID_RETURN_TIME.returnStart ? ', volta às ' + hora(q.PAID_RETURN_TIME.returnStart) : ', esgotado'}`);
  if (q.RETURN_TIME) l.push(q.RETURN_TIME.state === 'AVAILABLE' && q.RETURN_TIME.returnStart ? `Lightning Lane: volta às ${hora(q.RETURN_TIME.returnStart)}` : 'Lightning Lane esgotado');
  if (q.PAID_STANDBY?.waitTime != null) l.push(`Fila expressa: ${q.PAID_STANDBY.waitTime} min`);
  return l;
}
function previsao(x) {
  const f = (x.forecast || []).filter(p => p.waitTime != null && new Date(p.time) > Date.now());
  if (f.length < 2) return '';
  const m = f.reduce((a, b) => b.waitTime < a.waitTime ? b : a), M = f.reduce((a, b) => b.waitTime > a.waitTime ? b : a);
  if (m.waitTime === M.waitTime) return `<p>Previsão: ${m.waitTime} min até o fim do dia.</p>`;
  return `<p>Previsão: menor fila às <b>${hora(m.time)}</b> (${m.waitTime} min) e maior às ${hora(M.time)} (${M.waitTime} min).</p>`;
}
const passoDe = nome => ROTEIROS[est.parque.k].passos.find(p => p.m && combina(nome, p.m));

function atracao(x) {
  const passo = passoDe(x.name), extras = filaPaga(x.queue);
  return `<details class="item"${barrado(x.name) ? ' data-barrado' : ''} data-id="${esc(x.id)}"><summary>${situacao(x)}<span class="nome">${esc(x.name)}<small>${avisoAltura(x.name)}${extras.map(e => `<span>${e}</span>`).join('')}</small></span></summary>
    <div class="dentro">${passo ? `<p><b>Dica da Fê:</b> ${esc(passo.d)} ${fora(video(ROTEIROS[est.parque.k].v, passo.s), 'Ver no vídeo')}</p>` : ''}${previsao(x)}
    ${sessoes(x).length ? `<p>Próximas sessões: ${sessoes(x).slice(0, 8).map(s => hora(s.startTime)).join(', ')}.</p>` : ''}<div class="botoes">${rota(lugar(x.id))}</div></div></details>`;
}
const vazio = t => `<p class="vazio">${t}</p>`;
const semDado = () => D().vivo ? '' : vazio(est.erro[est.parque.k] ? 'Não consegui buscar as filas. Verifique a internet e toque em Atualizar.' : 'Buscando as filas…');

function oficiais() {
  const o = OFICIAL[est.parque.marca], loja = /android/i.test(navigator.userAgent) ? o.android : o.ios;
  return `<section class="oficial"><h2>Comprar e pedir na ${o.nome}</h2><p>Pagamento e login acontecem com a ${o.nome}. O link abre o app ou o site dela.</p>
    <div class="botoes">${o.links.map(([t, u]) => fora(u, t, 'botao cheio')).join('')}${fora(loja, `App da ${o.nome}`, 'botao')}</div></section>`;
}

/* ---------- telas ---------- */
const TELAS = {
  agora() {
    const L = vivos(), brinq = L.filter(x => x.entityType === 'ATTRACTION');
    const com = brinq.filter(x => x.status === 'OPERATING' && fila(x) !== null).sort((a, b) => !!barrado(a.name) - !!barrado(b.name) || fila(a) - fila(b));
    const parados = brinq.filter(x => x.status === 'DOWN' || (x.status !== 'OPERATING' && passoDe(x.name)));
    const livres = brinq.filter(x => x.status === 'OPERATING' && fila(x) === null);
    const shows = L.filter(x => x.entityType === 'SHOW' && x.status === 'OPERATING' && fila(x) === null && sessoes(x).length).sort((a, b) => new Date(sessoes(a)[0].startTime) - new Date(sessoes(b)[0].startTime));
    const encontros = L.filter(x => x.entityType === 'SHOW' && x.status === 'OPERATING' && fila(x) !== null);
    const { atual, semana } = expediente();
    const precos = (atual?.purchases || []).filter(p => p.type === 'PACKAGE');
    const semFonte = est.parque.k === 'vb';
    return `<div class="colunas"><section><div class="titulo"><h1>Filas agora</h1>
      <label class="campo">Altura da criança <span><input id="crianca" type="number" inputmode="numeric" min="60" max="200" placeholder="110" value="${esc(est.crianca)}"> cm</span></label></div>
      ${semFonte ? vazio('O Volcano Bay usa fila virtual e não divulga os tempos. Veja no app da Universal. O roteiro, o mapa e as dicas funcionam aqui.') : semDado()}
      ${com.length ? `<div class="lista">${com.map(atracao).join('')}</div>` : D().vivo && !semFonte ? vazio('Nenhuma fila aberta agora. Os tempos aparecem quando o parque abre.') : ''}
      ${parados.length ? `<h2>Parados ou fechados</h2><div class="lista">${parados.map(atracao).join('')}</div>` : ''}
      ${livres.length ? `<details class="grupo"><summary>Abertos sem fila informada (${livres.length})</summary><div class="lista">${livres.map(atracao).join('')}</div></details>` : ''}
      </section><aside>
      ${shows.length ? `<h2>Próximos shows</h2><div class="lista">${shows.map(atracao).join('')}</div>` : ''}
      ${encontros.length ? `<h2>Personagens com fila</h2><div class="lista">${encontros.map(atracao).join('')}</div>` : ''}
      ${precos.length ? `<h2>Fura-fila hoje</h2>${precos.map(p => `<p>${esc(p.name)}: <b>${esc(p.price?.formatted)}</b>${p.available ? '' : ' (esgotado)'}</p>`).join('')}` : ''}
      ${oficiais()}
      ${semana.length ? `<h2>Horário dos próximos dias</h2><table><tbody>${semana.map(s => `<tr><th scope="row">${diaBonito(s.date)}</th><td>${hora(s.openingTime)} às ${hora(s.closingTime)}${est.parque.k === 'mk' && +hora(s.closingTime).slice(0, 2) <= 18 && +hora(s.closingTime).slice(0, 2) > 5 ? ' <span class="alerta">fecha cedo, confira se há festa</span>' : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      </aside></div>`;
  },

  roteiro() {
    const r = ROTEIROS[est.parque.k], ok = feitos();
    // O próximo passo pula brinquedo parado e show que já acabou. Parque fechado ou sem dado: segue a ordem.
    const da = p => { if (!p.m || p.k === 'comer' || !vivos().some(x => x.status === 'OPERATING' && fila(x) !== null)) return true; const x = achar(p.m); return x ? x.status === 'OPERATING' && !acabou(x) : !!p.k; };
    const prox = r.passos.findIndex((p, i) => !p.opt && !ok.includes(i) && da(p));
    const linha = (p, i) => {
      const x = p.m && p.k !== 'comer' ? achar(p.m) : null;
      const sumiu = p.m && !p.k && !x && vivos().length;
      const l = p.m ? lugar((x || (D().lugares || []).find(c => combina(c.name, p.m)))?.id) : null;
      return `<li class="passo${ok.includes(i) ? ' feito' : ''}${i === prox ? ' prox' : ''}"><label><input type="checkbox" data-passo="${i}"${ok.includes(i) ? ' checked' : ''}><span class="nome">${i === prox ? '<em>Próximo</em>' : ''}${esc(p.t)}</span></label>
        ${x ? situacao(x) : ''}<p>${esc(p.d)}${sumiu ? ' <span class="alerta">Fora da lista de hoje. Pule se estiver fechado.</span>' : ''} ${x ? avisoAltura(x.name) : ''}</p>
        <div class="links">${fora(video(r.v, p.s), 'Ver no vídeo')}${l ? rota(l).replace('class="botao"', '') : ''}</div></li>`;
    };
    const com = f => r.passos.map((p, i) => [p, i]).filter(([p]) => !!p.opt === f).map(([p, i]) => linha(p, i)).join('');
    return `<div class="titulo"><h1>Roteiro do ${esc(est.parque.nome)}</h1><button type="button" class="botao" id="zerar">Desmarcar tudo</button></div>
      <p class="abre">${esc(r.antes)}</p><ol class="passos">${com(false)}</ol><h2>Se der tempo</h2><ul class="passos">${com(true)}</ul>
      <p class="nota">Ordem do vídeo de ${r.ano} da Fê. ${fora(video(r.v), 'Assistir inteiro')}. As marcações zeram a cada dia.</p>`;
  },

  mapa() {
    return `<div class="titulo"><h1>Mapa</h1><button type="button" class="botao" id="onde">Onde estou</button></div>
      <fieldset class="filtros"><legend class="so-leitor">Mostrar no mapa</legend>${[['ATTRACTION', 'Brinquedos'], ['SHOW', 'Shows'], ['RESTAURANT', 'Comida']].map(([k, t]) => `<label><input type="checkbox" data-camada="${k}"${camadas.has(k) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      <p id="aviso-mapa" class="nota" role="status"></p><div id="mapa"></div>`;
  },

  comer() {
    const picks = ROTEIROS[est.parque.k].passos.filter(p => p.k === 'comer');
    const dicas = DICAS.filter(d => d[1] === 'comida' && valeAqui(d));
    const todos = (D().lugares || []).filter(x => x.entityType === 'RESTAURANT').sort((a, b) => a.name.localeCompare(b.name));
    const espera = id => { const m = vivos().find(x => x.id === id)?.diningAvailability?.find(a => a.partySize === 2 && a.waitTime != null) ; return m ? `<span>Sem reserva: ${m.waitTime} min para 2 pessoas</span>` : ''; };
    return `<h1>Comer no ${esc(est.parque.nome)}</h1><div class="colunas"><section>
      ${picks.length ? `<h2>Escolhas da Fê</h2><ul class="textos">${picks.map(p => { const l = (D().lugares || []).find(c => combina(c.name, p.m)); return `<li><b>${esc(p.t.replace(/^(Almoço|Lanche): /, ''))}</b><p>${esc(p.d)}</p><div class="links">${fora(video(ROTEIROS[est.parque.k].v, p.s), 'Ver no vídeo')}${l ? rota(l.location).replace('class="botao"', '') : ''}</div></li>`; }).join('')}</ul>` : ''}
      <h2>Para gastar menos</h2><ul class="textos">${dicas.map(cartao).join('')}</ul></section>
      <aside>${oficiais()}<h2>Todos os lugares (${todos.length})</h2><label class="campo cheio">Buscar pelo nome<input id="busca-comida" type="search" placeholder="pizza, coffee, burger"></label>
      <ul class="textos curtos" id="lista-comida">${todos.map(x => `<li data-nome="${esc(normal(x.name))}"><b>${esc(x.name)}</b>${espera(x.id)}<div class="links">${rota(x.location).replace('class="botao"', '')}</div></li>`).join('')}</ul></aside></div>`;
  },

  dicas() {
    const cats = Object.entries(CATEGORIAS);
    return `<h1>Dicas da Fê</h1><p class="abre">${DICAS.length} dicas tiradas dos vídeos do Orlando Diferente. Cada uma abre o vídeo no ponto em que ela explica.</p>
      <label class="campo cheio">Buscar<input id="busca" type="search" placeholder="fogos, criança, água" value="${esc(est.busca)}"></label>
      <div class="filtros"><button type="button" data-cat="" aria-pressed="${!est.cat}">Todas</button>${cats.map(([k, t]) => `<button type="button" data-cat="${k}" aria-pressed="${est.cat === k}">${t}</button>`).join('')}</div>
      <label class="liga"><input type="checkbox" id="so-parque"${est.soParque ? ' checked' : ''}> Só o que vale no ${esc(est.parque.nome)}</label>
      <ul class="textos duas" id="lista-dicas">${listaDicas()}</ul>`;
  },

  viagem() {
    const ini = ler('chegada', ''), feitos = ler('mala', []);
    const data = i => { if (!ini) return ''; const d = new Date(ini + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + i); return diaBonito(d.toISOString().slice(0, 10)); };
    return `<h1>Planejar a viagem</h1><div class="colunas"><section>
      <div class="titulo"><h2>Plano de 11 dias</h2><label class="campo">Chegada <input id="chegada" type="date" value="${esc(ini)}"></label></div>
      <ol class="plano">${PLANO.dias.map(([t, d, k], i) => `<li><b>${esc(t)}</b><small>${data(i)}</small><p>${esc(d)}</p>${k ? `<button type="button" class="liga-parque" data-ir="${k}">Abrir roteiro</button>` : ''}</li>`).join('')}</ol>
      <p class="nota">${fora(video(PLANO.v), 'Ver o vídeo do plano')}</p></section><aside>
      <h2>Quando ir</h2><dl>${EPOCAS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><p class="nota">${fora(video('X-3JtRrso4I'), 'Ver o vídeo das épocas')}</p>
      <h2>Quanto custa em 2027</h2><p>10 dias em setembro, mês barato, com 7 dias de parque.</p>
      <table><tbody>${CUSTOS.itens.map(([a, b, s]) => `<tr><th scope="row">${a}</th><td>${b} ${fora(video(CUSTOS.v, s), 'vídeo')}</td></tr>`).join('')}${CUSTOS.totais.map(([a, b]) => `<tr class="total"><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>
      <h2>Antes de embarcar</h2><ul class="mala">${CHECKLIST.map((t, i) => `<li><label class="liga"><input type="checkbox" data-mala="${i}"${feitos.includes(i) ? ' checked' : ''}> ${t}</label></li>`).join('')}</ul>
      </aside></div><footer class="nota"><p>App pessoal, sem vínculo com Disney, Universal ou Orlando Diferente. Dicas do canal ${fora('https://youtube.com/@orlandodiferente', 'Orlando Diferente')}. Filas por ${fora('https://themeparks.wiki', 'ThemeParks.wiki')}. Alturas por ${fora('https://parkypass.com', 'parkypass.com')}, conferidas em dezembro de 2026: confirme na entrada do brinquedo.</p></footer>`;
  },
};

const valeAqui = ([p]) => !p || p === est.parque.k || p === est.parque.marca;
const nomeLocal = p => p === 'disney' ? 'Disney' : p === 'universal' ? 'Universal' : PARQUES.find(x => x.k === p)?.nome || 'Geral';
const cartao = ([p, , t, v, s]) => `<li><p>${esc(t)}</p><div class="links"><span>${nomeLocal(p)}</span>${fora(video(v, s), 'Ver no vídeo')}</div></li>`;
function listaDicas() {
  const b = normal(est.busca);
  const l = DICAS.filter(d => (!est.cat || d[1] === est.cat) && (!est.soParque || valeAqui(d)) && normal(`${d[2]} ${nomeLocal(d[0])} ${CATEGORIAS[d[1]]}`).includes(b));
  return l.map(cartao).join('') || '<li class="vazio">Nenhuma dica com esse filtro. Tente outra palavra ou escolha Todas.</li>';
}

// Marcações do roteiro valem só para o dia em que foram feitas.
const feitos = () => { const f = ler('feitos_' + est.parque.k, {}); return f.dia === diaOrlando() ? f.l : []; };

/* ---------- mapa ---------- */
const camadas = new Set(['ATTRACTION']);
let mapa, pinos, eu;
function montarMapa() {
  mapa?.remove();
  mapa = L.map('mapa', { zoomSnap: .5 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(mapa);
  pinos = L.layerGroup().addTo(mapa); eu = null;
  mapa.on('locationfound', e => { eu?.remove(); eu = L.circleMarker(e.latlng, { radius: 9, className: 'eu' }).addTo(mapa); $('#aviso-mapa').textContent = ''; });
  mapa.on('locationerror', () => { $('#aviso-mapa').textContent = 'Não consegui a localização. Libere o acesso no navegador e tente de novo.'; });
  const l = (D().lugares || []).filter(x => x.entityType === 'ATTRACTION' && x.location?.latitude);
  if (l.length) mapa.fitBounds(l.map(x => [x.location.latitude, x.location.longitude]), { padding: [24, 24] });
  else mapa.setView([28.42, -81.52], 12);
  porPinos();
}
function porPinos() {
  pinos.clearLayers();
  for (const c of D().lugares || []) {
    if (!camadas.has(c.entityType) || !c.location?.latitude) continue;
    const x = vivos().find(v => v.id === c.id), m = x?.status === 'OPERATING' ? fila(x) : null, tipo = m !== null ? nivel(m) : c.entityType.toLowerCase();
    L.marker([c.location.latitude, c.location.longitude], { title: c.name, alt: c.name, icon: L.divIcon({ className: 'pino ' + tipo, html: m !== null ? String(m) : '', iconSize: m !== null ? [32, 32] : [16, 16] }) })
      .bindPopup(`<b>${esc(c.name)}</b>${x ? `<p>${situacao(x)}</p>` : ''}${rota(c.location)}`).addTo(pinos);
  }
}

/* ---------- desenho e eventos ---------- */
function desenhar(soDados) {
  topo();
  $('#abas').innerHTML = Object.entries(ABAS).map(([k, [t, i]]) => `<a href="#${k}"${k === est.aba ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>${t}</a>`).join('');
  if (soDados && est.aba === 'mapa' && mapa && (D().lugares || []).length && pinos.getLayers().length) return porPinos();
  // Atualização automática não pode apagar o que a pessoa está digitando nem fechar o que abriu.
  const foco = document.activeElement;
  if (soDados && foco?.matches('#tela input:not([type=checkbox])')) return;
  const abertos = soDados ? [...document.querySelectorAll('details[open]')].map(d => d.dataset.id || 'grupo') : [];
  const marca = soDados && foco?.dataset.passo;
  $('#tela').innerHTML = TELAS[est.aba]();
  document.querySelectorAll('details').forEach(d => { if (abertos.includes(d.dataset.id || 'grupo')) d.open = true; });
  if (marca) $(`[data-passo="${marca}"]`)?.focus();
  if (est.aba === 'mapa') montarMapa();
}
function trocarParque(k) {
  est.parque = PARQUES.find(p => p.k === k);
  est.dados[k] ||= ler('d_' + k, {});
  gravar('parque', k);
  $('#parque').value = k;
  desenhar();
  carregar();
}

$('#parque').innerHTML = ['disney', 'universal'].map(m => `<optgroup label="${OFICIAL[m].nome}">${PARQUES.filter(p => p.marca === m).map(p => `<option value="${p.k}">${p.nome}</option>`).join('')}</optgroup>`).join('');
$('#parque').onchange = e => trocarParque(e.target.value);
$('#atualizar').onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Atualizando…'; await carregar(); b.disabled = false; b.textContent = 'Atualizar'; };
addEventListener('hashchange', () => { const a = location.hash.slice(1); if (!ABAS[a]) return; est.aba = a; desenhar(); scrollTo(0, 0); $('#tela').focus({ preventScroll: true }); });

const tela = $('#tela');
tela.addEventListener('input', e => {
  if (e.target.id === 'busca') { est.busca = e.target.value; $('#lista-dicas').innerHTML = listaDicas(); }
  if (e.target.id === 'busca-comida') { const b = normal(e.target.value); document.querySelectorAll('#lista-comida li').forEach(li => { li.hidden = !li.dataset.nome.includes(b); }); }
});
tela.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'crianca') { est.crianca = t.value; gravar('crianca', t.value); desenhar(); }
  if (t.id === 'chegada') { gravar('chegada', t.value); desenhar(); }
  if (t.id === 'so-parque') { est.soParque = t.checked; $('#lista-dicas').innerHTML = listaDicas(); }
  if (t.dataset.camada) { t.checked ? camadas.add(t.dataset.camada) : camadas.delete(t.dataset.camada); porPinos(); }
  if (t.dataset.passo) { const i = +t.dataset.passo, l = feitos().filter(x => x !== i); if (t.checked) l.push(i); gravar('feitos_' + est.parque.k, { dia: diaOrlando(), l }); desenhar(true); }
  if (t.dataset.mala) { const i = +t.dataset.mala, l = ler('mala', []).filter(x => x !== i); if (t.checked) l.push(i); gravar('mala', l); }
});
tela.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'zerar') { gravar('feitos_' + est.parque.k, {}); desenhar(); }
  if (b.id === 'onde') { $('#aviso-mapa').textContent = 'Procurando você…'; mapa.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true }); }
  if (b.dataset.cat !== undefined) { est.cat = b.dataset.cat; document.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#lista-dicas').innerHTML = listaDicas(); }
  if (b.dataset.ir) { trocarParque(b.dataset.ir); location.hash = 'roteiro'; }
});

let larg = innerWidth;
addEventListener('resize', () => { if (innerWidth !== larg) { larg = innerWidth; topo(); } });
setInterval(() => { if (!document.hidden) carregar(); }, 90000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (D().quando || 0) > 90000) carregar(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
trocarParque(est.parque.k);
