import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Método não permitido' });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ error: 'Variáveis de ambiente do Supabase não configuradas.' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { acao, email, password } = req.body || {};

    if (acao === 'cadastro') {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) return res.status(400).json({ error: error.message });
      return res.status(200).json({ session: data.session, user: data.user });
    }

    if (acao === 'login') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return res.status(401).json({ error: error.message });
      return res.status(200).json({ session: data.session, user: data.user });
    }

    return res.status(400).json({ error: 'Ação inválida' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro interno no servidor' });
  }
}
