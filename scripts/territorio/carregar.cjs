/**
 * Carrega o território no banco: municípios (IBGE) e sub-áreas (bairros/distritos do Censo 2022).
 * Idempotente: pode rodar de novo; atualiza o que mudou e nunca apaga ocupações.
 *
 *   node scripts/territorio/carregar.cjs           # grava
 *   node scripts/territorio/carregar.cjs --dry     # só confere os arquivos, não grava
 *
 * Usa DIRECT_URL do .env (ATENÇÃO: no ambiente local isso aponta para PRODUÇÃO).
 * Pré-requisito: prisma/migrations/add_territorio_crm_franquias.sql aplicado.
 */
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const raiz = path.join(__dirname, "..", "..");
const dry = process.argv.includes("--dry");

const chave = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const municipios = JSON.parse(fs.readFileSync(path.join(raiz, "prisma/seed-data/territorio-ibge.json"), "utf8"));
const subareas = JSON.parse(fs.readFileSync(path.join(raiz, "prisma/seed-data/territorio-subareas.json"), "utf8"));
console.log(`arquivos: ${municipios.length} municípios, ${subareas.length} sub-áreas`);
if (dry) process.exit(0);

const env = fs.readFileSync(path.join(raiz, ".env"), "utf8");
const url = (env.match(/^DIRECT_URL="?([^"\n]+)"?/m) || [])[1];
if (!url) throw new Error("DIRECT_URL não encontrada no .env");

async function lote(c, itens, sql, mapa, tamanho = 1000) {
  for (let i = 0; i < itens.length; i += tamanho) {
    const parte = itens.slice(i, i + tamanho);
    await c.query(sql, mapa(parte));
  }
}

(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query("BEGIN");
    await lote(
      c,
      municipios,
      `INSERT INTO territorio_municipios ("codigoIbge", nome, uf, populacao, "populacao2010", empresas, "empresasAno", "pibMil", "pibAno", latitude, longitude, chave)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::int[], $5::int[], $6::int[], $7::int[], $8::float8[], $9::int[], $10::float8[], $11::float8[], $12::text[])
       ON CONFLICT ("codigoIbge") DO UPDATE SET nome=EXCLUDED.nome, uf=EXCLUDED.uf, populacao=EXCLUDED.populacao, "populacao2010"=EXCLUDED."populacao2010",
         empresas=EXCLUDED.empresas, "empresasAno"=EXCLUDED."empresasAno", "pibMil"=EXCLUDED."pibMil", "pibAno"=EXCLUDED."pibAno",
         latitude=EXCLUDED.latitude, longitude=EXCLUDED.longitude, chave=EXCLUDED.chave, "updatedAt"=now()`,
      (p) => [
        p.map((m) => m.c),
        p.map((m) => m.n),
        p.map((m) => m.u),
        p.map((m) => m.p ?? null),
        p.map((m) => m.p10 ?? null),
        p.map((m) => m.e ?? null),
        p.map((m) => (m.ea ? Number(m.ea) : null)),
        p.map((m) => m.pib ?? null),
        p.map((m) => (m.pa ? Number(m.pa) : null)),
        p.map((m) => m.la ?? null),
        p.map((m) => m.lo ?? null),
        p.map((m) => chave(m.n)),
      ],
    );
    await lote(
      c,
      subareas,
      `INSERT INTO territorio_subareas (id, "codigoIbge", nome, chave, populacao, tipo)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::int[], $6::text[])
       ON CONFLICT (id) DO UPDATE SET "codigoIbge"=EXCLUDED."codigoIbge", nome=EXCLUDED.nome, chave=EXCLUDED.chave, populacao=EXCLUDED.populacao, tipo=EXCLUDED.tipo`,
      (p) => [
        p.map((s) => s.c),
        p.map((s) => s.m),
        p.map((s) => s.n),
        p.map((s) => chave(s.n)),
        p.map((s) => s.p ?? null),
        p.map((s) => (s.t === "D" ? "DISTRITO" : "BAIRRO")),
      ],
    );
    await c.query("COMMIT");
    const a = await c.query("select count(*) from territorio_municipios");
    const b = await c.query("select count(*) from territorio_subareas");
    console.log(`banco: ${a.rows[0].count} municípios, ${b.rows[0].count} sub-áreas`);
  } catch (e) {
    await c.query("ROLLBACK");
    console.error("falhou, nada foi gravado:", e.message);
    process.exitCode = 1;
  } finally {
    await c.end();
  }
})();
