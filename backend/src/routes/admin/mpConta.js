const { Router } = require('express');

const router = Router();

router.get('/', async (req, res) => {
  const segredo = req.headers['x-admin-secret'];
  if (!segredo || segredo !== process.env.MP_ADMIN_SECRET) {
    return res.status(403).json({ erro: 'Nao autorizado.' });
  }

  try {
    const response = await fetch('https://api.mercadopago.com/users/me', {
      headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` },
    });
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      return res.status(400).json({ erro: data?.message || 'Falha ao consultar a conta.' });
    }

    res.json({
      id: data.id,
      nickname: data.nickname,
      email: data.email,
      first_name: data.first_name,
      last_name: data.last_name,
      site_id: data.site_id,
      live_mode: data.live_mode,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

module.exports = router;
