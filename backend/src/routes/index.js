const { Router } = require('express');
const produtos = require('./produtos');
const categorias = require('./categorias');
const auth = require('./auth');
const cupons = require('./cupons');
const enderecos = require('./enderecos');
const frete = require('./frete');
const pagamentos = require('./pagamentos');
const pedidos = require('./pedidos');
const favoritos = require('./favoritos');
const adminAuth = require('./adminAuth');
const adminCategorias = require('./admin/categorias');
const adminProdutos = require('./admin/produtos');
const adminCupons = require('./admin/cupons');
const adminPedidos = require('./admin/pedidos');
const adminDashboard = require('./admin/dashboard');
const adminConfig = require('./admin/config');

const router = Router();

router.get('/health', (req, res) => res.json({ status: 'ok' }));
router.use('/produtos', produtos);
router.use('/categorias', categorias);
router.use('/auth', auth);
router.use('/cupons', cupons);
router.use('/enderecos', enderecos);
router.use('/frete', frete);
router.use('/pagamentos', pagamentos);
router.use('/pedidos', pedidos);
router.use('/favoritos', favoritos);
router.use('/admin/auth', adminAuth);
router.use('/admin/categorias', adminCategorias);
router.use('/admin/produtos', adminProdutos);
router.use('/admin/cupons', adminCupons);
router.use('/admin/pedidos', adminPedidos);
router.use('/admin/dashboard', adminDashboard);
router.use('/admin/config', adminConfig);

module.exports = router;
