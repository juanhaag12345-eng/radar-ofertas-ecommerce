require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('../db');

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      nome varchar(255) PRIMARY KEY,
      aplicada_em timestamp NOT NULL DEFAULT now()
    )
  `);

  const migrationsDir = path.join(__dirname, '../../database/migrations');
  const files = fs.readdirSync(migrationsDir).sort();

  const { rows } = await pool.query('SELECT nome FROM schema_migrations');
  const aplicadas = new Set(rows.map((r) => r.nome));

  for (const file of files) {
    if (aplicadas.has(file)) {
      console.log(`Já aplicada, pulando: ${file}`);
      continue;
    }

    console.log(`Rodando migration: ${file}`);
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await pool.query(sql);
    await pool.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [file]);
  }

  console.log('Migrations concluídas.');

  // Seed opcional do primeiro administrador, via variáveis de ambiente.
  // Definidas apenas temporariamente no Railway para criar o acesso inicial;
  // não fica nenhuma senha em texto no código-fonte.
  const seedEmail = process.env.ADMIN_SEED_EMAIL;
  const seedSenha = process.env.ADMIN_SEED_SENHA;
  if (seedEmail && seedSenha) {
    const { rows: existentes } = await pool.query(
      'SELECT id FROM administradores WHERE email = $1',
      [seedEmail]
    );
    if (existentes.length === 0) {
      const hash = await bcrypt.hash(seedSenha, 10);
      await pool.query(
        'INSERT INTO administradores (nome, email, senha_hash, papel) VALUES ($1, $2, $3, $4)',
        ['Admin', seedEmail, hash, 'admin']
      );
      console.log(`Administrador inicial criado: ${seedEmail}`);
    } else {
      console.log('Administrador inicial ja existe, pulando seed.');
    }
  }

  await pool.end();
}

migrate().catch((err) => {
  console.error('Erro ao rodar migrations:', err.message);
  process.exit(1);
});
