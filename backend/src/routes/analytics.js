const { Router } = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');

const router = Router();

const TIPOS_VALIDOS = ['pageview', 'view_produto', 'calculou_frete', 'pedido_criado'];

function extrairUsuarioId(req) {
  const header = req.headers.authorization;
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    return payload && !payload.tipo ? payload.id : null;
  } catch {
    return null;
  }
}

// Endpoint publico de tracking. Nunca deve bloquear a navegacao do visitante:
// qualquer erro aqui e engolido e respondido como sucesso.
router.post('/evento', async (req, res) => {
  const { tipo, produtoId, pagina, sessaoId, dispositivo } = req.body || {};

  if (!TIPOS_VALIDOS.includes(tipo) || !sessaoId) {
    return res.status(204).end();
  }

  const usuarioId = extrairUsuarioId(req);
  const dispositivoValido = dispositivo === 'mobile' || dispositivo === 'desktop' ? dispositivo : null;

  try {
    await pool.query(
      `INSERT INTO eventos_analytics (tipo, produto_id, usuario_id, sessao_id, pagina, dispositivo)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [tipo, produtoId || null, usuarioId, String(sessaoId).slice(0, 64), pagina ? String(pagina).slice(0, 255) : null, dispositivoValido]
    );
  } catch (err) {
    console.error('[analytics] erro ao gravar evento:', err.message);
  }

  res.status(204).end();
});

module.exports = router;
