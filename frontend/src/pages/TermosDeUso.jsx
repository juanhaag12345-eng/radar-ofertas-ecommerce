import { EMPRESA } from '../constants/empresa';
import LegalLayout from '../components/LegalLayout';

export default function TermosDeUso() {
  return (
    <LegalLayout titulo="Termos de Uso" atualizadoEm="13 de julho de 2026">
      <h2>1. Aceitação dos termos</h2>
      <p>
        Ao acessar ou utilizar o site {EMPRESA.razaoSocial}, você concorda com estes Termos de Uso.
        Se não concordar com qualquer parte destes termos, pedimos que não utilize o site.
      </p>

      <h2>2. Quem somos</h2>
      <p>
        O {EMPRESA.razaoSocial} é uma loja virtual própria, especializada na categoria de Alimentos.
        Diferente de um marketplace ou site de afiliados, todos os produtos vendidos aqui são
        comercializados diretamente pelo {EMPRESA.razaoSocial}.
        {EMPRESA.cnpj ? ` CNPJ: ${EMPRESA.cnpj}.` : ''}
      </p>

      {EMPRESA.cnpj && (
        <p>
          <b>Identificação legal:</b> {EMPRESA.nomeEmpresarial} — CNPJ {EMPRESA.cnpj} — Endereço: {EMPRESA.enderecoCompleto}.
        </p>
      )}

      <h2>3. Cadastro e conta do usuário</h2>
      <p>
        Para comprar, favoritar produtos ou acompanhar pedidos, é necessário criar uma conta com
        nome, e-mail e senha. Você é responsável por manter a confidencialidade da sua senha e por
        todas as atividades realizadas com sua conta. Avise-nos imediatamente em caso de uso não
        autorizado.
      </p>

      <h2>4. Preços e pagamento</h2>
      <p>
        Os preços exibidos incluem os tributos aplicáveis e estão sujeitos a alteração sem aviso
        prévio, exceto para pedidos já confirmados. Os pagamentos são processados pelo{' '}
        <b>Mercado Pago</b> (Pix, cartão de crédito/débito e boleto). O {EMPRESA.razaoSocial} não
        armazena dados completos de cartão de crédito — a tokenização é feita diretamente pelo
        Mercado Pago.
      </p>

      <h2>5. Frete e entrega</h2>
      <p>
        O cálculo de frete e a geração de etiquetas de envio são realizados através da plataforma{' '}
        <b>Melhor Envio</b>, que consolida transportadoras como Correios e Jadlog. O prazo de
        entrega estimado é exibido antes da finalização da compra.
      </p>

      <h2>6. Direito de arrependimento</h2>
      <p>
        Nos termos do <b>Art. 49 do Código de Defesa do Consumidor</b>, você tem o direito de
        desistir da compra em até <b>7 (sete) dias corridos</b> a contar do recebimento do produto,
        sem necessidade de justificativa, com direito à devolução integral dos valores pagos,
        incluindo o frete. Para exercer esse direito, entre em contato pelo canal de atendimento
        informado no rodapé do site.
      </p>
      <p>
        Além desse direito legal, alguns produtos contam com condições adicionais de devolução
        grátis e garantia estendida, definidas individualmente e exibidas na página de cada produto.
      </p>

      <h2>7. Cupons e promoções</h2>
      <p>
        Cupons de desconto têm regras próprias de validade, valor mínimo de pedido e limite de uso,
        exibidas no momento da aplicação. O {EMPRESA.razaoSocial} pode encerrar promoções a
        qualquer momento, respeitando os pedidos já confirmados.
      </p>

      <h2>8. Propriedade intelectual</h2>
      <p>
        Marca, logotipo, layout e conteúdo do site são de propriedade do {EMPRESA.razaoSocial} e não
        podem ser reproduzidos sem autorização prévia.
      </p>

      <h2>9. Alterações destes termos</h2>
      <p>
        Podemos atualizar estes Termos de Uso periodicamente. A versão vigente estará sempre
        disponível nesta página, com a data da última atualização indicada no topo.
      </p>

      <h2>10. Legislação aplicável</h2>
      <p>
        Estes termos são regidos pelas leis brasileiras, em especial o Código de Defesa do
        Consumidor e o Marco Civil da Internet. Fica eleito o foro do domicílio do consumidor para
        dirimir eventuais conflitos.
      </p>
    </LegalLayout>
  );
}
