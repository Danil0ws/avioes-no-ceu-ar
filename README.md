# Aviões no Céu AR

Webapp de realidade mista que mostra os aviões sobre você, com rota, destino, modelo, altitude, velocidade e rumo — usando GPS, bússola e giroscópio do celular.

## Como funciona

- **AR**: aponta o celular para o céu e vê os aviões projetados na direção e elevação reais, com fita de bússola e mira.
- **Radar**: mapa com você no centro, rumo e distância de cada aeronave.
- **Lista**: aeronaves ordenáveis, com detalhe completo ao tocar (voo, companhia, rota, modelo, matrícula, altitude, velocidade, rumo, subida/descida, squawk, distância).

## Dados (APIs gratuitas, sem chave)

- [airplanes.live](https://airplanes.live) — posições ADS-B ao vivo (com fallback para adsb.lol)
- [adsbdb](https://www.adsbdb.com) — rota e modelo da aeronave

Sem GPS, o app mostra o tráfego de referência de Americana-SP em modo Demo, claramente identificado. Sem token, sem conta, sem servidor: é um site 100% estático.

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
