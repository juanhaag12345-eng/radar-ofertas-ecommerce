import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useUser } from '../../context/UserContext';
import { criarContaConvidado } from '../../services/api';
import CheckoutHeader from '../../components/CheckoutHeader';

const VAZIO = {
  email: '',
  primeiroNome: '',
  ultimoNome: '',
  cpf: '',
  telefone: '',
  pessoaJuridica: false,
  razaoSocial: '',
  cnpj: '',
  aceitaPromocoes: false,
};

export default function CheckoutDadosPessoais() {
  const navigate = useNavigate();
  const { items } = useCart();
  const { recarregar } = useUser();
  const [form, setForm] = useState(VAZIO);
  const [erro, setErro] = useState('');
  const [contaExistente, setContaExistente] = useState(false);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (localStorage.getItem('token')) {
      navigate('/checkout/endereco');
      return;
    }
    if (items.length === 0) {
      navigate('/');
    }
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setContaExistente(false);
    setCarregando(true);
    try {
      const { token } = await criarContaConvidado({
        nome: form.primeiroNome,
        sobrenome: form.ultimoNome,
        email: form.email,
        cpf: form.cpf,
        telefone: form.telefone,
        razaoSocial: form.pessoaJuridica ? form.razaoSocial : undefined,
        cnpj: form.pessoaJuridica ? form.cnpj : undefined,
        aceitaPromocoes: form.aceitaPromocoes,
      });
      localStorage.setItem('token', token);
      recarregar();
      navigate('/checkout/endereco');
    } catch (err) {
      setErro(err.message);
      if (err.message.includes('Já existe uma conta')) setContaExistente(true);
    } finally {
      setCarregando(false);
    }
  }

  const valido = form.email && form.primeiroNome && form.ultimoNome;

  return (
    <div className="checkout-page">
      <CheckoutHeader />
      <div className="page active">
        <div className="wrap" style={{ maxWidth: 560 }}>
          <div className="panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: 'var(--ro-yellow, #FF7A00)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                1
              </span>
              <h3 style={{ margin: 0 }}>Dados pessoais</h3>
            </div>
            <p className="hint" style={{ marginBottom: 18 }}>
              Solicitamos apenas as informações essenciais para fazer seu pedido — sem necessidade de criar senha.
            </p>

            {erro && (
              <div className="form-erro">
                {erro}
                {contaExistente && (
                  <>
                    {' '}
                    <Link className="link-yellow" to="/login?redirect=/checkout/endereco">
                      Fazer login
                    </Link>
                  </>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit}>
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

              <div className="field-row">
                <div className="field">
                  <label>Primeiro nome</label>
                  <input
                    type="text"
                    placeholder="Seu nome"
                    value={form.primeiroNome}
                    onChange={(e) => setForm({ ...form, primeiroNome: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label>Último nome</label>
                  <input
                    type="text"
                    placeholder="Seu sobrenome"
                    value={form.ultimoNome}
                    onChange={(e) => setForm({ ...form, ultimoNome: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>CPF (opcional)</label>
                  <input
                    type="text"
                    placeholder="000.000.000-00"
                    value={form.cpf}
                    onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Telefone</label>
                  <input
                    type="tel"
                    placeholder="(00) 00000-0000"
                    value={form.telefone}
                    onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                  />
                </div>
              </div>

              <button
                type="button"
                className="link-yellow"
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 13 }}
                onClick={() => setForm({ ...form, pessoaJuridica: !form.pessoaJuridica })}
              >
                {form.pessoaJuridica ? '− Remover dados de pessoa jurídica' : '+ Incluir dados de pessoa jurídica'}
              </button>

              {form.pessoaJuridica && (
                <div className="field-row" style={{ marginTop: 10 }}>
                  <div className="field">
                    <label>Razão social</label>
                    <input
                      type="text"
                      value={form.razaoSocial}
                      onChange={(e) => setForm({ ...form, razaoSocial: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>CNPJ</label>
                    <input
                      type="text"
                      placeholder="00.000.000/0000-00"
                      value={form.cnpj}
                      onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <label className="checkbox" style={{ margin: '14px 0 20px' }}>
                <input
                  type="checkbox"
                  checked={form.aceitaPromocoes}
                  onChange={(e) => setForm({ ...form, aceitaPromocoes: e.target.checked })}
                />
                Quero receber e-mails com promoções e novidades do Radar de Ofertas.
              </label>

              <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={!valido || carregando}>
                {carregando ? 'Avançando...' : 'Ir para a entrega'}
              </button>
            </form>

            <p className="switch-line" style={{ marginTop: 16 }}>
              Já tem conta?{' '}
              <Link className="link-yellow" to="/login?redirect=/checkout/endereco">
                Entrar
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
