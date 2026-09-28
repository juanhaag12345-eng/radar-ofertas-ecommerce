import { EMPRESA } from '../constants/empresa';
import LegalLayout from '../components/LegalLayout';

export default function PoliticaDeTrocasDevolucoes() {
  return (
    <LegalLayout titulo="Trocas e Devoluções" atualizadoEm="28 de setembro de 2026">
      <p>
        Esta política explica como funcionam trocas, devoluções e cancelamentos de pedidos feitos no{' '}
        {EMPRESA.razaoSocial}, em conformidade com o Código de Defesa do Consumidor (Lei nº 8.078/1990)
        e o Decreto nº 7.962/2013, que regula o comércio eletrônico.
      </p>

      <h2>1. Direito de arrependimento (compra à distância)</h2>
      <p>
        Como a compra é feita fora de um estabelecimento físico, você tem o direito de desistir do
        pedido em até <b>7 (sete) dias corridos</b> a contar da data de recebimento do produto, sem
        precisar justificar o motivo (Art. 49 do CDC). Nesse caso, devolvemos o valor total pago,
        incluindo o frete.
      </p>
      <p>
        Como parte dos nossos produtos são perecíveis ou de consumo imediato, o direito de
        arrependimento se aplica apenas a itens ainda lacrados, dentro do prazo de validade e nas
        condições originais de entrega. Uma vez aberta ou consumida a embalagem, o produto só pode ser
        trocado em caso de vício, defeito ou problema de qualidade constatado.
      </p>

      <h2>2. Produto com defeito, avariado ou diferente do pedido</h2>
      <p>
        Se o produto chegar danificado, com defeito, incompleto ou diferente do que foi comprado, você
        tem até <b>30 (trinta) dias corridos</b> a contar do recebimento para solicitar a troca ou o
        reembolso, conforme o Art. 18 do CDC. Recomendamos registrar fotos do produto e da embalagem no
        momento do recebimento, o que agiliza a análise.
      </p>

      <h2>3. Como solicitar</h2>
      <p>
        Entre em contato pelo WhatsApp {EMPRESA.whatsappExibicao} ou pelo e-mail {EMPRESA.emailContato},
        informando o número do pedido e o motivo da solicitação. Nossa equipe vai orientar os próximos
        passos, incluindo, quando necessário, a coleta ou o envio do produto de volta.
      </p>

      <h2>4. Condições para devolução</h2>
      <p>
        Sempre que possível, o produto deve ser devolvido na embalagem original, sem sinais de uso
        incompatíveis com uma simples avaliação, acompanhado da nota fiscal ou do comprovante da compra.
        Para itens perecíveis, a devolução física pode não ser exigida — nesses casos a análise é feita
        com base em fotos e no relato do problema.
      </p>

      <h2>5. Prazo e forma de reembolso</h2>
      <p>
        Após a confirmação da troca ou devolução, o reembolso é processado em até <b>10 (dez) dias
        úteis</b>. O valor volta pelo mesmo meio de pagamento utilizado na compra: no cartão de
        crédito, o estorno pode levar até duas faturas para aparecer, dependendo da operadora; no Pix ou
        boleto, o valor é devolvido via Pix ou transferência para uma conta de mesma titularidade do
        comprador.
      </p>

      <h2>6. Custos de frete na devolução</h2>
      <p>
        Quando a devolução ocorre por arrependimento ou por um problema de nossa responsabilidade
        (produto com defeito, errado ou avariado), o custo do frete de devolução é nosso. Quando a
        devolução é solicitada por outro motivo não coberto por lei, o custo do frete pode ser
        repassado ao comprador — isso será sempre informado antes da confirmação da troca.
      </p>

      <h2>7. Cancelamento de pedido</h2>
      <p>
        Pedidos ainda não enviados podem ser cancelados a qualquer momento pelos mesmos canais de
        atendimento, com reembolso integral. Pedidos já despachados seguem as regras de arrependimento e
        devolução descritas acima.
      </p>

      <p>
        Esta política complementa os nossos <a href="/termos-de-uso">Termos de Uso</a> e nossa{' '}
        <a href="/politica-de-privacidade">Política de Privacidade</a>. Em caso de dúvida, fale com a
        gente antes de devolver o produto — geralmente conseguimos resolver mais rápido assim.
      </p>
    </LegalLayout>
  );
}
