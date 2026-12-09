# Aviões no Céu AR

Webapp de realidade mista que mostra os aviões sobre você, com rota, destino, modelo, altitude, velocidade e rumo — usando GPS, bússola e giroscópio do celular.

## Como funciona

- **AR**: aponta o celular para o céu e vê os aviões projetados na direção e elevação reais, com fita de bússola e mira. **Modo 3D (padrão)**: os aviões aparecem como modelos 3D (mesmo modelo procedural da aba 3D — fuselagem, asas com winglets, cauda, motores, cor da cauda por companhia, orientados pelo rumo real) flutuando no céu real através da câmera, num canvas WebGL transparente sobre o vídeo; cada um na direção e elevação reais (a partir do seu GPS + lat/lon/altitude do avião), com escala por distância (tamanho exagerado, senão seria invisível — o app é honesto sobre isso) e etiqueta com voo, distância e altitude. A câmera AR é guiada pelo `DeviceOrientationEvent` (alpha/beta/gamma) com suavização (para não tremer) e calibragem da bússola avisada na tela ("mova o celular em '8'"); sem bússola, arraste para olhar ao redor. **Toque num avião 3D** abre a mesma ficha (foto, rota com progresso, altitude/velocidade/distância) e o selecionado fica 30% maior; o toque aceita até 28 px de distância do modelo projetado, porque um dedo não acerta 2 px de fuselagem a 19 km. O modo **Etiquetas** mantém os marcadores planos de antes, e é o fallback automático se o WebGL falhar (avisado na tela, nunca silencioso). HUD pequeno no topo: modelos à vista, rumo, precisão do GPS. O modo demonstração também mostra os 6 aviões simulados em 3D.
- **3D**: cena Three.js com céu, solo e os aviões na posição, direção e altitude reais (1 unidade = 1 km). Arraste para girar, role para zoom, toque em um avião para ver foto e rota; botão "Seguir bússola" gira a câmera com o aparelho. O Three.js (r160) está em `vendor/` — sem CDN, sem download externo.
- **Radar**: mapa com você no centro, rumo e distância de cada aeronave. A rota do avião selecionado aparece como arco âmbar origem → destino, com a posição atual marcada sobre a rota.
- **Lista**: aeronaves ordenáveis, com foto (thumbnail) e detalhe completo ao tocar (voo, companhia, rota com progresso, modelo, matrícula, altitude, velocidade, rumo, subida/descida, squawk, distância).

**Permissões**: cartão no topo pede GPS, bússola e câmera uma por vez, explicando o motivo de cada uma; o estado fica salvo no aparelho (localStorage) para não perguntar de novo. No iOS, a bússola usa `DeviceOrientationEvent.requestPermission()` a partir do toque no botão.

## Dados (APIs gratuitas, sem chave)

- [adsb.lol](https://adsb.lol) — posições ADS-B ao vivo (fonte primária), buscadas através de um proxy same-origin (`api/adsb.js`, função serverless gratuita na Vercel, sem chave e sem segredo).
- [adsb.fi](https://adsb.fi) (opendata, API v3) — segunda fonte de posições, via o mesmo proxy (`/api/adsb?src=fi`). Gratuito, sem chave, limite 1 req/s, uso pessoal/não comercial com atribuição (o app mostra "ao vivo · adsb.fi" quando ela serve). Verificado por curl em 09/12/2026: `https://opendata.adsb.fi/api/v3/lat/-22.7390/lon/-47.3310/dist/32` devolveu 200 com 9 aviões — exatamente os mesmos 9 voos do adsb.lol no mesmo instante. O host correto é `opendata.adsb.fi` (o host `adsb.fi/api/v2` devolve 403 de desafio Cloudflare) e a v2 lat/lon/dist está depreciada — usar a v3. Atenção: o adsb.fi NÃO envia `Access-Control-Allow-Origin` (GET sem o cabeçalho; OPTIONS devolve 405), então no navegador direto não funciona — só via proxy.
- [adsbdb](https://www.adsbdb.com) — rota e modelo da aeronave
- [planespotters.net](https://www.planespotters.net) — foto real da aeronave pela matrícula (API pública, sem chave; o app tenta direto e usa o proxy `api/photo.js` como fallback, que envia o User-Agent descritivo exigido pela API). Sem foto na base, o app mostra uma silhueta com "Sem foto desta aeronave".

**Por que o proxy?** O `airplanes.live` (fonte primária original) desligou a API gratuita em agosto de 2026 — hoje só responde para quem alimenta a rede, e sem isso devolve sempre `403 {"message":"Missing or invalid API key"}`. O `adsb.lol` continua aberto, mas não envia cabeçalhos CORS, então o navegador bloqueia a chamada direta (via curl funciona; no browser, não). A função `api/adsb.js` busca no servidor — onde CORS não se aplica — e devolve ao app na mesma origem. Se o proxy falhar, o app tenta a chamada direta e, se tudo falhar, avisa "API de voo indisponível" com o motivo, em vez de mostrar a demonstração no lugar dos dados reais.

### OpenSky Network — implementado no proxy, pendente das credenciais na Vercel

O código está pronto (`api/opensky.js`); falta só o Danilo colar as credenciais no dashboard da Vercel — os valores nunca passam pelo chat nem pelo repositório.

**Passo a passo (só o dono da conta faz isso):**

1. Abra [vercel.com](https://vercel.com) → projeto **avioes-no-ceu-ar** → **Settings** → **Environment Variables**.
2. Crie a variável `OPENSKY_CLIENT_ID` com o valor do `client_id` da conta OpenSky (em **My OpenSky → Clients** no site do OpenSky).
3. Crie a variável `OPENSKY_CLIENT_SECRET` com o valor do `client_secret` da mesma conta.
4. Marque as duas para o ambiente **Production** (e Preview, se quiser testar deploys de preview).
5. Faça **redeploy** do projeto (Deployments → ⋯ → Redeploy) — variável de ambiente só vale depois do redeploy.
6. Abra o site e confirme no chip de fonte: quando o OpenSky servir os dados, aparece **"ao vivo · opensky"**. Sem as variáveis, o endpoint responde 503 e o app continua no adsb.lol sem erro.

**Como funciona:** a função lê as duas variáveis de `process.env`, troca por `access_token` em `https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token` (`grant_type=client_credentials`), guarda o token em memória até expirar (30 min, renova sozinho, com 60 s de margem) e chama `/states/all` com bbox. O formato `states` (vetor posicional) é convertido para o mesmo `{ac:[...]}` do adsb.lol — o resto do app não muda. Matrícula e tipo não vêm no `states` (ficam em branco; foto e rota continuam vindo de planespotters/adsbdb pelo callsign).

**Por que vale a pena:** a conta gratuita sobe o limite de 400 para 4.000 créditos/dia. Medido por curl em 09/12/2026 (Americana, ±32 NM, mesmo instante): o OpenSky anônimo devolveu **12 aeronaves contra 9 do adsb.lol** — as 9 do adsb.lol mais ACN5199, AZU4611 (em solo em VCP) e AZU4630. (Parte da diferença é geometria: bbox quadrada vs círculo; o proxy filtra pelo círculo.) O CORS do OpenSky é fixo em `opensky-network.org` — no navegador direto não funciona, só via proxy.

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
- Na AR 3D, o alinhamento exato do modelo com o avião real no céu só foi verificado em navegador headless com orientação simulada — no celular real, a bússola pode derivar (gyro drift) e a calibração varia; o app mostra o hint de calibração quando a bússola está parada ou ausente. Câmera, bússola e GPU reais de telefone ainda não foram testadas.
- O toque no avião 3D usa raycast no modelo mais uma tolerância de 28 px; a longas distâncias o modelo é pequeno na tela, então o toque mira na etiqueta ou no centro do modelo.
