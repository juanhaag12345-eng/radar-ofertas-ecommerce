const jwt = require('jsonwebtoken');

module.exports = function autenticarAdmin(req, res, next) {
  const header = req.headers.authorization;
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ erro: 'Autenticação necessária.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.tipo !== 'admin') {
      return res.status(403).json({ erro: 'Acesso restrito ao painel administrativo.' });
    }
    req.adminId = payload.id;
    next();
  } catch {
    res.status(401).json({ erro: 'Sessão inválida ou expirada.' });
  }
};
