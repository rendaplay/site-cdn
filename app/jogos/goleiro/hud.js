/* Tudo que é DOM por cima da cena: placar, cobrador da vez, a ordem do
   momento, o gol de baixo (controle do streamer, votação e pressão), tabela,
   convite, resultado e fim de partida. Não decide nada: só desenha o que o
   jogo manda. */
"use strict";

const Hud = (() => {
  const ROTULOS = { "-1": "Esquerda", 0: "Meio", 1: "Direita" };

  function escapar(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function luminancia(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /* Letra preta em cor clara (camisa branca, amarela), branca no resto. */
  function textoSobre(hex) { return luminancia(hex) > 0.4 ? "#000" : "#fff"; }

  return {
    montar(palco, cfg) {
      this.cfg = cfg;
      this.times = new Map(cfg.times.map(t => [t.id, t]));
      const pegar = s => palco.querySelector(s);
      this.e = {
        placar: pegar(".placar"), cobrador: pegar(".cobrador"), ordem: pegar(".ordem"), quadro: pegar(".quadro"),
        convite: pegar(".convite"), resultado: pegar(".resultado"), fim: pegar(".fim"), trave: pegar(".trave"), dica: pegar(".dica"),
      };

      this.e.placar.innerHTML = `
        <div class="linha">
          <div class="lado goleiro"><span>Goleiro</span><b class="pontos">0</b></div>
          <div class="meio"><b class="n">1</b>de ${cfg.cobrancasPorPartida}</div>
          <div class="lado chat"><b class="pontos">0</b><span>Chat</span></div>
        </div>
        <ol class="marcas">${"<li></li>".repeat(cfg.cobrancasPorPartida)}</ol>`;

      this.e.trave.innerHTML = `
        <div class="travessao"><i></i><span>Pressão da torcida</span></div>
        <div class="poste e"></div><div class="poste d"></div>
        <div class="zonas">${[-1, 0, 1].map(c =>
          `<button type="button" class="zona" data-col="${c}"><i class="enche"></i><span class="rotulo">${ROTULOS[c]}</span><span class="votos"></span></button>`).join("")}</div>
        <div class="aviso" hidden></div>`;
    },

    time(id) { return id === this.cfg.streamer.id ? this.cfg.streamer : this.times.get(id) || null; },
    /* Time de camisa preta (Botafogo, Atlético) pinta com a segunda cor, senão
       o lado do chat some no preto do goleiro. */
    cores(e, id) {
      const t = this.time(id);
      let [c1, c2] = t ? [t.cor, t.cor2] : ["#888", "#444"];
      if (luminancia(c1) < 0.02 && luminancia(c2) > luminancia(c1)) [c1, c2] = [c2, c1];
      e.style.setProperty("--c1", c1);
      e.style.setProperty("--c2", c2);
      e.style.setProperty("--cor-texto", textoSobre(c1));
    },
    listra(id) {
      const t = this.time(id);
      return t ? `<i class="listra" style="--c1:${t.cor};--c2:${t.cor2}"></i>` : "";
    },

    /* serie: "salvou" | "gol" | null por cobrança; time pinta o lado do chat. */
    placar(goleiro, chat, n, serie = [], time = null) {
      const p = this.e.placar;
      p.hidden = false;
      this.cores(p, time);
      for (const [sel, v] of [[".goleiro .pontos", goleiro], [".chat .pontos", chat]]) {
        const b = p.querySelector(sel);
        if (b.textContent !== String(v)) {
          b.textContent = v;
          b.classList.remove("pulou"); void b.offsetWidth; b.classList.add("pulou");
        }
      }
      p.querySelector(".n").textContent = n;
      p.querySelectorAll(".marcas li").forEach((li, i) => { li.className = serie[i] || (i === n - 1 ? "agora" : ""); });
    },

    cobrador({ nome, time, numero, casa }) {
      const c = this.e.cobrador;
      const t = this.time(time);
      this.cores(c, time);
      c.hidden = false;
      c.innerHTML = `
        <div class="nome"><b class="num">${numero}</b><div class="arroba"><span>${escapar(nome)}</span></div></div>
        <div class="time">${this.listra(time)}${escapar(t ? t.nome : "")}${casa ? ", cobrador da casa" : ""}</div>`;
    },
    semCobrador() { this.e.cobrador.hidden = true; this.e.ordem.hidden = true; },

    /* quem: "goleiro" | "chat"; resta/total em segundos. */
    ordem(quem, texto, resta, total, time = null) {
      const o = this.e.ordem;
      const chave = `${quem}|${texto}|${time}`;
      if (o.hidden || this.ordemAtual !== chave) {
        this.ordemAtual = chave;
        o.hidden = false;
        o.className = "ordem " + quem;
        this.cores(o, time);
        o.innerHTML = `<div class="texto">${escapar(texto)}</div><div class="tempo"><i></i></div>`;
      }
      const barra = o.querySelector(".tempo");
      barra.classList.toggle("acabando", resta <= 2);
      barra.firstChild.style.width = `${Math.max(0, 100 * resta / total)}%`;
    },
    semOrdem() { this.e.ordem.hidden = true; },

    /* estado: "espera" | "livre" | "travado" | {revelar: col}. */
    botoes(estado) {
      const tr = this.e.trave;
      const revelar = typeof estado === "object" ? estado.revelar : null;
      tr.classList.remove("espera", "livre", "travado", "revelado");
      tr.classList.add(revelar === null ? estado : "revelado");
      tr.querySelectorAll(".zona").forEach(z => z.classList.toggle("escolhida", Number(z.dataset.col) === revelar));
      const aviso = tr.querySelector(".aviso");
      aviso.hidden = estado !== "travado" || tr.classList.contains("votando");
      aviso.textContent = "Lado escolhido. O chat não vê";
    },

    /* votos: {"-1": n, "0": n, "1": n} ou null; time pinta o enchimento. */
    votos(votos, time) {
      const tr = this.e.trave;
      tr.classList.toggle("votando", !!votos);
      this.cores(tr, time);
      const total = votos ? Math.max(1, votos[-1] + votos[0] + votos[1]) : 1;
      tr.querySelectorAll(".zona").forEach(z => {
        const v = votos ? votos[z.dataset.col] : 0;
        z.querySelector(".enche").style.height = `${100 * v / total}%`;
        z.querySelector(".votos").textContent = votos ? `${v} votos` : "";
      });
      if (votos) tr.querySelector(".aviso").hidden = true;
    },

    pressao(nivel) {
      const tr = this.e.trave;
      const barra = tr.querySelector(".travessao");
      barra.querySelector("i").style.width = `${Math.round(100 * Math.min(1, nivel))}%`;
      barra.classList.toggle("cheia", nivel >= 1);
      tr.classList.toggle("pressionado", nivel >= 1);
      barra.querySelector("span").textContent = nivel >= 1 ? "Pressão máxima: o goleiro tem menos tempo" : "Pressão da torcida";
    },

    dica(texto) {
      this.dicaBase = texto;
      if (!this.anuncioAte) this.e.dica.textContent = texto;
    },

    /* Aviso curto no lugar da dica (reforço, presente, pressão); `agora` em
       segundos, a dica volta sozinha pelo `tique`. */
    anuncio(texto, agora, dura = 3.5) {
      this.anuncioAte = agora + dura;
      this.e.dica.textContent = texto;
      this.e.dica.classList.add("anuncio");
    },
    tique(agora) {
      if (this.anuncioAte && agora >= this.anuncioAte) {
        this.anuncioAte = 0;
        this.e.dica.classList.remove("anuncio");
        this.e.dica.textContent = this.dicaBase || "";
      }
    },

    /* linhas: [{time, rotulo, valor, extra}]; colunas: [extra, valor]. */
    quadro(titulo, lado, colunas, linhas) {
      const q = this.e.quadro;
      q.hidden = false;
      q.innerHTML = `
        <div class="cabeca"><h2>${escapar(titulo)}</h2><span>${escapar(lado)}</span></div>
        <div class="tabela">
          <div class="titulos"><span></span><span></span><span></span><span>${escapar(colunas[0])}</span><span>${escapar(colunas[1])}</span></div>
          <ol>${linhas.map((l, i) => `<li><span class="pos">${i + 1}</span>${this.listra(l.time)}<span class="nome">${escapar(l.rotulo)}</span><span class="extra">${escapar(l.extra ?? "")}</span><b class="val">${escapar(l.valor)}</b></li>`).join("")}</ol>
        </div>`;
    },
    semQuadro() { this.e.quadro.hidden = true; },

    convite(ligado) {
      const c = this.e.convite;
      c.hidden = !ligado;
      if (!ligado) return;
      const times = [...this.times.values()].slice(0, 12);
      c.innerHTML = `
        <h2>Desafie o goleiro</h2>
        <p>Comente a sigla do seu time pra entrar na fila</p>
        <div class="times">${times.map(t => `<span>${this.listra(t.id)}${escapar(t.sigla)}</span>`).join("")}</div>`;
    },

    resultado(tipo, legenda = "", time = null, parado = false) {
      const r = this.e.resultado;
      const texto = { gol: "Gol!", defesa: "Defendeu!", trave: "Na trave!", fora: "Pra fora!" }[tipo] || "";
      r.className = `resultado ${tipo}${parado ? " parado" : ""}`;
      this.cores(r, time);
      r.innerHTML = `<div class="faixa">${texto}</div>${legenda ? `<div class="legenda">${escapar(legenda)}</div>` : ""}`;
      r.hidden = false;
    },
    semResultado() { this.e.resultado.hidden = true; },

    /* destaques: [{titulo, nome, valor}] */
    fim(goleiro, chat, destaques) {
      const f = this.e.fim;
      const venceu = goleiro >= chat;
      f.className = "fim" + (venceu ? "" : " chat");
      f.hidden = false;
      f.innerHTML = `
        <h2>${venceu ? "Goleiro venceu" : "Chat venceu"}</h2>
        <div class="final">Goleiro ${goleiro} x ${chat} Chat</div>
        <dl>${destaques.map(d => `<div><dt>${escapar(d.titulo)}</dt><dd>${escapar(d.nome)}<small>${escapar(d.valor)}</small></dd></div>`).join("")}</dl>`;
    },
    semFim() { this.e.fim.hidden = true; },
  };
})();
