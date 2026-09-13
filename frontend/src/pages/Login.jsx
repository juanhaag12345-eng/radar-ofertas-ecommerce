import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import RadarBox from '../components/RadarBox';
import { login, registrar } from '../services/api';
import { useUser } from '../context/UserContext';

function LoginForm({ onSwitchTab }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { recarregar } = useUser();
  const [form, setForm] = useState({ email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      const { token } = await login(form);
      localStorage.setItem('token', token);
      recarregar();
      navigate(searchParams.get('redirect') || '/');
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>Bem-vindo de volta</h2>
      <p className="hint">Entre pra ver suas ofertas salvas e pedidos.</p>

      {erro && <div className="form-erro">{erro}</div>}

      <div className="field">
        <label>E-mail</label>
        <input
          type="email"
          placeholder="seuemail@exemplo.com"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
      </div>
      <div className="field">
        <label>Senha</label>
        <input
          type="password"
          placeholder="Digite sua senha"
          value={form.senha}
          onChange={(e) => setForm({ ...form, senha: e.target.value })}
          required
        />
      </div>

      <div className="row-between">
        <label className="checkbox">
          <input type="checkbox" /> Manter conectado
        </label>
        <a className="link-yellow" href="#">Esqueci minha senha</a>
      </div>

      <button type="submit" className="btn-submit" disabled={carregando}>
        {carregando ? 'Entrando...' : 'Entrar'}
      </button>

      <p className="switch-line">
        Não tem conta?{' '}
        <button type="button" className="link-yellow" onClick={onSwitchTab}>
          Criar agora
        </button>
      </p>
    </form>
  );
}

function SignupForm({ onSwitchTab }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { recarregar } = useUser();
  const [form, setForm] = useState({ nome: '', email: '', telefone: '', senha: '', confirmarSenha: '' });
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');

    if (form.senha !== form.confirmarSenha) {
      setErro('As senhas não coincidem.');
      return;
    }

    setCarregando(true);
    try {
      const { token } = await registrar(form);
      localStorage.setItem('token', token);
      recarregar();
      navigate(searchParams.get('redirect') || '/');
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>Crie sua conta</h2>
      <p className="hint">Leva menos de 1 minuto.</p>

      {erro && <div className="form-erro">{erro}</div>}

      <div className="field">
        <label>Nome completo</label>
        <input
          type="text"
          placeholder="Como podemos te chamar"
          value={form.nome}
          onChange={(e) => setForm({ ...form, nome: e.target.value })}
          required
        />
      </div>
      <div className="field">
        <label>E-mail</label>
        <input
          type="email"
          placeholder="seuemail@exemplo.com"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
      </div>
      <div className="field">
        <label>Celular</label>
        <input
          type="tel"
          placeholder="(00) 00000-0000"
          value={form.telefone}
          onChange={(e) => setForm({ ...form, telefone: e.target.value })}
        />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Senha</label>
          <input
            type="password"
            placeholder="Crie uma senha"
            value={form.senha}
            onChange={(e) => setForm({ ...form, senha: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label>Confirmar senha</label>
          <input
            type="password"
            placeholder="Repita a senha"
            value={form.confirmarSenha}
            onChange={(e) => setForm({ ...form, confirmarSenha: e.target.value })}
            required
          />
        </div>
      </div>

      <label className="terms-check">
        <input type="checkbox" required />
        Aceito os <a className="link-yellow" href="/termos-de-uso" target="_blank">termos de uso</a> e a{' '}
        <a className="link-yellow" href="/politica-de-privacidade" target="_blank">política de privacidade</a> do Radar de Ofertas.
      </label>

      <button type="submit" className="btn-submit" disabled={carregando}>
        {carregando ? 'Criando conta...' : 'Criar conta'}
      </button>

      <p className="switch-line">
        Já tem conta?{' '}
        <button type="button" className="link-yellow" onClick={onSwitchTab}>
          Entrar
        </button>
      </p>
    </form>
  );
}

export default function Login() {
  const [tab, setTab] = useState('login');

  return (
    <div className="screen">
      <a className="logo-top-center" href="/">
        <img src="/logo.svg" alt="Radar de Ofertas" />
        <b>RADAR DE OFERTAS</b>
      </a>

      <div className="brand-panel">
        <RadarBox />
        <h1>Entre e receba <span>ofertas</span> antes de todo mundo</h1>
        <p>Sua conta salva favoritos, acompanha pedidos e libera cupons exclusivos assim que o radar detecta um preço bom.</p>
        <div className="brand-foot">
          <div><span className="dot"></span>Compra segura</div>
          <div><span className="dot"></span>Pix e cartão</div>
          <div><span className="dot"></span>Cupons exclusivos</div>
        </div>
      </div>

      <div className="form-panel">
        <div className="form-card">
          <div className="tabs">
            <button className={tab === 'login' ? 'active' : ''} onClick={() => setTab('login')}>
              Entrar
            </button>
            <button className={tab === 'signup' ? 'active' : ''} onClick={() => setTab('signup')}>
              Criar conta
            </button>
          </div>

          {tab === 'login' ? (
            <LoginForm onSwitchTab={() => setTab('signup')} />
          ) : (
            <SignupForm onSwitchTab={() => setTab('login')} />
          )}
        </div>
      </div>
    </div>
  );
}
