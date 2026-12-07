function detectarAnoFatura(texto) {
  // Procura ano de 4 dígitos no cabeçalho/vencimento da fatura (ex: 2026 ou 2027)
  const matchAno = texto.match(/\b(202[5-9]|203\d)\b/);
  return matchAno ? matchAno[1] : String(new Date().getFullYear());
}

function limparDescricao(desc) {
  return desc
    .replace(/\s+/g, ' ')
    .replace(/\b(BRASIL|SAO PAULO|SP|POCOS DE CALDAS|MG|R\$)\b/gi, '')
    .trim();
}

function extrairParcela(textoLinha) {
  // Captura padrões como 02/10, 2/10, PARC 03/06, etc.
  const match = textoLinha.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (!match) return { parcelaAtual: 1, totalParcelas: 1 };

  const atual = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);

  // Evita confundir datas DD/MM com parcelas válidas
  if (total >= 2 && total <= 48 && atual >= 1 && atual <= total) {
    return { parcelaAtual: atual, totalParcelas: total };
  }
  return { parcelaAtual: 1, totalParcelas: 1 };
}

function sugerirCategoria(descricao) {
  const d = descricao.toLowerCase();
  if (/mercado|supermercado|atacadao|assa|padaria|acougue|hortifruti|ifood|99\s*food|mcdonald|burger|restaurante|lanche|cafe/.test(d)) {
    return 'Alimentação';
  }
  if (/posto|combustivel|gasolina|etanol|diesel|uber|99|estacionamento|pedagio|sem parar|conectcar|rota|metro|onibus/.test(d)) {
    return 'Transporte';
  }
  if (/farmacia|drogaria|droga|hospital|clinica|medico|consulta|exame|laboratorio|saude/.test(d)) {
    return 'Saúde';
  }
  if (/amazon|mercado livre|shopee|magalu|kabum|apple|pichau|terabyte|eletronico|loja/.test(d)) {
    return 'Compras / Eletrônicos';
  }
  if (/netflix|spotify|disney|prime|hbo|steam|playstation|xbox|cinema|ingresso|show|bar/.test(d)) {
    return 'Lazer';
  }
  if (/aluguel|condominio|luz|energia|agua|gas|internet|vivo|claro|tim|oi/.test(d)) {
    return 'Moradia';
  }
  if (/corretora|xp|btg|nuinvest|tesouro|acao|fundo|previdencia|invest/.test(d)) {
    return 'Investimentos';
  }
  return 'Outros';
}

function linhaIgnoravel(linha) {
  return /(pagamento efetuado|pgto\s+debito|saldo anterior|total da fatura|pagamento minimo|encargos|juros de mora|multa|iof|anuidade|credito de|estorno|limite disponivel|vencimento|fechamento)/i.test(
    linha
  );
}

function parseFaturaBradesco(textoBruto) {
  const anoPadrao = detectarAnoFatura(textoBruto);
  const linhas = textoBruto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const itens = [];

  for (const linha of linhas) {
    if (linhaIgnoravel(linha)) continue;

    // Procura data no início da linha: DD/MM ou DD/MM/AAAA
    const matchData = linha.match(/^(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\s+(.+)$/);
    if (!matchData) continue;

    const dia = matchData[1];
    const mes = matchData[2];
    let ano = matchData[3] ? matchData[3] : anoPadrao;
    if (ano.length === 2) ano = `20${ano}`;

    const resto = matchData[4];

    // Procura valor monetário no final da linha (ex: 1.234,56 ou 89,90 ou -50,00)
    // Ignora valores negativos (créditos/estornos)
    const matchValor = resto.match(/(-?\d{1,3}(?:\.\d{3})*,\d{2})\s*$/);
    if (!matchValor) continue;

    const valorStr = matchValor[1];
    if (valorStr.startsWith('-')) continue;

    const valorNumerico = parseFloat(valorStr.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) continue;

    // Remove o valor do final para isolar descrição e possível parcela
    const semValor = resto.slice(0, matchValor.index).trim();
    const { parcelaAtual, totalParcelas } = extrairParcela(semValor);

    // Remove trecho de parcela tipo "02/10" ou "PARC 02/10" da descrição limpa
    const descricaoSemParcela = semValor
      .replace(/\b(PARC\.?|PARCELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/gi, '')
      .trim();

    const descricaoFinal = limparDescricao(descricaoSemParcela) || 'Compra Cartão Bradesco';
    const dataISO = `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;

    itens.push({
      selecionado: true,
      data: dataISO,
      descricao: descricaoFinal,
      valor: Number(valorNumerico.toFixed(2)),
      tipo: 'saida',
      forma_pagamento: 'credito',
      parcela_atual: parcelaAtual,
      total_parcelas: totalParcelas,
      categoria: sugerirCategoria(descricaoFinal)
    });
  }

  return itens;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // Exige autenticação do usuário (mesmo padrão de /api/transacoes)
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  if (!token) {
    return res.status(401).json({ error: 'Não autenticado' });
  }

  try {
    const { texto } = req.body || {};
    if (!texto || typeof texto !== 'string' || texto.trim().length < 20) {
      return res.status(400).json({ error: 'Texto da fatura inválido ou vazio.' });
    }

    const itens = parseFaturaBradesco(texto);
    return res.status(200).json({ itens });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao processar fatura' });
  }
}
