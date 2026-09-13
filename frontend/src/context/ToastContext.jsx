import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(null);
let uid = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    clearTimeout(timers.current[id]);
    delete timers.current[id];
  }, []);

  const showToast = useCallback((mensagem, tipo = 'ok') => {
    const id = ++uid;
    setToasts((prev) => [...prev, { id, mensagem, tipo }]);
    timers.current[id] = setTimeout(() => dismiss(id), 3200);
    return id;
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div className={`toast toast-${t.tipo}`} key={t.id} onClick={() => dismiss(t.id)}>
            {t.tipo === 'ok' && <span className="toast-ic">✓</span>}
            {t.tipo === 'erro' && <span className="toast-ic">!</span>}
            <span>{t.mensagem}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) return { showToast: () => {} };
  return ctx;
}
