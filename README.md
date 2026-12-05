# demo-segat-v02

Painel geoespacial de monitoramento com dados públicos reais. Recorte desta versão: **Baixo Tapajós** (Santarém, Belterra e Mojuí dos Campos, no Pará) e cinco áreas críticas.

Página estática: HTML, CSS e JavaScript em módulos, sem servidor de aplicação. Os dados são coletados por scripts e gravados em `dados/`.

## O que é real

- **Embargos do Ibama**, com número do termo, data, tipo de área e polígono. A página abre só com os termos vigentes lavrados desde 01/10/2026; os anteriores entram por botões de período, em cinza, com a data real.
- **Situação de cada termo** (vigente, desembargado ou cancelado), conferida a cada coleta na tabela de dados abertos do Ibama. Os desembargados entram por um botão próprio, como pontos, e nunca aparecem na visão inicial.
- **Vigilância de embargo**: para cada polígono embargado, os focos de calor dentro dele em dia posterior ao do embargo e os alertas DETER posteriores que o cruzam, com a área de sobreposição.
- **Focos de calor do INPE**, janela de 60 dias, com o satélite de referência separado dos demais.
- **Alertas DETER do INPE**, desde 01/08/2026.
- **Reincidência de focos**: células de cerca de 1 km que tiveram foco, ficaram pelo menos 3 dias sem nenhum e voltaram a ter, nos 60 dias da janela. Mostra as datas de cada sequência. Sem dado de combate, não distingue fogo que voltou de fogo que o satélite não viu.
- **Imagens Sentinel-2** (Copernicus) de antes e de depois do fogo, em cor natural e em falsa cor, com comparador de arrastar. A imagem de antes é o fundo do mapa.
- **Limites**: municípios (IBGE), APA Alter do Chão (CNUC/MMA), PAE Lago Grande e PA Moju I e II (Incra), Flona do Tapajós (ICMBio), terras indígenas (Funai).
- **Área inserida por quem usa a página**: desenhada no mapa, colada como coordenadas ou carregada de arquivo GeoJSON ou KML. Recebe o mesmo cruzamento com focos e alertas. A área em si não é dado oficial: fica rotulada no mapa como inserida pelo usuário, não é salva e não entra nos indicadores.

Cada camada mostra na tela a fonte e a data do dado mais recente. O botão "?" de cada camada abre a explicação em três blocos: o que é real, o que é simulação e o que falta para ser real.
- **Terras indígenas, áreas em estudo e aldeias** da Funai, consultadas ao vivo pelo navegador a cada abertura, com cópia datada para quando a consulta falha (o rótulo diz qual das duas vale). Para cada uma, a distância até o foco de calor mais próximo. Área em estudo aparece como ponto, sem limite desenhado. A coordenada das aldeias aparece arredondada.

## O que é cálculo desta página sobre dado real

- **Índice espectral de queimada** (dNBR), calculado das bandas B8A e B12 do Sentinel-2. Conta como queimado o pixel com dNBR de 0,27 ou mais, válido nas duas datas e com foco de calor do INPE a até 1 km entre as duas datas. As faixas são as propostas pelo USGS, na tabela publicada pela UN-SPIDER. Não é produto oficial de área queimada, e não foi validado em campo.
- **Cobertura do embargo**: a área que o índice classificou como queimada, separada em dentro de polígono embargado antes das imagens, dentro de polígono embargado depois, e fora de polígono embargado. Descreve onde o índice marcou queimada; não diz quem queimou nem se houve descumprimento.
- **Boletim por área crítica**, na tela e em PDF: texto de modelo fixo preenchido com as contagens da coleta, cada bloco com fonte e data, mapa esquemático e SHA-256 do conteúdo. O hash identifica o conteúdo; não é assinatura digital.

## Perfis

Quatro perfis, cada um com a sua visão: Associação indígena, Brigada territorial, Sala de situação e Visualização pública. A visão pública traz só as contagens por área. A aba Governança mostra o que cada perfil vê e a trilha das ações da sessão.

## O que é simulação

- **Simulação de avanço do fogo**. O ponto de partida (um agrupamento de focos do INPE) e a previsão de vento e umidade (MET Norway) são dados reais. A área desenhada é uma elipse calculada só com vento e umidade, sem vegetação nem relevo: leva o rótulo "simulação ilustrativa, não validada" no cartão e sobre o mapa, e não serve para orientar decisão em campo.
- **Travas da aba Governança**: são interruptores de tela, rotulados como simulação. Não bloqueiam nem retêm nada.

## O que não é dado oficial

- **Chapadão na PA-370**: não há limite oficial publicado. A página desenha uma faixa de 10 km para cada lado do traçado real da rodovia e a rotula como faixa de referência.

## Como abrir

A página usa módulos e precisa de um servidor de arquivos:

```
python3 -m http.server 8000
```

e abra `http://127.0.0.1:8000/`.

## Coleta de dados

Requer Node 22 ou mais novo.

```
cd coleta
npm ci
node limites.mjs      # limites e contexto do mapa; roda sob comando (usa o programa unzip)
node coletar.mjs      # embargos, focos, alertas, situação dos embargos, cruzamentos e indicadores (a previsão do tempo só é coletada no GitHub Actions)
node queimada.mjs     # imagens Sentinel-2 e índice de queimada; roda sob comando, leva cerca de meia hora
```

A coleta também roda no GitHub Actions, sob comando (`.github/workflows/coleta.yml`), e grava os dados no repositório. Se uma fonte falha, as outras seguem; a página mostra os dados da última coleta boa e avisa da falha.

## Outro recorte

O recorte é um arquivo de configuração em `recortes/`. Para acrescentar outro, crie `recortes/<id>.json` nos mesmos moldes e rode a coleta com `RECORTE=<id>`.

## Fontes e licenças

Ver [FONTES.md](FONTES.md).
