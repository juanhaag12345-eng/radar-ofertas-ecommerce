require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../db');

async function migrate() {
  await pool.query(\`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      nome varchar(255) PRIMARY KEY,
      aplicada_em timestamp NOT NULL DEFAULT now()
    )
  \`);

  const migrationsDir = path.join(__dirname, '../../database/migrations');
  const files = fs.readdirSync(migrationsDir).sort();

  const { rows } = await pool.query('SELECT nome FROM schema_migrations');
  const aplicadas = new Set(rows.map((r) => r.nome));

  for (const file of files) {
    if (aplicadas.has(file)) {
      console.log(\`Já aplicada, pulando: \${file}\`);
      continue;
    }

    console.log(\`Rodando migration: \${file}\`);
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await pool.query(sql);
    await pool.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [file]);
  }

  console.log('Migrations concluídas.');
  await pool.end();
}

migrate().catch((err) => {
  console.error('Erro ao rodar migrations:', err.message);
  process.exit(1);
});
