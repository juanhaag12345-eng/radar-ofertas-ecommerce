import { EMPRESA } from '../constants/empresa';
import LegalLayout from '../components/LegalLayout';

export default function PoliticaDePrivacidade() {
  return (
    <LegalLayout titulo="Política de Privacidade" atualizadoEm="13 de julho de 2026">
      <p>
        Esta Política de Privacidade descreve como o {EMPRESA.razaoSocial} coleta, usa e protege os
        dados pessoais dos usuários, em conformidade com a{' '}
        <b>Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD)</b>.
      </p>

      <h2>1. Controlador dos dados</h2>
      <p>
        O {EMPRESA.razaoSocial}{EMPRESA.cnpj ? ` (CNPJ ${EMPRESA.cnpj})` : ''} é o controlador dos
        dados pessoais tratados através deste site.
      </p>

      <h2>2. Quais dados coletamos</h2>
      <ul>
        <li>Dados de cadastro: nome, e-mail, telefone e senha (armazenada de forma criptografada).</li>
        <li>Dados de endereço: para cálculo de frete e entrega dos pedidos.</li>
        <li>Histórico de navegação e compras: produtos visualizados, favoritados e comprados.</li>
        <li>
          Dados de pagamento: processados diretamente pelo Mercado Pago — o {EMPRESA.razaoSocial}{' '}
          não tem acesso ao número completo do cartão.
        </li>
      </ul>

      <h2>3. Como usamos os dados</h2>
      <ul>
        <li>Processar e entregar pedidos;</li>
        <li>Calcular frete através da API do Melhor Envio;</li>
        <li>Processar pagamentos através do Mercado Pago;</li>
        <li>Enviar comunicações sobre pedidos, cupons e novidades (quando autorizado);</li>
        <li>Prevenir fraudes e cumprir obrigações legais.</li>
      </ul>

      <h2>4. Compartilhamento de dados</h2>
      <p>Compartilhamos dados pessoais somente com parceiros estritamente necessários para operar a loja:</p>
      <ul>
        <li><b>Mercado Pago</b> — processamento de pagamentos (Pix, cartão e boleto).</li>
        <li><b>Melhor Envio</b> — cálculo de frete e emissão de etiquetas de transporte.</li>
        <li>Autoridades públicas, quando exigido por lei ou ordem judicial.</li>
      </ul>
      <p>Não vendemos dados pessoais a terceiros.</p>

      <h2>5. Cookies</h2>
      <p>
        Utilizamos cookies essenciais para o funcionamento do site (ex: manter o carrinho de
        compras e a sessão de login). Caso passemos a utilizar cookies de análise ou publicidade no
        futuro, solicitaremos seu consentimento antes.
      </p>

      <h2>6. Segurança dos dados</h2>
      <p>
        Senhas são armazenadas com hash criptográfico (nunca em texto puro), a comunicação com o
        site é feita via HTTPS, e o acesso ao painel administrativo é restrito e segregado do login
        de clientes.
      </p>

      <h2>7. Seus direitos como titular dos dados</h2>
      <p>Nos termos da LGPD, você pode solicitar a qualquer momento:</p>
      <ul>
        <li>Confirmação da existência de tratamento dos seus dados;</li>
        <li>Acesso, correção ou atualização dos seus dados;</li>
        <li>Anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;</li>
        <li>Portabilidade dos dados a outro fornecedor;</li>
        <li>Eliminação dos dados tratados com base no seu consentimento;</li>
        <li>Revogação do consentimento, a qualquer momento.</li>
      </ul>

      <h2>8. Prazo de retenção</h2>
      <p>
        Mantemos os dados pessoais pelo tempo necessário para cumprir as finalidades descritas
        nesta política, incluindo obrigações legais e fiscais (ex: histórico de pedidos), mesmo após
        o encerramento da conta.
      </p>

      <h2>9. Como exercer seus direitos</h2>
      <p>
        Solicitações relacionadas aos seus dados pessoais podem ser feitas pelo e-mail{' '}
        <a href={`mailto:${EMPRESA.emailPrivacidade}`}>{EMPRESA.emailPrivacidade}</a>.
      </p>

      <h2>10. Alterações desta política</h2>
      <p>
        Esta Política de Privacidade pode ser atualizada periodicamente. A versão vigente estará
        sempre disponível nesta página, com a data da última atualização indicada no topo.
      </p>
    </LegalLayout>
  );
}
