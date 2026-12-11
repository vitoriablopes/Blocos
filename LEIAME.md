# Bloco no seu próprio site (grátis)

Este guia coloca o Bloco no ar no GitHub Pages, com **login pelo Google** e os dados de cada pessoa guardados numa **pasta oculta do Google Drive dela**. Tudo nos planos gratuitos.

São quatro partes. Só a parte 1 é obrigatória; sem as outras o Bloco funciona, mas só no navegador (sem conta).

| Parte | Para quê | Tempo |
|---|---|---|
| 1. GitHub Pages | Pôr o site no ar | 10 min |
| 2. Google Cloud | Botão "Entrar com Google" e dados no Drive | 15 min |
| 3. Cloudflare Worker | Importar pela API do Notion e não pedir login a cada hora | 10 min |
| 4. Integração do Notion | Seu token para importar | 3 min |

---

## 1. Pôr o site no ar (GitHub Pages)

1. Crie uma conta em github.com (se ainda não tiver).
2. **New repository** → nome `bloco` → **Public** → *Create repository*.
3. Na página do repositório: **Add file → Upload files**. Arraste **todos os arquivos desta pasta** (inclusive `config.js`, `sw.js`, `manifest.webmanifest`, os ícones e a pasta `worker`). *Commit changes*.
4. **Settings → Pages** → em *Build and deployment*: Source **Deploy from a branch**, Branch **main** e pasta **/ (root)** → *Save*.
5. Em 1–2 minutos o site abre em `https://SEU-USUARIO.github.io/bloco/`.

> Guarde dois endereços: o **site** (`https://SEU-USUARIO.github.io/bloco/`) e a **origem** (`https://SEU-USUARIO.github.io`, sem barra e sem `/bloco`).

## 2. Login com Google e dados no Drive

1. Abra console.cloud.google.com → no topo, **Selecionar projeto → Novo projeto** → nome `Bloco` → *Criar*.
2. Menu ☰ → **APIs e serviços → Biblioteca** → procure **Google Drive API** → **Ativar**.
3. Menu ☰ → **Google Auth Platform** (ou *Tela de consentimento OAuth*) → *Começar*:
   - Nome do app: `Bloco`; e-mail de suporte: o seu.
   - Público: **Externo**.
   - Contato: o seu e-mail → *Criar*.
4. **Acesso a dados → Adicionar ou remover escopos** → marque `.../auth/drive.appdata` (e, se aparecerem, `openid`, `.../auth/userinfo.email` e `.../auth/userinfo.profile`) → *Atualizar* → *Salvar*. Todos são **não sensíveis**.
5. **Público → Publicar app** (status *Em produção*). Isso evita que o acesso expire a cada 7 dias, o que acontece no modo *Teste*.
6. **Clientes → Criar cliente**:
   - Tipo: **Aplicativo da Web**.
   - **Origens JavaScript autorizadas**: a sua origem (`https://SEU-USUARIO.github.io`). Para testar no computador, adicione também `http://localhost:8000`.
   - Não precisa de URI de redirecionamento.
   - *Criar*. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`) e a **Chave secreta do cliente** (usada só na parte 3).
7. No GitHub, abra `config.js` → ✏️ editar → cole o ID em `googleClientId` → *Commit changes*.

Pronto: o site já mostra **Entrar com Google**. As páginas ficam na *pasta de dados do app* do Drive (`appDataFolder`): ela não aparece em drive.google.com, ocupa espaço da cota normal de 15 GB e só este ID de cliente consegue abri-la. Para ver o tamanho ou apagar tudo: Drive → ⚙ Configurações → **Gerenciar apps** → Bloco → *Excluir dados ocultos do app*.

> Sem a parte 3, o Google entrega um acesso que dura 1 hora. Quando vence, o Bloco renova no seu próximo clique (uma janelinha pisca e fecha). Com a parte 3, isso acontece sem janelinha.

## 3. Cloudflare Worker (importar pela API do Notion e login que dura)

O navegador não pode chamar a API do Notion direto, então um pequeno programa gratuito na Cloudflare faz a ponte. Ele **só lê** do Notion e não guarda nada.

1. Crie uma conta em dash.cloudflare.com (plano Free: 100 mil chamadas por dia).
2. **Workers e Pages → Criar → Worker** → nome `bloco` → *Implantar*.
3. **Editar código** → apague tudo → cole o conteúdo de `worker/bloco-worker.js` → **Implantar**.
4. **Configurações → Variáveis e segredos → Adicionar**:
   - `ALLOWED_ORIGINS` (Texto): a sua origem, `https://SEU-USUARIO.github.io` (se for testar local, separe por vírgula: `https://SEU-USUARIO.github.io,http://localhost:8000`).
   - `GOOGLE_CLIENT_ID` (Texto): o ID do cliente da parte 2.
   - `GOOGLE_CLIENT_SECRET` (**Segredo**): a chave secreta da parte 2.
   - *Implantar*.
5. Copie o endereço do Worker (algo como `https://bloco.SEU-NOME.workers.dev`) e cole em `worker` no `config.js` do GitHub.

As duas últimas variáveis são opcionais: sem elas, o Worker continua servindo para o Notion, e o login funciona como descrito no fim da parte 2. Se você colocá-las depois, saia da conta e entre de novo no Bloco.

## 4. Integração do Notion (para importar pela API)

1. Abra notion.so/profile/integrations → **Nova integração** (tipo **Interna**, no seu espaço de trabalho).
2. Em **Recursos/Capacidades**, ligue **Ler conteúdo**, **Ler comentários** e **Ler informações de usuários**. Não precisa de nenhuma permissão de escrita.
3. Copie o **Internal Integration Secret** (`ntn_…`).
4. No Notion, em cada página **de topo** que você quer trazer: **⋯ → Conexões → Bloco**. Tudo o que estiver dentro vem junto.
5. No Bloco: **Importar do Notion → Pela API do Notion** → cole o token → *Salvar token*. Ele fica só naquele navegador.

---

## Importação completa (recomendado)

Em **Importar do Notion → Importação completa**: cole o token (parte 4), deixe marcado *Tudo o que a integração alcança* (ou escolha páginas) e envie o export em **HTML** das mesmas páginas. A API traz a estrutura (fórmulas, relações, visualizações, modelos) e o export completa o que a API não entrega (comentários resolvidos, blocos sem suporte, imagens que falharem, páginas que a integração não alcançou, fonte das páginas). No fim aparece a lista do que nenhum dos dois trouxe.

## Importar sem API: export do Notion (.zip)

Funciona mesmo sem as partes 3 e 4. No Notion: **⋯ → Exportar** (uma página) ou **Configurações → Geral → Exportar todo o conteúdo**.

- Formato **HTML** (recomendado): traz cores, ícones, capas, colunas, cores das opções e comentários.
- Formato **Markdown & CSV**: mais simples; perde cores, ícones, capas, colunas e comentários.
- Ligue **Incluir subpáginas** e **Criar pastas para subpáginas**; em *Incluir conteúdo*, escolha **Tudo**.
- Envie o .zip como veio, em **Importar do Notion → Arquivo exportado**. No fim aparece a lista do que não veio.

## Levar o que você já tem no Bloco do Claude

No Bloco do Claude: **Backup e restauração → Backup completo com imagens e arquivos → Baixar .zip**. No seu site: **Backup e restauração → Restaurar backup** → escolha o .zip. As imagens sobem para o seu Drive.

## Atualizar o Bloco

Envie os arquivos novos para o mesmo repositório (Add file → Upload files), **sem trocar o seu `config.js`**. Quem abrir o site recebe a versão nova; os dados ficam onde estão.

## Como o código está organizado

- `src/` — o código-fonte, um arquivo por parte do app.
- `bloco.min.js`, `style.min.css`, `icons-tags.js`, `index.html`, `sw.js` — a versão publicada, gerada a partir de `src/` com `node build.mjs .` (precisa do esbuild: `npm i esbuild`). Ela junta e compacta tudo num arquivo só, para o site abrir mais rápido.
- `config.js` — a sua configuração (não é gerado; o build não mexe nele).
- `worker/` — o Worker da Cloudflare.

## Problemas comuns

- **"Error 400: redirect_uri_mismatch" ou "origin_mismatch"** — a origem na parte 2.6 não bate com o endereço do site. Use só `https://SEU-USUARIO.github.io` (sem `/bloco`).
- **"Acesso bloqueado: o app não concluiu a verificação"** — o app está em *Teste*: publique (parte 2.5) ou adicione seu e-mail em *Público → Usuários de teste*.
- **Importar pela API diz que não tem acesso** — faltou conectar a integração na página (parte 4.4).
- **"O Worker recusou este endereço"** — confira `ALLOWED_ORIGINS` (parte 3.4).
