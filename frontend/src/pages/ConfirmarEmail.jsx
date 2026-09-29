import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { confirmarEmail } from '../services/api';

export default function ConfirmarEmail() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState('carregando');
  const [erro, setErro] = useState('');

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setStatus('erro');
      setErro('Link de confirmação inválido.');
      return;
    }

    confirmarEmail(token)
      .then(() => setStatus('sucesso'))
      .catch((err) => {
        setStatus('erro');
        setErro(err.message || 'Não foi possível confirmar seu e-mail.');
      });
  }, [searchParams]);

  return (
    <div
      style={{
        maxWidth: 420,
        margin: '80px auto',
        padding: '32px 28px',
        textAlign: 'center',
        border: '1px solid #e3e8f0',
        borderRadius: 16,
      }}
    >
      {status === 'carregando' && <p>Confirmando seu e-mail...</p>}

      {status === 'sucesso' && (
        <>
          <h2>E-mail confirmado!</h2>
          <p>Sua conta foi validada com sucesso.</p>
          <Link to="/">Voltar para a loja</Link>
        </>
      )}

      {status === 'erro' && (
        <>
          <h2>Não foi possível confirmar</h2>
          <p>{erro}</p>
          <Link to="/">Voltar para a loja</Link>
        </>
      )}
    </div>
  );
}
