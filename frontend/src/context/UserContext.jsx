import { createContext, useContext, useEffect, useState } from 'react';
import { getMe } from '../services/api';

const UserContext = createContext(null);

export function UserProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);

  function carregar() {
    if (!localStorage.getItem('token')) {
      setUsuario(null);
      setCarregando(false);
      return;
    }
    getMe()
      .then(setUsuario)
      .catch(() => {
        localStorage.removeItem('token');
        setUsuario(null);
      })
      .finally(() => setCarregando(false));
  }

  useEffect(() => {
    carregar();
  }, []);

  function sair() {
    localStorage.removeItem('token');
    setUsuario(null);
  }

  return (
    <UserContext.Provider value={{ usuario, carregando, sair, recarregar: carregar }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  return useContext(UserContext);
}
