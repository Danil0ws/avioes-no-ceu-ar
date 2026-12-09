# Aviões no Céu AR

Webapp de realidade mista que mostra os aviões sobre você, com rota, destino, modelo, altitude, velocidade e rumo — usando GPS, bússola e giroscópio do celular.

## Como funciona

- **AR**: aponta o celular para o céu e vê os aviões projetados na direção e elevação reais, com fita de bússola e mira.
- **Radar**: mapa com você no centro, rumo e distância de cada aeronave.
- **Lista**: aeronaves ordenáveis, com detalhe completo ao tocar (voo, companhia, rota, modelo, matrícula, altitude, velocidade, rumo, subida/descida, squawk, distância).

## Dados (APIs gratuitas, sem chave)

- [adsb.lol](https://adsb.lol) — posições ADS-B ao vivo, buscadas através de um proxy same-origin (`api/adsb.js`, função serverless gratuita na Vercel, sem chave e sem segredo).
- [adsbdb](https://www.adsbdb.com) — rota e modelo da aeronave

**Por que o proxy?** O `airplanes.live` (fonte primária original) desligou a API gratuita em agosto de 2026 — hoje só responde para quem alimenta a rede, e sem isso devolve sempre `403 {"message":"Missing or invalid API key"}`. O `adsb.lol` continua aberto, mas não envia cabeçalhos CORS, então o navegador bloqueia a chamada direta (via curl funciona; no browser, não). A função `api/adsb.js` busca no servidor — onde CORS não se aplica — e devolve ao app na mesma origem. Se o proxy falhar, o app tenta a chamada direta e, se tudo falhar, avisa "API de voo indisponível" com o motivo, em vez de mostrar a demonstração no lugar dos dados reais.

Sem GPS, o app mostra o tráfego de referência de Americana-SP em modo Demo, claramente identificado. Sem token, sem conta: o front é 100% estático e a única função de servidor é esse proxy de leitura.

## Rodar localmente

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

No celular, use HTTPS para liberar câmera, GPS e bússola.

## Deploy

Site estático — qualquer hospedagem estática serve. Na Vercel, basta importar este repositório (o `vercel.json` já está incluído).

## Limites honestos

- A rota nem sempre está publicada na base gratuita — nesse caso o app mostra "não publicada", em vez de inventar.
- A precisão da projeção depende da calibração da bússola do aparelho.
