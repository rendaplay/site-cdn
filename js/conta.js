const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)];

const T = JSON.parse($('#textos').textContent);
const PARAMS = new URLSearchParams(location.search);
// ?api= só vale na máquina de teste: no domínio de verdade um link com ?api= mandaria a senha pra outro servidor.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = (LOCAL && PARAMS.get('api')) || 'https://api.rendaplay.com.br';
const CHAVE_SESSAO = 'rendaplay.conta.sessao';
const CHAVE_EMAIL = 'rendaplay.conta.email';
const CHAVE_UTM = 'rendaplay.conta.utm';
const CHAVE_PLANO = 'rendaplay.conta.plano';
const TELAS_ACESSO = ['criar', 'confirmar', 'entrar', 'esqueci', 'nova'];
const UTM_CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

const guardado = (chave) => { try { return localStorage.getItem(chave); } catch (e) { return null; } };
const guardar = (chave, valor) => {
  try { valor == null ? localStorage.removeItem(chave) : localStorage.setItem(chave, valor); } catch (e) { /* aba anônima */ }
};

// O anúncio chega na LP e a LP manda pra cá com as UTMs; elas seguem até o checkout.
if (UTM_CAMPOS.some((c) => PARAMS.get(c))) {
  guardar(CHAVE_UTM, JSON.stringify(Object.fromEntries(UTM_CAMPOS.map((c) => [c, PARAMS.get(c) || '']))));
}
if (PARAMS.get('plano')) guardar(CHAVE_PLANO, PARAMS.get('plano'));
const utms = () => { try { return JSON.parse(guardado(CHAVE_UTM)) || {}; } catch (e) { return {}; } };

function marcar(evento, dados = {}) {
  if (window.gtag) gtag('event', evento.ga, dados);
  if (window.ttq && evento.tiktok) ttq.track(evento.tiktok, dados);
  if (window.fbq && evento.meta) fbq('track', evento.meta, dados);
  if (window.clarity) clarity('event', `conta_${evento.ga}`);
}

async function pedir(caminho, corpo, sessao) {
  const opcoes = { headers: {} };
  if (corpo) {
    opcoes.method = 'POST';
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }
  if (sessao) opcoes.headers.Authorization = `Bearer ${sessao}`;
  try {
    const resposta = await fetch(API + caminho, opcoes);
    return { status: resposta.status, dados: await resposta.json().catch(() => ({})) };
  } catch (e) {
    return { status: 0, dados: {} };
  }
}

// A API responde em português; a tela traduz pelo status, campo e motivo.
function mensagem({ status, dados }) {
  if (status === 0) return T.erro_rede;
  if (status === 409) return T.erro_ja_existe;
  if (dados.campo && T[`erro_${dados.campo}`]) return T[`erro_${dados.campo}`];
  const motivo = dados.motivo === 'sem_email' ? 'email_fora' : dados.motivo;
  if (motivo && T[`erro_${motivo}`]) return T[`erro_${motivo}`];
  if (status === 429) return T.erro_muitos;
  if (status === 401) return T.erro_entrar;
  if (status === 403) return T.erro_bloqueada;
  if (status === 503) return T.erro_email_fora;
  return dados.erro || T.erro_rede;
}

// ───────── telas ─────────

function mostrar(tela) {
  const painel = tela === 'painel';
  $('[data-acesso]').hidden = painel;
  for (const secao of $$('[data-tela]')) secao.hidden = secao.dataset.tela !== tela;
  $('[data-sair]').hidden = !painel;
  const email = guardado(CHAVE_EMAIL) || '';
  for (const alvo of $$('[data-email-alvo]')) alvo.textContent = email;
  for (const campo of $$('input[name="email"]')) if (!campo.value) campo.value = email;
  const ativa = $(`[data-tela="${tela}"]`);
  const primeiro = ativa && $('input:not([type="hidden"])', ativa);
  // No celular o foco automático abre o teclado por cima do título.
  if (primeiro && matchMedia('(pointer: fine)').matches && !primeiro.value) primeiro.focus();
  if (painel) carregarPainel();
}

function rota() {
  const pedida = location.hash.slice(1);
  if (TELAS_ACESSO.includes(pedida)) return mostrar(pedida);
  mostrar(guardado(CHAVE_SESSAO) ? 'painel' : 'criar');
}

function ir(tela) {
  if (location.hash === `#${tela}`) rota();
  else location.hash = tela;
}

function entrouCom(sessao) {
  guardar(CHAVE_SESSAO, sessao);
  history.replaceState(null, '', location.pathname + location.search);
  mostrar('painel');
}

addEventListener('hashchange', rota);

// ───────── formulários ─────────

const EMAIL_VALIDO = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;

function validar(form) {
  const valores = Object.fromEntries(new FormData(form));
  const checar = {
    nome: (v) => v.trim().length > 0,
    email: (v) => EMAIL_VALIDO.test(v.trim()),
    telefone: (v) => v.replace(/\D/g, '').length >= 10,
    senha: (v) => v.length >= 8 || form.dataset.form === 'entrar',
    codigo: (v) => v.replace(/\D/g, '').length === 6,
  };
  for (const [campo, ok] of Object.entries(checar)) {
    if (campo in valores && !ok(valores[campo])) return { campo, valores };
  }
  return { valores };
}

function erroNo(form, texto, campo) {
  $('[data-erro]', form).textContent = texto || '';
  for (const input of $$('input', form)) input.toggleAttribute('aria-invalid', input.name === campo);
  if (campo) $(`input[name="${campo}"]`, form)?.focus();
}

const ACOES = {
  async criar(v) {
    const email = v.email.trim().toLowerCase();
    const r = await pedir('/cadastro', { ...v, email, idioma: T.data, ...utms() });
    if (r.status !== 200) return r;
    guardar(CHAVE_EMAIL, email);
    marcar({ ga: 'generate_lead', meta: 'Lead', tiktok: 'SubmitForm' });
    ir('confirmar');
  },
  async confirmar(v) {
    const r = await pedir('/cadastro/confirmar', { email: guardado(CHAVE_EMAIL), codigo: v.codigo });
    if (r.status !== 200) return r;
    marcar({ ga: 'sign_up', meta: 'CompleteRegistration', tiktok: 'CompleteRegistration' });
    entrouCom(r.dados.sessao);
  },
  async entrar(v) {
    const email = v.email.trim().toLowerCase();
    const r = await pedir('/entrar', { email, senha: v.senha, web: true });
    if (r.status === 403 && r.dados.confirmar) {
      guardar(CHAVE_EMAIL, email);
      pedir('/cadastro/reenviar', { email });
      ir('confirmar');
      return;
    }
    if (r.status !== 200) return r;
    guardar(CHAVE_EMAIL, email);
    entrouCom(r.dados.sessao);
  },
  async esqueci(v) {
    const email = v.email.trim().toLowerCase();
    const r = await pedir('/senha/esqueci', { email });
    if (r.status !== 200) return r;
    guardar(CHAVE_EMAIL, email);
    ir('nova');
  },
  async nova(v) {
    const r = await pedir('/senha/nova', { email: guardado(CHAVE_EMAIL), codigo: v.codigo, senha: v.senha });
    if (r.status !== 200) return r;
    entrouCom(r.dados.sessao);
  },
};

for (const form of $$('[data-form]')) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { campo, valores } = validar(form);
    if (campo) return erroNo(form, T[`erro_${campo}`], campo);
    const botao = $('[type="submit"]', form);
    if (botao.disabled) return;
    erroNo(form, '');
    botao.disabled = true;
    try {
      const falha = await ACOES[form.dataset.form](valores);
      if (falha) erroNo(form, mensagem(falha), falha.dados.campo);
    } finally {
      botao.disabled = false;
    }
  });
}

for (const input of $$('.entrada-codigo')) {
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 6);
    if (input.value.length === 6) input.form.requestSubmit();
  });
}

for (const botao of $$('[data-ver-senha]')) {
  botao.addEventListener('click', () => {
    const input = $('input', botao.closest('.campo'));
    const ver = input.type === 'password';
    input.type = ver ? 'text' : 'password';
    botao.setAttribute('aria-pressed', String(ver));
  });
}

$('[data-reenviar]').addEventListener('click', async (e) => {
  const aviso = $('[data-aviso]');
  e.currentTarget.disabled = true;
  const r = await pedir('/cadastro/reenviar', { email: guardado(CHAVE_EMAIL) });
  aviso.textContent = r.status === 200 ? T.reenviado : mensagem(r);
  setTimeout(() => { e.target.disabled = false; }, 3000);
});

$('[data-sair]').addEventListener('click', () => {
  guardar(CHAVE_SESSAO, null);
  ir('entrar');
});

// ───────── painel ─────────

let espera = null;

function linkDoCheckout(base, perfil, email) {
  const url = new URL(base);
  // s1 liga a compra a esta conta mesmo se a pessoa pagar com outro e-mail.
  const extras = { ...utms(), s1: perfil.ref, email, name: perfil.nome };
  for (const [chave, valor] of Object.entries(extras)) if (valor) url.searchParams.set(chave, valor);
  return url.toString();
}

function dataCurta(segundos) {
  return new Date(segundos * 1000).toLocaleDateString(T.data, { day: '2-digit', month: 'long', year: 'numeric' });
}

async function carregarPainel() {
  const sessao = guardado(CHAVE_SESSAO);
  const r = await pedir('/eu', null, sessao);
  if (r.status === 401) {
    guardar(CHAVE_SESSAO, null);
    return ir('entrar');
  }
  if (r.status !== 200) return;
  const eu = r.dados;
  const perfil = eu.perfil || {};
  $('[data-nome]').textContent = (perfil.nome || eu.email.split('@')[0]).split(' ')[0];
  $('[data-email-conta]').textContent = eu.email;

  $('[data-estado="ativo"]').hidden = !eu.ativo;
  $('[data-estado="sem-plano"]').hidden = eu.ativo;
  $('[data-estado="vencido"]').hidden = eu.ativo || !(eu.passe_vencido || eu.ultimo_plano);
  clearInterval(espera);
  if (eu.ativo) {
    $('[data-plano-nome]').textContent = eu.plano || '—';
    const vale = eu.vitalicio ? T.pra_sempre : (eu.vence_em && dataCurta(eu.vence_em));
    $('[data-vale]').textContent = vale || '';
    // Assinatura antiga sem a próxima cobrança: melhor sem data que uma data errada.
    $('[data-vale]').parentElement.hidden = !vale;
    return;
  }
  const preferido = guardado(CHAVE_PLANO) === 'vitalicio' ? 'vitalicio' : 'proPasse';
  for (const plano of $$('[data-plano]')) {
    const destaque = plano.dataset.plano === preferido;
    plano.classList.toggle('plano-destaque', destaque);
    $('.botao', plano).classList.toggle('botao-escuro', !destaque);
    const botao = $('[data-checkout]', plano);
    const base = window.CONFIG && CONFIG.checkout[botao.dataset.checkout];
    if (base) botao.href = linkDoCheckout(base, perfil, eu.email);
  }
  // Volta do checkout em outra aba: confere a liberação sozinho.
  espera = setInterval(() => { if (!document.hidden) carregarPainel(); }, 20000);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('[data-tela="painel"]').hidden) carregarPainel();
});

// ───────── checkout ─────────

document.addEventListener('click', (e) => {
  const plano = e.target.closest('[data-plano]');
  if (!plano) return;
  const botao = $('[data-checkout]', plano);
  const link = e.target.closest('a');
  if (!link) {
    botao.click();
    return;
  }
  if (link !== botao || botao.classList.contains('abrindo')) return;
  marcar({ ga: 'begin_checkout', meta: 'InitiateCheckout', tiktok: 'InitiateCheckout' }, { plano: botao.dataset.checkout });
  botao.classList.add('abrindo');
  botao.dataset.texto = botao.textContent;
  botao.innerHTML = `<span class="giro" aria-hidden="true"></span>${T.abrindo}`;
});

addEventListener('pageshow', () => {
  for (const botao of $$('.abrindo')) {
    botao.classList.remove('abrindo');
    botao.textContent = botao.dataset.texto;
  }
});

rota();
