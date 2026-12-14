const CONFIG = window.CONFIG;

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

// No ar as imagens vêm do jsDelivr; o HTML publicado diz a base em data-cdn.
const BASE = document.documentElement.dataset.cdn || '';
const VIDEOS = 'https://r2.fivemanage.com/q2mFLddn9Ulmua6uY0t2n/rendaplay/jogos/';
const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const MOVIMENTO = !matchMedia('(prefers-reduced-motion: reduce)').matches;

function quandoVisivel(el, aoMudar, limiar = 0.2) {
  if (!el) return;
  if (!('IntersectionObserver' in window)) { aoMudar(true); return; }
  new IntersectionObserver(([e]) => aoMudar(e.isIntersecting), { threshold: limiar }).observe(el);
}

function icone(nome) {
  return `<svg class="ico" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
}

function sorteia(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

const numero = new Intl.NumberFormat('pt-BR');

// ───────── links e checkout ─────────

// Os UTMs do anúncio precisam chegar no checkout, senão a venda não é atribuída à campanha.
function comParametros(base, hrefAtual) {
  const url = new URL(base);
  const extras = [new URLSearchParams(location.search)];
  try { extras.push(new URL(hrefAtual, location.href).searchParams); } catch (e) { /* href relativo sem query */ }
  for (const params of extras) {
    for (const [chave, valor] of params) if (!url.searchParams.has(chave)) url.searchParams.set(chave, valor);
  }
  return url.toString();
}

function apontar(link, base) {
  if (base) link.href = comParametros(base, link.getAttribute('href'));
}

for (const botao of $$('[data-checkout]')) apontar(botao, CONFIG.checkout[botao.dataset.checkout]);
for (const link of $$('[data-link]')) link.href = CONFIG.links[link.dataset.link];

// Sem resposta da API em 1,5 s a página fica na Kiwify, que é o que o HTML já traz.
const API = 'https://api.rendaplay.com.br';

async function seguirCheckoutAtivo() {
  const controle = new AbortController();
  const limite = setTimeout(() => controle.abort(), 1500);
  try {
    const resposta = await fetch(`${API}/checkout/provedor`, { signal: controle.signal });
    if (!resposta.ok) return;
    const { provedor, links } = await resposta.json();
    if (!links) return;
    if (provedor === 'pagou') {
      for (const botao of $$('[data-checkout]')) {
        const link = links[botao.dataset.checkout];
        if (typeof link === 'string' && link.startsWith('https://')) apontar(botao, link);
      }
      // A roleta monta o link só quando aparece, lendo do CONFIG.
      for (const [chave, link] of Object.entries(links)) {
        if (typeof link === 'string' && link.startsWith('https://')) CONFIG.checkout[chave] = link;
      }
      return;
    }
    if (provedor !== 'asaas') return;
    for (const botao of $$('[data-checkout]')) {
      const caminho = links[botao.dataset.checkout];
      if (typeof caminho === 'string' && caminho.startsWith('/pay/')) apontar(botao, new URL(caminho, location.origin).href);
    }
  } catch (e) { /* API fora do ar: fica na Kiwify */ } finally {
    clearTimeout(limite);
  }
}

seguirCheckoutAtivo();

// O checkout leva de 1 a 5 s pra desenhar no 4G e no Clarity a pessoa tocava o botão 6 vezes.
// O texto troca depois do clique: o pixel da UTMify lê o rótulo pra disparar o InitiateCheckout.
const ROTULO_ABRINDO = '<span class="giro" aria-hidden="true"></span>Abrindo checkout…';

function soltarCheckout(botao) {
  if (!botao.dataset.rotulo) return;
  botao.innerHTML = botao.dataset.rotulo;
  delete botao.dataset.rotulo;
  botao.classList.remove('abrindo');
  botao.removeAttribute('aria-busy');
}

document.addEventListener('click', (e) => {
  const botao = e.target.closest('a[data-checkout], a[href*="pay.kiwify.com.br"]');
  if (!botao || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || botao.target === '_blank') return;
  if (botao.classList.contains('abrindo')) { e.preventDefault(); return; }
  setTimeout(() => {
    botao.dataset.rotulo = botao.innerHTML;
    botao.classList.add('abrindo');
    botao.setAttribute('aria-busy', 'true');
    botao.innerHTML = ROTULO_ABRINDO;
    setTimeout(() => soltarCheckout(botao), 12000);
  });
});

// Quem volta do checkout pelo "voltar" recebe a página do cache, ainda com o botão girando.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) for (const botao of $$('a.abrindo')) soltarCheckout(botao);
});

// No Clarity tinha gente tocando no preço: o cartão inteiro vale como o botão dele.
for (const plano of $$('.plano')) {
  const botao = plano.querySelector('[data-checkout]');
  plano.addEventListener('click', (e) => { if (!e.target.closest('a, button')) botao.click(); });
}

// ───────── WhatsApp: origem ─────────

// O wa.me só leva o texto: sem o código as UTMs morrem no clique e a venda fechada
// no zap cai na Utmify como "sem UTM".
const ORIGEM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'fbclid'];
// 32 símbolos (sem 0/O/1/I): byte % 32 não puxa nenhum para mais vezes.
const ALFABETO_REF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function novoRef() {
  return [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALFABETO_REF[b % 32]).join('');
}

// A Utmify guarda as UTMs da página de entrada no localStorage, com "<chave>_exp".
function origemGuardada(chave) {
  try {
    const valor = localStorage.getItem(chave);
    const expira = localStorage.getItem(chave + '_exp');
    return valor && (!expira || new Date(expira) > new Date()) ? valor : '';
  } catch (e) {
    return '';
  }
}

function origemDaVisita() {
  const daUrl = new URLSearchParams(location.search);
  const temNaUrl = ORIGEM.some((k) => daUrl.get(k));
  const origem = {};
  for (const k of ORIGEM) {
    const valor = temNaUrl ? daUrl.get(k) : origemGuardada(k);
    if (valor) origem[k] = valor;
  }
  return origem;
}

// Form-urlencoded não dispara preflight: o beacon sai mesmo com a aba indo para o WhatsApp.
function registrarOrigem(ref) {
  const dados = new URLSearchParams({ ref, page: location.href.slice(0, 2000), ...origemDaVisita() });
  if (navigator.sendBeacon && navigator.sendBeacon(CONFIG.leadRef, dados)) return;
  fetch(CONFIG.leadRef, { method: 'POST', body: dados, keepalive: true, mode: 'no-cors' }).catch(() => {});
}

// encodeURIComponent e não searchParams: o "+" no lugar do espaço aparece cru em alguns WhatsApp.
function comRef(href, ref) {
  const url = new URL(href);
  const texto = (url.searchParams.get('text') || '').replace(/\s*\(ref [A-Z2-9]{5}\)$/, '');
  return `${url.origin}${url.pathname}?text=${encodeURIComponent(`${texto} (ref ${ref})`.trim())}`;
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href*="wa.me/"]');
  // defaultPrevented: o clique só abriu a escolha de setor (zap.js), o código vai no link escolhido.
  if (!link || e.defaultPrevented || !CONFIG.leadRef) return;
  try {
    const ref = novoRef();
    link.href = comRef(link.href, ref);
    registrarOrigem(ref);
  } catch (err) { /* segue sem código: o clique nunca trava */ }
}, true);

// ───────── topo e barra de CTA ─────────

const topo = $('#topo');
if (topo) {
  const marcarTopo = () => topo.classList.toggle('rolou', window.scrollY > 8);
  window.addEventListener('scroll', marcarTopo, { passive: true });
  marcarTopo();
}

const barraCta = $('#barra-cta');
if (barraCta) {
  const visiveis = { teste: false, planos: false, final: false };
  const atualizarBarra = () => {
    const rolouUmaTela = window.scrollY > window.innerHeight * 0.9;
    barraCta.classList.toggle('visivel', rolouUmaTela && !Object.values(visiveis).some(Boolean));
  };
  window.addEventListener('scroll', atualizarBarra, { passive: true });
  for (const id of Object.keys(visiveis)) quandoVisivel($('#' + id), (v) => { visiveis[id] = v; atualizarBarra(); }, 0);
}

// ───────── jogos ─────────

const JOGOS = [
  { slug: 'pipa', nome: 'Pipa Combate', frase: 'Cada comentário solta uma pipa com o nome. Presente corta, escudo segura.', cat: 'disputa' },
  { slug: 'racha', nome: 'Racha da Live', frase: 'Cada comentário vira um carro 3D na pista. Presente dá turbo.', cat: 'arcade' },
  { slug: 'penaltis', nome: 'Pênaltis da Live', frase: 'Comentou o time, entra na fila da cobrança.', cat: 'futebol', dia8: true },
  { slug: 'batalha', nome: 'Batalha de Torres', frase: 'Cada presente empilha na torre do seu lado.', cat: 'disputa' },
  { slug: 'aquario', nome: 'Aquário da Live', frase: 'Cada comentário vira um peixe que cresce no aquário.', cat: 'arcade', dia8: true },
  { slug: 'goleiro', nome: 'Goleiro da Live', frase: 'Você defende de verdade e o chat cobra os pênaltis.', cat: 'futebol' },
  { slug: 'chefao', nome: 'Chefão Coletivo', frase: 'O chat inteiro contra o Boleto Gigante.', cat: 'disputa' },
  { slug: 'pinball', nome: 'Pinball Gigante', frase: 'Cada comentário lança uma bola com o nome na mesa.', cat: 'arcade', dia8: true },
  { slug: 'pebolim', nome: 'Pebolim Gigante', frase: 'Quem comenta vira boneco do pebolim do seu time.', cat: 'futebol', dia8: true },
  { slug: 'davigolias', nome: 'Davi x Golias', frase: 'Quem mais doa vira o gigante; o resto do chat derruba ele.', cat: 'disputa' },
  { slug: 'bolinha', nome: 'Chuva de Bolinha', frase: 'Cada comentário solta uma bolinha com a foto.', cat: 'arcade' },
  { slug: 'embaixadinha', nome: 'Embaixadinha Coletiva', frase: 'O chat segura a bola no ar pelo time do coração.', cat: 'futebol', dia8: true },
  { slug: 'escalada', nome: 'Escalada', frase: 'Metade ajuda o Zé a subir, metade derruba.', cat: 'disputa' },
  { slug: 'caiounaocai', nome: 'Cai ou Não Cai?', frase: 'O chat salva o time do coração do rebaixamento.', cat: 'futebol' },
  { slug: 'flappy', nome: 'Voa, Tuca!', frase: 'O chat manda presente pra derrubar ou salvar.', cat: 'arcade' },
  { slug: 'empurra', nome: 'Empurra-Empurra', frase: 'Mascotes dos times se empurram no círculo; o último em pé vence.', cat: 'futebol' },
  { slug: 'torcida', nome: 'Maior Torcida do Brasil', frase: 'Cada comentário põe um torcedor no setor do time.', cat: 'futebol' },
  { slug: 'baile', nome: 'Baile da Live', frase: 'Presente solta confete, fogo e fogos; o maior doador ganha a coroa.', cat: 'pc' },
  { slug: 'corrida', nome: 'Corrida da Live', frase: 'Presente vira turbo, banana e foguete.', cat: 'pc' },
  { slug: 'duelo', nome: 'Duelo de Aura', frase: 'Cada presente aumenta a aura do seu lado.', cat: 'pc' },
  { slug: 'desfile', nome: 'Desfile', frase: 'Presente põe o nome no telão.', cat: 'pc' },
  { slug: 'show', nome: 'Show da Live', frase: 'Quiz com alçapão; presente vira poder.', cat: 'pc' },
  { slug: 'ilha', nome: 'Sobreviva à Ilha', frase: 'Presente vira tubarão, meteoro e vulcão.', cat: 'pc' },
  { slug: 'carro', nome: 'Qual Seu Próximo Carro', frase: 'Quem comenta sobe no prato giratório e descobre o carro.', cat: 'pc', semVideo: true },
  { slug: 'meninos', nome: 'Meninos x Meninas', frase: 'Duas filas disputam a meta; presente fura a fila do rival.', cat: 'pc', semVideo: true },
];

const capa = (slug) => `${BASE}img/jogos/${slug}-480.webp`;
const poster = (slug) => `${BASE}video/jogos/${slug}.webp`;

const COMPRA = {
  celular: { plano: 'celularPasse', rotulo: 'Quero por R$ 49,90', selo: 'Roda no celular', icone: 'celular',
    micro: 'Vem em todos os planos: Celular a partir de R$ 49,90, PC + Celular ou Vitalício.' },
  pc: { plano: 'proPasse', rotulo: 'Quero o PC + Celular por R$ 79,90', selo: 'PC com avatar do Roblox', icone: 'pc',
    micro: 'Vem no PC + Celular e no Vitalício, junto com os 17 jogos do celular.' },
};

const grade = $('[data-jogos]');
if (grade) {
  grade.innerHTML = JOGOS.map((j) => `
    <li data-cat="${j.cat}">
      <button type="button" class="jogo" data-slug="${j.slug}" data-cta="jogo_${j.slug}">
        <span class="jogo-capa">
          <img src="${capa(j.slug)}" width="480" height="640" alt="" loading="lazy" decoding="async">
          <span class="jogo-selos">${j.cat === 'pc'
            ? `<span class="selo-jogo selo-pc">${icone('pc')}PC</span>`
            : `<span class="selo-jogo">${icone('celular')}Celular</span>`}${j.dia8 ? '<span class="selo-jogo">8º dia</span>' : ''}</span>
          <span class="jogo-play">${icone('play')}</span>
        </span>
        <span class="jogo-texto"><b>${j.nome}</b><span>${j.frase}</span></span>
      </button>
    </li>`).join('');

  const filtros = $$('[data-filtro]');
  for (const filtro of filtros) {
    filtro.addEventListener('click', () => {
      for (const f of filtros) f.setAttribute('aria-selected', f === filtro);
      const cat = filtro.dataset.filtro;
      for (const li of $$('li', grade)) {
        li.hidden = cat !== 'todos' && li.dataset.cat !== cat;
        // Reinicia a entrada pra o filtro parecer que trocou a vitrine.
        li.style.animation = 'none';
        void li.offsetWidth;
        li.style.animation = '';
      }
    });
  }
}

for (const trilho of $$('[data-faixa]')) {
  const metade = trilho.dataset.faixa === '0' ? JOGOS.slice(0, 13) : JOGOS.slice(12);
  // Duas voltas iguais: o translateX(-50%) emenda sem pulo.
  const imgs = metade.map((j) => `<img src="${capa(j.slug)}" width="150" height="200" alt="" loading="lazy" decoding="async">`).join('');
  trilho.innerHTML = imgs + imgs;
  trilho.setAttribute('aria-hidden', 'true');
}

// ───────── vídeos ─────────

// Tirar o mudo e dar play têm que sair no mesmo toque, sem await no meio: o navegador do
// Instagram só libera o som dentro do gesto, e no Clarity o 1º toque ficava mudo.
function tocar(video) {
  for (const outro of $$('video')) if (outro !== video && !outro.classList.contains('hero-video')) outro.pause();
  video.muted = false;
  video.play().catch(() => { video.controls = true; });
}

function botaoDePlay(video) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'video-play';
  // A gravação da live não tem áudio: aí o botão diz só "Assistir".
  const texto = video.classList.contains('sem-som') ? 'Assistir' : 'Assistir com som';
  botao.innerHTML = `${icone(video.classList.contains('sem-som') ? 'play' : 'som')}<span>${texto}</span>`;
  const rotulo = botao.querySelector('span');
  let carregando = false;
  botao.addEventListener('click', () => { if (!carregando) tocar(video); });
  // No Clarity tinha gente tocando várias vezes enquanto o vídeo baixava: o 2º toque pausava.
  video.addEventListener('click', () => {
    if (carregando) return;
    if (video.paused || video.muted) tocar(video); else video.pause();
  });
  const mostrar = () => {
    carregando = !video.paused && !video.muted && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
    rotulo.textContent = carregando ? 'Carregando…' : texto;
    botao.hidden = !video.paused && !video.muted && !carregando;
  };
  for (const evento of ['play', 'playing', 'pause', 'volumechange']) video.addEventListener(evento, mostrar);
  video.after(botao);
}

for (const video of $$('.provas video')) {
  botaoDePlay(video);
  quandoVisivel(video, (visivel) => { if (!visivel) video.pause(); }, 0.25);
}
for (const video of $$('.moldura-tutorial video')) {
  quandoVisivel(video, (visivel) => { if (!visivel) video.pause(); }, 0.25);
}

// ───────── modal do jogo ─────────

const modal = $('#modal-jogo');
if (modal && grade) {
  const videoModal = $('video', modal);
  const imagemModal = $('.modal-capa', modal);
  const comprar = $('.modal-comprar', modal);
  const porSlug = Object.fromEntries(JOGOS.map((j) => [j.slug, j]));

  // O vídeo vem do CDN e o primeiro acesso demora: começa a baixar na intenção, antes do clique.
  function carregar(jogo) {
    if (jogo.semVideo) return;
    const src = `${VIDEOS}${jogo.slug}.mp4`;
    if (videoModal.getAttribute('src') === src) return;
    videoModal.poster = poster(jogo.slug);
    videoModal.preload = 'auto';
    videoModal.src = src;
  }

  for (const evento of ['pointerover', 'pointerdown', 'focusin']) {
    grade.addEventListener(evento, (e) => {
      const card = e.target.closest('.jogo');
      if (card) carregar(porSlug[card.dataset.slug]);
    }, { passive: true });
  }

  grade.addEventListener('click', (e) => {
    const card = e.target.closest('.jogo');
    if (!card) return;
    const jogo = porSlug[card.dataset.slug];
    const compra = COMPRA[jogo.cat === 'pc' ? 'pc' : 'celular'];
    $('#modal-jogo-nome').textContent = jogo.nome;
    $('.modal-frase', modal).textContent = jogo.frase;
    $('.modal-selo span', modal).textContent = compra.selo;
    $('.modal-selo use', modal).setAttribute('href', `#i-${compra.icone}`);
    $('.modal-micro', modal).textContent = jogo.dia8 ? `${compra.micro} Libera no 8º dia de acesso.` : compra.micro;
    // Copia o href de um botão da página, que já tem as UTMs e o checkout ativo.
    const origem = $(`[data-checkout="${compra.plano}"]:not(.modal-comprar)`);
    soltarCheckout(comprar);
    if (origem) comprar.href = origem.href;
    comprar.dataset.checkout = compra.plano;
    comprar.textContent = compra.rotulo;
    comprar.dataset.cta = `modal_${jogo.slug}`;
    videoModal.hidden = !!jogo.semVideo;
    imagemModal.hidden = !jogo.semVideo;
    if (jogo.semVideo) imagemModal.src = capa(jogo.slug);
    modal.showModal();
    if (!jogo.semVideo) {
      carregar(jogo);
      tocar(videoModal);
    }
  });

  $('.modal-fechar', modal).addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  modal.addEventListener('close', () => videoModal.pause());
}

// ───────── tutorial ─────────

const abas = $$('.abas [role="tab"]');
function abrirAba(aba) {
  for (const outra of abas) {
    const ativa = outra === aba;
    outra.setAttribute('aria-selected', ativa);
    outra.tabIndex = ativa ? 0 : -1;
    const painel = document.getElementById(outra.getAttribute('aria-controls'));
    painel.hidden = !ativa;
    if (!ativa) painel.querySelector('video')?.pause();
  }
}
for (const aba of abas) {
  aba.addEventListener('click', () => abrirAba(aba));
  aba.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const vizinha = abas[(abas.indexOf(aba) + (e.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length];
    abrirAba(vizinha);
    vizinha.focus();
  });
}
// A maioria chega pelo celular; no computador abre no PC.
const abaPc = $('#aba-pc');
if (abaPc && matchMedia('(pointer: fine) and (min-width: 900px)').matches) abrirAba(abaPc);

// ───────── revelar ao rolar e contadores ─────────

function contar(el, ate, duracao = 1200) {
  const inicio = performance.now();
  const passo = (agora) => {
    const t = Math.min((agora - inicio) / duracao, 1);
    el.textContent = numero.format(Math.round(ate * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

if ('IntersectionObserver' in window && MOVIMENTO) {
  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('visto');
      observador.unobserve(e.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  for (const el of $$('.revela')) observador.observe(el);

  const contadores = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      contar(e.target, Number(e.target.dataset.contar));
      contadores.unobserve(e.target);
    }
  }, { threshold: 0.6 });
  for (const el of $$('[data-contar]')) contadores.observe(el);
} else {
  for (const el of $$('.revela')) el.classList.add('visto');
}

// Saldo do passo 4 subindo enquanto está na tela.
const saldo = $('[data-saldo]');
if (saldo) {
  let valor = 0;
  let timer = null;
  quandoVisivel(saldo, (visivel) => {
    clearInterval(timer);
    if (!visivel || !MOVIMENTO) return;
    timer = setInterval(() => {
      valor = valor > 140 ? 0 : valor + Math.random() * 6;
      saldo.textContent = valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }, 420);
  }, 0);
}

// ───────── hero: live de mentira ─────────

const NICKS = ['ana.lu', 'biel_gamer', 'carol.s', 'davizin', 'duda_oficial', 'gui.bs', 'ju_mendes', 'lele', 'mari.r', 'pedrinho', 'thay', 'vini07', 'rafa.tt', 'bia_s2'];
const FALAS = ['bora!!', 'eu jogo', 'PALMEIRAS', 'FLAMENGO', 'que jogo top', 'kkkkk', 'vai vai vai', 'me põe', 'CORINTHIANS', 'olha eu ali', 'perdi 😭', 'de novo!!'];
const PRESENTES = [
  { nome: 'Rosa', img: 'rosa', moedas: 1, combo: [1, 5, 10] },
  { nome: 'Rosquinha', img: 'rosquinha', moedas: 30, combo: [1, 2] },
  { nome: 'Galáxia', img: 'galaxia', moedas: 1000, combo: [1] },
  { nome: 'Leão', img: 'leao', moedas: 29999, combo: [1] },
];

const hero = $('.hero');
const chat = $('.live-chat');
const flutua = $('.flutua-presente');
const diamantes = $('[data-diamantes]');
const assistindo = $('[data-contar-vivo]');
let totalDiamantes = 30412;
let pessoas = 1284;
let heroVisivel = true;

function falarNoChat(html, presente) {
  const li = document.createElement('li');
  li.innerHTML = html;
  if (presente) li.className = 'chat-presente';
  chat.append(li);
  while (chat.children.length > 6) chat.firstElementChild.remove();
}

function mandarPresente() {
  const p = Math.random() < 0.08 ? PRESENTES[3] : sorteia(PRESENTES.slice(0, 3));
  const nick = sorteia(NICKS);
  const vezes = sorteia(p.combo);
  falarNoChat(`<b>${nick}</b>mandou ${p.nome} x${vezes}`, true);
  if (flutua) {
    $('img', flutua).src = `${BASE}img/presentes/${p.img}.webp`;
    $('b', flutua).textContent = `@${nick}`;
    $('span', flutua).textContent = `mandou ${p.nome}`;
    $('em', flutua).textContent = `x${vezes}`;
    flutua.classList.remove('bateu');
    void flutua.offsetWidth;
    flutua.classList.add('bateu');
  }
  totalDiamantes += p.moedas * vezes;
  if (diamantes) diamantes.textContent = `+${numero.format(totalDiamantes)}`;
}

if (chat && MOVIMENTO) {
  quandoVisivel(hero, (v) => { heroVisivel = v; }, 0);
  let tique = 0;
  setInterval(() => {
    if (!heroVisivel || document.hidden) return;
    tique += 1;
    if (tique % 3 === 0) mandarPresente();
    else falarNoChat(`<b>${sorteia(NICKS)}</b>${sorteia(FALAS)}`);
    pessoas += Math.round(Math.random() * 14 - 5);
    if (assistindo) assistindo.textContent = numero.format(pessoas);
  }, 1300);
  for (let i = 0; i < 3; i++) falarNoChat(`<b>${sorteia(NICKS)}</b>${sorteia(FALAS)}`);
}

// O vídeo do hero só baixa depois da página pronta: no 4G ele disputava banda com o botão de compra.
const videoHero = $('.hero-video');
if (videoHero && !navigator.connection?.saveData) {
  const ocioso = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  const ligar = () => ocioso(() => {
    videoHero.preload = 'auto';
    videoHero.play().catch(() => {});
    quandoVisivel(videoHero, (v) => { if (v) videoHero.play().catch(() => {}); else videoHero.pause(); }, 0);
  });
  if (document.readyState === 'complete') ligar(); else window.addEventListener('load', ligar, { once: true });
}

// Poeira dourada no palco.
const tela = $('.hero-particulas');
if (tela && MOVIMENTO) {
  const ctx = tela.getContext('2d');
  const pontos = [];
  let largura = 0;
  let altura = 0;
  const medir = () => {
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    largura = tela.clientWidth;
    altura = tela.clientHeight;
    tela.width = largura * escala;
    tela.height = altura * escala;
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
  };
  medir();
  window.addEventListener('resize', medir, { passive: true });
  const quantos = largura < 600 ? 28 : 55;
  for (let i = 0; i < quantos; i++) {
    pontos.push({ x: Math.random() * largura, y: Math.random() * altura, r: Math.random() * 1.8 + .4, v: Math.random() * .35 + .1, a: Math.random() * Math.PI * 2 });
  }
  const desenhar = () => {
    if (heroVisivel && !document.hidden) {
      ctx.clearRect(0, 0, largura, altura);
      for (const p of pontos) {
        p.y -= p.v;
        p.a += .02;
        p.x += Math.sin(p.a) * .25;
        if (p.y < -4) { p.y = altura + 4; p.x = Math.random() * largura; }
        ctx.globalAlpha = .35 + Math.sin(p.a * 2) * .25;
        ctx.fillStyle = '#F2E33A';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    requestAnimationFrame(desenhar);
  };
  requestAnimationFrame(desenhar);
}

// ───────── teste: o jogo de verdade na página ─────────

const ESPERA_JOGO_MS = 6000;
const MOEDAS = { rosa: ['Rose', 1], rosquinha: ['Doughnut', 30], leao: ['Lion', 29999] };
const COMENTARIOS = ['que jogo top', 'bora!!', 'eu jogo', 'PALMEIRAS', 'vai vai vai', 'me põe'];

const telaTeste = $('.celular-teste .celular-tela');
const ligar = $('.teste-ligar');
const enviar = $$('[data-enviar]');
const placar = $('[data-placar]');
const abasTeste = $$('[data-teste]');

if (telaTeste && ligar) {
  let jogoAtual = abasTeste.find((a) => a.getAttribute('aria-selected') === 'true')?.dataset.teste || 'pipa';
  let jogo = null;
  let pronto = false;
  let espera = null;
  let mandou = 0;
  const euMesmo = `voce.${Math.random().toString(36).slice(2, 6)}`;

  const urlJogo = (slug) => (LOCAL ? `/jogos_web/${slug}/index.html` : `/app/jogos/${slug}/index.html`)
    + '?demo=1&formato=vertical&som=0&vitrine=1';

  const liberar = (sim) => { for (const b of enviar) b.disabled = !sim; };

  function limparTela() {
    clearTimeout(espera);
    for (const el of $$('iframe, video, .teste-carregando', telaTeste)) el.remove();
    jogo = null;
    pronto = false;
  }

  function trocarPorVideo() {
    limparTela();
    const video = document.createElement('video');
    video.src = `${VIDEOS}${jogoAtual}.mp4`;
    video.poster = poster(jogoAtual);
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    telaTeste.append(video);
    video.play().catch(() => {});
    liberar(false);
  }

  // O iframe só nasce no clique: carregado de cara ele pesava a página no navegador do Instagram.
  function ligarJogo() {
    limparTela();
    ligar.hidden = true;
    const carregando = document.createElement('div');
    carregando.className = 'teste-carregando';
    carregando.innerHTML = '<div><span class="giro"></span>Ligando o jogo…</div>';
    jogo = document.createElement('iframe');
    jogo.src = urlJogo(jogoAtual);
    jogo.title = `${abasTeste.find((a) => a.dataset.teste === jogoAtual)?.textContent || 'Jogo'} rodando com uma plateia de demonstração`;
    jogo.setAttribute('allow', 'autoplay');
    telaTeste.append(jogo, carregando);
    espera = setTimeout(() => { if (!pronto) trocarPorVideo(); }, ESPERA_JOGO_MS);
  }

  window.addEventListener('message', (e) => {
    if (!jogo || e.source !== jogo.contentWindow || e.data?.rendaplay !== 'pronto') return;
    pronto = true;
    clearTimeout(espera);
    $('.teste-carregando', telaTeste)?.remove();
    liberar(true);
  });

  ligar.addEventListener('click', ligarJogo);

  for (const aba of abasTeste) {
    aba.addEventListener('click', () => {
      for (const a of abasTeste) a.setAttribute('aria-selected', a === aba);
      jogoAtual = aba.dataset.teste;
      $('img', ligar).src = capa(jogoAtual);
      if (ligar.hidden) ligarJogo();
    });
  }

  function voar(botao) {
    const img = $('img', botao);
    if (!img || !MOVIMENTO) return;
    const de = img.getBoundingClientRect();
    const para = telaTeste.getBoundingClientRect();
    const clone = img.cloneNode();
    clone.className = 'voando';
    clone.style.left = `${de.left}px`;
    clone.style.top = `${de.top}px`;
    clone.style.setProperty('--dx', `${para.left + para.width / 2 - de.left - 22}px`);
    clone.style.setProperty('--dy', `${para.top + para.height * 0.4 - de.top - 22}px`);
    document.body.append(clone);
    clone.addEventListener('animationend', () => clone.remove());
  }

  for (const botao of enviar) {
    botao.addEventListener('click', () => {
      if (!jogo?.contentWindow) return;
      const tipo = botao.dataset.enviar;
      const usuario = { id: `lp.${euMesmo}`, nome: euMesmo };
      const evento = tipo === 'comentario'
        ? { tipo: 'comentario', usuario, texto: sorteia(COMENTARIOS) }
        : { tipo: 'presente', usuario, presente: { nome: MOEDAS[tipo][0], moedas: MOEDAS[tipo][1], quantidade: 1 } };
      jogo.contentWindow.postMessage({ rendaplay: 'simular', evento }, '*');
      if (tipo === 'comentario') return;
      voar(botao);
      mandou += 1;
      placar.textContent = mandou;
      placar.classList.remove('pulo');
      void placar.offsetWidth;
      placar.classList.add('pulo');
    });
  }
}
