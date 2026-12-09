"use strict";

/**
 * Proxy same-origin para o adsb.lol — função serverless gratuita da Vercel,
 * sem chave e sem segredo.
 *
 * Por que existe:
 * - O airplanes.live (fonte primária original) desligou a API gratuita em
 *   ago/2026: hoje só responde para quem alimenta a rede (feeders); sem
 *   isso, devolve 403 {"message":"Missing or invalid API key"}.
 * - O adsb.lol continua aberto e sem chave (500 req/dia por IP), mas NÃO
 *   envia nenhum cabeçalho Access-Control-Allow-Origin — o navegador
 *   bloqueia a chamada direta (CORS). Via curl funciona; no browser, não.
 * - Esta função busca no servidor (onde CORS não se aplica) e devolve ao
 *   app na mesma origem, então o fetch do navegador sempre funciona.
 *
 * Rotas:
 *   GET  /api/adsb?lat=-22.739&lon=-47.331&dist=32
 *        -> GET https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{dist}
 *   GET  /api/adsb?lat=-22.739&lon=-47.331&dist=32&src=fi
 *        -> GET https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{dist}
 *   (As rotas origem/destino não passam por aqui: o app busca direto no
 *   adsbdb.com, que é gratuito e tem CORS liberado. Ver fetchRoutes.)
 *
 * Segunda fonte — adsb.fi (verificado por curl em 09/12/2026):
 * - Host CORRETO é opendata.adsb.fi (o host adsb.fi/api/v2 devolve 403 de
 *   desafio Cloudflare). Base: https://opendata.adsb.fi/api/ ; v2 lat/lon/dist
 *   está depreciado, v3 é o recomendado (dist em NM, até 250 NM).
 * - Gratuito, sem chave, limite 1 req/s, uso pessoal/não comercial com
 *   atribuição obrigatória (o app mostra "ao vivo · adsb.fi" quando serve).
 * - Formato idêntico ao adsb.lol (padrão ADSBexchange v2): mesmos campos
 *   flight/r/t/alt_baro/gs/track/lat/lon/hex/squawk/baro_rate.
 * - Cobertura no mesmo instante (Americana, 32 NM, 09/12/2026): 9 aviões,
 *   exatamente os mesmos 9 voos do adsb.lol — sem diferença naquele minuto.
 * - CORS: NÃO envia Access-Control-Allow-Origin (GET sem ACAO; OPTIONS
 *   devolve 405). No navegador direto NÃO funciona — por isso só via proxy.
 *
 * Caminho futuro — OpenSky Network (NÃO implementado, sem credenciais):
 * - A conta gratuita sobe o limite de 400 para 4.000 créditos/dia, mas a
 *   autenticação por usuário/senha foi descontinuada: agora é OAuth2 Client
 *   Credentials (client_id + client_secret, token expira a cada 30 min).
 * - O CORS do OpenSky é fixo em opensky-network.org: no navegador direto
 *   NÃO funciona — só via proxy no servidor. O desenho seria: esta função
 *   trocaria o token server-side (credenciais em variáveis de ambiente da
 *   Vercel — OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET, nunca no repo),
 *   com cache do token até expirar, e chamaria /states/all com bbox
 *   (lamin/lomin/lamax/lomax). PENDENTE: Danilo ainda não forneceu as
 *   credenciais (a serem salvas pelo fluxo seguro, nunca no chat).
 *
 * Nada é guardado: sem banco, sem log de posição, sem chave.
 */

const UPSTREAM = "https://api.adsb.lol";
const UPSTREAM_FI = "https://opendata.adsb.fi";

function num(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  try {
    // Posições ao redor de um ponto.
    const lat = num(req.query.lat, -90, 90, null);
    const lon = num(req.query.lon, -180, 180, null);
    const dist = num(req.query.dist, 1, 250, 32);
    if (lat === null || lon === null) {
      res.status(400).json({ error: "parâmetros lat e lon são obrigatórios" });
      return;
    }
    const src = req.query.src === "fi" ? "fi" : "lol";
    const upstreamUrl = src === "fi"
      ? UPSTREAM_FI + "/api/v3/lat/" + lat.toFixed(4) + "/lon/" + lon.toFixed(4) + "/dist/" + Math.round(dist)
      : UPSTREAM + "/v2/lat/" + lat.toFixed(4) + "/lon/" + lon.toFixed(4) + "/dist/" + Math.round(dist);
    const upstream = await fetch(upstreamUrl, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    if (!upstream.ok) {
      res.status(502).json({ error: (src === "fi" ? "adsb.fi" : "adsb.lol") + " respondeu HTTP " + upstream.status });
      return;
    }
    res.setHeader("X-Source", src === "fi" ? "adsb.fi" : "adsb.lol");
    res.status(200).json(await upstream.json());
  } catch (e) {
    const aborted = e && e.name === "AbortError";
    res.status(502).json({ error: aborted ? "tempo esgotado falando com adsb.lol" : "falha ao falar com adsb.lol" });
  } finally {
    clearTimeout(timer);
  }
};
