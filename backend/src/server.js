require('dotenv').config();
const express = require('express');
const cors = require('cors');
const routes = require('./routes');

const app = express();

const origensPermitidas = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origem) => origem.trim())
  : true;

app.use(cors({ origin: origensPermitidas }));
app.use(express.json({ limit: '15mb' }));
app.use('/api', routes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
});

const port = process.env.PORT || 3333;
app.listen(port, () => {
  console.log(`API rodando em http://localhost:${port}`);
});
