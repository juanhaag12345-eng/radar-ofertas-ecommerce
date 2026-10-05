const { Router } = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Resend } = require('resend');
const pool = require('../db');
const autenticar = require('../middlewares/auth');

const router = Router();
const resend = new Resend(process.env.RESEND_API_KEY);
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://radarofertasaqui.com';

function gerarToken(usuario) {
  return jwt.sign({ id: usuario.id, email: usuario.email }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
}

function gerarTokenConfirmacao(usuario) {
  return jwt.sign({ id: usuario.id, tipo: 'confirmar-email' }, process.env.JWT_SECRET, {
    expiresIn: '1d',
  });
}

function semSenha(usuario) {
  const { senha_hash, ...resto } = usuario;
  return resto;
}

async function enviarEmailConfirmacao(usuario) {
  try {
    const token = gerarTokenConfirmacao(usuario);
    const link = `${FRONTEND_URL}/confirmar-email?token=${token}`;
    await resend.emails.send({
      from: 'Radar de Ofertas <contato@radarofertasaqui.com>',
      to: usuario.email,
      subject: 'Confirme seu e-mail - Radar de Ofertas',
      html: `<p>Oi, ${usuario.nome}!</p><p>Confirme seu e-mail clicando no link abaixo:</p><p><a href="${link}">${link}</a></p><p>Se voce nao criou essa conta, pode ignorar este e-mail.</p>`,
    });
  } catch (err) {
    console.error('Falha ao enviar e-mail de confirmacao:', err.message);
  }
}

router.post('/registro', async (req, res) => {
  const { nome, email, senha, telefone, cpf } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
  }

  const existente = await pool.query('SELECT id FROM usuarios WHERE email = $1', [email]);
  if (existente.rows.length > 0) {
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
  }

  const senhaHash = await bcrypt.hash(senha, 10);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, telefone, cpf)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [nome, email, senhaHash, telefone || null, cpf || null]
  );

  const usuario = rows[0];
  enviarEmailConfirmacao(usuario);
  res.status(201).json({ usuario: semSenha(usuario), token: gerarToken(usuario) });
});

router.post('/convidado', async (req, res) => {
  const { nome, sobrenome, email, cpf, telefone, razaoSocial, cnpj, aceitaPromocoes } = req.body;

  if (!nome || !email) {
    return res.status(400).json({ error: 'Nome e e-mail são obrigatórios.' });
  }

  const nomeCompleto = `${nome} ${sobrenome || ''}`.trim();

  const { rows: existentes } = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
  let usuario = existentes[0];

  if (usuario && !usuario.conta_convidado) {
    return res.status(409).json({
      error: 'Já existe uma conta com este e-mail. Faça login para continuar.',
      contaExistente: true,
    });
  }

  if (usuario) {
    const { rows } = await pool.query(
      `UPDATE usuarios SET nome = $1, telefone = $2, cpf = $3, razao_social = $4, cnpj = $5, aceita_promocoes = $6, atualizado_em = now()
       WHERE id = $7 RETURNING *`,
      [nomeCompleto, telefone || null, cpf || null, razaoSocial || null, cnpj || null, !!aceitaPromocoes, usuario.id]
    );
    usuario = rows[0];
  } else {
    const senhaAleatoria = crypto.randomBytes(32).toString('hex');
    const senhaHash = await bcrypt.hash(senhaAleatoria, 10);
    const { rows } = await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, telefone, cpf, razao_social, cnpj, conta_convidado, aceita_promocoes, email_confirmado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,true) RETURNING *`,
      [nomeCompleto, email, senhaHash, telefone || null, cpf || null, razaoSocial || null, cnpj || null, !!aceitaPromocoes]
    );
    usuario = rows[0];
  }

  res.json({ usuario: semSenha(usuario), token: gerarToken(usuario) });
});

router.post('/confirmar-email', async (req, res) => {
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: 'Token não informado.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.tipo !== 'confirmar-email') {
      throw new Error('tipo invalido');
    }

    const { rows } = await pool.query(
      'UPDATE usuarios SET email_confirmado = true WHERE id = $1 RETURNING *',
      [payload.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    res.json({ usuario: semSenha(rows[0]) });
  } catch (err) {
    res.status(400).json({ error: 'Link inválido ou expirado.' });
  }
});

router.post('/login', async (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
  }

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
  const usuario = rows[0];

  if (!usuario || !(await bcrypt.compare(senha, usuario.senha_hash))) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }

  res.json({ usuario: semSenha(usuario), token: gerarToken(usuario) });
});

router.get('/me', autenticar, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM usuarios WHERE id = $1', [req.usuarioId]);
  res.json(semSenha(rows[0]));
});

module.exports = router;
