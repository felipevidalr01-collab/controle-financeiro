function detectarAnoFatura(texto) {
  const matchAno = texto.match(/\b(202[4-9]|203\d)\b/);
  return matchAno ? matchAno[1] : String(new Date().getFullYear());
}

function limparDescricao(desc) {
  return desc
    .replace(/\s+/g, ' ')
    .replace(
      /\b(BRASIL|SAO PAULO|SÃO PAULO|SP|POCOS DE CALDAS|POÇOS DE CALDAS|POCOS DE|CALD|CAMPESTRE|CONCHAL|BARUERI|JUNDIAI|RIO DE JANEIR|NEPOMUCENO|PIRASSUNUNGA|SAO CARLOS|SINGAPORE|BH|MG|R\$|US\$)\b/gi,
      ' '
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extrairParcela(textoLinha) {
  const match = textoLinha.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (!match) return { parcelaAtual: 1, totalParcelas: 1 };

  const atual = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);

  if (total >= 2 && total <= 48 && atual >= 1 && atual <= total) {
    return { parcelaAtual: atual, totalParcelas: total };
  }
  return { parcelaAtual: 1, totalParcelas: 1 };
}

function sugerirCategoria(descricao) {
  const d = descricao.toLowerCase();
  if (/mercado|supermercado|atacadao|assa|padaria|acougue|hortifruti|ifood|ifd|99\s*food|mcdonald|burger|restaurante|lanche|cafe|cantina|bar|cervejaria|subway|esfih|akasa|san mich|noz grill/.test(d)) {
    return 'Alimentação';
  }
  if (/posto|combustivel|gasolina|etanol|diesel|uber|99|estacionamento|epar|pedagio|sem parar|conectcar|rota|metro|onibus/.test(d)) {
    return 'Transporte';
  }
  if (/farmacia|drogaria|droga|drogasil|pacheco|hospital|clinica|medico|consulta|exame|laboratorio|saude/.test(d)) {
    return 'Saúde';
  }
  if (/amazon|mercado livre|shopee|magalu|kabum|apple|pichau|terabyte|eletronico|loja|tik tok|tiktok|cea\b/.test(d)) {
    return 'Compras / Eletrônicos';
  }
  if (/netflix|spotify|disney|prime|hbo|steam|playstation|xbox|cinema|ingresso|show|easytick/.test(d)) {
    return 'Lazer';
  }
  if (/aluguel|condominio|luz|energia|agua|gas|internet|vivo|claro|tim|oi|mat p construcao/.test(d)) {
    return 'Moradia';
  }
  if (/corretora|xp|btg|nuinvest|tesouro|acao|fundo|previdencia|invest|hotmart/.test(d)) {
    return 'Investimentos';
  }
  return 'Outros';
}

function linhaForaDaFatura(linha) {
  return /(saque|limite|dispon[ií]vel|utilizado|rotativo|iof|encargos|juros|multa|anuidade|parcelamento\s*(de\s*fatura|f[aá]cil)|pagamento\s*(efetuado|m[ií]nimo|total)|pagto|deb\s*em\s*c\/c|saldo\s*anterior|total\s*(da\s*fatura|para|parcelados)|cr[eé]ditos\s*\/?\s*pagamentos|vencimento|fechamento|cota[cç][aã]o|d[oó]lar|membership rewards|pontos livelo|central de atendimento|sac\b|ouvidoria|mensagem importante|taxas mensais)/i.test(
    linha
  );
}

function parseValorMonetario(rawStr) {
  if (!rawStr) return NaN;
  const limpo = rawStr.trim();

  // Ignora valores com sinal de menos no início ou no fim (créditos/estornos/pagamentos)
  if (limpo.startsWith('-') || /-\s*$/.test(limpo)) return NaN;

  const semSinal = limpo.replace(/[+-]/g, '').trim();

  // Ex: 1.450,28 -> 1450.28
  if (/^\d{1,3}(?:\.\d{3})*,\d{2}$/.test(semSinal)) {
    return parseFloat(semSinal.replace(/\./g, '').replace(',', '.'));
  }

  // Ex: 45.60 ou 1450.28
  if (/^\d+(?:\.\d{2})$/.test(semSinal)) {
    return parseFloat(semSinal);
  }

  // Ex: 45,60
  if (/^\d+,\d{2}$/.test(semSinal)) {
    return parseFloat(semSinal.replace(',', '.'));
  }

  return NaN;
}

function parseFaturaGenerico(textoBruto) {
  const anoPadrao = detectarAnoFatura(textoBruto);
  const idxInicio = textoBruto.search(/Hist[oó]rico de Lan[cç]amentos|Lan[cç]amentos/i);
  const textoRelevante = idxInicio !== -1 ? textoBruto.slice(idxInicio) : textoBruto;

  const linhas = textoRelevante
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const itens = [];
  const vistos = new Set();

  for (const linha of linhas) {
    if (linhaForaDaFatura(linha)) continue;

    // Procura valor no final da linha (ex: 7,50 | 45.60 | 1.450,28 | 45,60 -)
    const matchValor = linha.match(/(-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?:\s*-)?)\s*$/);
    if (!matchValor) continue;

    const valorNumerico = parseValorMonetario(matchValor[1]);
    if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) continue;

    const antesDoValor = linha.slice(0, matchValor.index).trim();

    // Procura data DD/MM ou DD/MM/AAAA
    const matchData = antesDoValor.match(/\$?(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\$?/);
    if (!matchData) continue;

    const dia = matchData[1];
    const mes = matchData[2];
    const diaNum = parseInt(dia, 10);
    const mesNum = parseInt(mes, 10);
    if (diaNum < 1 || diaNum > 31 || mesNum < 1 || mesNum > 12) continue;

    let ano = matchData[3] ? matchData[3] : anoPadrao;
    if (ano.length === 2) ano = `20${ano}`;

    let descBruta = (
      antesDoValor.slice(0, matchData.index) +
      ' ' +
      antesDoValor.slice(matchData.index + matchData[0].length)
    )
      .replace(/(-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?:\s*-)?)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const { parcelaAtual, totalParcelas } = extrairParcela(descBruta);
    descBruta = descBruta
      .replace(/\b(PARC\.?|PARCELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/gi, ' ')
      .trim();

    const descricaoFinal = limparDescricao(descBruta);
    if (!descricaoFinal || descricaoFinal.length < 2) continue;

    const dataISO = `${ano}-${mes}-${dia}`;
    const valorFixo = Number(valorNumerico.toFixed(2));
    const chaveUnica = `${dataISO}|${descricaoFinal.toLowerCase()}|${valorFixo.toFixed(2)}`;

    if (vistos.has(chaveUnica)) continue;
    vistos.add(chaveUnica);

    itens.push({
      selecionado: true,
      data: dataISO,
      descricao: descricaoFinal,
      valor: valorFixo,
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

    const itens = parseFaturaGenerico(texto);
    return res.status(200).json({ itens });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao processar fatura' });
  }
}
