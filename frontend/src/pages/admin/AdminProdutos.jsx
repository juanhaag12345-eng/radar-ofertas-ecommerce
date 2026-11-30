import { useEffect, useRef, useState } from 'react';
import {
  getAdminProdutos,
  getAdminProduto,
  criarAdminProduto,
  atualizarAdminProduto,
  excluirAdminProduto,
  adicionarImagemProduto,
  removerImagemProduto,
  adicionarDescontoProduto,
  removerDescontoProduto,
  simularFreteRegioes,
  getConfigLoja,
  atualizarConfigLoja,
  getAdminCategorias,
} from '../../services/adminApi';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function calcularMargem(precoCusto, precoOriginal, precoPromocional) {
  const custo = Number(String(precoCusto).replace(',', '.'));
  const promo = Number(String(precoPromocional).replace(',', '.'));
  const original = Number(String(precoOriginal).replace(',', '.'));
  const venda = promo > 0 ? promo : original;

  if (!custo || custo <= 0 || !venda || venda <= 0) return null;

  const lucro = venda - custo;
  const margem = (lucro / venda) * 100;
  return { venda, custo, lucro, margem };
}

const MAX_IMAGENS = 5;

function sugestoesPreco(precoCusto, config) {
  const custo = Number(String(precoCusto).replace(',', '.'));
  if (!custo || custo <= 0 || !config) return null;
  return [
    { label: 'Mínima', margem: Number(config.margem_minima) },
    { label: 'Padrão', margem: Number(config.margem_padrao) },
    { label: 'Ideal', margem: Number(config.margem_ideal) },
  ].map((item) => ({ ...item, preco: custo / (1 - item.margem / 100) }));
}

const PRODUTO_VAZIO = {
  nome: '',
  categoria_id: '',
  status: 'ativo',
  em_oferta: false,
  preco_custo: '',
  preco_original: '',
  preco_promocional: '',
  estoque_atual: '',
  estoque_minimo_alerta: '',
  descricao: '',
  peso_kg: '0.3',
  altura_cm: '10',
  largura_cm: '15',
  comprimento_cm: '20',
  frete_gratis_ativo: true,
  frete_gratis_valor_minimo: '99',
  devolucao_gratis_ativo: true,
  devolucao_gratis_dias: '7',
  garantia_ativo: false,
  garantia_dias: '30',
  garantia_descricao: '',
  modo_venda: 'unidade',
  vende_unidade: true,
  vende_conjunto: false,
  vende_caixa: false,
  nome_unidade_avulsa: '',
  unidades_por_caixa: '',
  caixa_peso_kg: '',
  caixa_altura_cm: '',
  caixa_largura_cm: '',
  caixa_comprimento_cm: '',
  caixa_peso_cheio_kg: '',
  preco_unidade_avulsa: '',
  quantidade_conjunto: '',
  desconto_conjunto_percentual: '',
  preco_fixo_conjunto: '',
  nome_conjunto: '',
  desconto_caixa_percentual: '',
  preco_fixo_caixa: '',
  nome_caixa: '',
};

export default function AdminProdutos() {
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [form, setForm] = useState(PRODUTO_VAZIO);
  const [imagens, setImagens] = useState([]);
  const [enviandoImagem, setEnviandoImagem] = useState(false);
  const [erroImagem, setErroImagem] = useState('');
  const fileInputRef = useRef(null);
  const fileInputAvulsaRef = useRef(null);
  const fileInputConjuntoRef = useRef(null);
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [configMargem, setConfigMargem] = useState(null);
  const [mostrarConfigMargem, setMostrarConfigMargem] = useState(false);
  const [formConfigMargem, setFormConfigMargem] = useState({ margem_minima: '', margem_padrao: '', margem_ideal: '' });
  const [descontos, setDescontos] = useState([]);
  const [novoDesconto, setNovoDesconto] = useState({ quantidade_minima: '', desconto_percentual: '' });
  const [erroDesconto, setErroDesconto] = useState('');
  const [simulacaoFrete, setSimulacaoFrete] = useState(null);
  const [simulandoFrete, setSimulandoFrete] = useState(false);

  function carregar() {
    getAdminProdutos().then(setProdutos);
  }

  function carregarConfigMargem() {
    getConfigLoja().then((config) => {
      setConfigMargem(config);
      if (config) {
        setFormConfigMargem({
          margem_minima: config.margem_minima,
          margem_padrao: config.margem_padrao,
          margem_ideal: config.margem_ideal,
        });
      }
    });
  }

  useEffect(() => {
    carregar();
    getAdminCategorias().then(setCategorias);
    carregarConfigMargem();
  }, []);

  async function salvarConfigMargem() {
    const dados = {
      margem_minima: String(formConfigMargem.margem_minima).replace(',', '.'),
      margem_padrao: String(formConfigMargem.margem_padrao).replace(',', '.'),
      margem_ideal: String(formConfigMargem.margem_ideal).replace(',', '.'),
    };
    const atualizado = await atualizarConfigLoja(dados);
    setConfigMargem(atualizado);
    setMostrarConfigMargem(false);
  }

  function abrirNovo() {
    setEditandoId(null);
    setForm(PRODUTO_VAZIO);
    setImagens([]);
    setDescontos([]);
    setSimulacaoFrete(null);
    setErro('');
    setMostrarForm(true);
  }

  async function abrirEdicao(produto) {
    const detalhado = await getAdminProduto(produto.id);
    setEditandoId(produto.id);
    setForm({
      nome: detalhado.nome,
      categoria_id: detalhado.categoria_id,
      status: detalhado.status,
      em_oferta: !!detalhado.em_oferta,
      preco_custo: detalhado.preco_custo != null ? detalhado.preco_custo : '',
      preco_original: detalhado.preco_original,
      preco_promocional: detalhado.preco_promocional || '',
      preco_unidade_avulsa: detalhado.preco_unidade_avulsa || '',
      estoque_atual: detalhado.estoque_atual,
      estoque_minimo_alerta: detalhado.estoque_minimo_alerta,
      descricao: detalhado.descricao || '',
      peso_kg: detalhado.peso_kg,
      altura_cm: detalhado.altura_cm,
      largura_cm: detalhado.largura_cm,
      comprimento_cm: detalhado.comprimento_cm,
      frete_gratis_ativo: detalhado.frete_gratis_ativo,
      frete_gratis_valor_minimo: detalhado.frete_gratis_valor_minimo || '',
      devolucao_gratis_ativo: detalhado.devolucao_gratis_ativo,
      devolucao_gratis_dias: detalhado.devolucao_gratis_dias || '',
      garantia_ativo: detalhado.garantia_ativo,
      garantia_dias: detalhado.garantia_dias || '',
      garantia_descricao: detalhado.garantia_descricao || '',
      modo_venda: detalhado.modo_venda || 'unidade',
      vende_unidade: detalhado.vende_unidade !== false,
      vende_conjunto: !!detalhado.vende_conjunto,
      vende_caixa: !!detalhado.vende_caixa,
      // Se o produto ainda não tem um nome de anúncio próprio pra esse modo, começa preenchido
      // com o nome já cadastrado (em vez de em branco) -- assim produtos antigos aparecem com o
      // nome que já tinham, e o lojista só precisa editar se quiser diferenciar.
      nome_unidade_avulsa: detalhado.nome_unidade_avulsa || (detalhado.vende_unidade !== false ? detalhado.nome : '') || '',
      unidades_por_caixa: detalhado.unidades_por_caixa || '',
      caixa_peso_kg: detalhado.caixa_peso_kg || '',
      caixa_altura_cm: detalhado.caixa_altura_cm || '',
      caixa_largura_cm: detalhado.caixa_largura_cm || '',
      caixa_comprimento_cm: detalhado.caixa_comprimento_cm || '',
      caixa_peso_cheio_kg: detalhado.caixa_peso_cheio_kg || '',
      quantidade_conjunto: detalhado.quantidade_conjunto || '',
      desconto_conjunto_percentual: detalhado.desconto_conjunto_percentual || '',
      preco_fixo_conjunto: detalhado.preco_fixo_conjunto || '',
      nome_conjunto: detalhado.nome_conjunto || (detalhado.vende_conjunto ? detalhado.nome : '') || '',
      desconto_caixa_percentual: detalhado.desconto_caixa_percentual || '',
      preco_fixo_caixa: detalhado.preco_fixo_caixa || '',
      nome_caixa: detalhado.nome_caixa || (detalhado.vende_caixa ? detalhado.nome : '') || '',
    });
    setImagens(detalhado.imagens || []);
    setDescontos(detalhado.descontos || []);
    setSimulacaoFrete(null);
    setErro('');
    setMostrarForm(true);
  }

  async function adicionarFaixaDesconto() {
    setErroDesconto('');
    if (!novoDesconto.quantidade_minima || !novoDesconto.desconto_percentual) {
      setErroDesconto('Preencha a quantidade e o desconto.');
      return;
    }
    try {
      const dados = {
        quantidade_minima: novoDesconto.quantidade_minima,
        desconto_percentual: String(novoDesconto.desconto_percentual).replace(',', '.'),
      };
      const criado = await adicionarDescontoProduto(editandoId, dados);
      setDescontos((atual) => [...atual, criado].sort((a, b) => a.quantidade_minima - b.quantidade_minima));
      setNovoDesconto({ quantidade_minima: '', desconto_percentual: '' });
    } catch (err) {
      setErroDesconto(err.message);
    }
  }

  async function removerFaixaDesconto(descontoId) {
    await removerDescontoProduto(editandoId, descontoId);
    setDescontos((atual) => atual.filter((d) => d.id !== descontoId));
  }

  async function simularFrete() {
    setSimulandoFrete(true);
    setSimulacaoFrete(null);
    try {
      const dados = {
        peso_kg: normalizarNumero(form.peso_kg),
        altura_cm: form.altura_cm,
        largura_cm: form.largura_cm,
        comprimento_cm: form.comprimento_cm,
        valor: normalizarNumero(form.preco_promocional) || normalizarNumero(form.preco_original),
      };
      const resultado = await simularFreteRegioes(dados);
      setSimulacaoFrete(resultado);
    } catch (err) {
      setErro(err.message);
    } finally {
      setSimulandoFrete(false);
    }
  }

  async function alternarOferta(produto) {
    const atualizado = await atualizarAdminProduto(produto.id, { ...produto, em_oferta: !produto.em_oferta });
    setProdutos((atual) => atual.map((p) => (p.id === produto.id ? { ...p, em_oferta: atualizado.em_oferta } : p)));
  }

  async function excluir(produto) {
    const confirmado = window.confirm(`Excluir o produto "${produto.nome}"? Essa ação não pode ser desfeita.`);
    if (!confirmado) return;

    const resultado = await excluirAdminProduto(produto.id);
    if (resultado?.pausado) {
      window.alert(resultado.aviso);
    }
    carregar();
  }

  function normalizarNumero(valor) {
    if (valor === '' || valor == null) return valor;
    return String(valor).replace(',', '.');
  }

  async function salvar() {
    setErro('');
    setSalvando(true);
    try {
      // Não existe mais um campo único de "nome do produto" no formulário -- o nome vem do
      // modo de venda preenchido, seguindo a mesma prioridade usada pras fotos (unidade -> caixa
      // -> conjunto), e é isso que fica salvo em produtos.nome (usado como nome padrão em
      // qualquer lugar que não tenha um nome específico de modo, e na listagem do admin).
      const nomeCalculado = form.nome_unidade_avulsa || form.nome_caixa || form.nome_conjunto || form.nome || '';

      const dados = {
        ...form,
        nome: nomeCalculado,
        preco_custo: normalizarNumero(form.preco_custo) || null,
        preco_original: normalizarNumero(form.preco_original),
        preco_promocional: normalizarNumero(form.preco_promocional) || null,
        preco_unidade_avulsa: normalizarNumero(form.preco_unidade_avulsa) || null,
        nome_unidade_avulsa: form.nome_unidade_avulsa || null,
        peso_kg: normalizarNumero(form.peso_kg),
        frete_gratis_valor_minimo: normalizarNumero(form.frete_gratis_valor_minimo) || null,
        caixa_peso_kg: normalizarNumero(form.caixa_peso_kg) || null,
        unidades_por_caixa: form.unidades_por_caixa || null,
        caixa_altura_cm: form.caixa_altura_cm || null,
        caixa_largura_cm: form.caixa_largura_cm || null,
        caixa_comprimento_cm: form.caixa_comprimento_cm || null,
        caixa_peso_cheio_kg: normalizarNumero(form.caixa_peso_cheio_kg) || null,
        vende_unidade: !!form.vende_unidade,
        vende_conjunto: !!form.vende_conjunto,
        vende_caixa: !!form.vende_caixa,
        quantidade_conjunto: form.vende_conjunto ? form.quantidade_conjunto || null : null,
        desconto_conjunto_percentual: normalizarNumero(form.desconto_conjunto_percentual) || 0,
        preco_fixo_conjunto: normalizarNumero(form.preco_fixo_conjunto) || null,
        nome_conjunto: form.nome_conjunto || null,
        desconto_caixa_percentual: normalizarNumero(form.desconto_caixa_percentual) || 0,
        preco_fixo_caixa: normalizarNumero(form.preco_fixo_caixa) || null,
        nome_caixa: form.nome_caixa || null,
      };

      if (!dados.vende_unidade && !dados.vende_conjunto && !dados.vende_caixa) {
        setErro('Escolha pelo menos um modo de venda: unidade avulsa, conjunto ou caixa fechada.');
        setSalvando(false);
        return;
      }

      if (!nomeCalculado) {
        setErro('Preencha o nome do anúncio em pelo menos um dos modos de venda marcados.');
        setSalvando(false);
        return;
      }

      if (editandoId) {
        await atualizarAdminProduto(editandoId, dados);
      } else {
        await criarAdminProduto(dados);
      }
      setMostrarForm(false);
      carregar();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  function lerComoBase64(arquivo) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(leitor.result);
      leitor.onerror = reject;
      leitor.readAsDataURL(arquivo);
    });
  }

  async function handleArquivosSelecionados(e, tipo = 'caixa') {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = '';
    if (arquivos.length === 0 || !editandoId) return;

    setErroImagem('');

    const imagensDoTipo = imagens.filter((img) =>
      tipo === 'caixa' ? img.tipo !== 'unidade' && img.tipo !== 'conjunto' : img.tipo === tipo
    );
    const vagas = MAX_IMAGENS - imagensDoTipo.length;
    if (vagas <= 0) {
      setErroImagem(`Máximo de ${MAX_IMAGENS} fotos por produto.`);
      return;
    }

    const selecionados = arquivos.slice(0, vagas);
    setEnviandoImagem(true);
    try {
      for (const arquivo of selecionados) {
        const base64 = await lerComoBase64(arquivo);
        const imagem = await adicionarImagemProduto(editandoId, base64, tipo);
        setImagens((atual) => [...atual, imagem]);
      }
    } catch (err) {
      setErroImagem(err.message);
    } finally {
      setEnviandoImagem(false);
    }
  }

  async function removerImagem(imagemId) {
    await removerImagemProduto(editandoId, imagemId);
    setImagens(imagens.filter((img) => img.id !== imagemId));
  }

  const produtosFiltrados = produtos.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase()));

  const imagensCaixa = imagens.filter((img) => img.tipo !== 'unidade' && img.tipo !== 'conjunto');
  const imagensAvulsa = imagens.filter((img) => img.tipo === 'unidade');
  const imagensConjunto = imagens.filter((img) => img.tipo === 'conjunto');

  if (mostrarForm) {
    return (
      <div>
        <div className="admin-panel-head" style={{ marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px' }}>{editandoId ? 'Editar produto' : 'Novo produto'}</h3>
          <button className="btn btn-outline" onClick={() => setMostrarForm(false)}>
            ← Voltar para a lista
          </button>
        </div>

        <div className="admin-panel">
          {erro && <div className="form-erro">{erro}</div>}

          <div className="admin-form-grid">
            <div className="admin-form-section">
              <div className="admin-form-section-header">
                <h4>Modos de venda</h4>
                <p>
                  Marque todos os jeitos que esse produto pode ser vendido. Dá pra marcar só um, dois ou os três --
                  o site mostra automaticamente as opções marcadas na página do produto. As seções abaixo mudam
                  de acordo com o que você marcar aqui.
                </p>
              </div>

              <div className="field full" style={{ margin: 0 }}>
                <div className={`admin-toggle-row admin-mode-card${form.vende_unidade ? ' selected' : ''}`}>
                  <div className="txt">
                    <b>Unidade avulsa</b>
                    <span>Vende 1 unidade por vez, no preço normal cadastrado abaixo.</span>
                  </div>
                  <label className="admin-mode-checkbox">
                    <input
                      type="checkbox"
                      checked={form.vende_unidade}
                      onChange={(e) => setForm({ ...form, vende_unidade: e.target.checked })}
                    />
                    <span className="box"></span>
                  </label>
                </div>

                <div className={`admin-toggle-row admin-mode-card${form.vende_conjunto ? ' selected' : ''}`}>
                  <div className="txt">
                    <b>Conjunto (kit)</b>
                    <span>Vende um pacote com uma quantidade fixa de unidades, com desconto próprio.</span>
                  </div>
                  <label className="admin-mode-checkbox">
                    <input
                      type="checkbox"
                      checked={form.vende_conjunto}
                      onChange={(e) => setForm({ ...form, vende_conjunto: e.target.checked })}
                    />
                    <span className="box"></span>
                  </label>
                </div>

                <div className={`admin-toggle-row admin-mode-card${form.vende_caixa ? ' selected' : ''}`} style={{ marginBottom: 0 }}>
                  <div className="txt">
                    <b>Caixa fechada</b>
                    <span>Vende a caixa fechada inteira, com desconto próprio.</span>
                  </div>
                  <label className="admin-mode-checkbox">
                    <input
                      type="checkbox"
                      checked={form.vende_caixa}
                      onChange={(e) => setForm({ ...form, vende_caixa: e.target.checked })}
                    />
                    <span className="box"></span>
                  </label>
                </div>
              </div>
            </div>


            <div className="field">
              <label>Categoria</label>
              <select
                value={form.categoria_id}
                onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}
              >
                <option value="">Selecione...</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ativo">Ativo</option>
                <option value="pausado">Pausado</option>
              </select>
            </div>

            <div className="field full">
              <div
                className="admin-toggle-row"
                style={{ border: '1px solid var(--ro-line)', borderRadius: '10px', padding: '14px 16px' }}
              >
                <div className="txt">
                  <b>⭐ Em oferta</b>
                  <span>Aparece nas Ofertas do dia, na seção "Ofertas relâmpago" e no radar da home. Produtos não marcados ficam de fora dessas áreas.</span>
                </div>
                <label className="admin-switch">
                  <input
                    type="checkbox"
                    checked={form.em_oferta}
                    onChange={(e) => setForm({ ...form, em_oferta: e.target.checked })}
                  />
                  <span className="admin-slider"></span>
                </label>
              </div>
            </div>

            <div className="field">
              <label>Estoque (unidades)</label>
              <input
                type="number"
                value={form.estoque_atual}
                onChange={(e) => setForm({ ...form, estoque_atual: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Alertar estoque baixo quando menor que</label>
              <input
                type="number"
                value={form.estoque_minimo_alerta}
                onChange={(e) => setForm({ ...form, estoque_minimo_alerta: e.target.value })}
              />
            </div>
            <div className="field full">
              <label>Descrição</label>
              <textarea
                rows="4"
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              />
            </div>

            <div className="admin-form-section">
              <div className="admin-form-section-header">
                <h4>Preço de custo e margem</h4>
                <p>Usado só pra calcular sua margem de lucro abaixo -- não aparece pro cliente.</p>
              </div>

              <div className="field">
                <label>Preço de custo (R$)</label>
                <input
                  type="text"
                  placeholder="Quanto você pagou pelo produto"
                  value={form.preco_custo}
                  onChange={(e) => setForm({ ...form, preco_custo: e.target.value })}
                />
              </div>

              {(() => {
                const sugestoes = sugestoesPreco(form.preco_custo, configMargem);
                if (!sugestoes) return null;
                return (
                  <div className="field full">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <label style={{ margin: 0 }}>Sugestões de preço de venda</label>
                      <button
                        type="button"
                        className="admin-icon-btn"
                        onClick={() => setMostrarConfigMargem(true)}
                        aria-label="Configurar margens"
                      >
                        ⚙️
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {sugestoes.map((s) => (
                        <button
                          type="button"
                          key={s.label}
                          onClick={() => setForm({ ...form, preco_original: s.preco.toFixed(2).replace('.', ',') })}
                          style={{
                            border: '1.5px solid var(--ro-line)',
                            borderRadius: '8px',
                            padding: '8px 14px',
                            background: '#fff',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ fontSize: '11px', color: '#8A93A6', fontWeight: 700 }}>
                            Margem {s.label} ({s.margem}%)
                          </div>
                          <div style={{ fontSize: '14px', fontWeight: 700 }}>R$ {formatPreco(s.preco)}</div>
                        </button>
                      ))}
                    </div>
                    <div className="hint">Clique numa sugestão pra preencher o preço original. Você ainda pode editar livremente.</div>
                  </div>
                );
              })()}

              {(() => {
                const resultado = calcularMargem(form.preco_custo, form.preco_original, form.preco_promocional);
                if (!resultado) return null;
                const positiva = resultado.lucro > 0;
                return (
                  <div className="field full" style={{ margin: 0 }}>
                    <div
                      className="admin-toggle-row"
                      style={{ border: '1px solid var(--ro-line)', borderRadius: '10px', padding: '14px 16px' }}
                    >
                      <div className="txt">
                        <b>Margem deste produto</b>
                        <span>
                          Venda R$ {formatPreco(resultado.venda)} − custo R$ {formatPreco(resultado.custo)}
                        </span>
                      </div>
                      <span className={`badge ${positiva ? 'ok' : 'danger'}`} style={{ fontSize: '13px' }}>
                        {positiva ? '+' : ''}R$ {formatPreco(resultado.lucro)} ({resultado.margem.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="admin-form-section">
              <div className="admin-form-section-header">
                <h4>Preço de venda da unidade</h4>
                <p>
                  Esse é o preço normal de 1 unidade do produto -- é também a base usada pra calcular os
                  descontos do conjunto e da caixa fechada mais abaixo.
                </p>
              </div>
              <div className="field">
                <label>Preço original (R$)</label>
                <input
                  type="text"
                  value={form.preco_original}
                  onChange={(e) => setForm({ ...form, preco_original: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Preço promocional (R$)</label>
                <input
                  type="text"
                  value={form.preco_promocional}
                  onChange={(e) => setForm({ ...form, preco_promocional: e.target.value })}
                />
              </div>
            </div>

            {(form.vende_unidade || form.vende_conjunto) && (
              <div className="admin-form-section">
                <div className="admin-form-section-header">
                  <h4>Peso e dimensões da unidade</h4>
                  <p>Medidas de 1 unidade avulsa do produto, sem caixa -- usadas como base do cálculo de frete da unidade e do conjunto. Não aparece quando o produto vende só em caixa fechada, porque nesse caso o frete usa as dimensões da caixa.</p>
                </div>
                <div className="field">
                  <label>Peso (kg)</label>
                  <input type="text" value={form.peso_kg} onChange={(e) => setForm({ ...form, peso_kg: e.target.value })} />
                </div>
                <div className="field">
                  <label>Altura (cm)</label>
                  <input type="number" value={form.altura_cm} onChange={(e) => setForm({ ...form, altura_cm: e.target.value })} />
                </div>
                <div className="field">
                  <label>Largura (cm)</label>
                  <input type="number" value={form.largura_cm} onChange={(e) => setForm({ ...form, largura_cm: e.target.value })} />
                </div>
                <div className="field">
                  <label>Comprimento (cm)</label>
                  <input type="number" value={form.comprimento_cm} onChange={(e) => setForm({ ...form, comprimento_cm: e.target.value })} />
                </div>
                {form.vende_unidade && !form.vende_caixa && (
                  <div className="field full">
                    <label>Unidades por caixa fechada (opcional)</label>
                    <input
                      type="number"
                      placeholder="Ex: 12"
                      value={form.unidades_por_caixa}
                      onChange={(e) => setForm({ ...form, unidades_por_caixa: e.target.value })}
                    />
                    <div className="hint">
                      Opcional: se preenchido, calculamos o frete certo quando o cliente comprar menos que 1 caixa fechada.
                    </div>
                  </div>
                )}
              </div>
            )}

            {form.vende_unidade && (
              <div className="admin-form-section">
                <div className="admin-form-section-header">
                  <h4>Unidade avulsa</h4>
                  <p>Nome e preço usados quando o cliente compra na unidade.</p>
                </div>
                <div className="field full">
                  <label>Nome do anúncio (unidade avulsa)</label>
                  <input
                    type="text"
                    placeholder="Ex: Kinder Bueno ao Leite 43g"
                    value={form.nome_unidade_avulsa}
                    onChange={(e) => setForm({ ...form, nome_unidade_avulsa: e.target.value })}
                  />
                  <div className="hint">Nome mostrado na página do produto quando o cliente seleciona unidade avulsa.</div>
                </div>
                {(form.vende_conjunto || form.vende_caixa) && (
                  <div className="field full">
                    <label>Preço da unidade avulsa (R$)</label>
                    <input
                      type="text"
                      placeholder="Deixe em branco pra usar o preço de venda acima"
                      value={form.preco_unidade_avulsa}
                      onChange={(e) => setForm({ ...form, preco_unidade_avulsa: e.target.value })}
                    />
                    <div className="hint">
                      Preço cobrado por unidade quando o cliente compra avulso, em vez de conjunto ou caixa
                      fechada. Deixe em branco pra cobrar o mesmo preço da unidade usado no cálculo do
                      conjunto/caixa -- preencha pra incentivar a compra do conjunto ou da caixa fechada.
                    </div>
                  </div>
                )}
              </div>
            )}

            {form.vende_conjunto && (
              <div className="admin-form-section">
                <div className="admin-form-section-header">
                  <h4>Conjunto (kit)</h4>
                  <p>Pacote com uma quantidade fixa de unidades, com desconto próprio sobre o preço normal da unidade.</p>
                </div>
                <div className="field">
                  <label>Quantidade de unidades no conjunto</label>
                  <input
                    type="number"
                    placeholder="Ex: 5"
                    value={form.quantidade_conjunto}
                    onChange={(e) => setForm({ ...form, quantidade_conjunto: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Desconto do conjunto (%)</label>
                  <input
                    type="text"
                    placeholder="Ex: 10"
                    value={form.desconto_conjunto_percentual}
                    onChange={(e) => setForm({ ...form, desconto_conjunto_percentual: e.target.value })}
                    disabled={!!form.preco_fixo_conjunto}
                  />
                  <div className="hint">Desconto sobre o preço normal da unidade. Deixe em branco ou 0 pra não dar desconto.</div>
                </div>
                <div className="field">
                  <label>Preço fixo da unidade no conjunto (R$)</label>
                  <input
                    type="text"
                    placeholder="Ex: 6,19 -- deixe em branco pra usar o desconto (%) acima"
                    value={form.preco_fixo_conjunto}
                    onChange={(e) => setForm({ ...form, preco_fixo_conjunto: e.target.value })}
                  />
                  <div className="hint">
                    Preço de cada unidade dentro do conjunto -- o site multiplica sozinho pela
                    quantidade de unidades acima pra mostrar o preço do conjunto fechado. Se
                    preencher aqui, isso manda em vez do desconto percentual acima (o percentual
                    fica desativado).
                  </div>
                </div>
                <div className="field full">
                  <label>Nome do produto (conjunto)</label>
                  <input
                    type="text"
                    placeholder="Deixe em branco pra usar o mesmo nome do produto"
                    value={form.nome_conjunto}
                    onChange={(e) => setForm({ ...form, nome_conjunto: e.target.value })}
                  />
                  <div className="hint">Nome mostrado na página do produto quando o cliente seleciona conjunto.</div>
                </div>
              </div>
            )}

            {form.vende_caixa && (
              <div className="admin-form-section">
                <div className="admin-form-section-header">
                  <h4>Caixa fechada</h4>
                  <p>Nome, desconto e dimensões da caixa fechada inteira.</p>
                </div>
                <div className="field full">
                  <label>Nome do anúncio (caixa fechada)</label>
                  <input
                    type="text"
                    placeholder="Ex: Kinder Bueno ao Leite - Display C/30"
                    value={form.nome_caixa}
                    onChange={(e) => setForm({ ...form, nome_caixa: e.target.value })}
                  />
                  <div className="hint">Nome mostrado na página do produto quando o cliente seleciona caixa fechada.</div>
                </div>
                <div className="field">
                  <label>Unidades por caixa fechada</label>
                  <input
                    type="number"
                    placeholder="Ex: 12"
                    value={form.unidades_por_caixa}
                    onChange={(e) => setForm({ ...form, unidades_por_caixa: e.target.value })}
                  />
                  <div className="hint">Quantidade de unidades dentro de cada caixa vendida.</div>
                </div>
                <div className="field">
                  <label>Desconto da caixa fechada (%)</label>
                  <input
                    type="text"
                    placeholder="Ex: 20"
                    value={form.desconto_caixa_percentual}
                    onChange={(e) => setForm({ ...form, desconto_caixa_percentual: e.target.value })}
                    disabled={!!form.preco_fixo_caixa}
                  />
                  <div className="hint">Desconto sobre o preço normal da unidade. Deixe em branco ou 0 pra não dar desconto.</div>
                </div>
                <div className="field">
                  <label>Preço fixo da unidade na caixa (R$)</label>
                  <input
                    type="text"
                    placeholder="Ex: 6,99 -- deixe em branco pra usar o desconto (%) acima"
                    value={form.preco_fixo_caixa}
                    onChange={(e) => setForm({ ...form, preco_fixo_caixa: e.target.value })}
                  />
                  <div className="hint">
                    Preço de cada unidade dentro da caixa -- o site multiplica sozinho pelas
                    unidades por caixa acima pra mostrar o preço da caixa fechada. Se preencher
                    aqui, isso manda em vez do desconto percentual acima (o percentual fica
                    desativado).
                  </div>
                </div>

                <div className="field full" style={{ borderTop: '1px dashed var(--ro-line)', paddingTop: '14px', marginTop: '4px' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 700 }}>Peso e dimensões da caixa fechada</label>
                  <div className="hint" style={{ marginBottom: '10px' }}>Usados pra calcular o frete real da caixa fechada.</div>
                </div>
                <div className="field">
                  <label>Peso da embalagem vazia (kg)</label>
                  <input
                    type="text"
                    value={form.caixa_peso_kg}
                    onChange={(e) => setForm({ ...form, caixa_peso_kg: e.target.value })}
                  />
                  <div className="hint">
                    Só o peso da caixa/embalagem vazia, sem o produto — o peso dos produtos é somado
                    automaticamente na hora de calcular o frete, conforme a quantidade comprada.
                  </div>
                </div>
                <div className="field">
                  <label>Altura da caixa fechada (cm)</label>
                  <input
                    type="number"
                    value={form.caixa_altura_cm}
                    onChange={(e) => setForm({ ...form, caixa_altura_cm: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Largura da caixa fechada (cm)</label>
                  <input
                    type="number"
                    value={form.caixa_largura_cm}
                    onChange={(e) => setForm({ ...form, caixa_largura_cm: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Comprimento da caixa fechada (cm)</label>
                  <input
                    type="number"
                    value={form.caixa_comprimento_cm}
                    onChange={(e) => setForm({ ...form, caixa_comprimento_cm: e.target.value })}
                  />
                </div>
                <div className="field full">
                  <label>Peso da caixa fechada, já com o produto dentro (kg) — opcional</label>
                  <input
                    type="text"
                    placeholder="Ex: 4,37 (pese a caixa fechada numa balança)"
                    value={form.caixa_peso_cheio_kg}
                    onChange={(e) => setForm({ ...form, caixa_peso_cheio_kg: e.target.value })}
                  />
                  <div className="hint">
                    Se você pesar a caixa fechada já pronta (com o produto dentro) numa balança e preencher
                    aqui, esse peso é usado direto no cálculo do frete — no lugar de somar peso da embalagem
                    vazia + peso de 1 unidade × unidades por caixa. Deixe em branco pra manter o cálculo automático.
                  </div>
                </div>
              </div>
            )}

            <div className="field full">
              <button type="button" className="btn btn-outline" onClick={simularFrete} disabled={simulandoFrete}>
                {simulandoFrete ? 'Simulando...' : '📦 Simular frete por região'}
              </button>
              <div className="hint">
                Usa o peso/dimensões de 1 unidade preenchidos acima e cota o frete real (Melhor Envio) pra uma
                cidade de cada região do país — ajuda a decidir se vale a pena dar frete grátis só pra algumas regiões.
              </div>
              {simulacaoFrete && (
                <table style={{ marginTop: '10px' }}>
                  <thead>
                    <tr>
                      <th>Região</th>
                      <th>Cidade</th>
                      <th>Transportadora</th>
                      <th>Prazo</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simulacaoFrete.map((r) => (
                      <tr key={r.regiao}>
                        <td>{r.regiao}</td>
                        <td>{r.cidade}</td>
                        {r.erro ? (
                          <td colSpan="3" className="hint">{r.erro}</td>
                        ) : (
                          <>
                            <td>{r.transportadora}</td>
                            <td>{r.prazo}</td>
                            <td className="mono">R$ {formatPreco(r.valor)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {form.vende_caixa && (
              <>
                <div className="field full">
                  <label style={{ fontSize: '13px', fontWeight: 700, marginTop: '12px' }}>Desconto por quantidade (só caixa fechada)</label>
                  <div className="hint" style={{ marginBottom: '10px' }}>
                    Quanto desconto extra dar quando o cliente comprar mais de uma caixa fechada. Essa faixa de
                    desconto só se aplica à compra em caixa fechada — não entra em unidade avulsa nem em conjunto.
                  </div>
                </div>
                {editandoId ? (
                  <div className="field full">
                    {erroDesconto && <div className="form-erro">{erroDesconto}</div>}
                    {descontos.map((d) => (
                      <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                        <span style={{ fontSize: '13px', flex: 1 }}>
                          A partir de {d.quantidade_minima}: {Number(d.desconto_percentual)}% de desconto
                        </span>
                        <button className="admin-icon-btn" onClick={() => removerFaixaDesconto(d.id)}>×</button>
                      </div>
                    ))}
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                      <div className="field" style={{ margin: 0 }}>
                        <label>Quantidade mínima (caixas)</label>
                        <input
                          type="number"
                          placeholder="Ex: 5"
                          value={novoDesconto.quantidade_minima}
                          onChange={(e) => setNovoDesconto({ ...novoDesconto, quantidade_minima: e.target.value })}
                        />
                      </div>
                      <div className="field" style={{ margin: 0 }}>
                        <label>Desconto (%)</label>
                        <input
                          type="text"
                          placeholder="Ex: 10"
                          value={novoDesconto.desconto_percentual}
                          onChange={(e) => setNovoDesconto({ ...novoDesconto, desconto_percentual: e.target.value })}
                        />
                      </div>
                      <button type="button" className="btn btn-outline" onClick={adicionarFaixaDesconto}>
                        + Adicionar faixa
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="field full hint">Salve o produto primeiro para poder adicionar faixas de desconto.</div>
                )}
              </>
            )}

            <div className="field full">
              <label style={{ fontSize: '13px', fontWeight: 700, marginTop: '12px' }}>Fotos</label>
              <div className="hint" style={{ marginBottom: '4px' }}>
                Se um formato de venda não tiver foto própria, usamos a prioridade padrão: unidade → caixa → conjunto.
              </div>
            </div>
            {editandoId && (
              <div className="field full">
                <label>{form.vende_caixa ? 'Fotos da caixa fechada' : 'Fotos principais'} ({imagensCaixa.length}/{MAX_IMAGENS})</label>
                {erroImagem && <div className="form-erro">{erroImagem}</div>}
                {imagensCaixa.map((img) => (
                  <div key={img.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                    <img src={img.url} alt="" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '6px' }} />
                    <span style={{ fontSize: '12px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {img.principal ? 'Foto de capa' : 'Foto do produto'}
                    </span>
                    <button className="admin-icon-btn" onClick={() => removerImagem(img.id)}>×</button>
                  </div>
                ))}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={(e) => handleArquivosSelecionados(e, 'caixa')}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={enviandoImagem || imagensCaixa.length >= MAX_IMAGENS}
                >
                  {enviandoImagem
                    ? 'Enviando...'
                    : imagensCaixa.length >= MAX_IMAGENS
                    ? 'Limite de fotos atingido'
                    : '📷 Escolher fotos do computador'}
                </button>
                <div className="hint">Até {MAX_IMAGENS} fotos por produto.</div>
              </div>
            )}
            {!editandoId && (
              <div className="field full hint">Salve o produto primeiro para poder adicionar fotos.</div>
            )}

            {form.vende_unidade && (form.vende_conjunto || form.vende_caixa) && editandoId && (
            <div className="field full">
              <label>Fotos da unidade avulsa ({imagensAvulsa.length}/{MAX_IMAGENS})</label>
              {erroImagem && <div className="form-erro">{erroImagem}</div>}
              {imagensAvulsa.map((img) => (
                <div key={img.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                  <img src={img.url} alt="" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '6px' }} />
                  <span style={{ fontSize: '12px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Foto da unidade avulsa
                  </span>
                  <button className="admin-icon-btn" onClick={() => removerImagem(img.id)}>×</button>
                </div>
              ))}
              <input
                type="file"
                accept="image/*"
                multiple
                ref={fileInputAvulsaRef}
                style={{ display: 'none' }}
                onChange={(e) => handleArquivosSelecionados(e, 'unidade')}
              />
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => fileInputAvulsaRef.current?.click()}
                disabled={enviandoImagem || imagensAvulsa.length >= MAX_IMAGENS}
              >
                {enviandoImagem
                  ? 'Enviando...'
                  : imagensAvulsa.length >= MAX_IMAGENS
                    ? 'Limite de fotos atingido'
                    : '📷 Escolher fotos do computador'}
              </button>
              <div className="hint">Fotos mostradas quando o cliente escolhe "Unidade avulsa" no produto. Se nenhuma for cadastrada, usamos a prioridade padrão (unidade → caixa → conjunto).</div>
            </div>
            )}

            {form.vende_conjunto && editandoId && (
            <div className="field full">
              <label>Fotos do conjunto ({imagensConjunto.length}/{MAX_IMAGENS})</label>
              {erroImagem && <div className="form-erro">{erroImagem}</div>}
              {imagensConjunto.map((img) => (
                <div key={img.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                  <img src={img.url} alt="" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '6px' }} />
                  <span style={{ fontSize: '12px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Foto do conjunto
                  </span>
                  <button className="admin-icon-btn" onClick={() => removerImagem(img.id)}>×</button>
                </div>
              ))}
              <input
                type="file"
                accept="image/*"
                multiple
                ref={fileInputConjuntoRef}
                style={{ display: 'none' }}
                onChange={(e) => handleArquivosSelecionados(e, 'conjunto')}
              />
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => fileInputConjuntoRef.current?.click()}
                disabled={enviandoImagem || imagensConjunto.length >= MAX_IMAGENS}
              >
                {enviandoImagem
                  ? 'Enviando...'
                  : imagensConjunto.length >= MAX_IMAGENS
                    ? 'Limite de fotos atingido'
                    : '📷 Escolher fotos do computador'}
              </button>
              <div className="hint">Fotos mostradas quando o cliente escolhe "Conjunto" no produto. Se nenhuma for cadastrada, usamos a prioridade padrão (unidade → caixa → conjunto).</div>
            </div>
            )}
          </div>

          <div style={{ marginTop: '6px', marginBottom: '6px' }}>
            <h3 style={{ fontFamily: "'Montserrat'", fontWeight: 800, fontSize: '13px', marginBottom: '4px' }}>Condições deste produto</h3>
            <p style={{ fontSize: '12px', color: '#8A93A6' }}>
              Cada produto pode ter regras diferentes de frete, devolução e garantia.
            </p>
          </div>

          <div className="admin-toggle-row">
            <div className="txt">
              <b>Frete grátis acima de um valor</b>
              <span>Aplica frete grátis quando o pedido atinge o valor mínimo</span>
            </div>
            <label className="admin-switch">
              <input
                type="checkbox"
                checked={form.frete_gratis_ativo}
                onChange={(e) => setForm({ ...form, frete_gratis_ativo: e.target.checked })}
              />
              <span className="admin-slider"></span>
            </label>
          </div>
          {form.frete_gratis_ativo && (
            <div className="admin-toggle-extra show">
              <div className="field">
                <label>Valor mínimo (R$)</label>
                <input
                  type="text"
                  value={form.frete_gratis_valor_minimo}
                  onChange={(e) => setForm({ ...form, frete_gratis_valor_minimo: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="admin-toggle-row">
            <div className="txt">
              <b>Devolução grátis</b>
              <span>Permite devolução sem custo dentro do prazo definido</span>
            </div>
            <label className="admin-switch">
              <input
                type="checkbox"
                checked={form.devolucao_gratis_ativo}
                onChange={(e) => setForm({ ...form, devolucao_gratis_ativo: e.target.checked })}
              />
              <span className="admin-slider"></span>
            </label>
          </div>
          {form.devolucao_gratis_ativo && (
            <div className="admin-toggle-extra show">
              <div className="field">
                <label>Prazo (dias)</label>
                <input
                  type="number"
                  value={form.devolucao_gratis_dias}
                  onChange={(e) => setForm({ ...form, devolucao_gratis_dias: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="admin-toggle-row">
            <div className="txt">
              <b>Garantia do vendedor</b>
              <span>Cobertura adicional oferecida pela loja</span>
            </div>
            <label className="admin-switch">
              <input
                type="checkbox"
                checked={form.garantia_ativo}
                onChange={(e) => setForm({ ...form, garantia_ativo: e.target.checked })}
              />
              <span className="admin-slider"></span>
            </label>
          </div>
          {form.garantia_ativo && (
            <div className="admin-toggle-extra show">
              <div className="field">
                <label>Prazo (dias)</label>
                <input
                  type="number"
                  value={form.garantia_dias}
                  onChange={(e) => setForm({ ...form, garantia_dias: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Descrição da garantia</label>
                <input
                  type="text"
                  value={form.garantia_descricao}
                  onChange={(e) => setForm({ ...form, garantia_descricao: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="admin-toggle-row">
            <div className="txt">
              <b>Compra 100% segura</b>
              <span>Selo institucional exibido em todos os produtos da loja</span>
            </div>
            <span style={{ fontSize: '12px', color: '#8A93A6', fontWeight: 700 }}>Sempre ativo</span>
          </div>

          <div className="admin-form-actions">
            <button className="btn btn-outline" onClick={() => setMostrarForm(false)}>
              Cancelar
            </button>
            <button className="btn btn-yellow" onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar produto'}
            </button>
          </div>
        </div>

        {mostrarConfigMargem && (
          <div className="admin-modal-overlay" onClick={() => setMostrarConfigMargem(false)}>
            <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
              <h3>Configurar margens padrão da loja</h3>
              <p className="hint" style={{ marginBottom: '16px' }}>
                Essas margens valem pra todos os produtos — usadas só pra sugerir preço de venda.
              </p>
              <div className="field">
                <label>Margem mínima (%)</label>
                <input
                  type="text"
                  value={formConfigMargem.margem_minima}
                  onChange={(e) => setFormConfigMargem({ ...formConfigMargem, margem_minima: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Margem padrão (%)</label>
                <input
                  type="text"
                  value={formConfigMargem.margem_padrao}
                  onChange={(e) => setFormConfigMargem({ ...formConfigMargem, margem_padrao: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Margem ideal (%)</label>
                <input
                  type="text"
                  value={formConfigMargem.margem_ideal}
                  onChange={(e) => setFormConfigMargem({ ...formConfigMargem, margem_ideal: e.target.value })}
                />
              </div>
              <div className="admin-form-actions">
                <button className="btn btn-outline" onClick={() => setMostrarConfigMargem(false)}>Cancelar</button>
                <button className="btn btn-yellow" onClick={salvarConfigMargem}>Salvar margens</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-toolbar-left">
          <input
            type="text"
            className="admin-search-input"
            placeholder="Buscar produto..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <button className="btn btn-yellow" onClick={abrirNovo}>+ Novo produto</button>
      </div>

      <div className="admin-panel" style={{ padding: 0 }}>
        {produtosFiltrados.length === 0 ? (
          <p className="empty-state" style={{ padding: '20px' }}>Nenhum produto cadastrado.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Preço</th>
                <th>Estoque</th>
                <th>Status</th>
                <th>Oferta</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {produtosFiltrados.map((produto) => (
                <tr key={produto.id}>
                  <td>
                    <div className="admin-cell-prod">
                      <div className="thumb">
                        {produto.imagem_capa ? <img src={produto.imagem_capa} alt="" /> : '🛒'}
                      </div>
                      <div>
                        <div className="name">{produto.nome}</div>
                        <div className="cat">{produto.categoria_nome}</div>
                      </div>
                    </div>
                  </td>
                  <td className="mono">R$ {formatPreco(produto.preco_promocional ?? produto.preco_original)}</td>
                  <td>
                    {produto.estoque_atual <= produto.estoque_minimo_alerta ? (
                      <span className="badge danger">{produto.estoque_atual} un.</span>
                    ) : (
                      `${produto.estoque_atual} un.`
                    )}
                  </td>
                  <td>
                    <span className={`badge ${produto.status === 'ativo' ? 'ok' : 'warn'}`}>
                      {produto.status === 'ativo' ? 'Ativo' : 'Pausado'}
                    </span>
                  </td>
                  <td>
                    <button
                      className={`badge ${produto.em_oferta ? 'ok' : ''}`}
                      style={!produto.em_oferta ? { background: 'transparent', border: '1px solid var(--ro-line)', color: '#8A93A6', cursor: 'pointer' } : { cursor: 'pointer', border: 0 }}
                      onClick={() => alternarOferta(produto)}
                      title="Clique para marcar/desmarcar como oferta"
                    >
                      {produto.em_oferta ? '⭐ Em oferta' : 'Marcar'}
                    </button>
                  </td>
                  <td>
                    <button className="admin-icon-btn" onClick={() => abrirEdicao(produto)} aria-label="Editar">
                      ✏️
                    </button>
                    <button className="admin-icon-btn" onClick={() => excluir(produto)} aria-label="Excluir">
                      🗑️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
