const CONFIG = window.CONFIG;
const TEXTOS = JSON.parse(document.getElementById('textos').textContent);

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

const MOVIMENTO = !matchMedia('(prefers-reduced-motion: reduce)').matches;

function quandoVisivel(el, aoMudar, limiar = 0.2) {
  if (!el) return;
  if (!('IntersectionObserver' in window)) { aoMudar(true); return; }
  new IntersectionObserver(([e]) => aoMudar(e.isIntersecting), { threshold: limiar }).observe(el);
}

// A pasta dos posters sai do poster que o HTML já traz: muda com o idioma e com o CDN.
const PASTA_POSTERS = $('.tela-player').getAttribute('poster').replace(/[^/]+$/, '');
const videoDo = (slug) => `${TEXTOS.videos}${slug}.mp4`;
const posterDo = (slug) => `${PASTA_POSTERS}${slug}.webp`;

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
for (const link of $$('[data-link]')) if (CONFIG.links[link.dataset.link]) link.href = CONFIG.links[link.dataset.link];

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
    botao.innerHTML = `<span class="giro" aria-hidden="true"></span>${TEXTOS.abrindo}`;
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
  if (!link || e.defaultPrevented || !CONFIG.leadRef) return;
  try {
    const ref = novoRef();
    link.href = comRef(link.href, ref);
    registrarOrigem(ref);
  } catch (err) { /* segue sem código: o clique nunca trava */ }
}, true);

// ───────── topo e barra de CTA ─────────

const topo = $('#topo');
const marcarTopo = () => topo.classList.toggle('rolou', window.scrollY > 8);
window.addEventListener('scroll', marcarTopo, { passive: true });
marcarTopo();

// Um botão de compra por tela: a barra some quando já tem outro à vista.
const barraCta = $('#barra-cta');
const aVista = new Map();
function atualizarBarra() {
  const rolou = window.scrollY > window.innerHeight * 0.6;
  barraCta.classList.toggle('visivel', rolou && ![...aVista.values()].some(Boolean));
}
window.addEventListener('scroll', atualizarBarra, { passive: true });
for (const el of [$('.hero-acoes'), $('#planos'), $('#final')]) {
  aVista.set(el, false);
  quandoVisivel(el, (v) => { aVista.set(el, v); atualizarBarra(); }, 0);
}

// ───────── tela do hero ─────────

const tela = $('.tela');
const player = $('.tela-player', tela);
const botaoSom = $('.tela-som', tela);
const barra = $('.tela-barra i', tela);
const trocas = $$('.tela-trocas [role="tab"]', tela);
let telaVisivel = false;
let ligada = false;

function mostrarSom() {
  const mudo = player.muted;
  $('use', botaoSom).setAttribute('href', mudo ? '#i-mudo' : '#i-som');
  botaoSom.setAttribute('aria-label', mudo ? player.dataset.somLigar : player.dataset.somDesligar);
}

function escolher(aba, tocar = true) {
  for (const outra of trocas) {
    outra.setAttribute('aria-selected', outra === aba);
    outra.tabIndex = outra === aba ? 0 : -1;
  }
  const slug = aba.dataset.jogo;
  player.poster = posterDo(slug);
  player.src = videoDo(slug);
  barra.style.width = '0';
  if (tocar && telaVisivel) player.play().catch(() => {});
}

for (const aba of trocas) {
  aba.addEventListener('click', () => { ligada = true; escolher(aba); });
  aba.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const vizinha = trocas[(trocas.indexOf(aba) + (e.key === 'ArrowRight' ? 1 : trocas.length - 1)) % trocas.length];
    vizinha.focus();
    vizinha.click();
  });
}

// Tirar o mudo e dar play têm que sair no mesmo toque, sem await no meio: o navegador do
// Instagram só libera o som dentro do gesto.
botaoSom.addEventListener('click', () => {
  player.muted = !player.muted;
  if (player.paused) player.play().catch(() => {});
  mostrarSom();
});
player.addEventListener('click', () => { if (player.paused) player.play().catch(() => {}); else player.pause(); });
player.addEventListener('volumechange', mostrarSom);

player.addEventListener('timeupdate', () => {
  if (player.duration) barra.style.width = `${(player.currentTime / player.duration) * 100}%`;
});

// Fim do vídeo passa pro próximo jogo: a tela mostra o catálogo sozinha.
player.addEventListener('ended', () => {
  const atual = trocas.findIndex((a) => a.getAttribute('aria-selected') === 'true');
  const proxima = trocas[(atual + 1) % trocas.length];
  escolher(proxima);
  proxima.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

// O vídeo só baixa com a página pronta: no 4G ele disputava banda com o botão de compra.
function ligarTela() {
  if (ligada || navigator.connection?.saveData) return;
  ligada = true;
  player.preload = 'auto';
  escolher(trocas.find((a) => a.getAttribute('aria-selected') === 'true') || trocas[0]);
}

quandoVisivel(tela, (v) => {
  telaVisivel = v;
  if (!v) { player.pause(); return; }
  if (!ligada) return;
  player.play().catch(() => {});
}, 0.15);

if (MOVIMENTO) {
  const ocioso = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  const iniciar = () => ocioso(ligarTela);
  if (document.readyState === 'complete') iniciar(); else window.addEventListener('load', iniciar, { once: true });
}
mostrarSom();

// ───────── modal do jogo ─────────

const modal = $('#modal-jogo');
const midia = $('.modal-midia', modal);
const videoModal = $('video', midia);
const capaModal = $('img', midia);
const comprarModal = $('[data-checkout]', modal);
const grade = $('.grade-jogos');
const capaDo = (slug) => $(`.jogo[data-jogo="${slug}"] img`, grade).src;

// O vídeo vem do CDN e o primeiro acesso demora: começa a baixar na intenção, antes do clique.
function carregar(slug) {
  if (!TEXTOS.jogos[slug].video) return;
  const src = videoDo(slug);
  if (videoModal.getAttribute('src') === src) return;
  videoModal.poster = posterDo(slug);
  videoModal.preload = 'auto';
  videoModal.src = src;
}

for (const evento of ['pointerover', 'pointerdown', 'focusin']) {
  grade.addEventListener(evento, (e) => {
    const card = e.target.closest('.jogo');
    if (card) carregar(card.dataset.jogo);
  }, { passive: true });
}

grade.addEventListener('click', (e) => {
  const card = e.target.closest('.jogo');
  if (!card) return;
  const slug = card.dataset.jogo;
  const jogo = TEXTOS.jogos[slug];
  $('#modal-nome').textContent = jogo.nome;
  $('.modal-frase', modal).textContent = jogo.frase;
  const lista = $('.modal-presentes', modal);
  lista.replaceChildren(...jogo.presentes.map((texto) => {
    const li = document.createElement('li');
    li.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>';
    li.append(texto);
    return li;
  }));
  // Copia o href de um botão da página, que já tem as UTMs e o checkout ativo.
  soltarCheckout(comprarModal);
  const origem = $('.hero [data-checkout="proPasse"]');
  if (origem) comprarModal.href = origem.href;
  comprarModal.dataset.cta = `modal_${slug}`;
  midia.classList.toggle('sem-video', !jogo.video);
  capaModal.src = jogo.video ? '' : capaDo(slug);
  player.pause();
  modal.showModal();
  if (jogo.video) {
    carregar(slug);
    videoModal.muted = false;
    videoModal.play().catch(() => {});
  }
});

$('.modal-fechar', modal).addEventListener('click', () => modal.close());
modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
modal.addEventListener('close', () => {
  videoModal.pause();
  if (telaVisivel && ligada) player.play().catch(() => {});
});
