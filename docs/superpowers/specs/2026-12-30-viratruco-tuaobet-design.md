# ViraTruco na TuaoBet — design
Data: 2026-12-30

## Objetivo e decisões
Integrar o truco paulista do ViraTruco ao cassino TuaoBet. O jogador usa a mesma conta e o mesmo saldo em reais. A partida é PvP: cada um paga a entrada da mesa; o lado vencedor leva o pote menos 5% de taxa da casa. Primeiro corte: lobby, salas 1x1 e 2x2, mesa, chat da mesa, amigos e ranking.

Decisões confirmadas:
- Conta e saldo: TuaoBet.
- Dinheiro: entrada de mesa com taxa de 5%.
- Entradas: R$ 1, R$ 2,50, R$ 5, R$ 10, R$ 25 e R$ 50.
- Escopo social: lobby, salas, mesa, chat da mesa, amigos e ranking.
- Arquitetura: serviço de truco separado; TuaoBet dona de identidade e carteira.

O código do ViraTruco permanece em `c:\Users\pedro\Desktop\viratruco` como autoridade da partida (motor, game-server, Redis e banco do truco). O repositório da TuaoBet recebe as telas, a navegação e a API de reais. Em desenvolvimento local os dois projetos sobem juntos. Login próprio, moedas virtuais e recompensa diária do ViraTruco ficam fora deste fluxo.

## Arquitetura
A TuaoBet (React/Vite + Express + Socket.IO + PostgreSQL) continua identidade, JWT e saldo. O ViraTruco continua motor de regras, salas, cartas ocultas, relógio, chat da mesa, presença, amigos e Elo.

Peças:
- Frontend TuaoBet: rotas `/truco`, `/truco/sala/:code`, `/truco/mesa/:id`, `/truco/amigos`, `/truco/ranking`. Card na home, sidebar e rodapé.
- API TuaoBet: endpoints internos de reserva, captura, liquidação e reembolso, autenticados por segredo de serviço. O navegador não chama esses endpoints.
- Game-server ViraTruco: Socket.IO; autentica com o JWT da TuaoBet (`auth.token`, mesmo formato `{ id }` e `JWT_SECRET`).
- Motor ViraTruco: perfil ViraTruco-Paulista-1, sem alteração de regra.
- Redis: presença, código de sala, adapter Socket.IO e snapshot da partida.
- Banco do truco: salas, partidas, mãos, amizades, chat e ranking, sempre com `userId` da TuaoBet.

O site Next.js original do ViraTruco não é o cliente de produção. As telas necessárias são reimplementadas no frontend Vite da TuaoBet, no chrome do cassino, com cartas, mesa e sons do ViraTruco.

Nomes de exibição e status da conta vêm da TuaoBet. A API expõe ao game-server, com o mesmo `TRUCO_SERVICE_SECRET`, `GET /api/internal/truco/users/:id` e busca por username para amigos e ranking. Conta bloqueada não senta nem cria sala.

## Dinheiro
Valores internos em centavos. Persistência acompanha o saldo atual da TuaoBet, convertido na borda.

Ao sentar, a API reserva a entrada. O disponível cai na hora. Sem disponível, a pessoa não senta. Sair, ser removido ou a sala fechar antes do início devolve a reserva integral.

No início da partida, cada reserva vira débito. O pote fica retido até a liquidação.

1x1, entrada `S`: pote `2S`, taxa `5%` do pote, vencedor recebe `2S − taxa`. Exemplo R$ 10: pote R$ 20, taxa R$ 1, vencedor R$ 19.

2x2, entrada `S` por jogador: pote `4S`, taxa `5%` do pote, cada vencedor recebe metade do restante. Exemplo R$ 10: pote R$ 40, taxa R$ 2, cada vencedor R$ 19.

As seis entradas fecham em centavos com 5%. Liquidação idempotente por `matchId`. Cada movimento gera lançamento: reserva, captura, prêmio, taxa, reembolso. O truco aparece no histórico de apostas da TuaoBet (`game=truco`).

Cancelamento antes do início: reembolso integral, sem taxa. Queda: 45 s para reconectar. Prazo esgotado: o lado que ficou vence e recebe o pote menos 5%. Partida sem vencedor segundo o motor: reembolso integral, sem taxa.

O navegador nunca envia saldo, prêmio nem taxa. Ranking e Elo não alteram saldo.

Enquanto houver reserva ou partida em curso, o valor reservado não pode ser gasto em outro jogo da TuaoBet.

## Telas e social
Visitante vê o card e o lobby, com botão de entrar. Só joga autenticado.

Lobby autenticado: saldo disponível, criar sala, entrar por código, lista de salas com vaga. Criar sala: 1x1 ou 2x2, entrada e se a sala entra na lista.

Espera: assentos, valor, pronto, troca de lugar, sair. No 2x2, parceiros em assentos opostos (0 com 2, 1 com 3). Reserva ao sentar. Anfitrião inicia com mesa completa e todos prontos.

Mesa: cartas, vira, placar, valor da mão, vez, temporizador, truco/seis/nove/doze, carta coberta e chat da mesa, conforme o ViraTruco. Saldo TuaoBet visível. No fim: resultado, prêmio, taxa e saldo novo.

`/truco/amigos`: busca pelo username da TuaoBet, pedido, aceite, recusa, remoção, presença (online, em partida, offline) e convite para a sala.

`/truco/ranking`: ranking 1x1 e ranking de duplas com o Elo do ViraTruco; nomes da TuaoBet.

Layout a partir de 360 px, com navbar, sidebar e carteira da TuaoBet.

## Contrato de carteira (API TuaoBet, só serviço)
Autenticação: cabeçalho com segredo compartilhado `TRUCO_SERVICE_SECRET`. Recusar chamada sem o segredo.

- `POST /api/internal/truco/reserve` `{ userId, amountCents, roomId, idempotencyKey }`
- `POST /api/internal/truco/release` `{ userId, roomId, idempotencyKey }`
- `POST /api/internal/truco/capture` `{ matchId, roomId, idempotencyKey }` — captura todas as reservas da sala
- `POST /api/internal/truco/settle` `{ matchId, winners: userId[], potCents, rakeCents, idempotencyKey }`
- `POST /api/internal/truco/refund-match` `{ matchId, idempotencyKey }`

Respostas de erro estáveis: `INSUFFICIENT_BALANCE`, `ACCOUNT_BLOCKED`, `ALREADY_RESERVED`, `NOT_RESERVED`, `ALREADY_SETTLED`, `INVALID`.

O game-server só senta o jogador depois de `reserve` ok. Só inicia depois de `capture` ok. Só anuncia resultado pago depois de `settle` ok.

Socket do truco usa o JWT da TuaoBet. Token ausente ou inválido: conexão de jogo recusada e o jogador não senta. Visitante vê o lobby e a lista pública de salas, sem criar sala, sem sentar e sem chat.

## Erros
Saldo insuficiente, conta bloqueada, sala cheia, código inválido, vez errada e carta fora da mão: código estável e mensagem em português. Falha ao reservar ou liquidar impede sentar ou fechar a partida; sem vencedor inventado e sem pagamento duplicado. Reconexão em 45 s no mesmo assento. Sem Redis ou game-server, `/truco` mostra indisponível; o restante do cassino segue.

## Hospedagem
Frontend TuaoBet: rotas novas no build estático atual.
API TuaoBet: endpoints internos de carteira.
Novos serviços contínuos: game-server do ViraTruco, Redis e banco das partidas.
Variáveis: `VITE_TRUCO_SOCKET_URL`, `TRUCO_SERVICE_SECRET`, `JWT_SECRET` já existente, `DATABASE_URL` do truco, `REDIS_URL`.
O frontend estático não hospeda WebSocket. O game-server precisa de processo contínuo, fora do GitHub Pages.

## Fora deste corte
Site Next.js original como cliente. Login, cadastro, moedas e recompensa diária do ViraTruco. Chat privado entre amigos. Histórico longo e replay. Admin próprio do truco. Bots. Truco mineiro. Iframe. Aposta contra a casa com multiplicador.

## Verificação
Manter os testes do motor ViraTruco-Paulista-1. Testes novos: reserva, disponível, captura, taxa 5% em 1x1 e 2x2, reembolso, liquidação idempotente, conta bloqueada. Teste de JWT TuaoBet no socket do truco. Build dos dois lados. No navegador: login, criar sala, sentar, jogar uma mão, conferir saldo, amigos e ranking, desktop e 360 px. Sem alterar saldos reais em teste automatizado.
