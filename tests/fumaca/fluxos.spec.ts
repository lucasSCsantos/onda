import { createClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** Testes de fumaça dos fluxos críticos do MVP, no tamanho de tela de um celular. */

const saida = execSync("pnpm exec supabase status -o env", { encoding: "utf8" });
const lerAmbiente = (nome: string) => saida.match(new RegExp(`^${nome}="?([^"\r\n]*)"?`, "m"))?.[1] ?? "";
const admin = createClient(lerAmbiente("API_URL"), lerAmbiente("SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SENHA = "senha-de-teste-123";

/** Convite de Líder do louvor, gerado direto no banco (como o Admin faria na tela de convites). */
async function novoConvite(): Promise<string> {
  const funcao = await admin.from("funcoes").select("id").eq("nome", "Líder do louvor").single();
  const convite = await admin
    .from("convites")
    .insert({ nivel: "lider", funcao_id: funcao.data!.id })
    .select("codigo")
    .single();
  if (convite.error) throw convite.error;
  return convite.data.codigo;
}

/** Convite de Líder do ensino: a Função em Ensino que cadastra Professores sem ser Admin. */
async function novoConviteDeEnsino(): Promise<string> {
  const funcao = await admin.from("funcoes").select("id").eq("nome", "Líder do ensino").single();
  const convite = await admin.from("convites").insert({ nivel: "lider", funcao_id: funcao.data!.id }).select("codigo").single();
  if (convite.error) throw convite.error;
  return convite.data.codigo;
}

/** Convite de Admin, sem Função. */
async function novoConviteDeAdmin(): Promise<string> {
  const convite = await admin.from("convites").insert({ nivel: "admin" }).select("codigo").single();
  if (convite.error) throw convite.error;
  return convite.data.codigo;
}

async function cadastrar(page: Page, nome: string, convite?: string) {
  await page.goto(convite ? `/cadastro?convite=${convite}` : "/cadastro");
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("E-mail").fill(`${crypto.randomUUID()}@teste.onda`);
  await page.getByLabel("Data de nascimento").fill("1995-05-10");
  await page.getByRole("radio", { name: "Masculino" }).check();
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta" }).click();
}

const hoje = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());

test("pula o primeiro domingo ao criar uma Série com lembretes", async ({ page }) => {
  await cadastrar(page, "Abel Exceções", await novoConvite());
  const titulo = `Série com exceção ${crypto.randomUUID().slice(0, 8)}`;

  await page.getByRole("link", { name: "Novo Evento" }).click();
  await page.getByRole("link", { name: /Ensaio de louvor/ }).click();
  await page.getByLabel("Título").fill(titulo);
  await page.getByLabel("Data", { exact: true }).fill("2031-02-02");
  await page.getByRole("combobox", { name: /^Repetir/ }).click();
  await page.getByRole("option", { name: "Toda semana" }).click();
  await page.getByRole("checkbox", { name: "Primeiro", exact: true }).check();
  await page.getByLabel(/^Depois de quantas Ocorrências/).fill("2");
  await page.getByRole("button", { name: "Adicionar lembrete" }).click();
  await page.getByLabel("Hora da postagem").fill("18:00");
  await page.getByRole("button", { name: "Adicionar lembrete" }).click();
  await page.getByLabel("Dias antes").nth(1).fill("10000");
  await page.getByLabel("Hora da postagem").nth(1).fill("09:00");
  await page.getByRole("button", { name: "Criar Evento" }).click();
  await expect(page.getByRole("status")).toContainText("10000 dias antes às 09:00 em 2 Ocorrências");

  const { data: ocorrencias } = await admin.from("eventos").select("id,inicio,numero_da_ocorrencia")
    .eq("titulo", titulo).order("inicio").throwOnError();
  const diaLocal = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" });
  expect(ocorrencias.map((evento) => diaLocal.format(new Date(evento.inicio)))).toEqual(["2031-02-09", "2031-02-16"]);
  expect(ocorrencias.map((evento) => evento.numero_da_ocorrencia)).toEqual([1, 2]);
  const { data: postagens } = await admin.from("eventos").select("inicio").eq("titulo", `Lembrete — ${titulo}`)
    .order("inicio").throwOnError();
  expect(postagens.map((postagem) => diaLocal.format(new Date(postagem.inicio)))).toEqual(["2031-02-08", "2031-02-15"]);
  await page.goto(`/eventos/${ocorrencias[0].id}`);
  await expect(page.getByText(/exceto o primeiro domingo do mês/)).toBeVisible();
});

test("cria uma Postagem de Lembrete pelo formulário e avisa do horário passado", async ({ page }) => {
  await cadastrar(page, "Abel Lembretes", await novoConvite());
  const titulo = `Ensaio com lembrete ${crypto.randomUUID().slice(0, 8)}`;
  const dia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" })
    .format(new Date(Date.now() + 10 * 86_400_000));

  await page.getByRole("link", { name: "Novo Evento" }).click();
  await page.getByRole("link", { name: /Ensaio de louvor/ }).click();
  await page.getByLabel("Título").fill(titulo);
  await page.getByLabel("Data", { exact: true }).fill(dia);
  await page.getByRole("button", { name: "Adicionar lembrete" }).click();
  await page.getByLabel("Hora da postagem").fill("18:00");
  await page.getByRole("button", { name: "Adicionar lembrete" }).click();
  await page.getByLabel("Dias antes").nth(1).fill("20");
  await page.getByLabel("Hora da postagem").nth(1).fill("09:00");
  await page.getByRole("button", { name: "Criar Evento" }).click();
  await expect(page.getByRole("status")).toContainText("20 dias antes às 09:00");

  const { data: origem } = await admin.from("eventos").select("id").eq("titulo", titulo).single().throwOnError();
  const { data: postagens } = await admin.from("eventos").select("id,titulo,status").eq("evento_divulgado_id", origem.id).throwOnError();
  expect(postagens).toMatchObject([{ titulo: `Lembrete — ${titulo}`, status: "rascunho" }]);

  await page.goto(`/eventos/${origem.id}/editar`);
  await page.getByRole("combobox", { name: /^Status/ }).click();
  await page.getByRole("option", { name: "Adiado" }).click();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/eventos/${origem.id}$`));
  const suspenso = await admin.from("eventos").select("status").eq("id", postagens[0].id).single().throwOnError();
  expect(suspenso.data.status).toBe("adiado");

  const dataNova = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" })
    .format(new Date(Date.now() + 12 * 86_400_000));
  await page.goto(`/eventos/${origem.id}/editar`);
  await page.getByLabel("Data", { exact: true }).fill(dataNova);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/eventos/${origem.id}$`));
  const retomado = await admin.from("eventos").select("status,inicio").eq("id", postagens[0].id).single().throwOnError();
  const esperado = new Date(Date.parse(`${dataNova}T21:00:00Z`) - 86_400_000).toISOString();
  expect(retomado.data.status).toBe("rascunho");
  expect(new Date(retomado.data.inicio).toISOString()).toBe(esperado);
});

test("login por convite: a pessoa entra no Mural com a Função do convite", async ({ page }) => {
  await page.goto(`/cadastro?convite=${await novoConvite()}`);
  await expect(page.getByText("Líder do louvor")).toBeVisible();

  await cadastrar(page, "Líder de Fumaça", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(page.getByRole("link", { name: "Calendário" })).toBeVisible();
});

test("sem convite, a pessoa fica aguardando aprovação e não vê o Mural", async ({ page }) => {
  await cadastrar(page, "Pessoa de Fora");
  await expect(page.getByText(/aguard/i).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Calendário" })).toHaveCount(0);
});

test("criar um Evento com capa e abri-lo pelo calendário no celular", async ({ page }) => {
  // O nome começa com "Ab" para ficar entre os primeiros da lista de Responsáveis: o banco local acumula contas dos
  // testes de RLS, e a consulta devolve no máximo mil linhas em ordem alfabética.
  await cadastrar(page, "Abel Fumaça", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();

  const titulo = `Ensaio de fumaça ${crypto.randomUUID().slice(0, 8)}`;
  await page.getByRole("link", { name: "Novo Evento" }).click();
  await page.getByRole("link", { name: /Ensaio de louvor/ }).click();
  await page.getByLabel("Título").fill(titulo);
  await page.getByLabel("Data", { exact: true }).fill(hoje());
  const imagem = await sharp({ create: { width: 80, height: 45, channels: 3, background: "#354e67" } }).png().toBuffer();
  await page.getByLabel("Capa do Evento (opcional)").setInputFiles({
    name: "capa.png",
    mimeType: "image/png",
    buffer: imagem,
  });
  // Quem cria já vem como Responsável.
  await expect(page.getByRole("combobox", { name: /Responsável/ })).toContainText("Abel Fumaça");
  await page.getByRole("button", { name: "Criar Evento" }).click();
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();

  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Calendário" }).click();
  await page.getByRole("link", { name: new RegExp(titulo) }).first().click();
  const capa = page.getByRole("img", { name: "Capa do Evento" });
  await expect(capa).toBeVisible();
  await expect(capa).toHaveJSProperty("naturalWidth", 80);

  // No celular não pode haver rolagem lateral.
  const larguraExcedida = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(larguraExcedida).toBeLessThanOrEqual(0);
});

test("Postagem exige uma plataforma e mostra a seleção ao criar e editar", async ({ page }) => {
  test.slow();
  await cadastrar(page, "Abel Postagem", await novoConviteDeAdmin());
  const titulo = `Postagem de fumaça ${crypto.randomUUID().slice(0, 8)}`;
  await page.getByRole("link", { name: "Novo Evento" }).click();
  await page.waitForURL("**/eventos/novo");
  await page.getByRole("link", { name: /^Postagem\b/ }).click();
  await page.waitForURL("**/eventos/novo/*");
  await page.getByLabel("Título").fill(titulo);
  await page.getByLabel("Publicação", { exact: true }).fill(hoje());

  const criar = page.getByRole("button", { name: "Criar Evento" });
  await criar.click();
  await expect(page.getByText("Preencha “Plataforma”.", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Instagram" }).check();
  await page.getByRole("checkbox", { name: "YouTube" }).check();
  await criar.click();
  await page.waitForURL((url) => url.pathname === "/");

  await page.goto("/calendario?visao=lista");
  const postagem = page.getByRole("region", { name: "Lista", exact: true }).getByRole("link", { name: titulo, exact: true });
  await expect(postagem).toHaveCount(1);
  await expect(postagem.locator("xpath=ancestor::li[1]")).toContainText("Instagram, YouTube");
  await postagem.click();
  await expect(page.getByText("Instagram, YouTube", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Editar", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Instagram" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "YouTube" })).toBeChecked();
  await page.getByRole("checkbox", { name: "WhatsApp" }).check();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).not.toHaveURL(/\/editar$/, { timeout: 20_000 });
  await expect(page.getByText("Instagram, WhatsApp, YouTube", { exact: true })).toBeVisible();
});

test("menu hambúrguer: abre, mostra os destinos, fecha com Esc e ao navegar", async ({ page }) => {
  await cadastrar(page, "Menu de Fumaça", await novoConvite());
  const botao = page.getByRole("button", { name: "Abrir menu" });
  await expect(botao).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link", { name: "Adolescentes" })).toBeHidden();

  await botao.click();
  const menu = page.getByRole("button", { name: "Fechar menu" });
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "Adolescentes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Adolescentes" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Abrir menu" })).toBeFocused();

  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Calendário" }).click();
  await expect(page).toHaveURL(/\/calendario/);
  await expect(page.getByRole("link", { name: "Adolescentes" })).toBeHidden();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(page.getByRole("link", { name: "Calendário" })).toHaveAttribute("aria-current", "page");
});

test("Painel do dia: tocar num dia abre o painel com a URL refletindo o dia, e fecha", async ({ page }) => {
  await cadastrar(page, "Painel de Fumaça", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();

  await page.goto("/calendario?visao=mes");
  const painel = page.getByRole("dialog");
  await expect(painel).toBeHidden();

  await page.locator(`a[href*="abrir=${hoje()}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`abrir=${hoje()}`));
  await expect(painel).toBeVisible();
  await expect(painel.getByRole("button", { name: "Fechar" })).toBeVisible();

  await painel.getByRole("button", { name: "Fechar" }).click();
  await expect(painel).toBeHidden();
  await expect(page).not.toHaveURL(/abrir=/);

  // Esc fecha, e o voltar do navegador também.
  await page.locator(`a[href*="abrir=${hoje()}"]`).first().click();
  await expect(painel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(painel).toBeHidden();
  await expect(page).not.toHaveURL(/abrir=/);

  await page.locator(`a[href*="abrir=${hoje()}"]`).first().click();
  await expect(painel).toBeVisible();
  await page.goBack();
  await expect(painel).toBeHidden();
});

test("painel do Admin: indicadores, cartões e navegação; o Líder não entra", async ({ page }) => {
  await cadastrar(page, "Admin de Fumaça", await novoConviteDeAdmin());
  await page.getByRole("button", { name: "Abrir menu" }).click();
  // O header do Admin tem só Calendário, Adolescentes e Administração.
  await expect(page.getByRole("link", { name: "Professores" })).toBeHidden();
  await page.getByRole("link", { name: "Administração" }).click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Administração" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Indicadores" }).getByText("Aguardando aprovação")).toBeVisible();
  await expect(page.getByRole("region", { name: "Indicadores" }).getByText("Eventos sem Responsável")).toBeVisible();
  const secoes = page.getByRole("region", { name: "Seções" });
  for (const nome of ["Usuários", "Convites", "Catálogo", "Professores", "Exportar"]) {
    await expect(secoes.getByRole("link", { name: new RegExp(nome) })).toBeVisible();
  }

  await secoes.getByRole("link", { name: /Convites/ }).click();
  await expect(page.getByRole("heading", { name: "Novo convite" })).toBeVisible();
  // No celular não há sidebar; a navegação administrativa está no menu.
  await expect(page.getByRole("navigation", { name: "Administração" })).toBeHidden();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(page.getByRole("link", { name: "Usuários" })).toBeVisible();
});

test("Professores no Admin: a barra lateral continua e o item fica ativo; /professores leva para dentro do Admin", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await cadastrar(page, "Admin de Professores", await novoConviteDeAdmin());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await page.goto("/admin");
  const barra = page.getByRole("navigation", { name: "Administração" });
  await barra.getByRole("link", { name: "Professores" }).click();

  await expect(page).toHaveURL(/\/admin\/professores$/);
  await expect(page.getByRole("heading", { name: "Novo Professor" })).toBeVisible();
  await expect(barra).toBeVisible();
  await expect(barra.getByRole("link", { name: "Professores" })).toHaveAttribute("aria-current", "page");

  await page.goto("/professores");
  await expect(page).toHaveURL(/\/admin\/professores$/);
});

test("Professores fora do Admin: o líder de Ensino abre pelo menu e continua em /professores", async ({ page }) => {
  await cadastrar(page, "Líder de Ensino", await novoConviteDeEnsino());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Professores" }).click();

  await expect(page).toHaveURL(/\/professores$/);
  await expect(page.getByRole("heading", { name: "Novo Professor" })).toBeVisible();
  await page.goto("/admin/professores");
  await expect(page).toHaveURL(/\/$/);
});

test("o formulário de Evento mostra só os campos da Categoria", async ({ page }) => {
  await cadastrar(page, "Campos de Fumaça", await novoConviteDeAdmin());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  const { data: categorias } = await admin.from("categorias").select("id, nome").in("nome", ["Postagem", "Evento extra", "Culto"]);
  const id = (nome: string) => categorias!.find((c) => c.nome === nome)!.id;

  // Postagem: só a Publicação, sem fim, local nem link.
  await page.goto(`/eventos/novo/${id("Postagem")}`);
  await expect(page.getByLabel("Publicação", { exact: true })).toBeVisible();
  for (const oculto of ["Local", "Fim (data)", "Fim (hora)", "Link"]) await expect(page.getByLabel(oculto, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Observações")).toBeVisible();

  // Evento extra: o local é obrigatório, e o navegador barra o envio sem ele.
  await page.goto(`/eventos/novo/${id("Evento extra")}`);
  await expect(page.getByLabel("Local", { exact: true })).toHaveAttribute("required", "");
  await expect(page.getByLabel("Fim (data)")).toBeVisible();

  // Culto: local e link opcionais; as observações já estão na liturgia.
  await page.goto(`/eventos/novo/${id("Culto")}`);
  await expect(page.getByLabel("Local", { exact: true })).not.toHaveAttribute("required", "");
  await expect(page.getByLabel("Link", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Observações", { exact: true })).toHaveCount(0);

  // O Admin configura isso na tela da Categoria, e não há rolagem lateral no celular.
  await page.goto(`/admin/catalogo/${id("Postagem")}`);
  await expect(page.getByRole("combobox", { name: /^Local/ })).toContainText("Oculto");
  await expect(page.getByRole("combobox", { name: /^Fim/ })).toContainText("Oculto");
  const larguraExcedida = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(larguraExcedida).toBeLessThanOrEqual(0);
});

test("tela principal: semana, 'só os meus', estado vazio e Próximos só com o grupo Depois", async ({ page }) => {
  const nome = `Semana ${crypto.randomUUID().slice(0, 6)}`;
  await cadastrar(page, nome, await novoConviteDeAdmin());
  await expect(page.getByRole("heading", { name: "Meus eventos desta semana" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Esta semana no ONDA" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await expect(page.getByText("Você não tem eventos nesta semana.")).toBeVisible();

  // Um Evento da semana em que a pessoa é Responsável aparece nas duas listas, com Categoria, horário, local e Status.
  // Fica na segunda às 00:00: o primeiro horário da semana, para não cair fora do teto de linhas de um banco local cheio.
  const segunda = new Date(`${hoje()}T12:00:00Z`);
  segunda.setUTCDate(segunda.getUTCDate() - ((segunda.getUTCDay() + 6) % 7));
  const diaDaSegunda = segunda.toISOString().slice(0, 10);
  const { data: eu } = await admin.from("perfis").select("id").eq("nome", nome).single();
  const { data: culto } = await admin.from("categorias").select("id").eq("nome", "Culto").single();
  const titulo = `Culto da semana ${crypto.randomUUID().slice(0, 6)}`;
  await admin
    .from("eventos")
    .insert({ titulo, categoria_id: culto!.id, inicio: `${diaDaSegunda}T00:00:00-03:00`, local: "Templo", responsavel_id: eu!.id, status: "planejado", criado_por: eu!.id })
    .throwOnError();
  await page.reload();
  const meus = page.getByRole("region", { name: "Meus eventos desta semana" });
  const cartao = meus.getByRole("listitem").filter({ hasText: titulo }).last();
  await expect(cartao).toContainText("00:00");
  await expect(cartao).toContainText("Culto");
  await expect(cartao).toContainText("Templo");
  await expect(cartao).toContainText("Planejado");
  await expect(page.getByRole("region", { name: "Esta semana no ONDA" }).getByText(titulo)).toBeVisible();
  await expect(page.getByRole("region", { name: "Próximos eventos" }).getByText(titulo)).toHaveCount(0);

  await page.getByRole("link", { name: "Só os meus" }).click();
  await expect(page).toHaveURL(/so-meus=1/);
  await expect(page.getByRole("link", { name: "Ver todos" })).toBeVisible();
  const larguraExcedida = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(larguraExcedida).toBeLessThanOrEqual(0);
});

test("Logs: o Admin vê a própria entrada em frase legível, abre os detalhes e filtra os alertas", async ({ page }) => {
  await cadastrar(page, "Logs de Fumaça", await novoConviteDeAdmin());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await page.goto("/admin/logs");
  await expect(page.getByRole("heading", { name: "Logs", exact: true })).toBeVisible();

  const cadastro = page.getByText("Logs de Fumaça criou uma conta com um convite, como Admin").first();
  await expect(cadastro).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hoje" })).toBeVisible();
  await cadastro.click();
  await expect(page.getByText("Detalhe técnico").first()).toBeVisible();

  await page.getByRole("link", { name: "Alertas e erros" }).click();
  await expect(page).toHaveURL(/aba=alertas/);
  await expect(page.getByText("Logs de Fumaça criou uma conta")).toHaveCount(0);
});

test("Chamada: um toque marca e salva na hora, e a marcação continua depois de recarregar", async ({ page }) => {
  const nome = `Chamada ${crypto.randomUUID().slice(0, 6)}`;
  await cadastrar(page, nome, await novoConviteDeAdmin());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();

  const { data: eu } = await admin.from("perfis").select("id").eq("nome", nome).single();
  const ebd = await admin.from("categorias").select("id, campos_das_categorias(id, nome)").eq("nome", "EBD").single();
  const tema = (ebd.data!.campos_das_categorias as { id: string; nome: string }[]).find((c) => c.nome === "Tema")!.id;
  const aluno = `Ana ${crypto.randomUUID().slice(0, 6)}`;
  await admin.from("adolescentes").insert({ nome: aluno, nascimento: "2011-05-10", genero: "feminino" }).throwOnError();
  const { data: aula } = await admin
    .from("eventos")
    .insert({
      titulo: "EBD de fumaça",
      categoria_id: ebd.data!.id,
      inicio: `${hoje()}T00:01:00-03:00`,
      responsavel_id: eu!.id,
      status: "planejado",
      campos: { [tema]: "Semeador" },
      criado_por: eu!.id,
    })
    .select("id")
    .single()
    .throwOnError();

  await page.goto(`/eventos/${aula.id}`);
  await page.getByRole("link", { name: "Chamada" }).click();
  await expect(page.getByRole("heading", { name: "Chamada" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Procurar Adolescente" }).fill(aluno);
  const marcacoes = page.getByRole("group", { name: `Marcações de ${aluno}` });
  await marcacoes.getByRole("button", { name: "Trouxe bíblia" }).click();
  await expect(page.getByText("Salvo")).toBeVisible();
  await expect(marcacoes.getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await page.getByRole("searchbox", { name: "Procurar Adolescente" }).fill(aluno);
  await expect(page.getByRole("group", { name: `Marcações de ${aluno}` }).getByRole("button", { name: "Trouxe bíblia" })).toHaveAttribute("aria-pressed", "true");
});

test("Chamada do Professor: faz a Chamada da própria aula, sem ver nascimento, e não abre a de outro", async ({ page }) => {
  const nome = `Professor ${crypto.randomUUID().slice(0, 6)}`;
  const convite = await admin.from("convites").insert({ nivel: "professor" }).select("codigo").single();
  if (convite.error) throw convite.error;
  await cadastrar(page, nome, convite.data.codigo);
  await expect(page).not.toHaveURL(/\/cadastro/);

  const { data: eu } = await admin.from("perfis").select("id").eq("nome", nome).single();
  const ebd = await admin.from("categorias").select("id, campos_das_categorias(id, nome)").eq("nome", "EBD").single();
  const campo = (nomeDoCampo: string) => (ebd.data!.campos_das_categorias as { id: string; nome: string }[]).find((c) => c.nome === nomeDoCampo)!.id;
  const aluno = `Bia ${crypto.randomUUID().slice(0, 6)}`;
  await admin.from("adolescentes").insert({ nome: aluno, nascimento: "2011-05-10", genero: "feminino" }).throwOnError();
  // O Responsável é da Liderança; a aula é do Professor pelo campo "Professor".
  const lider = await admin.auth.admin.createUser({ email: `${crypto.randomUUID()}@teste.onda`, password: SENHA, email_confirm: true, user_metadata: { nome: "Responsável da Chamada" } });
  if (lider.error) throw lider.error;
  await admin.from("perfis").update({ nivel: "admin" }).eq("id", lider.data.user.id).throwOnError();
  const aula = async (titulo: string, campos: Record<string, string>) => {
    const { data } = await admin
      .from("eventos")
      .insert({ titulo, categoria_id: ebd.data!.id, inicio: `${hoje()}T00:01:00-03:00`, responsavel_id: lider.data.user.id, status: "planejado", campos: { [campo("Tema")]: "Semeador", ...campos }, criado_por: lider.data.user.id })
      .select("id")
      .single()
      .throwOnError();
    return data.id as string;
  };
  const minha = await aula("EBD do Professor", { [campo("Professor")]: eu!.id });
  const deOutro = await aula("EBD de outro", {});

  await page.goto(`/eventos/${minha}`);
  await page.getByRole("link", { name: "Chamada" }).click();
  await expect(page.getByRole("heading", { name: "Chamada" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Procurar Adolescente" }).fill(aluno);
  const marcacoes = page.getByRole("group", { name: `Marcações de ${aluno}` });
  await marcacoes.getByRole("button", { name: "Presente" }).click();
  await expect(page.getByText("Salvo")).toBeVisible();
  await expect(page.getByText("2011")).toHaveCount(0);

  await page.reload();
  await page.getByRole("searchbox", { name: "Procurar Adolescente" }).fill(aluno);
  await expect(page.getByRole("group", { name: `Marcações de ${aluno}` }).getByRole("button", { name: "Presente" })).toHaveAttribute("aria-pressed", "true");

  const resposta = await page.goto(`/eventos/${deOutro}/chamada`);
  expect(resposta?.status()).toBe(404);
});

test("Cartão de Chamada: o Professor vê a Chamada da aula dele na tela principal, vai direto a ela e depois vê 'feita'", async ({ page }) => {
  const nome = `Cartão ${crypto.randomUUID().slice(0, 6)}`;
  const convite = await admin.from("convites").insert({ nivel: "professor" }).select("codigo").single();
  if (convite.error) throw convite.error;
  await cadastrar(page, nome, convite.data.codigo);
  await expect(page).not.toHaveURL(/\/cadastro/);

  const { data: eu } = await admin.from("perfis").select("id").eq("nome", nome).single();
  const ebd = await admin.from("categorias").select("id, campos_das_categorias(id, nome)").eq("nome", "EBD").single();
  const campo = (nomeDoCampo: string) => (ebd.data!.campos_das_categorias as { id: string; nome: string }[]).find((c) => c.nome === nomeDoCampo)!.id;
  const aluno = `Caio ${crypto.randomUUID().slice(0, 6)}`;
  await admin.from("adolescentes").insert({ nome: aluno, nascimento: "2011-05-10", genero: "feminino" }).throwOnError();
  const lider = await admin.auth.admin.createUser({ email: `${crypto.randomUUID()}@teste.onda`, password: SENHA, email_confirm: true, user_metadata: { nome: "Responsável do Cartão" } });
  if (lider.error) throw lider.error;
  await admin.from("perfis").update({ nivel: "admin" }).eq("id", lider.data.user.id).throwOnError();
  const aula = async (titulo: string, campos: Record<string, string>) => {
    const { data } = await admin
      .from("eventos")
      .insert({ titulo, categoria_id: ebd.data!.id, inicio: `${hoje()}T00:01:00-03:00`, responsavel_id: lider.data.user.id, status: "planejado", campos: { [campo("Tema")]: "Semeador", ...campos }, criado_por: lider.data.user.id })
      .select("id")
      .single()
      .throwOnError();
    return data.id as string;
  };
  await aula("EBD do Cartão", { [campo("Professor")]: eu!.id });
  await aula("EBD sem o Professor", {});

  await page.goto("/");
  const cartao = page.getByRole("region", { name: "Chamada" }).getByRole("article");
  await expect(cartao).toHaveCount(1);
  await expect(cartao).toContainText("Chamada pendente");
  await expect(cartao).toContainText("EBD · EBD do Cartão · 00:01");

  await cartao.getByRole("link", { name: "Fazer a Chamada" }).click();
  await expect(page.getByRole("heading", { name: "Chamada", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Procurar Adolescente" }).fill(aluno);
  await page.getByRole("group", { name: `Marcações de ${aluno}` }).getByRole("button", { name: "Presente" }).click();
  await expect(page.getByText("Salvo")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("region", { name: "Chamada" }).getByRole("article")).toContainText("Chamada feita ✓");
  const larguraExcedida = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(larguraExcedida).toBeLessThanOrEqual(0);
});

test("o Líder é mandado de volta ao início ao abrir /admin", async ({ page }) => {
  await cadastrar(page, "Líder Barrado", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/usuarios");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/logs");
  await expect(page).toHaveURL(/\/$/);
});

test("atalhos de filtro: ligar muda a lista e a URL sem botão, e Limpar desliga", async ({ page }) => {
  await cadastrar(page, "Atalhos de Fumaça", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  const barra = page.getByRole("group", { name: "Atalhos de filtro" });
  await expect(barra.getByRole("button", { name: "Próximos" })).toHaveCount(0);
  await expect(barra.getByRole("button", { name: "Limpar" })).toHaveCount(0);

  // Quem acabou de entrar não tem Evento nenhum: "Meus eventos" esvazia a lista sem apertar "Filtrar".
  await barra.getByRole("button", { name: "Meus eventos" }).click();
  await expect(page).toHaveURL(/meus=1/);
  await expect(page.getByText("Nenhum Evento com esses filtros.")).toBeVisible();
  await barra.getByRole("button", { name: "Meus eventos" }).click();
  await expect(page.getByText("Nenhum Evento com esses filtros.")).toBeHidden();

  await barra.getByRole("button", { name: "Atrasados" }).click();
  await expect(page).toHaveURL(/atrasados=1/);
  await expect(barra.getByRole("button", { name: "Atrasados" })).toHaveAttribute("aria-pressed", "true");

  await barra.getByRole("button", { name: "Sem Responsável" }).click();
  await expect(page).toHaveURL(/sem-responsavel=1/);
  await expect(page).toHaveURL(/atrasados=1/);

  await barra.getByRole("button", { name: "Limpar" }).click();
  await expect(page).not.toHaveURL(/atrasados|sem-responsavel/);
  await expect(barra.getByRole("button", { name: "Atrasados" })).toHaveAttribute("aria-pressed", "false");

  await page.goto("/calendario?atrasados=1");
  await expect(page.getByRole("group", { name: "Atalhos de filtro" }).getByRole("button", { name: "Próximos" })).toBeVisible();
  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(page).toHaveURL(/atrasados=1/);
});

test("filtros avançados: abrem com contador, aplicam na hora e abrem sozinhos pela URL", async ({ page }) => {
  await cadastrar(page, "Avançados de Fumaça", await novoConvite());
  await expect(page.getByRole("heading", { name: "Próximos eventos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Filtrar", exact: true })).toHaveCount(0);

  const botao = page.getByRole("button", { name: /Filtros avançados/ });
  await expect(botao).toHaveAttribute("aria-expanded", "false");
  await botao.click();
  await expect(botao).toHaveAttribute("aria-expanded", "true");
  const painel = page.getByRole("group", { name: "Filtros avançados" });
  await expect(painel).toBeVisible();
  await painel.getByRole("combobox", { name: /^Status/ }).click();
  await expect(page.getByRole("listbox", { name: "Status" }).getByRole("option")).toHaveCount(7);
  await page.getByRole("option", { name: "Adiado" }).click();
  await expect(page).toHaveURL(/status=adiado/);
  await expect(botao).toContainText("1");
  await painel.getByLabel("Dia", { exact: true }).fill("2026-10-21");
  await expect(page).toHaveURL(/data=2026-10-21/);
  await expect(page).toHaveURL(/status=adiado/);

  // Fecha com Esc, e a URL com filtro avançado abre o painel sozinha.
  await page.goto("/calendario?status=adiado");
  await expect(page.getByRole("button", { name: /Filtros avançados/ })).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("sem internet, a navegação mostra a tela offline", async ({ page, context }) => {
  await page.goto("/entrar");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // passa a ser controlada pelo service worker
  await context.setOffline(true);
  await expect(page.getByText("Sem internet. Você pode ver")).toBeVisible();
  await page.goto("/entrar").catch(() => {});
  await expect(page.getByRole("heading", { name: "Sem internet" })).toBeVisible();
});

test("o manifesto permite instalar o app", async ({ request }) => {
  const manifesto = await (await request.get("/manifest.webmanifest")).json();
  expect(manifesto).toMatchObject({ display: "standalone", start_url: "/" });
  for (const icone of manifesto.icons) expect((await request.get(icone.src)).ok()).toBe(true);
});
