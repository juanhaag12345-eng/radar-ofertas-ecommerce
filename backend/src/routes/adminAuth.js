const { Router } = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const autenticarAdmin = require('../middlewares/autenticarAdmin');

const router = Router();

function semSenha(administrador) {
  const { senha_hash, ...resto } = administrador;
  return resto;
}

router.post('/login', async (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({ erro: 'E-mail e senha são obrigatórios.' });
  }

  const { rows } = await pool.query('SELECT * FROM administradores WHERE email = $1', [email]);
  const administrador = rows[0];

  if (!administrador || !(await bcrypt.compare(senha, administrador.senha_hash))) {
    return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  }

  const token = jwt.sign(
    { id: administrador.id, email: administrador.email, tipo: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );

  res.json({ administrador: semSenha(administrador), token });
});

router.get('/me', autenticarAdmin, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM administradores WHERE id = $1', [req.adminId]);
  res.json(semSenha(rows[0]));
});

module.exports = router;
