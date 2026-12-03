/* Endereços e jogos do app do celular. ?api= e ?relay= na URL trocam o
   servidor (teste local). Jogo novo entra com uma linha em JOGOS e uma
   pasta em ../jogos_web/ (o montar.py copia). */
"use strict";

const CONFIG = {
  api: "https://api.rendaplay.com.br",
  relay: "https://relay.rendaplay.com.br",
  // Capas, marca e arquivos dos jogos: o montar.py --cdn aponta pro jsDelivr.
  assets: "",
  guia: "https://rendaplay.com.br/guia-restricoes.pdf",
  grupo: "https://chat.whatsapp.com/I5AYvPoBZI5GyO6uqGQ53Z",
  suporte: "https://wa.me/5511947462354?text=" + encodeURIComponent("Oi! Preciso de ajuda com o app da Renda Play no celular."),
};

/* Só os jogos web: os de Roblox ainda precisam do PC. */
const JOGOS = [
  { id: "batalha", nome: "Batalha de Torres", descricao: "Disputa fictícia entre dois lados: comentários, curtidas e presentes movimentam as torres." },
  { id: "pipa", nome: "Pipa Combate", descricao: "Comentou, soltou a pipa. Presente corta." },
  { id: "escalada", nome: "Escalada", descricao: "Metade do chat ajuda o Zé, metade derruba." },
  { id: "racha", nome: "Racha da Live", descricao: "Cada comentário vira um carro na pista." },
  { id: "chefao", nome: "Chefão Coletivo", descricao: "O chat inteiro contra o Boleto Gigante." },
  { id: "flappy", nome: "Voa, Tuca!", descricao: "O chat paga pra derrubar ou salvar o tucano." },
  // indisponivel: aparece na lista sem deixar abrir.
  { id: "urna", indisponivel: true, nome: "Disputa da Live", descricao: "Uma disputa fictícia ao vivo: cada interação soma pontos para um dos lados." },
  { id: "presidencial", indisponivel: true, nome: "Corrida da Live", descricao: "Uma corrida fictícia ao vivo em que as interações movimentam a disputa." },
  { id: "bolinha", nome: "Chuva de Bolinha", descricao: "Cada comentário solta uma bolinha com a sua foto." },
  { id: "caiounaocai", nome: "Cai ou Não Cai?", descricao: "O chat salva o time do coração do rebaixamento." },
  { id: "davigolias", nome: "Davi x Golias", descricao: "O chat carrega a funda e derruba o gigante." },
  { id: "empurra", nome: "Empurra-Empurra", descricao: "O chat empurra os mascotes pra fora do círculo." },
  { id: "torcida", nome: "Maior Torcida do Brasil", descricao: "O chat lota o estádio com a torcida do seu time." },
  { id: "penaltis", nome: "Pênaltis da Live", descricao: "Cada comentário é uma cobrança pro seu time." },
  { id: "goleiro", nome: "Goleiro da Live", descricao: "Você defende, o chat cobra os pênaltis." },
  { id: "pebolim", nome: "Pebolim Gigante", descricao: "O chat joga o pebolim: cada comentário chuta a bola." },
  { id: "embaixadinha", nome: "Embaixadinha Coletiva", descricao: "Cada comentário é um toque: quem deixar cair perde." },
  { id: "pinball", nome: "Pinball Gigante", descricao: "Comentou, sua bola entra na mesa." },
  { id: "aquario", nome: "Aquário da Live", descricao: "Comentou, ganhou um peixe com o seu @." },
];
