// Registra no manifesto a cópia datada das camadas da Funai que está em dados/<recorte>/funai/.
// A Funai só responde a navegador: a cópia é obtida pela própria página (consulta em /geoserver/ows) e gravada à mão.
// A página consulta a Funai ao vivo e só usa esta cópia quando a consulta falha.
//   node funai.mjs

import { carregarRecorte, registrar } from './lib/recorte.mjs';
import { lerJSON } from './lib/util.mjs';

const recorte = await carregarRecorte();
const { cfg } = recorte;
const ler = (nome) => lerJSON(recorte.arquivo('funai', `${nome}.geojson`));
const [tis, estudo, aldeias] = await Promise.all([ler('tis_poligonais'), ler('tis_pontos'), ler('aldeias_pontos')]);
if (!tis || !estudo || !aldeias) throw new Error('cópia da Funai incompleta em dados/<recorte>/funai/');
const iso = (ddmmaaaa) => (/^\d\d\/\d\d\/\d{4}$/.test(ddmmaaaa || '') ? ddmmaaaa.split('/').reverse().join('-') : null);
const maior = (lista) => lista.filter(Boolean).sort().at(-1) || null;
const entrada = await registrar(recorte, 'territorios', {
  estado: 'ok',
  coletado_em: `${cfg.funai.copia_de}T12:00:00Z`,
  copia_de: cfg.funai.copia_de,
  dado_mais_recente: maior(tis.features.map((f) => iso(f.properties.data_atualizacao))),
  aldeia_mais_recente: maior(aldeias.features.map((f) => iso(f.properties.data_cadastro))),
  contagem: { terras_indigenas: tis.features.length, areas_em_estudo: estudo.features.length, aldeias: aldeias.features.length },
  fonte: 'Funai, GeoServer (camadas tis_poligonais, tis_pontos e aldeias_pontos)',
  endereco: 'https://geoserver.funai.gov.br/geoserver/ows',
  licenca: 'Reprodução permitida desde que citada a fonte',
  nota: 'Cópia datada. A página consulta a Funai ao vivo e usa esta cópia quando a consulta falha.',
  arquivos: ['funai/tis_poligonais.geojson', 'funai/tis_pontos.geojson', 'funai/aldeias_pontos.geojson'],
});
console.log(JSON.stringify(entrada.camadas.territorios.contagem), entrada.camadas.territorios.dado_mais_recente, entrada.camadas.territorios.aldeia_mais_recente);
