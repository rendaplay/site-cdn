/* Presets do Goleiro da Live. Os times, as cores e os tempos da cena vêm do
   Pênaltis (a cena é a mesma); aqui fica só o que é do goleiro. */
"use strict";

window.GOLEIRO_PRESETS = {
  brasileirao: (() => {
    const base = JSON.parse(JSON.stringify(window.PENALTIS_PRESETS.brasileirao));
    return {
      ...base,
      titulo: "Goleiro da Live",
      subtitulo: "Brasileirão das Torcidas",
      modoSeguro: true,
      /* Desligado até gerar as falas próprias (ferramentas_audio/goleiro.py). */
      narrador: false,

      /* O "time" do streamer: torcida do setor B e cor do placar. */
      streamer: {
        id: "streamer", nome: "Streamer", sigla: "GOL", cor: "#ffcb2e", cor2: "#151515", calcao: "#151515",
        padrao: "liso", peso: 0, apelidos: [],
        reserva: { cor: "#151515", cor2: "#ffcb2e", calcao: "#151515", padrao: "liso" },
      },

      cobrancasPorPartida: 10,
      tempos: { ...base.tempos, chamada: 2, trava: 4, travaPressao: 2.5, janela: 7, janelaCasa: 2, lance: 5, fim: 8 },

      /* Sem presente, o goleiro deve segurar uns 35–40% das cobranças. */
      chances: {
        normal: { fora: 0.08, golMesmoLado: 0.1 },
        bomba: { fora: 0.16, golMesmoLado: 0.35 },
        colocado: { fora: 0.02, golMesmoLado: 0.05 },
        cavadinha: { fora: 0.05, golMesmoLado: 0 },
        curva: 0.5,
      },
      coletiva: { fila: 8, comentariosPorMinuto: 30, votoDoCobrador: 3, saiDepoisDe: 3 },
      pausa: { semComentario: 60, semToque: 3 },
      filaMax: 40,
    };
  })(),
};
window.GOLEIRO_PRESET_PADRAO = "brasileirao";
