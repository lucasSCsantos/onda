# O Drive é acessado por uma service account que só cria e lê, nunca apaga

Esta decisão cobre as Pastas dos Eventos e a seção Arquivos. O envio de uma capa para uma pasta comum do Drive usa OAuth de uma
conta com permissão de escrita. Em um Drive compartilhado do Workspace, a conta de serviço também pode enviar capas.

O app fala com o Drive do ministério por uma service account com acesso de editora a uma pasta compartilhada comum (o ministério ainda não tem Google Workspace, então não há Drive compartilhado). O app cria as Pastas dos Eventos e lê os Arquivos, e nunca apaga nem sobrescreve nada; toda leitura valida que o item está dentro da pasta raiz. Como a pasta é comum, as pastas criadas ficam com a service account como dona, e o ministério não as apaga ou move pela conta pessoal; trocar por um Drive compartilhado, quando existir, resolve isso sem mudar o app.
