import { Routes, Route, useLocation } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { UserProvider } from './context/UserContext';
import { ToastProvider } from './context/ToastContext';
import CartDrawer from './components/CartDrawer';
import WhatsAppButton from './components/WhatsAppButton';
import AnalyticsTracker from './components/AnalyticsTracker';
import PopupDestaque from './components/PopupDestaque';
import Home from './pages/Home';
import Login from './pages/Login';
import ConfirmarEmail from './pages/ConfirmarEmail';
import ProductPage from './pages/ProductPage';
import Categoria from './pages/Categoria';
import OfertasDoDia from './pages/OfertasDoDia';
import MaisBuscados from './pages/MaisBuscados';
import Cupons from './pages/Cupons';
import TermosDeUso from './pages/TermosDeUso';
import PoliticaDePrivacidade from './pages/PoliticaDePrivacidade';
import PoliticaDeTrocasDevolucoes from './pages/PoliticaDeTrocasDevolucoes';
import MeusPedidos from './pages/MeusPedidos';
import Favoritos from './pages/Favoritos';
import Busca from './pages/Busca';
import NotFound from './pages/NotFound';
import CheckoutEndereco from './pages/checkout/Endereco';
import CheckoutDadosPessoais from './pages/checkout/DadosPessoais';
import CheckoutPagamento from './pages/checkout/Pagamento';
import AdminLogin from './pages/admin/AdminLogin';
import AdminLayout from './components/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminAnalytics from './pages/admin/AdminAnalytics';
import AdminProdutos from './pages/admin/AdminProdutos';
import AdminCategorias from './pages/admin/AdminCategorias';
import AdminPedidos from './pages/admin/AdminPedidos';
import AdminCupons from './pages/admin/AdminCupons';
import AdminDestaque from './pages/admin/AdminDestaque';

export default function App() {
  const location = useLocation();
  const ehAdmin = location.pathname.startsWith('/admin');

  return (
    <UserProvider>
      <CartProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/confirmar-email" element={<ConfirmarEmail />} />
            <Route path="/produto/:id" element={<ProductPage />} />
            <Route path="/categoria/:id" element={<Categoria />} />
            <Route path="/ofertas-do-dia" element={<OfertasDoDia />} />
            <Route path="/mais-buscados" element={<MaisBuscados />} />
            <Route path="/cupons" element={<Cupons />} />
            <Route path="/termos-de-uso" element={<TermosDeUso />} />
            <Route path="/politica-de-privacidade" element={<PoliticaDePrivacidade />} />
            <Route path="/trocas-devolucoes" element={<PoliticaDeTrocasDevolucoes />} />
            <Route path="/pedidos" element={<MeusPedidos />} />
            <Route path="/favoritos" element={<Favoritos />} />
            <Route path="/busca" element={<Busca />} />
            <Route path="/checkout/dados" element={<CheckoutDadosPessoais />} />
        <Route path="/checkout/endereco" element={<CheckoutEndereco />} />
            <Route path="/checkout/pagamento" element={<CheckoutPagamento />} />

            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
          <Route path="analytics" element={<AdminAnalytics />} />
              <Route path="produtos" element={<AdminProdutos />} />
              <Route path="categorias" element={<AdminCategorias />} />
              <Route path="pedidos" element={<AdminPedidos />} />
              <Route path="cupons" element={<AdminCupons />} />
              <Route path="destaque" element={<AdminDestaque />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          {!ehAdmin && <CartDrawer />}
          {!ehAdmin && <WhatsAppButton />}
          {!ehAdmin && <AnalyticsTracker />}
          {!ehAdmin && <PopupDestaque />}
        </ToastProvider>
      </CartProvider>
    </UserProvider>
  );
}
