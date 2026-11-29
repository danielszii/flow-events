# Webhook de pagamento simulado

Ao criar uma reserva com `POST /eventos/{evento_id}/lotes/{lote_id}/inscricoes`, a API inicia automaticamente a cobrança e inclui `pagamento_id`, `pagamento` e `expira_em` na resposta. Uma entrada na fila não cria cobrança; a cobrança é iniciada quando a pessoa é promovida. Para lote gratuito, a inscrição é confirmada sem pagamento. Se o gateway falhar após a reserva, a inscrição permanece pendente e será expirada pelo processo existente. Cada inscrição pode ter no máximo uma cobrança pendente; uma nova solicitação retorna a cobrança pendente em vez de iniciar outra.

Para iniciar a cobrança simulada de uma reserva pendente, envie `POST /inscricoes/{id}/pagamentos` com o cabeçalho `Idempotency-Key`. O mesmo cabeçalho e a mesma inscrição retornam o pagamento já criado; usar a chave em outra inscrição retorna conflito. A resposta contém o ID e o estado do pagamento, o valor em centavos, a referência simulada, a URL de checkout (nula neste gateway) e a expiração da reserva.

Consulte o estado e o timestamp de processamento com `GET /pagamentos/{payment_id}`. Uma cobrança pendente retorna `processado_em: null`; pagamentos processados retornam o horário da notificação recebida.

O endpoint de desenvolvimento `POST /webhooks/pagamentos/simulado` recebe notificações do gateway simulado. Ele fica desabilitado por padrão e nunca é montado quando `NODE_ENV=production`.

Para habilitá-lo em desenvolvimento, configure:

```text
PAYMENT_SIMULATOR_WEBHOOK_ENABLED=true
PAYMENT_SIMULATOR_WEBHOOK_SECRET=<segredo-forte>
```

O processo falha ao iniciar se o webhook estiver habilitado sem segredo. Envie o segredo no cabeçalho `x-payment-signature`, como HMAC-SHA256 hexadecimal do JSON canônico abaixo:

```json
{"referencia_provedor":"sim-...","status":"APROVADO","ocorrido_em":"2030-01-15T12:00:00.000Z"}
```

Os campos aceitos são `referencia_provedor`, `status` (`APROVADO` ou `RECUSADO`) e `ocorrido_em` em formato ISO 8601. O evento aprovado confirma pagamento e inscrição na mesma transação PostgreSQL; repetição do mesmo evento é idempotente. Assinaturas inválidas são rejeitadas, pagamentos desconhecidos retornam erro e notificações incompatíveis com o estado atual não o sobrescrevem.

Este gateway é apenas simulado: não inicia cobranças nem substitui a integração e a validação de notificações de um provedor real. Não use este endpoint em produção.
