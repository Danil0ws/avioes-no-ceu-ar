"use strict";

/**
 * Proxy same-origin para fotos de aeronaves (planespotters.net) — função
 * serverless gratuita da Vercel, sem chave e sem segredo.
 *
 * Por que existe:
 * - A API pública de fotos do planespotters.net (api.planespotters.net)
 *   é gratuita, sem chave, e envia Access-Control-Allow-Origin: * — o
 *   app tenta chamá-la direto do navegador primeiro.
 * - Mas ela rejeita User-Agents genéricos de biblioteca ("Generic library
 *   User-Agent strings are not accepted") e exige um User-Agent
 *   descritivo com contato. O navegador envia o UA do próprio navegador,
 *   que costuma passar; se algum navegador/WebView for bloqueado, o app
 *   usa este proxy como fallback, que envia o UA descritivo do servidor.
 *
 * Rotas:
 *   GET /api/photo?reg=PR-AKL   -> fotos da matrícula (thumbnail 420px)
 *   GET /api/photo?hex=E494A1   -> fotos pelo código ICAO24 (hex)
 *
 * Resposta: { photos: [{ src, srcLarge, photographer, link }] }
 * Nada é guardado: sem banco, sem log, sem chave.
 */

const UPSTREAM = "https://api.planespotters.net";
const UA = "AvioesNoCeuAR/1.0 (+https://avioes-no-ceu-ar.vercel.app)";

function cleanReg(v) {
  if (!v || typeof v !== "string") return null;
  const r = v.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 10);
  return r.length >= 2 ? r : null;
}
function cleanHex(v) {
  if (!v || typeof v !== "string") return null;
  const h = v.toLowerCase().replace(/[^0-9a-f]/g, "").slice(0, 6);
  return h.length === 6 ? h : null;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const reg = cleanReg(req.query.reg);
    const hex = cleanHex(req.query.hex);
    if (!reg && !hex) {
      res.status(400).json({ error: "parâmetro reg ou hex é obrigatório" });
      return;
    }
    const path = reg
      ? "/pub/photos/reg/" + encodeURIComponent(reg)
      : "/pub/photos/hex/" + encodeURIComponent(hex);
    const upstream = await fetch(UPSTREAM + path, {
      headers: { Accept: "application/json", "User-Agent": UA },
      signal: ctrl.signal,
    });
    if (!upstream.ok) {
      res.status(502).json({ error: "planespotters respondeu HTTP " + upstream.status });
      return;
    }
    const j = await upstream.json();
    const photos = (j.photos || []).slice(0, 3).map((p) => ({
      src: p.thumbnail_large ? p.thumbnail_large.src : p.thumbnail ? p.thumbnail.src : null,
      srcSmall: p.thumbnail ? p.thumbnail.src : null,
      photographer: p.photographer || null,
      link: p.link || null,
    })).filter((p) => p.src);
    res.status(200).json({ photos });
  } catch (e) {
    const aborted = e && e.name === "AbortError";
    res.status(502).json({ error: aborted ? "tempo esgotado falando com planespotters" : "falha ao falar com planespotters" });
  } finally {
    clearTimeout(timer);
  }
};
