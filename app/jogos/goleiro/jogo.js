/* Liga as peças: live (comum/live.js) → Partida (regras.js) → cena, HUD e
   som, mais o toque do streamer e as teclas de teste. O que acontece em
   sequência (bola na rede, grito, tabela) anda no relógio da partida, então
   a pausa segura tudo junto. */
"use strict";

const { chave, config, opcoes } = Config.carregar();
config.pastaSom = "../penaltis/";
const W = 1080;
const URL_JOGO = new URLSearchParams(location.search);

const CHAT_DEMO = [
  "boa noite live", "kkkkkk", "kkkkkkkkk", "pega goleiro", "aí sim", "eita", "que isso",
  "cheguei", "bora", "uuuuh", "nãooo", "🔥🔥🔥", "vai que é tua", "frango kkk", "que defesa",
];
const CANTOS_DEMO = ["esquerda", "direita", "meio", "esquerda alto", "direita rasteiro", "bomba na direita", "colocado esquerda", "cavadinha"];

const DICAS = [
  "Comente a sigla do seu time pra entrar na fila",
  "Na sua vez, comente esquerda, meio ou direita",
  "Bomba, colocado ou cavadinha também valem",
  "Curtidas enchem a pressão da torcida",
];

const LETREIRO = {
  curva: "bola com efeito no próximo chute",
  frango: "o goleiro vai escorregar no próximo chute",
  fogo: "chute de fogo no próximo chute",
  placa: "gol de placa no próximo chute",
};

/* Sorteio com semente (mulberry32): ?semente= repete a mesma partida. */
function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function encurtar(s, n) {
  s = String(s || "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

const qualquer = lista => lista[Math.floor(Math.random() * lista.length)];

/* Momento do narrador sem fala própria gerada usa a do Pênaltis (mesma voz)
   que serve no lugar. */
const RESERVA = {
  prepara: "prepara", ultima: "decisiva", gol: "gol", defesa: "defesa", muralha: "defesa", trave: "trave", fora: "fora",
  frango: "frango", fogo: "fogo", placa: "placa", cavadinha: "cavadinha", pressao: "pressao",
  venceu: "campeao", perdeu: "campeao", ocioso: "ocioso",
};

function falasDoNarrador() {
  const proprias = (window.GOLEIRO_FALAS || []).map(f => ({ ...f, voz: `audio/voz/${f.id}.mp3` }));
  const tem = new Set(proprias.map(f => f.momento));
  const emprestadas = Object.entries(RESERVA).filter(([m]) => !tem.has(m)).flatMap(([momento, origem]) =>
    (window.PENALTIS_FALAS || []).filter(f => f.momento === origem && !f.time).map(f => ({ ...f, momento })));
  return [...proprias, ...emprestadas];
}

/* Cada pessoa da plateia falsa torce por um time fixo. O canto na hora do
   chute quem manda é o `Jogo.demoChute`, como faria um cobrador de verdade. */
function ladosDaDemo(times) {
  const lados = [];
  for (const t of times) {
    const ap = t.apelidos[0];
    const frases = [t.nome, ...t.apelidos, `vamo ${ap}`, `${ap} ${ap}`, `${ap} ${qualquer(CANTOS_DEMO)}`];
    for (let i = 0; i < Math.max(1, Math.round(t.peso / 2)); i++) lados.push({ comentarios: frases });
  }
  return lados;
}

const Jogo = {
  pausado: false,
  agenda: [],
  vezQuadro: 0,
  dicaEm: 0,
  dicaN: 0,
  ultimoAnuncio: new Map(),

  iniciar() {
    config.falas = falasDoNarrador();
    Som.aplicar(config);
    this.palco = document.getElementById("palco");
    const aleatorio = opcoes.semente != null ? sorteio(opcoes.semente + 1) : Math.random;
    this.partida = new Partida(config, aleatorio);
    this.times = new Map(config.times.map(t => [t.id, t]));
    this.auto = URL_JOGO.get("auto") === "1";

    Cena.montar(document.getElementById("campo"), config);
    Hud.montar(this.palco, config);
    Painel.montar(chave, config);
    this.configurar = montarConfigurar({
      jogo: "goleiro",
      opcoes: () => config.faixas.map(f => f.nome),
      testar: presente => this.presenteTeste(presente),
      avancado: () => Painel.alternar(true),
      regras: [
        "O streamer é o goleiro: toca no lado do gol onde vai pular, e o chat não vê.",
        "Comentou o time: entra na fila e bate com o @ na camisa. Na sua vez, comente esquerda, meio ou direita.",
        "Com muita gente, a torcida do time vota o canto junto com o cobrador.",
        "Curtidas enchem a pressão: o goleiro tem menos tempo pra escolher. Quem segue não chuta pra fora.",
        "Presente vira efeito no próximo chute de quem mandou.",
      ],
      efeitos: () => [
        "bola com efeito: vale gol metade das vezes mesmo se o goleiro acertar o lado",
        "fura a fila e bate com efeito",
        "o goleiro escorrega: gol se o chute for no alvo",
        "chute de fogo, gol garantido",
        "gol de placa em câmera lenta",
      ],
    });
    this.aplicarFormato(true);

    addEventListener("resize", () => this.aplicarFormato());
    addEventListener("keydown", e => this.tecla(e));
    this.palco.querySelector(".trave").addEventListener("pointerdown", e => {
      const zona = e.target.closest(".zona");
      if (!zona) return;
      e.preventDefault();
      this.defender(Number(zona.dataset.col));
    });

    this.live = conectarLive({
      demo: { ligado: false, comentarios: CHAT_DEMO, lados: ladosDaDemo(config.times), ...config.demo },
      aoEvento: ev => this.receber(ev),
    });
    Hud.placar(0, 0, 1, [], null);
    Hud.dica(DICAS[0]);

    let antes = performance.now();
    const quadro = () => {
      const ms = performance.now();
      const dt = Math.min(0.5, Math.max(0, ms - antes) / 1000);
      antes = ms;
      this.quadro(dt, ms / 1000);
      requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  },

  /* Celular mais comprido que 9:16 (até 9:21): o palco cresce pra baixo em
     vez de sobrar faixa preta. */
  aplicarFormato(primeira = false) {
    const H = innerWidth && innerHeight ? Math.min(2520, Math.max(1920, Math.round(W * innerHeight / innerWidth))) : 1920;
    if (H !== this.altura || primeira) {
      this.altura = H;
      this.palco.style.height = `${H}px`;
      Cena.aplicarFormato(W, H);
    }
    const s = Math.min(innerWidth / W, innerHeight / H);
    this.palco.style.transform = `translate(${(innerWidth - W * s) / 2}px, ${(innerHeight - H * s) / 2}px) scale(${s})`;
  },

  time(id) { return id === config.streamer.id ? config.streamer : this.times.get(id) || null; },
  nomeTime(id) { const t = this.time(id); return t ? t.nome : ""; },
  arroba(c) { return c.casa ? c.nome : `@${encurtar(c.nome, 18)}`; },

  /* ───────── live ───────── */

  receber(ev) {
    const p = this.partida;
    const quem = ev.usuario;
    if (ev.tipo === "comentario") this.contar(p.comentario(quem, ev.texto));
    else if (ev.tipo === "curtida") this.contar(p.curtida(quem, ev.curtidas));
    else if (ev.tipo === "seguiu") this.contar(p.seguiu(quem));
    else if (ev.tipo === "compartilhou") this.contar(p.compartilhou(quem));
    else if (ev.tipo === "presente") {
      const pr = ev.presente;
      const faixa = this.configurar.faixa(pr.nome, pr.moedas);
      this.contar(p.presente(quem, { nome: pr.nome, moedas: pr.total, quantidade: pr.quantidade, faixa }));
    }
  },

  defender(col) {
    this.contar(this.partida.defender(col));
  },

  contar(lista) {
    for (const a of lista) {
      switch (a.tipo) {
        case "fase": this.fase(a); break;
        case "travou":
          Hud.botoes("travado");
          Som.bip(true);
          break;
        case "voto": Hud.votos(a.votos, this.partida.cobranca.cobrador.time); break;
        case "lance": this.lance(a); break;
        case "pontos": this.pontos = a; break;
        case "fimPartida": this.fimPartida(a); break;
        case "pausa": this.pausa(); break;
        case "entrouFila":
          Cena.festa(a.time, 0.5);
          if (Math.random() < 0.4) Som.bip(false);
          break;
        case "furouFila": this.anunciar(`@${encurtar(a.nome, 16)} furou a fila`, a.id + "fura"); break;
        case "pressaoCheia":
          this.anunciar("Pressão máxima: o goleiro vai ter menos tempo", "pressao");
          Som.onda();
          Som.falar("pressao");
          break;
        case "reforco":
          this.anunciar(`Chegou reforço: @${encurtar(a.nome, 16)} não chuta pra fora`, a.id + "reforco");
          Cena.confete(a.time, 24);
          Som.tocar("confete", { volume: 0.5 });
          break;
        case "compartilhou":
          this.anunciar(`@${encurtar(a.nome, 16)} chamou a galera`, a.id + "comp");
          Cena.confete(a.time, 30);
          Som.tocar("confete", { volume: 0.6 });
          break;
        case "presente": this.presente(a); break;
      }
    }
  },

  /* O mesmo aviso não se repete em menos de 8 s (combo de rosas). */
  anunciar(texto, chaveAviso) {
    const t = this.partida.t;
    if (t - (this.ultimoAnuncio.get(chaveAviso) ?? -99) < 8) return;
    this.ultimoAnuncio.set(chaveAviso, t);
    Hud.anuncio(texto, t);
  },

  presente(a) {
    Som.subida(a.faixa);
    Cena.festa(a.time, 0.5 + a.faixa * 0.12);
    Cena.confete(a.time, 14 + a.faixa * 12);
    this.anunciar(`@${encurtar(a.nome, 16)}: ${LETREIRO[a.efeito]}`, a.id + a.efeito);
    if (a.faixa >= 3) {
      Som.tocar(a.faixa === 4 ? "fanfarra" : "jato", { volume: 0.6 });
      Som.onda();
    }
    if (a.faixa === 4) Cena.fogos(4);
  },

  fase(a) {
    const c = a.cobrador;
    if (a.fase === "chamada") this.chamada(a);
    else if (a.fase === "trava") {
      Hud.semQuadro();
      Hud.cobrador({ nome: this.arroba(c), time: c.time, numero: c.numero, casa: c.casa });
      Hud.botoes("livre");
      Hud.dica("Toque onde vai pular. O chat não vê");
      this.ordem("goleiro", a.sobPressao ? "Sob pressão: escolha o lado rápido" : "Goleiro escolhendo o lado", a.dura);
      Som.tocar("rufar", { volume: 0.4, taxa: 1.5 });
      if (this.auto && Math.random() < 0.9) this.depois(0.5 + Math.random() * (a.dura - 0.8), () => this.defender(qualquer([-1, 0, 1])));
    } else if (a.fase === "janela") {
      Hud.botoes("travado");
      if (a.coletiva) {
        this.ordem("chat", `Torcida do ${this.nomeTime(c.time)}: comente esquerda, meio ou direita`, a.dura, c.time);
        Hud.votos({ "-1": 0, 0: 0, 1: 0 }, c.time);
        Hud.dica(`O voto de ${this.arroba(c)} vale 3`);
        Som.falar("coletiva");
      } else if (c.casa) {
        this.ordem("chat", `${c.nome} vai bater`, a.dura, c.time);
        Hud.dica(DICAS[0]);
      } else {
        this.ordem("chat", `${this.arroba(c)}, comente esquerda, meio ou direita`, a.dura, c.time);
        Hud.dica(DICAS[3]);
      }
      if (this.live.modo === "demo") this.demoChute(a);
    }
  },

  chamada(a) {
    const c = a.cobrador;
    Hud.semResultado();
    Hud.semFim();
    Hud.convite(false);
    Hud.votos(null, c.time);
    Hud.botoes("espera");
    Hud.dica(DICAS[this.dicaN++ % DICAS.length]);
    Cena.ocioso(false);
    if (this.timeCena !== c.time) {
      this.timeCena = c.time;
      Cena.classico(this.time(c.time), config.streamer);
    }
    const p = this.partida.pessoas.get(c.id);
    Cena.batedor({
      time: c.time, rival: config.streamer.id, batedor: { nome: c.casa ? "" : c.nome, numero: c.numero },
      efeito: p && p.pendente >= 0 ? EFEITOS[p.pendente] : null,
    });
    const pl = this.partida.placar;
    Hud.placar(pl.goleiro, pl.chat, a.n, pl.serie, c.time);
    /* Com a tabela ou a fila na tela, o cobrador só aparece na trava. */
    if (this.palco.querySelector(".quadro").hidden) {
      Hud.cobrador({ nome: this.arroba(c), time: c.time, numero: c.numero, casa: c.casa });
      this.ordem("goleiro", a.n === config.cobrancasPorPartida ? "Última cobrança da partida" : `Cobrança ${a.n} de ${config.cobrancasPorPartida}`, a.dura);
    } else Hud.semCobrador();
    Som.tocar("apito", { volume: 0.5, taxa: 1.15 });
    if (a.n === 1) Som.falar("inicio");
    else if (a.n === config.cobrancasPorPartida) Som.falar("ultima");
    else if (Math.random() < 0.4) Som.falar("prepara");
  },

  ordem(quem, texto, total, time = null) {
    this.ordemAtual = { quem, texto, total, time };
    Hud.ordem(quem, texto, total, total, time);
  },

  lance(a) {
    const c = a.cobrador;
    this.ordemAtual = null;
    Hud.semOrdem();
    Hud.botoes({ revelar: a.mergulho.col });
    const ev = {
      time: c.time, rival: config.streamer.id, alvo: a.alvo, mergulho: a.mergulho, resultado: a.resultado,
      efeito: a.efeito, cavadinha: a.estilo === "cavadinha", frango: a.efeito === "frango" && a.resultado === "gol",
    };
    Cena.chute(ev);
    Som.tocar("chute", { volume: 0.9 });
    if (a.efeito === "fogo") Som.tocar("jato", { volume: 0.5, taxa: 1.3 });
    const quando = Cena.tempoAteOResultado(ev);

    this.depois(quando, () => {
      const pts = this.pontos;
      if (pts) Hud.placar(pts.goleiro, pts.chat, pts.n, pts.serie, c.time);
      Hud.semCobrador();
      if (a.resultado === "gol") {
        Som.tocar("rede");
        Som.tocar("torcida-forte", { volume: 0.8 });
        Som.onda();
        const legenda = c.casa ? c.nome : `${this.arroba(c)}, +3 pro ${this.nomeTime(c.time)}`;
        Hud.resultado("gol", ev.frango ? `Frango! ${legenda}` : legenda, c.time);
        Cena.festa(c.time, 1);
        const fala = ev.frango ? "frango" : { fogo: "fogo", placa: "placa" }[a.efeito] || (ev.cavadinha ? "cavadinha" : "gol");
        Som.falar(fala);
        if (ev.frango) Som.tocar("escorregao", { volume: 0.7 });
        if (a.efeito === "placa") {
          Som.tocar("fogos");
          Som.tocar("fanfarra", { volume: 0.7 });
          Cena.fogos(4);
        }
      } else if (a.resultado === "defesa") {
        Som.tocar("luva");
        Som.tocar("torcida-forte", { volume: 0.55 });
        Som.onda();
        Hud.resultado("defesa", a.muralha >= 3 ? `${a.muralha} cobranças sem sofrer gol` : "", c.time);
        Cena.festa(config.streamer.id, 1);
        Som.falar(a.muralha >= 3 ? "muralha" : "defesa");
      } else {
        if (a.resultado === "trave") Som.tocar("trave", { volume: 0.8 });
        Som.tocar("uuh", { volume: 0.8 });
        Hud.resultado(a.resultado, "", c.time);
        Som.falar(a.resultado);
      }
    });
    this.depois(quando + 2.6, () => {
      if (this.partida.fase !== "lance") return;
      Hud.semResultado();
      this.mostrarQuadro();
    });
  },

  /* Entre cobranças o painel de cima alterna tabela e próximos da fila. */
  mostrarQuadro() {
    const p = this.partida;
    const tabela = p.rankingTabela().slice(0, 5);
    const fila = p.proximos(5);
    const vez = this.vezQuadro++ % 2;
    if (tabela.length && (vez === 0 || !fila.length)) {
      Hud.quadro("Tabela das torcidas", config.subtitulo, ["Gols", "Pts"],
        tabela.map(l => ({ time: l.time, rotulo: this.nomeTime(l.time), extra: l.gols, valor: l.pontos })));
    } else if (fila.length) {
      Hud.quadro("Próximos cobradores", `${p.fila.length} na fila`, ["", "Time"],
        fila.map(c => ({ time: c.time, rotulo: `@${encurtar(c.nome, 18)}`, valor: (this.time(c.time) || {}).sigla || "" })));
    }
  },

  fimPartida(a) {
    const p = this.partida;
    const vencedor = a.venceu === "goleiro" ? config.streamer.id : this.timeCena;
    this.depois(1.2, () => {
      Hud.semResultado();
      Hud.semQuadro();
      Hud.semCobrador();
      Hud.botoes("espera");
      Hud.votos(null, null);
      const destaques = [];
      const art = p.rankingArtilheiros(1)[0];
      if (art) destaques.push({ titulo: "Artilheiro da live", nome: `@${encurtar(art.nome, 16)}`, valor: `${art.gols} ${art.gols === 1 ? "gol" : "gols"}` });
      if (p.muralha.recorde) destaques.push({ titulo: "Maior sequência do goleiro", nome: `${p.muralha.recorde} ${p.muralha.recorde === 1 ? "cobrança" : "cobranças"}`, valor: "sem sofrer gol" });
      const torcida = p.torcidaMaisPresente();
      if (torcida) destaques.push({ titulo: "Torcida mais presente", nome: this.nomeTime(torcida.time), valor: `${torcida.pessoas} ${torcida.pessoas === 1 ? "pessoa" : "pessoas"}` });
      Hud.fim(a.goleiro, a.chat, destaques);
      Cena.fim({ vencedor, perdedor: vencedor === config.streamer.id ? this.timeCena : config.streamer.id });
      Som.tocar("apito");
      Som.tocar("fogos");
      Som.tocar("torcida-forte");
      Som.onda();
      Som.falar(a.venceu === "goleiro" ? "venceu" : "perdeu");
    });
    this.depois(2.8, () => Som.tocar("fanfarra", { volume: 0.7 }));
  },

  pausa() {
    this.ordemAtual = null;
    Hud.semCobrador();
    Hud.semResultado();
    Hud.semQuadro();
    Hud.botoes("espera");
    Hud.votos(null, null);
    Hud.convite(true);
    Hud.dica("");
    Cena.ocioso(true);
    Som.falar("ocioso");
  },

  /* ───────── demonstração ───────── */

  /* O cobrador da plateia falsa pede o canto uns segundos depois de abrir a
     janela; na coletiva, a torcida do time vota junto. */
  demoChute(a) {
    const c = a.cobrador;
    if (c.casa) return;
    const p = this.partida;
    const pedir = (id, nome, seg) => this.depois(seg, () => {
      if (p.fase === "janela") this.live.simular({ tipo: "comentario", usuario: { id, nome }, texto: qualquer(CANTOS_DEMO), simulado: true });
    });
    if (c.id.startsWith("demo")) pedir(c.id, c.nome, 1.5 + Math.random() * 3.5);
    if (a.coletiva) {
      const torcida = [...p.pessoas.values()].filter(x => x.time === c.time && x.id !== c.id && x.id.startsWith("demo"));
      for (const x of torcida.slice(0, 20)) pedir(x.id, x.nome, 0.8 + Math.random() * 5.5);
    }
  },

  /* ───────── relógio ───────── */

  depois(seg, f) {
    this.agenda.push({ em: this.partida.t + seg, f });
  },

  quadro(dt, agora) {
    const p = this.partida;
    const dtJogo = this.pausado ? 0 : dt;
    this.contar(p.passo(dtJogo));
    if (this.agenda.length) {
      const prontos = this.agenda.filter(x => x.em <= p.t);
      this.agenda = this.agenda.filter(x => x.em > p.t);
      for (const x of prontos) x.f();
    }
    const o = this.ordemAtual;
    if (o) Hud.ordem(o.quem, o.texto, p.resta(), o.total, o.time);
    Hud.pressao(p.pressao);
    Hud.tique(p.t);
    const pressao = this.timeCena ? { [this.timeCena]: p.pressao } : null;
    Cena.quadro(Math.min(0.05, dtJogo), agora, { fase: p.fase, pressao });
  },

  /* ───────── teclas e testes ───────── */

  testeId: 0,
  testador() {
    const ids = ["teste.ana", "teste.beto", "teste.cida", "teste.dudu", "teste.edu", "teste.fefe"];
    return { id: ids[this.testeId++ % ids.length], nome: nomeDeTeste() };
  },

  presenteTeste(presente) {
    const usuario = this.testador();
    this.live.simular({ tipo: "comentario", usuario, texto: qualquer(config.times).apelidos[0] });
    this.live.simular({ tipo: "presente", usuario, presente });
  },

  /* Setas ou A/S/D (W também é meio) escolhem o lado do goleiro. */
  tecla(e) {
    if (Painel.aberto()) {
      if (e.key === "Escape") Painel.alternar(false);
      return;
    }
    if (e.target.closest && e.target.closest("input, select, textarea")) return;
    if (e.key.toLowerCase() === "p") { e.preventDefault(); Painel.alternar(true); return; }
    const lado = { arrowleft: -1, a: -1, arrowdown: 0, arrowup: 0, s: 0, w: 0, arrowright: 1, d: 1 }[e.key.toLowerCase()];
    if (lado !== undefined) {
      e.preventDefault();
      if (!e.repeat) this.defender(lado);
      return;
    }
    const digito = /^Digit([1-5])$/.exec(e.code);
    if (digito) {
      const m = config.faixas[Number(digito[1]) - 1].moedas;
      this.presenteTeste({ nome: "Rose", moedas: m, quantidade: 1, total: m });
      return;
    }
    const k = e.key.toLowerCase();
    if (e.key === "Enter") { this.pausado = !this.pausado; this.palco.querySelector(".pausa").hidden = !this.pausado; }
    else if (k === "m") Som.alternar();
    else if (k === "l") this.live.ligarDemo();
    else if (k === "f") {
      const nome = "fã" + Math.floor(Math.random() * 400);
      this.live.simular({ tipo: "seguiu", usuario: { id: nome, nome } });
    } else if (k === "c") this.live.simular({ tipo: "curtida", usuario: { id: "teste.curtida", nome: "curtida" }, curtidas: 40 });
    else if (k === "t") {
      for (let i = 0; i < 10; i++) {
        const nome = "espectador" + Math.floor(Math.random() * 400);
        this.live.simular({ tipo: "comentario", usuario: { id: nome, nome }, texto: qualquer(config.times).apelidos[0] });
      }
    }
  },
};

document.fonts.load('italic 800 40px "Barlow Condensed"').catch(() => {}).finally(() => {
  Jogo.iniciar();
  window.Jogo = Jogo;
});
