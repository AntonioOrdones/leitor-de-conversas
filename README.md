# Leitor de conversas

[**Abrir o leitor no GitHub Pages**](https://antonioordones.github.io/leitor-de-conversas/?v=2.0.0)

Visualizador de conversas individuais exportadas pelo WhatsApp no iPhone em português brasileiro, com navegação inspirada no iPhone. O leitor é estático e funciona sem conta de usuário, servidor de dados ou bibliotecas de terceiros no navegador.

A página mostra uma **reconstrução do texto exportado**. As cores, a moldura, o avatar de iniciais e o agrupamento visual são escolhas de apresentação. Os horários, autores e registros vêm do arquivo aberto. A tela não comprova entrega, leitura, autoria ou autenticidade e não reproduz ações como enviar, editar ou excluir mensagens e fazer ligações.

## Como consultar

1. Abra o leitor e toque em **Escolher arquivos**. Para uso local, abra `docs/index.html` mantendo os arquivos ao lado.
2. Selecione um ou vários ZIPs do WhatsApp, sem descompactar. Também é possível abrir diretamente o `_chat.txt` ou o pacote offline. Se já houver uma cópia protegida, toque em **Abrir outros arquivos**.
3. Se escolher vários arquivos, confira a data, a quantidade de registros e os anexos de cada um. Toque no que deseja ler. Use **+ → Trocar arquivo** para mudar de versão ou escolher mais arquivos.
4. Toque no nome do contato para baixar o TXT original ou conferir o SHA-256. O leitor mostra uma exportação por vez na ordem de origem, inclusive quando um horário recua. Ele mantém as versões separadas e associa as favoritas ao texto aberto.
5. Para reabrir o arquivo atual com senha, use **Mais opções → Guardar com senha**. Só uma cópia pode ser guardada por vez neste navegador. Mantenha os originais em segurança.

### Formatos de arquivo

O leitor aceita exportações entre duas pessoas com datas e horas no formato `[dd/mm/aaaa, hh:mm:ss]`. O ZIP precisa conter um único `_chat.txt`, inclusive se não houver mídias. Um ZIP com várias conversas dentro dele deve ser separado por exportação. Cada ZIP deve ter menos de 700 MiB. O texto pode ocupar até 16 MiB e cada anexo, até 64 MiB. Os anexos compatíveis são lidos sob demanda. O nome externo do arquivo pode variar.

Os registros que indicam mídias omitidas ou mensagens apagadas continuam visíveis. Para acessar um anexo é necessário abrir a versão que o contém. A leitura de um TXT não recupera anexos ausentes.

### Atalhos e recursos

| Controle | O que faz |
| --- | --- |
| Lupa, Ctrl+F, ⌘F ou barra | Pesquisa sem distinguir maiúsculas ou acentos, com filtros de participante e dia |
| Setas, Enter e Shift+Enter | Percorrem os resultados. Toque na contagem para ver a lista |
| Calendário | Vai a um dia, mês ou número de registro. Dias vazios avançam para o próximo dia com conteúdo |
| Foto no topo | Abre mídias, áudios, links e documentos. Cada item permite voltar à conversa |
| Toque em um balão | Mostra opções para copiar, consultar dados e linha do TXT, favoritar ou selecionar |
| Mais opções → Aparência | Ajusta o tema, o tamanho do texto, os segundos e a largura de leitura no computador |
| Seleção → três pontos | Copia, salva em TXT ou abre a impressão com identificação da seleção e da origem |
| Esc | Fecha a tela atual, a busca ou o modo de seleção |

O pacote offline com `Abrir.html` também é compatível. O leitor extrai o texto codificado sem executar o HTML do pacote. Usa os áudios em M4A quando disponíveis e preserva o Opus original para download. A prévia de PDFs, sons e vídeos depende do navegador e dos formatos instalados. Arquivos de escritório podem ser baixados e abertos nos aplicativos correspondentes.

## Manutenção no GitHub Pages

**Separe o leitor dos dados particulares.** Publique somente o projeto desta pasta. Nunca envie o histórico, os ZIPs pessoais, documentos ou arquivos HTML com conversas incorporadas.

Este repositório usa a pasta `docs` da branch `main`. Para atualizar o site, envie as alterações revisadas a essa branch. O script de publicação abaixo só é necessário para uma nova instalação separada.

### Publicação assistida em outro repositório

Com [Node.js](https://nodejs.org/), [Git](https://git-scm.com/) e [GitHub CLI](https://cli.github.com/) instalados, abra um terminal na pasta extraída e execute o comando abaixo.

~~~sh
node scripts/publish.mjs
~~~

O script executa os testes e prepara uma pasta temporária com uma lista fechada de arquivos. Confira a conta pessoal exibida antes de confirmar. O comando cria o repositório público leitor-de-conversas e configura o GitHub Pages na branch main, pasta /docs. A autenticação ocorre pelo GitHub CLI. Se o repositório já existir, a criação é interrompida para evitar sobreposição. Use o comando abaixo para conferir o pacote sem acessar o GitHub.

~~~sh
node scripts/publish.mjs --check
~~~

### Configuração manual

Crie um repositório e envie apenas os arquivos do projeto, preservando as pastas. Em **Settings → Pages → Build and deployment**, escolha **Deploy from a branch**, branch **main** e pasta **/docs**. Salve e aguarde a conclusão da implantação.

- [Como criar um site no GitHub Pages](https://docs.github.com/pt/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- [Configurar a fonte de publicação](https://docs.github.com/pt/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Desenvolvimento e testes

O projeto usa JavaScript, HTML e CSS nativos. Requer Node.js 22 ou superior para testes. Nenhum processo de compilação é necessário para servir docs.

~~~sh
npm test
~~~

Para conferir a navegação com dados sintéticos no Chromium e no WebKit, use os comandos abaixo em um ambiente de desenvolvimento com Python 3 disponível como `python3`.

~~~sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.56.1
npx playwright install chromium webkit
npm run test:browser
~~~

A integração contínua testa o analisador, o formato dos arquivos, a validação de entradas, a separação dos dados e a estrutura da página. O teste de navegador usa o código publicado com ZIPs fictícios, alterna entre versões e verifica a separação das favoritas e a reabertura com senha.

| Componente | Responsabilidade |
| --- | --- |
| docs/core.js | Leitura de ZIP, CRC-32, identificação da exportação, análise do TXT e busca |
| docs/app.js | Interface, rolagem em blocos, anexos, seleções, impressão e acessibilidade |
| docs/vault.js | Cópia local opcional no IndexedDB, com criptografia por blocos |
| docs/icons.js, docs/pattern.svg e docs/style.css | Ícones, textura, temas e adaptação à tela |
| tests | Testes automatizados com dados fictícios |
| scripts/publish.mjs | Preparação e publicação por lista de arquivos permitidos |

Consulte [SECURITY.md](SECURITY.md) para entender o armazenamento e os limites de privacidade. Este projeto é independente, sem vínculo com WhatsApp, Meta ou Apple.
