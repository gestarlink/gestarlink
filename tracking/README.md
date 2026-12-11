# GestarLink Radar

Aplicação web móvel para Jay compartilhar a posição ao vivo com Sara durante uma entrega, por meio de um convite temporário.

## O que esta primeira versão faz

- Pede a permissão do GPS somente depois que Jay confirma o compartilhamento.
- Cria um convite aleatório com acesso somente de leitura para a Sara.
- Atualiza a posição em tempo quase real e mostra quando o sinal fica desatualizado.
- Guarda somente a última coordenada; encerrar a sessão apaga a coordenada imediatamente.
- Expira cada sessão em quatro horas e remove sessões expiradas em uma rotina automática.
- Inclui demonstração simulada, sem usar nem transmitir localização real.
- Não registra rota, não cria diretório público e não pede a localização da pessoa que acompanha.

O navegador móvel pode pausar o GPS quando a página fica em segundo plano ou a tela é bloqueada. Para o primeiro teste, mantenha o Radar aberto na tela. Rastreamento confiável em segundo plano exigirá um aplicativo Android nativo.

## Deploy de prévia

O workflow do repositório GestarLink publica esta pasta como um Cloudflare Worker independente, usando uma base D1 própria para o rastreador. O deploy da branch main atualiza somente a prévia gestarlink-tracking-preview; ele não altera o site gestarlink.com nem cria domínio personalizado.

O worker usa:

- Banco D1 separado: gestarlink-tracking-preview
- Sessões de quatro horas
- Limpeza de coordenadas expiradas a cada 15 minutos
- Endereço de prévia: https://gestarlink-tracking-preview.gestarlink.workers.dev

O workflow usa os secrets CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID já configurados no repositório. Nenhum token ou chave fica no código.

## Desenvolvimento

Execute npm install e, em seguida, npm run build dentro desta pasta. O build gera a interface em dist/. O arquivo wrangler.toml usado no deploy é criado pelo workflow e não é versionado, pois contém o ID da base D1.
