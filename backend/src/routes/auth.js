const { Router } = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const autenticar = require('../middlewares/auth');

const router = Router();

function gerarToken(usuario) {
  return jwt.sign({ id: usuario.id, email: usuario.email }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
}

function semSenha(usuario) {
  const { senha_hash, ...resto } = usuario;
  return resto;
}

router.post('/registro', async (req, res) => {
  const { nome, email, senha, telefone } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({ erro: 'Nome, e-mail e senha são obrigatórios.' });
  }

  const existente = await pool.query('SELECT id FROM usuarios WHERE email = $1', [email]);
  if (existente.rows.length > 0) {
    return res.status(409).json({ erro: 'Já existe uma conta com este e-mail.' });
  }

  const senhaHash = await bcrypt.hash(senha, 10);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, telefone)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [nome, email, senhaHash, telefone || null]
  );

  const usuario = rows[0];
  res.status(201).json({ usuario: semSenha(usuario), token: gerarToken(usuario) });
});

router.post('/login', async (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({ erro: 'E-mail e senha são obrigatórios.' });
  }

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
  const usuario = rows[0];

  if (!usuario || !(await bcrypt.compare(senha, usuario.senha_hash))) {
    return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  }

  res.json({ usuario: semSenha(usuario), token: gerarToken(usuario) });
});

router.get('/me', autenticar, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM usuarios WHERE id = $1', [req.usuarioId]);
  res.json(semSenha(rows[0]));
});

module.exports = router;
