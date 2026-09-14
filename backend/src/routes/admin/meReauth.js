const { Router } = require('express');
const pool = require('../../db');

const router = Router();

async function salvarToken(chave, valor) {
  if (!valor) return;
  await pool.query(
    `INSERT INTO configuracoes_sistema (chave, valor, atualizado_em) VALUES ($1, $2, now())
     ON CONFLICT (chave) DO UPDATE SET valor = $2, atualizado_em = now()`,
    [chave, valor]
  );
}

router.post('/', async (req, res) => {
  const segredo = req.headers['x-reauth-secret'];
  if (!segredo || segredo !== process.env.REAUTH_SECRET) {
    return res.status(403).json({ erro: 'Nao autorizado.' });
  }

  const { code } = req.body || {};
  if (!code) {
    return res.status(400).json({ erro: 'Codigo de autorizacao ausente.' });
  }

  try {
    const response = await fetch('https://melhorenvio.com.br/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: process.env.MELHOR_ENVIO_CLIENT_ID,
        client_secret: process.env.MELHOR_ENVIO_CLIENT_SECRET,
        redirect_uri: process.env.MELHOR_ENVIO_REDIRECT_URI,
        code,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data?.access_token) {
      return res.status(400).json({ erro: data?.message || data?.error_description || 'Falha ao trocar o codigo por tokens.' });
    }

    await salvarToken('melhor_envio_access_token', data.access_token);
    await salvarToken('melhor_envio_refresh_token', data.refresh_token);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

module.exports = router;
