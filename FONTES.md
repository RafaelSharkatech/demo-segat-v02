# Fontes e licenças

Todos os dados desta página são públicos. A data e a hora de cada camada ficam no arquivo `dados/<recorte>/manifesto.json` e aparecem na janela "Fontes e licenças" da página.

| Camada | Fonte | Endereço | Licença ou termo de uso |
|---|---|---|---|
| Termos de embargo | Ibama (CENIMA) | `pamgia.ibama.gov.br/server/rest/services/01_Publicacoes_Bases/adm_embargos_ibama_a` | ODbL, conforme o catálogo de dados abertos do Ibama |
| Situação dos termos de embargo | Ibama, dados abertos: Fiscalização, termo de embargo (tabela) | `dadosabertos.ibama.gov.br/dataset/fiscalizacao-termo-de-embargo` | "Outra (Aberta)", conforme o catálogo de dados abertos do Ibama |
| Focos de calor | INPE, Programa Queimadas | `dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/` | Não localizada; publicado pelo INPE como dado aberto |
| Alertas DETER | INPE, TerraBrasilis | `terrabrasilis.dpi.inpe.br/geoserver/deter-amz/ows` | CC BY-SA 4.0 |
| Imagens de satélite e índice de queimada | Copernicus Sentinel-2 L2A (ESA), lido no Earth Search (Element 84) | `earth-search.aws.element84.com/v1`, coleção `sentinel-2-l2a` | Dado Copernicus: uso livre, com atribuição |
| Previsão de vento e umidade | MET Norway, Locationforecast 2.0 | `api.met.no/weatherapi/locationforecast/2.0/` | CC BY 4.0 e NLOD 2.0 |
| Limites municipais | IBGE, malha municipal | `servicodados.ibge.gov.br/api/v3/malhas/municipios/` | Não localizada |
| APA Alter do Chão | MMA, Cadastro Nacional de Unidades de Conservação (CNUC), versão 08/2025 | `dados.mma.gov.br/dataset/unidadesdeconservacao` | CC BY |
| Flona do Tapajós | ICMBio, lido no servidor do Ibama | `pamgia.ibama.gov.br/…/lim_unidade_conservacao_a` | Não localizada |
| PAE Lago Grande e PA Moju I e II | Incra, lido no servidor do Ibama | `pamgia.ibama.gov.br/…/assentamentos_incra` | Não localizada |
| Terras indígenas, áreas em estudo e aldeias | Funai, consulta ao vivo pelo navegador; cópia de 04/12/2026 em `dados/*/funai/` | `geoserver.funai.gov.br/geoserver/ows` | Reprodução permitida desde que citada a fonte |
| Rodovias | DNIT, lido no servidor do Ibama | `pamgia.ibama.gov.br/…/tra_trecho_rodoviario_l` | Não localizada |
| Massas d'água, sedes e municípios vizinhos | Lidos no servidor do Ibama, com crédito a IBGE e DNIT | `pamgia.ibama.gov.br/server/rest/services/01_Publicacoes_Bases` | Não localizada |

## Arquivos derivados

- `dados/*/embargos-*.geojson` derivam da base de embargos do Ibama e ficam sob a **ODbL**, a mesma licença da origem. Só são lidos número do termo, data, município, área, tipo de área e origem da geometria. Nome, CPF, CNPJ e textos livres não são pedidos ao serviço.
- `dados/*/embargos-situacao.json` e `dados/*/embargos-desembargados.geojson` derivam da tabela de termos de embargo dos dados abertos do Ibama. Da tabela só são lidos identificador e número do termo, situação de cancelamento e de desembargo, tipo e data do desembargo, data do embargo, município, coordenada, área e tipo de área. A tabela traz nome e CPF ou CNPJ nas mesmas linhas: essas colunas não são lidas nem gravadas.
- `dados/*/embargos-vigilancia.json` cruza os polígonos de embargo com os focos do INPE e com os alertas DETER; fica sob as licenças das duas origens (ODbL e CC BY-SA 4.0).
- `dados/*/imagens/` são mosaicos de cenas Sentinel-2 (contém dados Copernicus Sentinel modificados, 2026). As cenas usadas, com identificador e data, estão em `dados/*/queimada/cenas.json`.
- `dados/*/queimada/` traz o índice espectral de queimada calculado por esta página sobre as cenas Sentinel-2 e os focos do INPE. Não é produto oficial de área queimada.
- `dados/*/deter.geojson` deriva do DETER (INPE) e fica sob **CC BY-SA 4.0**. O desenho dos polígonos foi simplificado em cerca de 20 m; a área informada é a do polígono original.
- `dados/*/focos/*.json` derivam dos arquivos de focos do INPE, filtrados pela caixa do recorte.
- `dados/*/reincidencia.json` deriva dos focos do INPE: células com foco, intervalo sem foco e foco de novo, calculadas por esta página.
- `dados/*/limites/areas-criticas.geojson` reúne os limites citados acima. A área "Chapadão na PA-370" não tem limite oficial publicado: o polígono é uma faixa de 10 km para cada lado do traçado da rodovia, calculada por esta página.

## Atribuição

- Ibama — termos de embargo. © Ibama, dados sob ODbL.
- INPE — focos de calor (Programa Queimadas) e alertas DETER (TerraBrasilis, CC BY-SA 4.0).
- MMA — Cadastro Nacional de Unidades de Conservação (CC BY).
- Funai, ICMBio, Incra, IBGE e DNIT — limites e traçados.
- MET Norway — previsão de vento e umidade (CC BY 4.0 e NLOD 2.0). A previsão é coletada pela rotina de coleta, com o cliente identificado, e não pelo navegador de quem abre a página.
- ESA, programa Copernicus — imagens Sentinel-2. Contém dados Copernicus Sentinel modificados (2026).
- Faixas do índice de queimada: classes de dNBR propostas pelo USGS, conforme a tabela publicada pela UN-SPIDER.

## Bibliotecas

- Leaflet 1.9.4, licença BSD de 2 cláusulas (cópia em `assets/vendor/leaflet/`).
- polygon-clipping 0.15.7, licença MIT (cópia em `assets/vendor/polygon-clipping/`): calcula na página a área de sobreposição entre uma área inserida e os alertas DETER. O arquivo traz embutidas as bibliotecas splaytree (MIT) e robust-predicates (domínio público).
- jsPDF 4.2.1, licença MIT (cópia em `assets/vendor/jspdf/`): gera o PDF do boletim no navegador.
- Coleta: `polygon-clipping` (MIT), `shapefile` (BSD de 3 cláusulas), `geotiff` (MIT), `proj4` (MIT), `pngjs` (MIT) e `jpeg-js` (BSD de 3 cláusulas).
