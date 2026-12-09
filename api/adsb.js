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
 *   (As rotas origem/destino não passam por aqui: o app busca direto no
 *   adsbdb.com, que é gratuito e tem CORS liberado. Ver fetchRoutes.)
 *
 * Nada é guardado: sem banco, sem log de posição, sem chave.
 */

const UPSTREAM = "https://api.adsb.lol";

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
    const upstream = await fetch(
      UPSTREAM + "/v2/lat/" + lat.toFixed(4) + "/lon/" + lon.toFixed(4) + "/dist/" + Math.round(dist),
      { headers: { Accept: "application/json" }, signal: ctrl.signal }
    );
    if (!upstream.ok) {
      res.status(502).json({ error: "adsb.lol respondeu HTTP " + upstream.status });
      return;
    }
    res.status(200).json(await upstream.json());
  } catch (e) {
    const aborted = e && e.name === "AbortError";
    res.status(502).json({ error: aborted ? "tempo esgotado falando com adsb.lol" : "falha ao falar com adsb.lol" });
  } finally {
    clearTimeout(timer);
  }
};
