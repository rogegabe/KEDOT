# Kedot.

Seu próximo passo começa aqui.

Kedot é uma agenda pessoal com IA. Planeja o dia, guarda onde você parou em cada projeto e gera o prompt para continuar no ChatGPT ou no Claude. Funciona como PWA instalável no iPhone, com notificações Web Push.

Stack: Next.js 15 (App Router) com TypeScript, Supabase (Auth e Postgres com RLS), Anthropic SDK no servidor e Web Push com VAPID.

---

## 1. Rodar localmente (sem nenhuma chave)

```powershell
npm install
npm run icons     # gera os ícones do PWA em public/icons
npm run dev       # http://localhost:3100
```

Sem as variáveis do Supabase, e fora de produção, o app entra em **modo local**:

- há um único usuário de desenvolvimento;
- os dados ficam em `.kedot-local/db.json`, que o git ignora;
- o login é o botão "Entrar na Kedot".

Serve para testar todos os fluxos sem configurar nada.

Sem `ANTHROPIC_API_KEY`, as funções de IA ficam desligadas e a interface mostra "IA indisponível". Os fluxos manuais continuam funcionando: o planejador determinístico, a criação manual na Caixa e o prompt base.

Em Configurações → "Carregar exemplos" você carrega dados de demonstração (WELL WIN, ZORRILLA e ELK Capital). Para tirá-los, use "Remover exemplos".

Checagens:

```powershell
npm run lint; npm run typecheck; npm test; npm run build
```

Para simular estados em desenvolvimento, acrescente `?simular=erro` ou `?simular=carregando` à URL de qualquer tela do app.

## 2. Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha. Cada variável está explicada no próprio arquivo. Chaves secretas nunca vão para o cliente: só as variáveis `NEXT_PUBLIC_*` são públicas.

| Variável | Para quê |
|---|---|
| `NEXT_PUBLIC_APP_URL` | URL pública (HTTPS em produção) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Auth e banco |
| `SUPABASE_SERVICE_ROLE_KEY` | Só o agendador de notificações usa (servidor) |
| `ANTHROPIC_API_KEY` | IA (opcional) |
| `KEDOT_AI_MODEL` | Modelo; padrão `claude-opus-5-5`. Troque aqui sem mexer no código |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push |
| `CRON_SECRET` | Protege `/api/cron/notify` |
| `KEDOT_INTERNAL_CRON` | `1` liga o agendador interno, só para servidor Node sempre ligado |
| `KEDOT_LOCAL_MODE` | `1` força o modo local, mesmo em `next start` |

Gerar chaves VAPID (uma vez por ambiente; se você trocar o par, os aparelhos precisam ativar as notificações de novo):

```powershell
npm run vapid
```

### Chave da IA

Crie a chave no Console da Anthropic e coloque em `ANTHROPIC_API_KEY`. Para desenvolver na sua máquina, também dá para usar `ant auth login`, o login pelo navegador da CLI `ant`; o SDK usa essa credencial sem chave no arquivo. Em produção, use a variável de ambiente.

Toda chamada de IA passa por `src/lib/server/ai.ts`. Esse arquivo valida a saída com zod e transforma falhas em "IA indisponível", e cada tela cai no fluxo manual. As requisições ativam o fallback do lado do servidor da Anthropic (`server-side-fallback-2026-07-01`): se o modelo principal recusar, outro modelo pode responder.

## 3. Supabase

1. Crie um projeto em supabase.com.
2. Crie as tabelas, de uma destas formas (só uma):
   - colar `supabase/instalar-tudo.sql` no SQL Editor e clicar em Run. É a junção das migrações, para instalação nova;
   - `supabase link` seguido de `supabase db push`, que aplica `supabase/migrations/` em ordem.

   Banco já instalado: rode só as migrações novas. A aba "Entregues" precisa de `20261214010000_kedot_delivered.sql`, executada antes de publicar o código.

   A migração cria as tabelas com RLS forçado (cada conta só vê o que é seu), triggers de dono e as configurações padrão de cada novo usuário (fuso America/Maceio).
3. Em Authentication → URL Configuration:
   - Site URL: a sua URL;
   - Redirect URLs: `https://SEU-DOMINIO/auth/callback`, mais `http://localhost:3100/auth/callback` para desenvolvimento.
4. Preencha as três variáveis do Supabase. Com elas definidas, o modo local é desligado e o login passa a ser por e-mail e senha.

## 4. Deploy com HTTPS

O Web Push e a instalação no iPhone exigem HTTPS. Exemplo com a Vercel:

1. Importe o repositório.
2. Cadastre as variáveis do `.env.example` (sem `KEDOT_INTERNAL_CRON`).
3. Faça o deploy e ajuste `NEXT_PUBLIC_APP_URL` e as URLs de redirect no Supabase.

Também roda em qualquer host Node com `npm run build` e `npm start` atrás de um proxy HTTPS. A porta é 3100; ajuste em `package.json`.

## 5. Ligar o agendador de notificações

Os lembretes são calculados a partir do estado atual: plano aprovado, tarefas e configurações. Nada fica pré-agendado. A cada execução, `/api/cron/notify`:

- envia o que venceu nos últimos 15 minutos;
- registra cada envio em `notification_log`, com chave única, para nunca repetir;
- remove assinaturas expiradas (404/410).

Por isso reagendar, cancelar ou concluir uma tarefa já muda ou cancela o lembrete. Chame a rota **a cada 5 minutos** com o cabeçalho `Authorization: Bearer CRON_SECRET`. Escolha uma opção:

- **Supabase pg_cron + pg_net** (recomendado, funciona com qualquer host):
  ```sql
  select cron.schedule('kedot-notify', '*/5 * * * *', $$
    select net.http_post(
      url := 'https://SEU-DOMINIO/api/cron/notify',
      headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
    );
  $$);
  ```
- **Vercel Cron**: o plano Hobby só roda uma vez por dia, o que não basta para lembretes de bloco. No Pro, adicione um `vercel.json` com `{"crons":[{"path":"/api/cron/notify","schedule":"*/5 * * * *"}]}`. A Vercel envia `CRON_SECRET` automaticamente.
- **GitHub Actions ou um cron externo** (cron-job.org, por exemplo): um `curl -X POST -H "Authorization: Bearer ..." https://SEU-DOMINIO/api/cron/notify`.
- **Servidor Node sempre ligado**: `KEDOT_INTERNAL_CRON=1` roda o agendador dentro do próprio processo a cada minuto.

## 6. Instalar no iPhone

Requer iOS 16.4 ou mais recente. Push só funciona com o app instalado.

1. Abra a URL HTTPS no **Safari**.
2. Toque em Compartilhar → **Adicionar à Tela de Início**.
3. Abra a Kedot pelo ícone e vá em Configurações → **Ativar notificações**. A permissão só é pedida nesse toque.
4. Use **Enviar notificação de teste** para conferir.

Ao tocar numa notificação, o app abre em Hoje ou direto na tarefa.

## 7. Decisões registradas

- **Modo local**: com ele, o app inteiro funciona sem credenciais para desenvolver e demonstrar. Em produção fica desligado, a não ser que `KEDOT_LOCAL_MODE=1`.
- **A IA não monta a agenda.** Ela só ordena as tarefas por prioridade. Um planejador determinístico no servidor encaixa os blocos na janela livre, e uma validação recusa sobreposições com compromissos e outros blocos e respeita as dependências. O que não cabe recebe o próximo dia como sugestão. Assim o plano é sempre válido, com ou sem IA.
- **Plano é rascunho até aprovar.** Gerar de novo substitui o rascunho do mesmo dia. Aprovar aplica horários, prioridades e reagendamentos às tarefas e arquiva o plano aprovado anterior.
- **Edições de horário** (no rascunho ou numa tarefa) passam pela mesma validação. Um conflito volta como erro 422, com a mensagem de cada conflito.
- **Só uma tarefa "em andamento" por vez.** Iniciar outra pausa a atual, e o tempo trabalhado é acumulado.
- **Ponto de retomada.** O texto original é sempre guardado. A sugestão da IA (etapa, próximo passo, entregas concluídas, próximo prompt) só é aplicada depois da sua revisão.
- **Prompt.** O prompt base é montado no servidor, sem IA, com as seções Contexto, O que já foi feito, Próxima ação, Restrições, Resultado esperado e Confirme antes de começar. A IA pode refiná-lo, e você pode editar antes de copiar. "Copiar e abrir" copia e abre no mesmo toque, porque o Safari bloqueia a abertura se houver espera.
- **Destino da conversa.** O ChatGPT é o destino padrão e o Claude é a segunda opção. A tarefa herda o destino e o link do projeto, mas pode definir os seus. Os links precisam ser HTTPS.
- **Conversa nova com o prompt preenchido.** Os botões "ChatGPT" e "Claude" abrem `chatgpt.com/?q=…` e `claude.ai/new?q=…`, que, quando o app oficial está instalado no iPhone, costumam abrir direto nele, já com a conta logada. O parâmetro `q` não é documentado oficialmente pelos dois serviços. Por isso o prompt é sempre copiado junto e, se o link passar de 7.000 caracteres, só é copiado. Um link salvo de conversa específica abre como está; um link de "conversa nova" também recebe o prompt.
- **Sincronizar com o ChatGPT (tela "ChatGPT").** Não há API para ler a conta do ChatGPT, então a troca é por texto:
  1. A Kedot gera um pedido para colar no ChatGPT, com os projetos que já existem.
  2. O ChatGPT, que conhece você pela memória e pelas conversas, responde com um bloco JSON no formato da Kedot.
  3. Você cola a resposta, revisa a prévia (novo, atualizar, concluir, já existe) e desmarca o que não quiser.

  A leitura não depende de IA: é determinística, tolera texto em volta e formatos comuns de data, hora e dias da semana. Os nomes são comparados sem diferença de maiúsculas e acentos, então repetir a sincronização atualiza em vez de duplicar. Na mesma tela, "Levar a Kedot para o ChatGPT" gera o panorama de todos os projetos para colar no começo de uma conversa.
- **Rotina fixa** (tabela `routines`): são compromissos que se repetem em dias da semana. Eles entram no planejamento, na validação de horários e na linha do tempo como os compromissos do dia. Dá para editar, pausar e remover em Configurações.
- **Lembretes** são calculados, não agendados. A chave de deduplicação inclui o horário, então reagendar gera um lembrete novo e o antigo some. Se o envio falha, a chave é liberada para nova tentativa.
- **Fuso** padrão America/Maceio, editável em Configurações. Datas e horários de lembrete são calculados no fuso do usuário.
- **Gamificação leve**: o ponto menta e o aviso "Ponto salvo", com progresso real por entregas. As animações são desligadas com "reduzir movimento".
- **Exemplos** marcados com `is_demo`, para serem removidos sem afetar o que você criou.
