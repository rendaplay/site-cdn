/* Regras do Goleiro da Live: o streamer escolhe o lado escondido, o chat
   chuta. Cobrador da vez, fila, cobrança coletiva, pressão das curtidas,
   presentes, placar da partida e a tabela das torcidas.
   Sem DOM: o tempo anda pelo `passo(dt)`, o sorteio é injetável e tudo que
   acontece volta numa lista de ações pra cena, o HUD e o som. */
"use strict";

function normalizar(texto) {
  return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/* Primeiro time citado no texto, por palavra inteira. No mesmo ponto do
   texto ganha o apelido mais comprido ("sao paulo" antes de um "sao"). */
function reconhecerTime(times, texto) {
  const alvo = ` ${normalizar(texto)} `;
  if (alvo.length <= 2) return null;
  let melhor = null;
  for (const t of times) {
    for (const apelido of t.apelidos || []) {
      const a = normalizar(apelido);
      if (!a) continue;
      const i = alvo.indexOf(` ${a} `);
      if (i < 0) continue;
      if (!melhor || i < melhor.i || (i === melhor.i && a.length > melhor.tam)) melhor = { i, tam: a.length, time: t };
    }
  }
  return melhor ? melhor.time : null;
}

const PALAVRAS_COLUNA = {
  esquerda: -1, esq: -1, esquerdo: -1,
  direita: 1, dir: 1, direito: 1,
  meio: 0, centro: 0, cavadinha: 0, panenka: 0,
};
const PALAVRAS_LINHA = {
  alto: 1, angulo: 1, gaveta: 1, cima: 1, encima: 1,
  baixo: 0, rasteiro: 0, rasteira: 0, cantinho: 0, chao: 0,
};
const PALAVRAS_ESTILO = {
  bomba: "bomba", pancada: "bomba", forte: "bomba",
  colocado: "colocado", colocada: "colocado",
  cavadinha: "cavadinha", panenka: "cavadinha",
};

/* Canto pedido no comentário: coluna (-1 esquerda, 0 meio, 1 direita, do
   ponto de vista de quem bate, que é o lado da tela) e linha (0 baixo,
   1 alto). O que não foi dito fica null e o jogo sorteia. */
function lerCanto(texto) {
  let col = null, lin = null, cavadinha = false;
  for (const p of normalizar(texto).split(" ")) {
    if (p in PALAVRAS_COLUNA && col === null) col = PALAVRAS_COLUNA[p];
    if (p in PALAVRAS_LINHA && lin === null) lin = PALAVRAS_LINHA[p];
    if (p === "cavadinha" || p === "panenka") cavadinha = true;
  }
  if (cavadinha) lin = 1;
  if (col === null && lin === null) return null;
  return { col, lin, cavadinha };
}

function lerEstilo(texto) {
  for (const p of normalizar(texto).split(" ")) if (p in PALAVRAS_ESTILO) return PALAVRAS_ESTILO[p];
  return null;
}

/* Número da camisa estável por pessoa, de 2 a 99. */
function numeroDe(id) {
  let h = 7;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 2 + (h % 98);
}

/* Por faixa de presente, da mais barata à mais cara. A de 10 moedas é a
   bola de efeito mais o fura-fila. */
const EFEITOS = ["curva", "curva", "frango", "fogo", "placa"];
const GARANTIDO = new Set(["fogo", "placa"]);
const COLUNAS = [-1, 0, 1];

class Partida {
  constructor(cfg, aleatorio = Math.random) {
    this.cfg = cfg;
    this.sorte = aleatorio;
    this.t = 0;
    this.fase = "inicio";
    this.fimFase = 0;
    this.pessoas = new Map();
    this.fila = [];
    this.recentes = [];
    this.ultimoReal = 0;
    this.semToque = 0;
    this.pressao = 0;
    this.cobranca = null;
    this.numero = 0;
    this.placar = null;
    this.tabela = new Map(cfg.times.map(t => [t.id, { time: t.id, pontos: 0, gols: 0 }]));
    this.artilheiros = new Map();
    this.muralha = { atual: 0, recorde: 0 };
    this.casaCitada = new Map();
    this.porId = new Map(cfg.times.map(t => [t.id, t]));
    this.novaPartida();
  }

  pessoa(quem) {
    const id = String(quem.id || quem.nome);
    let p = this.pessoas.get(id);
    if (!p) {
      p = { id, nome: quem.nome || id, time: null, numero: numeroDe(id), pendente: -1, reforco: false };
      this.pessoas.set(id, p);
    } else if (quem.nome) p.nome = quem.nome;
    return p;
  }

  novaPartida() {
    this.numero++;
    this.placar = { goleiro: 0, chat: 0, n: 0, serie: [] };
  }

  /* ───────── live ───────── */

  comentario(quem, texto) {
    const time = reconhecerTime(this.cfg.times, texto);
    const canto = lerCanto(texto);
    const estilo = lerEstilo(texto);
    if (!time && !canto && !estilo) return [];
    const p = this.pessoa(quem);
    const lista = [];
    this.ultimoReal = this.t;
    this.recentes.push(this.t);

    const item = this.fila.find(x => x.id === p.id);
    if (item) { item.parado = 0; item.ultimo = this.t; }
    if (time) {
      p.time = time.id;
      this.casaCitada.set(time.id, (this.casaCitada.get(time.id) || 0) + 1);
      this.entrarNaFila(p, lista);
    }
    if (canto || estilo) this.chute(p, canto, estilo, lista);
    if (this.fase === "pausa" && this.querJogar()) this.retomar(lista);
    return lista;
  }

  entrarNaFila(p, lista, frente = false) {
    const c = this.cobranca;
    if (c && c.cobrador.id === p.id && this.fase !== "lance") return;
    let i = this.fila.findIndex(x => x.id === p.id);
    if (i < 0) {
      if (this.fila.length >= this.cfg.filaMax && !frente) return;
      this.fila.push({ id: p.id, parado: 0, ultimo: this.t });
      i = this.fila.length - 1;
      lista.push({ tipo: "entrouFila", id: p.id, nome: p.nome, time: p.time, posicao: i + 1 });
    }
    if (frente && i > 0) {
      this.fila.unshift(this.fila.splice(i, 1)[0]);
      lista.push({ tipo: "furouFila", id: p.id, nome: p.nome, time: p.time });
    }
    if (this.fila.length > this.cfg.filaMax) this.fila.length = this.cfg.filaMax;
  }

  /* Canto ou estilo comentado: só vale na janela, do cobrador (ou de quem
     torce pro time dele, na coletiva). Antes disso é ignorado. */
  chute(p, canto, estilo, lista) {
    const c = this.cobranca;
    if (this.fase !== "janela" || !c) return;
    const doCobrador = c.cobrador.id === p.id;
    if (doCobrador) {
      if (canto && canto.lin !== null) c.lin = canto.lin;
      if (estilo || (canto && canto.cavadinha)) c.estilo = estilo || "cavadinha";
    }
    if (!c.coletiva) {
      if (!doCobrador || c.col !== null) return;
      c.col = canto && canto.col !== null ? canto.col : this.sortearColuna();
      this.fimFase = this.t;
      return;
    }
    if (p.time !== c.cobrador.time || !canto || canto.col === null) return;
    const peso = doCobrador ? this.cfg.coletiva.votoDoCobrador : 1;
    const antes = c.votantes.get(p.id);
    if (antes) c.votos[antes.col] -= antes.peso;
    c.votantes.set(p.id, { col: canto.col, peso });
    c.votos[canto.col] += peso;
    lista.push({ tipo: "voto", votos: { ...c.votos } });
  }

  curtida(quem, n = 1) {
    const antes = this.pressao;
    this.pressao = Math.min(1, antes + n / this.cfg.curtidasPorPressao);
    const lista = [{ tipo: "pressao", nivel: this.pressao }];
    if (antes < 1 && this.pressao >= 1) lista.push({ tipo: "pressaoCheia", nome: quem.nome || quem.id });
    return lista;
  }

  seguiu(quem) {
    const p = this.pessoa(quem);
    p.reforco = true;
    return [{ tipo: "reforco", id: p.id, nome: p.nome, time: p.time }];
  }

  compartilhou(quem) {
    const p = this.pessoa(quem);
    return [{ tipo: "compartilhou", id: p.id, nome: p.nome, time: p.time }];
  }

  faixaDe(moedas) {
    let i = -1;
    this.cfg.faixas.forEach((f, k) => { if (moedas >= f.moedas) i = k; });
    return i;
  }

  /* Time de menos pontos na tabela; empate desfeito no sorteio. */
  lanterna() {
    const linhas = [...this.tabela.values()];
    const menor = Math.min(...linhas.map(l => l.pontos));
    const empatados = linhas.filter(l => l.pontos === menor);
    return empatados[Math.min(empatados.length - 1, Math.floor(this.sorte() * empatados.length))].time;
  }

  /* `faixa` vem do ⚙ (o streamer escolheu o efeito desse presente); sem ela
     vale pelo valor. Cada pessoa guarda só o maior efeito pendente. */
  presente(quem, { nome = null, moedas = 0, quantidade = 1, faixa = null } = {}) {
    if (faixa === null) faixa = this.faixaDe(moedas);
    if (faixa < 0) return [];
    faixa = Math.min(EFEITOS.length - 1, faixa);
    const p = this.pessoa(quem);
    const lista = [];
    this.ultimoReal = this.t;
    if (!p.time) p.time = this.lanterna();
    p.pendente = Math.max(p.pendente, faixa);
    lista.push({ tipo: "presente", id: p.id, nome: p.nome, time: p.time, presente: nome, quantidade, faixa, efeito: EFEITOS[p.pendente] });
    this.entrarNaFila(p, lista, faixa >= 1);
    if (this.fase === "pausa") this.retomar(lista);
    return lista;
  }

  /* Toque do streamer: só o primeiro, e só enquanto está travando. */
  defender(col) {
    const c = this.cobranca;
    if (this.fase !== "trava" || !c || c.escolha !== null || !COLUNAS.includes(col)) return [];
    c.escolha = col;
    c.tocou = true;
    this.semToque = 0;
    const lista = [{ tipo: "travou" }];
    this.entrar("janela", lista);
    return lista;
  }

  /* ───────── tempo ───────── */

  passo(dt) {
    this.t += dt;
    const lista = [];
    while (this.recentes.length && this.recentes[0] < this.t - 60) this.recentes.shift();
    for (let i = 0; i < 8 && this.t >= this.fimFase; i++) this.avancar(lista);
    return lista;
  }

  avancar(lista) {
    switch (this.fase) {
      case "inicio": return this.proxima(lista);
      case "chamada": return this.entrar("trava", lista);
      case "trava":
        this.cobranca.escolha = 0;
        this.semToque++;
        return this.entrar("janela", lista);
      case "janela": return this.lance(lista);
      case "lance":
        if (this.placar.n >= this.cfg.cobrancasPorPartida) return this.fimDaPartida(lista);
        return this.proxima(lista);
      case "fim":
        this.novaPartida();
        return this.proxima(lista);
      default: this.fimFase = Infinity;
    }
  }

  querJogar() {
    return this.t - this.ultimoReal < this.cfg.pausa.semComentario || this.semToque < this.cfg.pausa.semToque;
  }

  retomar(lista) {
    this.fase = "inicio";
    this.proxima(lista);
  }

  proxima(lista) {
    if (!this.querJogar()) {
      this.fase = "pausa";
      this.fimFase = Infinity;
      this.cobranca = null;
      lista.push({ tipo: "pausa" });
      return;
    }
    const coletiva = this.fila.length >= this.cfg.coletiva.fila || this.recentes.length >= this.cfg.coletiva.comentariosPorMinuto;
    const item = this.fila.shift();
    const cobrador = item ? this.real(item.id) : this.daCasa();
    const sobPressao = this.pressao >= 1;
    if (sobPressao) this.pressao = 0;
    this.cobranca = {
      cobrador, coletiva: coletiva && !cobrador.casa, sobPressao, inicio: this.t,
      escolha: null, tocou: false, col: null, lin: null, estilo: null,
      votos: { "-1": 0, 0: 0, 1: 0 }, votantes: new Map(),
    };
    this.entrar("chamada", lista);
  }

  real(id) {
    const p = this.pessoas.get(id);
    return { id: p.id, nome: p.nome, time: p.time, numero: p.numero, casa: false };
  }

  /* Fila vazia: bate o "Camisa N" do time mais comentado da live. */
  daCasa() {
    let time = null, mais = 0;
    for (const [id, n] of this.casaCitada) if (n > mais) { mais = n; time = id; }
    if (!time) {
      const total = this.cfg.times.reduce((s, t) => s + (t.peso || 1), 0);
      let r = this.sorte() * total;
      time = this.cfg.times.find(t => (r -= t.peso || 1) <= 0)?.id || this.cfg.times[0].id;
    }
    const numero = 2 + Math.floor(this.sorte() * 98);
    return { id: `casa-${numero}`, nome: `Camisa ${numero}`, time, numero, casa: true };
  }

  entrar(fase, lista) {
    const c = this.cobranca;
    const tp = this.cfg.tempos;
    const dura = {
      chamada: tp.chamada,
      trava: c && c.sobPressao ? tp.travaPressao : tp.trava,
      janela: c && c.cobrador.casa ? tp.janelaCasa : tp.janela,
      lance: tp.lance,
      fim: tp.fim,
    }[fase];
    this.fase = fase;
    this.fimFase = this.t + dura;
    lista.push({
      tipo: "fase", fase, dura,
      cobrador: c ? c.cobrador : null, coletiva: c ? c.coletiva : false, sobPressao: c ? c.sobPressao : false,
      n: this.placar.n + 1, partida: this.numero,
    });
  }

  sortearColuna() { return COLUNAS[Math.min(2, Math.floor(this.sorte() * 3))]; }

  colunaDaVotacao(c) {
    const max = Math.max(...COLUNAS.map(k => c.votos[k]));
    if (max <= 0) return null;
    const empatadas = COLUNAS.filter(k => c.votos[k] === max);
    return empatadas[Math.min(empatadas.length - 1, Math.floor(this.sorte() * empatadas.length))];
  }

  /* Resultado do chute contra o lado escolhido pelo goleiro. */
  resolver({ col, estilo, efeito, reforco }, mergulho) {
    if (GARANTIDO.has(efeito)) return "gol";
    const ch = this.cfg.chances;
    const est = ch[estilo] || ch.normal;
    if (!reforco && this.sorte() < est.fora) return this.sorte() < 0.5 ? "trave" : "fora";
    if (efeito === "frango") return "gol";
    if (col !== mergulho) return "gol";
    if (estilo === "cavadinha") return "defesa";
    if (this.sorte() < est.golMesmoLado) return "gol";
    if (efeito === "curva" && this.sorte() < ch.curva) return "gol";
    return "defesa";
  }

  lance(lista) {
    const c = this.cobranca;
    const quem = c.cobrador.casa ? null : this.pessoas.get(c.cobrador.id);
    let col = c.coletiva ? this.colunaDaVotacao(c) : c.col;
    if (c.estilo === "cavadinha") col = 0;
    if (col === null) col = this.sortearColuna();
    const lin = c.lin !== null ? c.lin : (this.sorte() < 0.5 ? 0 : 1);
    const efeito = quem && quem.pendente >= 0 ? EFEITOS[quem.pendente] : null;
    const reforco = !!(quem && quem.reforco);
    if (quem) { quem.pendente = -1; quem.reforco = false; }

    const resultado = this.resolver({ col, estilo: c.estilo, efeito, reforco }, c.escolha);
    const gol = resultado === "gol";
    const pl = this.placar;
    pl.n++;
    if (gol) pl.chat++; else pl.goleiro++;
    pl.serie.push(gol ? "gol" : "salvou");

    if (gol) this.muralha.atual = 0;
    else this.muralha.recorde = Math.max(this.muralha.recorde, ++this.muralha.atual);

    if (!c.cobrador.casa) {
      const linha = this.tabela.get(c.cobrador.time);
      if (linha) {
        linha.pontos += { gol: 3, defesa: 1 }[resultado] || 0;
        if (gol) linha.gols++;
      }
      if (gol) {
        const a = this.artilheiros.get(c.cobrador.id) || { id: c.cobrador.id, nome: c.cobrador.nome, time: c.cobrador.time, gols: 0 };
        a.gols++;
        this.artilheiros.set(c.cobrador.id, a);
      }
    }
    if (c.coletiva) this.limparFila(c.inicio);

    this.entrar("lance", lista);
    lista.push({
      tipo: "lance", cobrador: c.cobrador, coletiva: c.coletiva, resultado, efeito, reforco,
      estilo: c.estilo, alvo: { col, lin }, mergulho: { col: c.escolha, lin: c.escolha === col ? lin : 0 },
      muralha: this.muralha.atual,
    });
    lista.push({ tipo: "pontos", goleiro: pl.goleiro, chat: pl.chat, n: pl.n, serie: [...pl.serie] });
  }

  /* Quem passou várias coletivas na fila sem comentar sai dela. */
  limparFila(inicio) {
    for (const item of this.fila) if (item.ultimo < inicio) item.parado++;
    this.fila = this.fila.filter(item => item.parado < this.cfg.coletiva.saiDepoisDe);
  }

  fimDaPartida(lista) {
    const pl = this.placar;
    lista.push({ tipo: "fimPartida", goleiro: pl.goleiro, chat: pl.chat, venceu: pl.goleiro >= pl.chat ? "goleiro" : "chat", partida: this.numero });
    this.cobranca = null;
    this.entrar("fim", lista);
  }

  /* ───────── rankings ───────── */

  rankingTabela() {
    return [...this.tabela.values()].filter(l => l.pontos > 0 || l.gols > 0)
      .sort((a, b) => b.pontos - a.pontos || b.gols - a.gols);
  }

  rankingArtilheiros(n = 5) {
    return [...this.artilheiros.values()].sort((a, b) => b.gols - a.gols).slice(0, n);
  }

  torcidaMaisPresente() {
    const conta = new Map();
    for (const p of this.pessoas.values()) if (p.time) conta.set(p.time, (conta.get(p.time) || 0) + 1);
    const [time, pessoas] = [...conta].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    return time ? { time, pessoas } : null;
  }

  proximos(n = 5) {
    return this.fila.slice(0, n).map(x => this.real(x.id));
  }

  resta() { return Math.max(0, this.fimFase - this.t); }
}

const PESO_COR2 = { liso: 0, listras: 0.5, horiz: 0.5, faixa: 0.2, diagonal: 0.2, mangas: 0.2 };
const PARECIDAS = 110;

function corDaCamisa(k) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const p = PESO_COR2[k.padrao] ?? 0.3;
  const a = rgb(k.cor), b = rgb(k.cor2);
  return a.map((v, i) => v * (1 - p) + b[i] * p);
}

function camisasParecidas(k1, k2) {
  const a = corDaCamisa(k1), b = corDaCamisa(k2);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < PARECIDAS;
}

/* Camisa de cada lado. O segundo time troca primeiro; se a reserva dele
   também bater, troca o primeiro. */
function uniformes(a, b) {
  const kit = t => ({ cor: t.cor, cor2: t.cor2, calcao: t.calcao, padrao: t.padrao });
  const reserva = t => (t.reserva ? { ...kit(t), ...t.reserva } : kit(t));
  if (!camisasParecidas(a, b)) return [kit(a), kit(b)];
  if (!camisasParecidas(a, reserva(b))) return [kit(a), reserva(b)];
  if (!camisasParecidas(reserva(a), b)) return [reserva(a), kit(b)];
  return [kit(a), reserva(b)];
}

if (typeof module !== "undefined") module.exports = { Partida, normalizar, reconhecerTime, lerCanto, lerEstilo, numeroDe, EFEITOS, uniformes };
