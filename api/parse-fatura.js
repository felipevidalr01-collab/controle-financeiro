function detectarAnoFatura(texto) {
  const matchAno = texto.match(/\b(202[4-9]|203\d)\b/);
  return matchAno ? matchAno[1] : String(new Date().getFullYear());
}

function limparDescricao(desc) {
  return desc
    .replace(/\s+/g, ' ')
    .replace(/\b(BRASIL|SAO PAULO|SÃO PAULO|SP|POCOS DE CALDAS|POÇOS DE CALDAS|MG|R\$|US\$)\b/gi, ' ')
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
  if (/mercado|supermercado|atacadao|assa|padaria|acougue|hortifruti|ifood|99\s*food|mcdonald|burger|restaurante|lanche|cafe|cantina|bar|cervejaria|subway|esfih|akasa|san mich/.test(d)) {
    return 'Alimentação';
  }
  if (/posto|combustivel|gasolina|etanol|diesel|uber|99|estacionamento|epar|pedagio|sem parar|conectcar|rota|metro|onibus/.test(d)) {
    return 'Transporte';
  }
  if (/farmacia|drogaria|droga|drogasil|pacheco|hospital|clinica|medico|consulta|exame|laboratorio|saude/.test(d)) {
    return 'Saúde';
  }
  if (/amazon|mercado livre|shopee|magalu|kabum|apple|pichau|terabyte|eletronico|loja|tik tok|tiktok/.test(d)) {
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
  // Ignora limites, saques, taxas, encargos, resumos, totais e pagamentos
  return /(saque|limite|disponivel|utilizado|rotativo|iof|encargos|juros|multa|anuidade|parcelamento\s*(de\s*fatura|facil)|pagamento\s*(efetuado|minimo|total)|pagto|saldo\s*anterior|total\s*(da\s*fatura|para|para\s*as\s*proximas)|cr[eé]ditos\s*\/?\s*pagamentos|vencimento|fechamento|cotacao|dolar|membership rewards|pontos livelo|central de atendimento|sac\b|ouvidoria)/i.test(
    linha
  );
}

function parseValorMonetario(rawStr) {
  if (!rawStr) return NaN;
  const limpo = rawStr.trim();
  // Ignora valores negativos ou com sinal de menos no final (estorno/pagamento)
  if (limpo.startsWith('-') || /-\s*$/.test(limpo)) return NaN;

  const semSinal = limpo.replace(/[+-]/g, '').trim();
  if (semSinal.includes(',')) {
    return parseFloat(semSinal.replace(/\./g, '').replace(',', '.'));
  }
  return parseFloat(semSinal);
}

function extrairDataEPartes(linha, anoPadrao) {
  // Caso 1: Data no início da linha -> "22/10 NOZ GRILL ... 7,50" ou "$15/11$ ..."
  let m = linha.match(/^\$?(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\$?\s+(.+)$/);
  if (m) {
    let ano = m[3] ? m[3] : anoPadrao;
    if (ano.length === 2) ano = `20${ano}`;
    return {
      dataISO: `${ano}-${m[2]}-${m[1]}`,
      corpo: m[4]
    };
  }

  // Caso 2: Descrição antes e data no meio/fim -> "NOZ GRILL 23/10 ... 5,00" ou "EBN 04/11 ... 45.60"
  m = linha.match(/^(.+?)\s+\$?(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\$?\s+(.*)$/);
  if (m) {
    let ano = m[4] ? m[4] : anoPadrao;
    if (ano.length === 2) ano = `20${ano}`;
    return {
      dataISO: `${ano}-${m[3]}-${m[2]}`,
      corpo: `${m[1]} ${m[5]}`.trim()
    };
  }

  return null;
}

function parseFaturaGenerico(textoBruto) {
  const anoPadrao = detectarAnoFatura(textoBruto);
  const linhas = textoBruto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const itens = [];

  for (const linha of linhas) {
    if (linhaForaDaFatura(linha)) continue;

    // Procura valor no final da linha (ex: "7,50", "1.450,28", "45.60", ou "45,60 -")
    const matchValor = linha.match(/(-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?:\s*-)?)\s*$/);
    if (!matchValor) continue;

    const valorNumerico = parseValorMonetario(matchValor[1]);
    if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) continue;

    const linhaSemValor = linha.slice(0, matchValor.index).trim();
    const extraido = extrairDataEPartes(linhaSemValor, anoPadrao);
    if (!extraido) continue;

    const { parcelaAtual, totalParcelas } = extrairParcela(extraido.corpo);

    const descricaoSemParcela = extraido.corpo
      .replace(/\b(PARC\.?|PARCELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/gi, ' ')
      .trim();

    const descricaoFinal = limparDescricao(descricaoSemParcela);
    if (!descricaoFinal) continue;

    itens.push({
      selecionado: true,
      data: extraido.dataISO,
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
