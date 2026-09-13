const ETAPAS = ['Carrinho', 'Endereço e frete', 'Pagamento', 'Confirmação'];

export default function CheckoutSteps({ atual }) {
  return (
    <div className="steps">
      {ETAPAS.map((etapa, i) => {
        const numero = i + 1;
        const status = numero < atual ? 'done' : numero === atual ? 'active' : '';
        return (
          <div key={etapa} style={{ display: 'contents' }}>
            {i > 0 && <div className="step-sep"></div>}
            <div className={`step${status ? ` ${status}` : ''}`}>
              <span className="num">{numero < atual ? '✓' : numero}</span> {etapa}
            </div>
          </div>
        );
      })}
    </div>
  );
}
