import { createClient } from '@supabase/supabase-js';

function clienteAutenticado(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  if (!token) return null;

  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY,
    {
      global: {
        headers: { Authorization: `Bearer ${token}` }
      }
    }
  );
}

export default async function handler(req, res) {
  const sb = clienteAutenticado(req);
  if (!sb) {
    return res.status(401).json({ error: 'Não autenticado' });
  }

  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData?.user) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada' });
  }

  if (req.method === 'GET') {
    const { data, error } = await sb
      .from('transacoes')
      .select('*')
      .order('data', { ascending: false });

    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ data: data || [] });
  }

  if (req.method === 'POST') {
    const { registros } = req.body || {};
    if (!Array.isArray(registros) || registros.length === 0) {
      return res.status(400).json({ error: 'Registros inválidos' });
    }

    const { error } = await sb.from('transacoes').insert(registros);
    if (error) return res.status(400).json({ error: error.message });
    return res.status(201).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const { id, grupoId } = req.query || {};
    let query = sb.from('transacoes').delete();

    if (grupoId) {
      query = query.eq('grupo_id', grupoId);
    } else if (id) {
      query = query.eq('id', id);
    } else {
      return res.status(400).json({ error: 'Informe id ou grupoId' });
    }

    const { error } = await query;
    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
