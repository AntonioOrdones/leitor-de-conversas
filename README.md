# Leitor de conversa

[**Abrir o leitor no GitHub Pages**](https://antonioordones.github.io/leitor-de-conversas/)

Visualizador de uma única conversa exportada, com navegação inspirada no iPhone. O leitor é estático e funciona sem conta de usuário, servidor de dados ou bibliotecas de terceiros no navegador.

A página mostra uma **reconstrução do texto exportado**. As cores, a moldura, o avatar de iniciais e o agrupamento visual são escolhas de apresentação. Os horários, autores e registros vêm do arquivo aberto. A tela não comprova entrega, leitura, autoria ou autenticidade e não reproduz ações como enviar, editar ou excluir mensagens e fazer ligações.

## Como consultar

1. Abra a página em um navegador moderno. Para usar a versão local, abra o arquivo index.html na pasta docs mantendo os arquivos ao lado.
2. Escolha o ZIP original do WhatsApp ou o pacote offline, sem descompactar. Ambos permitem consultar o texto e os anexos. Se você só tem o arquivo `_chat.txt`, selecione-o para ler as mensagens. Se o texto estiver aberto, use o botão de mais opções para vincular o ZIP.
3. Toque no nome do contato para ver informações, baixar o TXT original e consultar o resumo SHA-256. A ordem da exportação é mantida, inclusive quando um horário recua.
4. Para reabrir sem escolher o arquivo outra vez, use **Mais opções → Guardar com senha**. A cópia fica apenas nesse navegador. Guarde o original em segurança.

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

O leitor aceita os dois ZIPs originais vinculados a esta instalação e o pacote offline correspondente. Neste último, a reprodução usa as cópias de áudio em M4A e o download preserva o Opus original. Ao abrir o pacote no site, o leitor extrai o texto codificado sem executar o HTML do pacote. A conferência usa um resumo do texto e do índice de arquivos. Não há busca de mensagens remotas. Prévia de PDF, som e vídeo dependem do navegador e dos formatos instalados. Arquivos de escritório podem ser baixados e abertos nos aplicativos correspondentes. Conteúdo já omitido ou apagado permanece indicado como tal.

## Manutenção no GitHub Pages

**Separe o leitor dos dados particulares.** Publique somente o projeto desta pasta. Nunca envie o histórico, os ZIPs pessoais, documentos ou arquivos HTML com conversas incorporadas.

Este repositório usa a pasta `docs` da branch `main`. Para atualizar o site, envie as alterações revisadas a essa branch. O script de publicação abaixo só é necessário para uma nova instalação separada.

### Publicação assistida em outro repositório

Com [Node.js](https://nodejs.org/), [Git](https://git-scm.com/) e [GitHub CLI](https://cli.github.com/) instalados, abra um terminal na pasta extraída e execute o comando abaixo.

~~~sh
node scripts/publish.mjs
~~~

O script executa os testes e prepara uma pasta temporária com uma lista fechada de arquivos. Confira a conta pessoal exibida antes de confirmar. O comando cria o repositório público leitor-de-conversa e configura o GitHub Pages na branch main, pasta /docs. A autenticação ocorre pelo GitHub CLI. Se o repositório já existir, a criação é interrompida para evitar sobreposição. Use o comando abaixo para conferir o pacote sem acessar o GitHub.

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

Para conferir a navegação com dados sintéticos no Chromium e no WebKit, use os comandos abaixo em um ambiente de desenvolvimento.

~~~sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.56.1
npx playwright install chromium webkit
npm run test:browser
~~~

A integração contínua testa o analisador, o formato dos arquivos, a validação de entradas, a separação dos dados e a estrutura da página. O teste de navegador usa uma cópia temporária em memória, sem mudar a identificação do leitor publicado.

| Componente | Responsabilidade |
| --- | --- |
| docs/core.js | Leitura de ZIP, CRC-32, identificação da exportação, análise do TXT e busca |
| docs/app.js | Interface, rolagem em blocos, anexos, seleções, impressão e acessibilidade |
| docs/vault.js | Cópia local opcional no IndexedDB, com criptografia por blocos |
| docs/icons.js, docs/pattern.svg e docs/style.css | Ícones, textura, temas e adaptação à tela |
| tests | Testes automatizados com dados fictícios |
| scripts/publish.mjs | Preparação e publicação por lista de arquivos permitidos |

Consulte [SECURITY.md](SECURITY.md) para entender o armazenamento e os limites de privacidade. Este projeto é independente, sem vínculo com WhatsApp, Meta ou Apple.
