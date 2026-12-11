# GestarLink Radar

Aplicação web móvel para Jay compartilhar a posição ao vivo com Sara durante uma entrega, por meio de um convite temporário.

## O que esta primeira versão faz

- Pede a permissão do GPS somente depois que Jay confirma o compartilhamento.
- Cria um convite aleatório com acesso somente de leitura para a Sara.
- Atualiza a posição em tempo quase real e mostra quando o sinal fica desatualizado.
- Guarda somente a última coordenada; encerrar a sessão apaga a coordenada imediatamente.
- Expira cada sessão em quatro horas e apaga automaticamente os dados da sessão.
- Inclui demonstração simulada, sem usar nem transmitir localização real.
- Não registra rota, não cria diretório público e não pede a localização da pessoa que acompanha.

O navegador móvel pode pausar o GPS quando a página fica em segundo plano ou a tela é bloqueada. Para o primeiro teste, mantenha o Radar aberto na tela. Rastreamento confiável em segundo plano exigirá um aplicativo Android nativo.

## Deploy de prévia

O Cloudflare Pages publica esta pasta em um projeto separado, conectado ao diretório `tracking/` do GitHub. O projeto principal `gestarlink.com` não é alterado. A API usa um Durable Object por sessão, com armazenamento isolado e remoção automática após quatro horas; nenhum banco D1 existente é reutilizado.

## Desenvolvimento

Execute `npm install` e depois `npm run build` dentro desta pasta. O build gera a interface em `dist/`. O Worker de estado é implantado a partir de `state-worker/`; a configuração do Pages está em `wrangler.toml`.
