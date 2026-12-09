"use strict";

/**
 * Proxy same-origin para o OpenSky Network — função serverless gratuita da
 * Vercel, sem segredo no repositório.
 *
 * Por que existe:
 * - A conta gratuita do OpenSky sobe o limite de 400 para 4.000
 *   créditos/dia, mas a autenticação por usuário/senha foi descontinuada:
 *   agora é OAuth2 Client Credentials (client_id + client_secret, token
 *   expira a cada 30 min).
 * - O CORS do OpenSky é fixo em https://opensky-network.org (verificado
 *   por curl em 09/12/2026: Access-Control-Allow-Origin: https://opensky-network.org),
 *   então no navegador direto NÃO funciona — só via proxy no servidor.
 *
 * Como funciona:
 * - Lê OPENSKY_CLIENT_ID e OPENSKY_CLIENT_SECRET de process.env (variáveis
 *   de ambiente da Vercel — ver README; nunca no repo, nunca no chat).
 * - Troca as credenciais por access_token em
 *   https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token
 *   (grant_type=client_credentials) e guarda o token EM MEMÓRIA até
 *   expirar (renova automaticamente, com 60 s de margem).
 * - Chama https://opensky-network.org/api/states/all com bbox
 *   (lamin/lomin/lamax/lomax) e Authorization: Bearer.
 * - Converte o formato states (vetor posicional) para o MESMO formato
 *   interno do adsb.lol ({ac:[...]}), então o app não muda nada.
 * - Sem as variáveis de ambiente: responde 503 com mensagem clara e o
 *   app continua no adsb.lol — nunca quebra o app por falta de credenciais.
 *
 * Cobertura medida por curl em 09/12/2026 (Americana, ±32 NM, mesmo
 * instante): OpenSky anônimo devolveu 12 aeronaves contra 9 do adsb.lol —
 * as 9 do adsb.lol mais ACN5199, AZU4611 (em solo em VCP) e AZU4630.
 * (Parte da diferença é geometria: o OpenSky usa bbox quadrada e o
 * adsb.lol círculo; este proxy filtra pelo círculo para manter o contrato.)
 *
 * Rota:
 *   GET /api/opensky?lat=-22.739&lon=-47.331&dist=32
 *        -> GET https://opensky-network.org/api/states/all?lamin=..&lomin=..&lamax=..&lomax=..
 *
 * Nada é guardado em disco: sem banco, sem log de posição, sem segredo.
 * O token vive só na memória da instância da função.
 */

const TOKEN_URL =
  "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";
const STATES_URL = "https://opensky-network.org/api/states/all";

// Cache do token em memória (por instância da função). Margem de 60 s.
let cached = { token: null, expiresAtMs: 0, inflight: null };

function num(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function getToken() {
  const now = Date.now();
  if (cached.token && cached.expiresAtMs > now + 60000) return cached.token;
  if (cached.inflight) return cached.inflight;
  const clientId = process.env.OPENSKY_CLIENT_ID;
  const clientSecret = process.env.OPENSKY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    const err = new Error("opensky não configurado");
    err.code = "NOT_CONFIGURED";
    throw err;
  }
  cached.inflight = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }).toString(),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const err = new Error("falha na autenticação OpenSky (HTTP " + res.status + ")");
        err.code = "AUTH_FAILED";
        throw err;
      }
      const j = await res.json();
      if (!j.access_token) {
        const err = new Error("OpenSky não devolveu access_token");
        err.code = "AUTH_FAILED";
        throw err;
      }
      const ttlMs = (Number(j.expires_in) || 1800) * 1000;
      cached.token = j.access_token;
      cached.expiresAtMs = Date.now() + ttlMs;
      return cached.token;
    } finally {
      clearTimeout(timer);
      cached.inflight = null;
    }
  })();
  return cached.inflight;
}

function haversineNm(lat1, lon1, lat2, lon2) {
  const R = 3440.065; // raio da Terra em milhas náuticas
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

/* Converte o vetor posicional do OpenSky para o formato {ac:[...]} do adsb.lol:
   states[i] = [icao24, callsign, origin_country, time_position, last_contact,
     longitude, latitude, baro_altitude(m), on_ground, velocity(m/s), true_track,
     vertical_rate(m/s), sensors, geo_altitude(m), squawk, spi, position_source, category]
   Matrícula e tipo não vêm no states — ficam null (o app já lida com isso). */
function convertStates(states, lat, lon, distNm) {
  const ac = [];
  for (const s of states || []) {
    if (!Array.isArray(s)) continue;
    const slon = s[5], slat = s[6];
    if (slon == null || slat == null) continue;
    if (haversineNm(lat, lon, slat, slon) > distNm) continue;
    const onGround = s[8] === true;
    ac.push({
      hex: s[0] || null,
      flight: (s[1] || "").trim() || null,
      r: null,
      t: null,
      desc: null,
      lat: slat,
      lon: slon,
      alt_baro: onGround ? "ground" : (s[7] != null ? s[7] * 3.28084 : null),
      alt_geom: s[13] != null ? s[13] * 3.28084 : null,
      gs: s[9] != null ? s[9] * 1.94384 : null,
      track: s[10] != null ? s[10] : null,
      baro_rate: s[11] != null ? s[11] * 196.85 : null,
      squawk: s[14] || null,
    });
  }
  return { ac };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const lat = num(req.query.lat, -90, 90, null);
  const lon = num(req.query.lon, -180, 180, null);
  const dist = num(req.query.dist, 1, 250, 32);
  if (lat === null || lon === null) {
    res.status(400).json({ error: "parâmetros lat e lon são obrigatórios" });
    return;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    let token;
    try {
      token = await getToken();
    } catch (e) {
      if (e.code === "NOT_CONFIGURED") {
        res.status(503).json({
          error: "opensky não configurado: defina OPENSKY_CLIENT_ID e OPENSKY_CLIENT_SECRET nas variáveis de ambiente da Vercel (ver README)",
        });
        return;
      }
      res.status(502).json({ error: "não consegui autenticar no OpenSky — verifique as credenciais na Vercel" });
      return;
    }

    const dLat = dist / 60;
    const dLon = dist / (60 * Math.cos((lat * Math.PI) / 180));
    const qs = new URLSearchParams({
      lamin: (lat - dLat).toFixed(4),
      lomin: (lon - dLon).toFixed(4),
      lamax: (lat + dLat).toFixed(4),
      lomax: (lon + dLon).toFixed(4),
    }).toString();

    async function fetchStates(tok) {
      return fetch(STATES_URL + "?" + qs, {
        headers: { Accept: "application/json", Authorization: "Bearer " + tok },
        signal: ctrl.signal,
      });
    }

    let upstream = await fetchStates(token);
    if (upstream.status === 401) {
      // Token expirado entre o cache e a chamada: limpa e tenta uma vez com token novo.
      cached.token = null;
      cached.expiresAtMs = 0;
      try {
        token = await getToken();
      } catch (e) {
        res.status(502).json({ error: "não consegui autenticar no OpenSky — verifique as credenciais na Vercel" });
        return;
      }
      upstream = await fetchStates(token);
    }
    if (!upstream.ok) {
      res.status(502).json({ error: "OpenSky respondeu HTTP " + upstream.status });
      return;
    }
    const j = await upstream.json();
    res.setHeader("X-Source", "opensky");
    res.status(200).json(convertStates(j.states, lat, lon, dist));
  } catch (e) {
    const aborted = e && e.name === "AbortError";
    res.status(502).json({ error: aborted ? "tempo esgotado falando com OpenSky" : "falha ao falar com OpenSky" });
  } finally {
    clearTimeout(timer);
  }
};

// Exportado para teste unitário local (node): não afeta o handler da Vercel.
module.exports.convertStates = convertStates;
module.exports._resetTokenCache = function () {
  cached = { token: null, expiresAtMs: 0, inflight: null };
};
