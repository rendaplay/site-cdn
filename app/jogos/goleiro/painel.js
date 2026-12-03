/* Painel de ajustes (tecla P ou "Ajustes avançados" no ⚙). Salva por cima do
   preset neste PC e recarrega: é feito pra usar antes da live, não no meio
   dela. */
"use strict";

const Painel = {
  form: null,

  montar(chave, config) {
    this.chave = chave;
    this.config = config;
    this.form = document.querySelector(".painel");
    const texto = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const campo = (rotulo, nome, valor, tipo = "text", cls = "") =>
      `<label class="${cls}">${rotulo}<input type="${tipo}" name="${nome}" value="${texto(valor)}" ${tipo === "number" ? 'step="any"' : ""}></label>`;
    const marca = (rotulo, nome, ligado) =>
      `<label class="linha"><input type="checkbox" name="${nome}" ${ligado ? "checked" : ""}>${rotulo}</label>`;
    const faixa = (f, i) => `
      <fieldset class="faixa"><legend>Faixa ${i + 1}</legend>
        ${campo("A partir de (moedas)", `faixas.${i}.moedas`, f.moedas, "number")}
        ${campo("Efeito", `faixas.${i}.nome`, f.nome)}
      </fieldset>`;
    const time = (t, i) => campo(t.nome, `times.${i}.apelidos`, t.apelidos.join(", "), "text", "cheia");

    this.form.innerHTML = `
      <h2>Ajustes do ${texto(config.titulo)}</h2>
      <p class="sub">Preset <b>${texto(chave)}</b>. Fica salvo neste PC; o arquivo preset.js não muda.</p>
      <fieldset><legend>Geral</legend>
        ${campo("Título", "titulo", config.titulo, "text", "cheia")}
        ${campo("Nome no placar da tabela", "subtitulo", config.subtitulo, "text", "cheia")}
        ${marca("Som do jogo", "som", config.som)}
        ${marca("Narrador", "narrador", config.narrador)}
        ${campo("Volume do som (0 a 100)", "volume", config.volume, "number")}
        ${campo("Volume da música (0 a 100)", "musica", config.musica, "number")}
      </fieldset>
      <fieldset><legend>Partida</legend>
        ${campo("Cobranças por partida", "cobrancasPorPartida", config.cobrancasPorPartida, "number")}
        ${campo("Goleiro escolhe o lado (s)", "tempos.trava", config.tempos.trava, "number")}
        ${campo("Sob pressão (s)", "tempos.travaPressao", config.tempos.travaPressao, "number")}
        ${campo("Chat escolhe o canto (s)", "tempos.janela", config.tempos.janela, "number")}
        ${campo("Pausa sem ninguém comentar (s)", "pausa.semComentario", config.pausa.semComentario, "number")}
        ${campo("Curtidas pra encher a pressão", "curtidasPorPressao", config.curtidasPorPressao, "number")}
        ${campo("Fila pra torcida votar junto", "coletiva.fila", config.coletiva.fila, "number")}
        ${campo("Voto do cobrador vale", "coletiva.votoDoCobrador", config.coletiva.votoDoCobrador, "number")}
      </fieldset>
      <fieldset><legend>Chute (0 a 1)</legend>
        ${campo("Pra fora", "chances.normal.fora", config.chances.normal.fora, "number")}
        ${campo("Gol com o goleiro no lado certo", "chances.normal.golMesmoLado", config.chances.normal.golMesmoLado, "number")}
        ${campo("Bomba: pra fora", "chances.bomba.fora", config.chances.bomba.fora, "number")}
        ${campo("Bomba: gol no lado certo", "chances.bomba.golMesmoLado", config.chances.bomba.golMesmoLado, "number")}
      </fieldset>
      ${config.faixas.map(faixa).join("")}
      <fieldset class="cheia"><legend>Apelidos (separados por vírgula)</legend>
        ${config.times.map(time).join("")}
      </fieldset>
      <div class="botoes">
        <button type="submit" class="principal">Salvar e recarregar</button>
        <button type="button" data-acao="copiar">Copiar JSON</button>
        <button type="button" data-acao="restaurar">Voltar ao preset</button>
        <button type="button" data-acao="fechar">Fechar</button>
      </div>
      <div class="atalhos">
        <div><kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> ou <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> lado do goleiro</div>
        <div><kbd>P</kbd> ajustes · <kbd>Enter</kbd> pausa · <kbd>M</kbd> som</div>
        <div><kbd>1</kbd>…<kbd>5</kbd> presente de teste por faixa</div>
        <div><kbd>T</kbd> 10 comentários de times · <kbd>C</kbd> curtidas · <kbd>F</kbd> novo seguidor</div>
        <div><kbd>L</kbd> plateia de demonstração</div>
      </div>`;

    this.form.onsubmit = e => {
      e.preventDefault();
      Config.salvar(chave, this.ler());
      location.reload();
    };
    this.form.onclick = e => {
      const acao = e.target.dataset && e.target.dataset.acao;
      if (acao === "fechar") this.alternar(false);
      if (acao === "restaurar") { Config.restaurar(chave); location.reload(); }
      if (acao === "copiar" && navigator.clipboard) {
        navigator.clipboard.writeText(JSON.stringify(this.ler(), null, 2));
        e.target.textContent = "Copiado";
      }
    };
    this.form.addEventListener("pointerdown", e => e.stopPropagation());
  },

  ler() {
    const c = clonar(this.config);
    for (const input of this.form.querySelectorAll("input, select")) {
      const caminho = input.name.split(".");
      const valor = input.type === "checkbox" ? input.checked
        : input.type === "number" ? Number(input.value) || 0
        : input.value.trim();
      let alvo = c;
      caminho.slice(0, -1).forEach(k => { alvo = alvo[k]; });
      alvo[caminho[caminho.length - 1]] = valor;
    }
    c.times.forEach((t, i) => {
      const apelidos = String(t.apelidos).split(",").map(a => normalizar(a)).filter(Boolean);
      t.apelidos = apelidos.length ? apelidos : this.config.times[i].apelidos;
    });
    const entre = (v, min, max) => Math.min(max, Math.max(min, v));
    c.cobrancasPorPartida = entre(Math.round(c.cobrancasPorPartida), 3, 20);
    c.tempos.trava = Math.max(2, c.tempos.trava);
    c.tempos.travaPressao = entre(c.tempos.travaPressao, 1.5, c.tempos.trava);
    c.tempos.janela = Math.max(3, c.tempos.janela);
    c.pausa.semComentario = Math.max(10, c.pausa.semComentario);
    c.curtidasPorPressao = Math.max(1, c.curtidasPorPressao);
    c.coletiva.fila = Math.max(2, Math.round(c.coletiva.fila));
    c.coletiva.votoDoCobrador = Math.max(1, Math.round(c.coletiva.votoDoCobrador));
    for (const estilo of ["normal", "bomba"]) {
      c.chances[estilo].fora = entre(c.chances[estilo].fora, 0, 0.5);
      c.chances[estilo].golMesmoLado = entre(c.chances[estilo].golMesmoLado, 0, 1);
    }
    return c;
  },

  aberto() { return !this.form.hidden; },

  alternar(on = this.form.hidden) {
    this.form.hidden = !on;
    if (on) this.form.querySelector("input").focus();
  },
};
