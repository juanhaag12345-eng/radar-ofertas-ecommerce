// Calculadora do Simples Nacional — reprodução fiel da PLANILHA_SIMPLES_NACIONAL da empresa
// (abas ANEXO I a V). Mesmas tabelas, mesma fórmula e os mesmos arredondamentos da planilha:
//   efetiva = ROUND( ROUND( (RBT12 × nominal − dedução) / RBT12 , 5 ) , 4 )
//   repartição: efetiva × % do tributo → ROUND 4; a diferença de arredondamento vai para o maior tributo → ROUND 4
//   Anexos III e IV: ISS limitado a 5%; o excedente é redistribuído aos demais tributos na proporção da 5ª faixa
//   (linhas 20–29 da planilha), ISS truncado em 4 casas e a sobra de arredondamento no maior tributo.
// Usado pela tela (cálculo instantâneo) e pelo servidor/agentes (mesmo código).

const F = (inf, sup, nominal, deduzir, rep) => ({ inf, sup, nominal, deduzir, rep });

export const ANEXOS = {
  I: {
    nome: 'Anexo I – Comércio', tributos: ['IRPJ', 'CSLL', 'COFINS', 'PIS/PASEP', 'CPP', 'ICMS'],
    faixas: [
      F(0, 180000, 0.04, 0, [0.055, 0.035, 0.1274, 0.0276, 0.415, 0.34]),
      F(180000.01, 360000, 0.073, 5940, [0.055, 0.035, 0.1274, 0.0276, 0.415, 0.34]),
      F(360000.01, 720000, 0.095, 13860, [0.055, 0.035, 0.1274, 0.0276, 0.42, 0.335]),
      F(720000.01, 1800000, 0.107, 22500, [0.055, 0.035, 0.1274, 0.0276, 0.42, 0.335]),
      F(1800000.01, 3600000, 0.143, 87300, [0.055, 0.035, 0.1274, 0.0276, 0.42, 0.335]),
      F(3600000.01, 4800000, 0.19, 378000, [0.135, 0.1, 0.2827, 0.0613, 0.421, 0]),
    ],
  },
  II: {
    nome: 'Anexo II – Indústria', tributos: ['IRPJ', 'CSLL', 'COFINS', 'PIS/PASEP', 'CPP', 'IPI', 'ICMS'],
    faixas: [
      F(0, 180000, 0.045, 0, [0.055, 0.035, 0.1151, 0.0249, 0.375, 0.075, 0.32]),
      F(180000.01, 360000, 0.078, 5940, [0.055, 0.035, 0.1151, 0.0249, 0.375, 0.075, 0.32]),
      F(360000.01, 720000, 0.1, 13860, [0.055, 0.035, 0.1151, 0.0249, 0.375, 0.075, 0.32]),
      F(720000.01, 1800000, 0.112, 22500, [0.055, 0.035, 0.1151, 0.0249, 0.375, 0.075, 0.32]),
      F(1800000.01, 3600000, 0.147, 85500, [0.055, 0.035, 0.1151, 0.0249, 0.375, 0.075, 0.32]),
      F(3600000.01, 4800000, 0.3, 720000, [0.085, 0.075, 0.2096, 0.0454, 0.235, 0.35, 0]),
    ],
  },
  III: {
    nome: 'Anexo III – Serviços', tributos: ['IRPJ', 'CSLL', 'COFINS', 'PIS/PASEP', 'CPP', 'ISS'], tetoIss: 0.05,
    proporcaoExcedente: [0.04, 0.035, 0.1282, 0.0278, 0.434], // linha 27 da planilha
    faixas: [
      F(0, 180000, 0.06, 0, [0.04, 0.035, 0.1282, 0.0278, 0.434, 0.335]),
      F(180000.01, 360000, 0.112, 9360, [0.04, 0.035, 0.1405, 0.0305, 0.434, 0.32]),
      F(360000.01, 720000, 0.135, 17640, [0.04, 0.035, 0.1364, 0.0296, 0.434, 0.325]),
      F(720000.01, 1800000, 0.16, 35640, [0.04, 0.035, 0.1364, 0.0296, 0.434, 0.325]),
      F(1800000.01, 3600000, 0.21, 125640, [0.04, 0.035, 0.1282, 0.0278, 0.434, 0.335]),
      F(3600000.01, 4800000, 0.33, 648000, [0.35, 0.15, 0.1603, 0.0347, 0.305, 0]),
    ],
  },
  IV: {
    nome: 'Anexo IV – Serviços (CPP fora do DAS)', tributos: ['IRPJ', 'CSLL', 'COFINS', 'PIS/PASEP', 'CPP', 'ISS'], tetoIss: 0.05,
    proporcaoExcedente: [0.188, 0.192, 0.1808, 0.0392, 0], // linha 28 da planilha (sem CPP)
    faixas: [
      F(0, 180000, 0.045, 0, [0.188, 0.152, 0.1767, 0.0383, 0, 0.445]),
      F(180000.01, 360000, 0.09, 8100, [0.198, 0.152, 0.2055, 0.0445, 0, 0.4]),
      F(360000.01, 720000, 0.102, 12420, [0.208, 0.152, 0.1973, 0.0427, 0, 0.4]),
      F(720000.01, 1800000, 0.14, 39780, [0.178, 0.192, 0.189, 0.041, 0, 0.4]),
      F(1800000.01, 3600000, 0.22, 183780, [0.188, 0.192, 0.1808, 0.0392, 0, 0.4]),
      F(3600000.01, 4800000, 0.33, 828000, [0.535, 0.215, 0.2055, 0.0445, 0, 0]),
    ],
  },
  V: {
    nome: 'Anexo V – Serviços', tributos: ['IRPJ', 'CSLL', 'COFINS', 'PIS/PASEP', 'CPP', 'ISS'],
    faixas: [
      F(0, 180000, 0.155, 0, [0.25, 0.15, 0.141, 0.0305, 0.2885, 0.14]),
      F(180000.01, 360000, 0.18, 4500, [0.23, 0.15, 0.141, 0.0305, 0.2785, 0.17]),
      F(360000.01, 720000, 0.195, 9900, [0.24, 0.15, 0.1492, 0.0323, 0.2385, 0.19]),
      F(720000.01, 1800000, 0.205, 17100, [0.21, 0.15, 0.1574, 0.0341, 0.2385, 0.21]),
      F(1800000.01, 3600000, 0.23, 62100, [0.23, 0.125, 0.141, 0.0305, 0.2385, 0.235]),
      F(3600000.01, 4800000, 0.305, 540000, [0.35, 0.155, 0.1644, 0.0356, 0.295, 0]),
    ],
  },
};

// ROUND do Excel (meio para longe do zero), sem erro de ponto flutuante
const ROUND = (v, d) => { const p = 10 ** d; return Math.sign(v) * Math.round(Math.abs(v) * p + 1e-9) / p; };
const TRUNC = (v, d) => { const p = 10 ** d; return Math.trunc(v * p + Math.sign(v) * 1e-9) / p; };

// Soma a diferença de arredondamento no maior componente (a planilha usa MAX). Em empate, só no primeiro
// (a planilha somaria em todos os empatados — isso duplicaria a diferença).
function ajustarNoMaior(v, diff, indices) {
  const idx = indices || v.map((_, i) => i);
  let m = idx[0];
  for (const i of idx) if (v[i] > v[m]) m = i;
  const out = [...v]; out[m] = v[m] + diff;
  return out;
}

export const LIMITE_SIMPLES = 4800000;

export function calcularSimples({ anexo = 'I', rbt12, faturamentoMensal, contabilidadeMensal = 650, despesasPct = 1 } = {}) {
  const A = ANEXOS[anexo];
  if (!A) throw new Error(`Anexo ${anexo} não existe`);
  const rbt = Number(rbt12) || 0;
  const avisos = [];
  if (!(rbt > 0)) return { erro: 'Informe o faturamento acumulado dos últimos 12 meses (RBT12) maior que zero.' };
  if (rbt > LIMITE_SIMPLES) return { erro: `RBT12 acima de R$ 4.800.000,00: fora do limite do Simples Nacional (a planilha não trata esse caso — célula com #REF!).` };
  const fi = A.faixas.findIndex((f, i) => rbt <= f.sup && (i === 0 || rbt > A.faixas[i - 1].sup));
  const f = A.faixas[fi];
  const bruta = (rbt * f.nominal - f.deduzir) / rbt;      // B14..B19
  const efetiva = ROUND(ROUND(bruta, 5), 4);               // C14..C19 e D15

  // repartição (linhas 15–18)
  const v15 = f.rep.map((p) => efetiva * p);
  const v16 = v15.map((x) => ROUND(x, 4));
  const dif16 = efetiva - v16.reduce((a, b) => a + b, 0);
  let comp = ajustarNoMaior(v16, dif16).map((x) => ROUND(x, 4)); // linha 18

  // Anexos III e IV: ISS no máximo 5% (linhas 20–24)
  let excedenteIss = 0;
  if (A.tetoIss) {
    const iIss = A.tributos.indexOf('ISS');
    excedenteIss = Math.max(0, comp[iIss] - A.tetoIss);
    if (excedenteIss > 0) {
      const somaProp = A.proporcaoExcedente.reduce((a, b) => a + b, 0);
      const v22 = comp.map((x, i) => (i === iIss ? comp[iIss] - excedenteIss : x + excedenteIss * ((A.proporcaoExcedente[i] || 0) / somaProp)));
      const v23 = v22.map((x, i) => (i === iIss ? TRUNC(x, 4) : ROUND(x, 4)));
      const dif23 = v22.reduce((a, b) => a + b, 0) - v23.reduce((a, b) => a + b, 0);
      comp = ajustarNoMaior(v23, dif23, v23.map((_, i) => i).filter((i) => i !== iIss)).map((x) => ROUND(x, 4));
      avisos.push(`ISS limitado a 5%: o excedente de ${(excedenteIss * 100).toFixed(2)} p.p. foi redistribuído aos demais tributos (regra da planilha).`);
    }
  }
  if (anexo === 'IV') avisos.push('No Anexo IV a CPP (INSS patronal) não entra no DAS: é paga à parte sobre a folha.');
  if (fi === 5 && ['I', 'II'].includes(anexo)) avisos.push('Na 6ª faixa o ICMS não entra no DAS (é recolhido à parte, fora do Simples).');
  if (fi === 5 && ['III', 'IV', 'V'].includes(anexo)) avisos.push('Na 6ª faixa o ISS não entra no DAS (é recolhido à parte, fora do Simples).');

  const mensal = faturamentoMensal != null && faturamentoMensal !== '' ? Number(faturamentoMensal) : rbt / 12;
  const custoTrib = mensal * efetiva;
  const despesas = mensal * (Number(despesasPct) / 100);
  const contab = Number(contabilidadeMensal) || 0;
  const total = custoTrib + despesas + contab;
  const r2 = (n) => Math.round(n * 100) / 100;
  return {
    anexo, anexo_nome: A.nome, rbt12: rbt, faturamento_mensal: mensal,
    faixa: fi + 1, faixa_de: f.inf, faixa_ate: f.sup, aliquota_nominal: f.nominal, parcela_deduzir: f.deduzir,
    aliquota_efetiva: efetiva, aliquota_efetiva_pct: ROUND(efetiva * 100, 2),
    composicao: A.tributos.map((t, i) => ({ tributo: t, pct_da_efetiva: efetiva ? comp[i] / efetiva : 0, aliquota: comp[i], aliquota_pct: ROUND(comp[i] * 100, 4), valor_mensal: r2(mensal * comp[i]) })),
    soma_composicao: ROUND(comp.reduce((a, b) => a + b, 0), 4), confere: ROUND(comp.reduce((a, b) => a + b, 0), 4) === efetiva,
    custo_tributario: r2(custoTrib), despesas_operacionais: r2(despesas), despesas_pct: Number(despesasPct), contabilidade: r2(contab),
    custo_total: r2(total), custo_total_pct: mensal ? ROUND((total / mensal) * 100, 2) : null,
    avisos,
  };
}
