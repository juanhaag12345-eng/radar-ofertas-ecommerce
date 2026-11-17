// E-mail (Gmail). Usa as caixas já conectadas no Painel de Vendas
// (public.nfe_email_accounts, mesmo app Google com leitura apenas). A Sede
// renova o token de acesso sozinha — o refresh_token do Google não muda, então
// não conflita com o Painel. Lê os e-mails recentes (para o Depósito e a
// Contabilidade) e transforma todo XML de NF-e anexado em nota para autorizar.
import { XMLParser } from 'fast-xml-parser';
import { q, one, many } from '../db.js';
import { evento, statusConexao } from '../core.js';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
// Só NFs que chegarem a partir daqui contam (pedido do Juan em 17/11/2026 17:24).
export const NF_INICIO = new Date(process.env.NF_INICIO || '2026-11-17T20:24:00Z');

async function contas() {
  return many('SELECT id, email, access_token, refresh_token, expires_at, last_scanned_at FROM public.nfe_email_accounts ORDER BY created_at').catch(() => []);
}

export async function listarContasEmail() {
  return (await contas()).map((c) => ({ email: c.email, desde: c.last_scanned_at }));
}

export function urlConectarEmail() {
  const base = process.env.PAINEL_URL || (process.env.RAILWAY_SERVICE_WEB2_URL ? `https://${process.env.RAILWAY_SERVICE_WEB2_URL}` : null);
  return base ? `${base}/api/email-nfe/authorize` : null;
}

async function token(c) {
  if (new Date(c.expires_at).getTime() - 120000 > Date.now()) return c.access_token;
  const id = process.env.GMAIL_NFE_CLIENT_ID; const secret = process.env.GMAIL_NFE_CLIENT_SECRET;
  if (!id || !secret) throw new Error('GMAIL_NFE_CLIENT_ID/SECRET não configurados');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: c.refresh_token, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google recusou renovar o acesso de ${c.email}: ${j.error_description || j.error}`);
  await q('UPDATE public.nfe_email_accounts SET access_token=$1, expires_at=$2, updated_at=now() WHERE id=$3', [j.access_token, new Date(Date.now() + j.expires_in * 1000), c.id]);
  return j.access_token;
}

async function gmail(tk, path) {
  const r = await fetch(`${GMAIL}${path}`, { headers: { Authorization: `Bearer ${tk}` } });
  if (!r.ok) throw new Error(`Gmail ${r.status}`);
  return r.json();
}

const cab = (msg, nome) => (msg.payload?.headers || []).find((h) => h.name.toLowerCase() === nome)?.value || '';

function categorizar(de, assunto, trecho, temXml) {
  const t = `${de} ${assunto} ${trecho}`.toLowerCase();
  if (temXml || /nf-?e|nota fiscal|danfe|xml da nota/.test(t)) return 'nf';
  if (/boleto|fatura|cobran|vencimento|duplicata|pix copia/.test(t)) return 'boleto';
  if (/receita federal|sefaz|simples nacional|das\b|mei|e-cac|prefeitura|tribut|fiscal|intima|notifica/.test(t)) return 'fiscal';
  if (/mercado ?livre|mercadolivre|mercado pago/.test(t)) return 'mercado_livre';
  if (/m[uü]ller|pedido|cota[cç][aã]o|fornecedor|distribuidora/.test(t)) return 'fornecedor';
  return 'outro';
}

function partesXml(part, out = []) {
  if (!part) return out;
  if (part.filename && part.filename.toLowerCase().endsWith('.xml') && part.body?.attachmentId) out.push(part);
  for (const p of part.parts || []) partesXml(p, out);
  return out;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false, removeNSPrefix: true });
const num = (v) => (v == null || v === '' ? 0 : Number(String(v).replace(',', '.')) || 0);
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

export function lerNfe(xml) {
  const doc = parser.parse(xml);
  const nfe = doc.nfeProc?.NFe || doc.NFe;
  const inf = nfe?.infNFe;
  if (!inf) throw new Error('XML não é uma NF-e');
  const ide = inf.ide || {}; const emit = inf.emit || {}; const dest = inf.dest || {};
  const tot = inf.total?.ICMSTot || {};
  const chave = String(inf['@Id'] || '').replace(/^NFe/, '') || doc.nfeProc?.protNFe?.infProt?.chNFe || null;
  const itens = arr(inf.det).map((d) => {
    const p = d.prod || {}; const imp = d.imposto || {};
    const icmsGrupo = imp.ICMS ? Object.values(imp.ICMS)[0] || {} : {};
    const ipi = imp.IPI?.IPITrib || {};
    const pis = imp.PIS ? Object.values(imp.PIS)[0] || {} : {};
    const cofins = imp.COFINS ? Object.values(imp.COFINS)[0] || {} : {};
    return {
      codigo: p.cProd, ean: p.cEAN && p.cEAN !== 'SEM GTIN' ? p.cEAN : null, descricao: p.xProd, ncm: p.NCM, cest: p.CEST || null, cfop: p.CFOP,
      unidade: p.uCom, quantidade: num(p.qCom), valor_unitario: num(p.vUnCom), valor_total: num(p.vProd),
      icms: { cst: icmsGrupo.CST || null, csosn: icmsGrupo.CSOSN || null, base: num(icmsGrupo.vBC), aliquota: num(icmsGrupo.pICMS), valor: num(icmsGrupo.vICMS),
        st_base: num(icmsGrupo.vBCST), st_valor: num(icmsGrupo.vICMSST) + num(icmsGrupo.vICMSSTRet), mva: num(icmsGrupo.pMVAST) },
      ipi: num(ipi.vIPI), pis: num(pis.vPIS), cofins: num(cofins.vCOFINS), tributos_aprox: num(imp.vTotTrib),
    };
  });
  const stItens = itens.reduce((a, i) => a + (i.icms.st_valor || 0), 0);
  return {
    chave, numero: ide.nNF, serie: ide.serie, emissao: ide.dhEmi || ide.dEmi, natureza: ide.natOp,
    emitente_nome: emit.xNome, emitente_cnpj: emit.CNPJ || emit.CPF, emitente_uf: emit.enderEmit?.UF, emitente_crt: emit.CRT,
    destinatario_nome: dest.xNome, destinatario_doc: dest.CNPJ || dest.CPF, destinatario_uf: dest.enderDest?.UF,
    valor_total: num(tot.vNF), valor_produtos: num(tot.vProd),
    impostos: {
      icms_base: num(tot.vBC), icms: num(tot.vICMS), st_base: num(tot.vBCST), icms_st: num(tot.vST) || +stItens.toFixed(2), st_retido_anteriormente: !num(tot.vST) && stItens > 0, fcp_st: num(tot.vFCPST), ipi: num(tot.vIPI),
      pis: num(tot.vPIS), cofins: num(tot.vCOFINS), frete: num(tot.vFrete), seguro: num(tot.vSeg), desconto: num(tot.vDesc), outros: num(tot.vOutro),
      tributos_aprox: num(tot.vTotTrib), ibs: num(inf.total?.IBSCBSTot?.gIBS?.vIBS), cbs: num(inf.total?.IBSCBSTot?.gCBS?.vCBS),
    },
    itens,
    duplicatas: arr(inf.cobr?.dup).map((d) => ({ numero: d.nDup, vencimento: d.dVenc, valor: num(d.vDup) })),
    pagamento: arr(inf.pag?.detPag).map((p) => ({ forma: p.tPag, valor: num(p.vPag) })),
    info_adicional: [inf.infAdic?.infCpl, inf.infAdic?.infAdFisco].filter(Boolean).join(' | ').slice(0, 2000) || null,
  };
}

let rodando = false;
export async function sincronizarEmails() {
  if (rodando) return { ignorado: true };
  rodando = true;
  try {
    const lista = await contas();
    if (!lista.length) { await statusConexao('email', 'desconectado', 'Nenhum Gmail conectado. Use "Conectar Gmail".'); return { contas: 0 }; }
    let novasNotas = 0; let novosEmails = 0; const erros = [];
    const primeira = (await one('SELECT count(*)::int n FROM sede.nfes')).n === 0;
    for (const c of lista) {
      try {
        const tk = await token(c);
        const busca = await gmail(tk, `/messages?maxResults=40&q=${encodeURIComponent('newer_than:7d -category:promotions -category:social')}`);
        const buscaNf = await gmail(tk, `/messages?maxResults=40&q=${encodeURIComponent('has:attachment filename:xml newer_than:30d')}`);
        const ids = [...new Set([...(busca.messages || []), ...(buscaNf.messages || [])].map((m) => m.id))];
        const jaVistos = new Set((await many('SELECT id FROM sede.emails WHERE id = ANY($1)', [ids])).map((r) => r.id));
        for (const id of ids) {
          if (jaVistos.has(id)) continue;
          const msg = await gmail(tk, `/messages/${id}?format=full`);
          const de = cab(msg, 'from'); const assunto = cab(msg, 'subject');
          const xmls = partesXml(msg.payload);
          const categoria = categorizar(de, assunto, msg.snippet || '', xmls.length > 0);
          const importante = ['nf', 'boleto', 'fiscal'].includes(categoria) || (msg.labelIds || []).includes('IMPORTANT');
          await q(`INSERT INTO sede.emails (id, conta, de, assunto, trecho, categoria, importante, recebido_em) VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0)) ON CONFLICT (id) DO NOTHING`,
            [id, c.email, de.slice(0, 300), assunto.slice(0, 400), (msg.snippet || '').slice(0, 500), categoria, importante, Number(msg.internalDate || Date.now())]);
          novosEmails++;
          if (jaVistos.size || novosEmails <= 3) {
            if (categoria === 'fiscal' || categoria === 'boleto') await evento('email', `E-mail ${categoria === 'fiscal' ? 'fiscal' : 'de cobrança'}: ${assunto.slice(0, 120)}`, { agente: 'contabilidade', detalhe: { id, conta: c.email } });
          }
          const chegouEm = new Date(Number(msg.internalDate || Date.now()));
          for (const parte of (chegouEm >= NF_INICIO ? xmls : [])) {
            try {
              const anexo = await gmail(tk, `/messages/${id}/attachments/${parte.body.attachmentId}`);
              const xml = Buffer.from(anexo.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
              const n = lerNfe(xml);
              const r = await one(
                `INSERT INTO sede.nfes (chave, gmail_id, conta_email, numero, serie, emissao, natureza, emitente_nome, emitente_cnpj, emitente_uf, emitente_crt,
                   destinatario_nome, destinatario_doc, destinatario_uf, valor_total, valor_produtos, impostos, itens, duplicatas, pagamento, info_adicional, xml)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) ON CONFLICT (chave) DO NOTHING RETURNING id`,
                [n.chave, id, c.email, n.numero, n.serie, n.emissao || null, n.natureza, n.emitente_nome, n.emitente_cnpj, n.emitente_uf, n.emitente_crt,
                  n.destinatario_nome, n.destinatario_doc, n.destinatario_uf, n.valor_total, n.valor_produtos, n.impostos, JSON.stringify(n.itens),
                  JSON.stringify(n.duplicatas), JSON.stringify(n.pagamento), n.info_adicional, xml]
              );
              if (r) {
                novasNotas++;
                await evento('nf_recebida', `NF ${n.numero} de ${n.emitente_nome} chegou — R$ ${n.valor_total.toFixed(2)} aguardando autorização de entrada`, { agente: 'deposito', detalhe: { id: r.id } });
                if (primeira) continue;
                const { rodarCiclo } = await import('../agents/cerebro.js');
                rodarCiclo('contabilidade', { instrucao: `Chegou a NF id ${r.id} (nº ${n.numero}, ${n.emitente_nome}). Analise ela agora com detalhe_nf e registre a análise com registrar_analise_nf.`, origem: 'NF recebida' }).catch(() => {});
              }
            } catch (e) { /* anexo XML que não é NF-e: ignora */ }
          }
        }
        await q('UPDATE public.nfe_email_accounts SET last_scanned_at=now(), last_scan_error=NULL WHERE id=$1', [c.id]).catch(() => {});
      } catch (e) { erros.push(`${c.email}: ${e.message}`); }
    }
    await statusConexao('email', erros.length === lista.length ? 'erro' : 'conectado',
      erros.length ? erros.join(' · ') : `${lista.map((c) => c.email).join(', ')} · ${novosEmails} e-mails novos, ${novasNotas} NF novas`);
    return { contas: lista.length, novosEmails, novasNotas, erros };
  } finally { rodando = false; }
}
