/* ============================================================
   Worker gratuito da Cloudflare para o Bloco.
   1) Repassa LEITURAS para a API do Notion (o navegador não pode
      chamar api.notion.com direto). Nada é gravado no Notion.
   2) Baixa arquivos do Notion (imagens/anexos) para o Bloco guardar.
   3) Opcional: mantém o login do Google sem pedir de novo a cada hora
      (troca o código do Google por um token de renovação).
   Variáveis (Settings → Variables):
     ALLOWED_ORIGINS      endereço do seu site, ex.: https://seu-nome.github.io
     GOOGLE_CLIENT_ID     (opcional) ID do cliente OAuth
     GOOGLE_CLIENT_SECRET (opcional, tipo "Secret") chave secreta do cliente OAuth
   Este Worker não guarda nada: tokens só passam por ele.
   ============================================================ */
const NOTION = 'https://api.notion.com';
const READ_POST = [/^\/v1\/search$/, /^\/v1\/data_sources\/[\w-]+\/query$/, /^\/v1\/databases\/[\w-]+\/query$/];
const FILE_HOSTS = /(^|\.)(amazonaws\.com|notion\.so|notion\.site|notion-static\.com|notionusercontent\.com)$/i;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': ok ? origin : (allowed[0] || 'null'),
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Notion-Token, Notion-Version',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors });
    if (!ok) return json({ error: 'origin', message: 'Endereço não autorizado: ' + origin }, 403);

    if (url.pathname === '/info') return json({ notion: true, google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });

    // 1) API do Notion, só leitura
    if (url.pathname.startsWith('/notion/v1/')) {
      const token = req.headers.get('X-Notion-Token');
      if (!token) return json({ error: 'unauthorized', message: 'Falta o token do Notion' }, 401);
      const path = url.pathname.replace(/^\/notion/, '');
      if (req.method === 'POST' && !READ_POST.some(r => r.test(path))) return json({ error: 'forbidden', message: 'Só leitura' }, 403);
      if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'forbidden', message: 'Só leitura' }, 403);
      const r = await fetch(NOTION + path + url.search, {
        method: req.method,
        headers: { Authorization: 'Bearer ' + token, 'Notion-Version': req.headers.get('Notion-Version') || '2025-09-03', 'Content-Type': 'application/json' },
        body: req.method === 'POST' ? await req.text() : undefined
      });
      const h = { ...cors, 'Content-Type': 'application/json' };
      const ra = r.headers.get('Retry-After'); if (ra) h['Retry-After'] = ra;
      return new Response(r.body, { status: r.status, headers: h });
    }

    // 2) arquivos do Notion
    if (url.pathname === '/file') {
      let u; try { u = new URL(url.searchParams.get('u') || ''); } catch (e) { return json({ error: 'bad_url' }, 400); }
      if (u.protocol !== 'https:' || !FILE_HOSTS.test(u.hostname)) return json({ error: 'host_not_allowed' }, 403);
      const r = await fetch(u.toString());
      if (!r.ok) return json({ error: 'fetch_failed', status: r.status }, 502);
      return new Response(r.body, { status: 200, headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } });
    }

    // 3) login do Google que dura (opcional)
    if (url.pathname === '/google/token' || url.pathname === '/google/refresh') {
      if (!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)) return json({ error: 'not_configured' }, 501);
      if (req.method !== 'POST') return json({ error: 'method' }, 405);
      const b = await req.json().catch(() => ({}));
      const form = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET });
      if (url.pathname === '/google/token') { if (!b.code) return json({ error: 'missing_code' }, 400); form.set('code', b.code); form.set('grant_type', 'authorization_code'); form.set('redirect_uri', 'postmessage'); }
      else { if (!b.refresh_token) return json({ error: 'missing_refresh_token' }, 400); form.set('refresh_token', b.refresh_token); form.set('grant_type', 'refresh_token'); }
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const j = await r.json().catch(() => ({}));
      const out = { access_token: j.access_token, expires_in: j.expires_in, refresh_token: j.refresh_token, error: j.error, error_description: j.error_description };
      return json(out, r.ok ? 200 : (r.status === 400 ? 400 : 502));
    }
    return json({ error: 'not_found' }, 404);
  }
};
