# Privacidade e integridade

## O que fica no navegador

- O navegador lê o TXT, o ZIP ou a pasta selecionada. Escolha apenas a pasta que contém a exportação. O site não envia arquivos, mensagens, nomes ou anexos a serviços externos. A hospedagem recebe as requisições normais dos arquivos públicos da página.
- A folha de estilos, os ícones e a textura são locais. A política de conteúdo bloqueia conexões programáticas. Apenas links HTTP e HTTPS podem ser abertos manualmente. A página de destino pode registrar o acesso e os parâmetros do próprio link.
- O tema, o tamanho do texto, a exibição de segundos, a posição dos remetentes e os números dos registros favoritos são preferências locais sem criptografia. Não incluem o corpo das mensagens. Em computador compartilhado, limpe os dados do site após o uso.
- A opção de guardar uma cópia usa IndexedDB, PBKDF2 com SHA-256, 600 mil iterações, sal aleatório e AES-GCM de 256 bits. Cada bloco tem um vetor de inicialização aleatório e dados associados à posição, ao tipo e ao tamanho do arquivo. A senha e a chave derivada não são gravadas pelo leitor.
- Para pastas, ZIPs internos e ZIPs a partir de 700 MiB, a opção de salvar com senha guarda apenas o TXT. A remoção da cópia pelo botão da tela inicial mantém os originais, as preferências e os arquivos já baixados. O navegador pode remover dados por falta de espaço. Mantenha cópias dos originais em local seguro.

## Limites

Um site do GitHub Pages pode ser público mesmo quando o repositório é privado. Não inclua dados pessoais no histórico do Git, em issues, em artefatos de integração contínua ou em prints. A lista permitida do publicador e o .gitignore reduzem o risco de inclusão acidental. Eles não substituem uma conferência antes do envio.

Outras páginas hospedadas na mesma origem podem acessar o armazenamento do navegador. Use uma origem de confiança, mantenha o aparelho bloqueado e use uma senha exclusiva. Uma página modificada ou uma extensão com acesso ao conteúdo pode ler os dados enquanto estiverem abertos. Para informações sensíveis, prefira usar uma cópia local revisada e desconectada.

O leitor mostra o SHA-256 do texto selecionado e usa esse valor para separar as favoritas de cada versão. A abertura não depende de uma lista de textos ou anexos previamente cadastrados. O índice do ZIP contém CRC-32 e tamanhos. A verificação de cada entrada ocorre na leitura. Esses controles não autenticam participantes e não certificam a origem das mensagens. O leitor não tenta recuperar conteúdo apagado.

Em caso de falha, comunique o problema ao mantenedor de forma privada. Descreva a versão do navegador e utilize somente exemplos fictícios.
