// Leitura de CSV em fluxo, coluna a coluna.
// Só as colunas pedidas viram texto. As outras são descartadas caractere a caractere, sem ser montadas nem guardadas.

const ASPAS = 34, NL = 10, CR = 13, BOM = 0xfeff;

/**
 * corpo: fluxo de bytes (Response.body). colunas: nomes exatos do cabeçalho.
 * aoRegistro(valores) recebe um vetor na ordem de `colunas`, reutilizado a cada linha.
 */
export async function lerColunasCSV(corpo, { colunas, separador = ';', aoRegistro }) {
  const SEP = separador.charCodeAt(0);
  const dec = new TextDecoder('utf-8');
  let cabecalho = null, nomes = [];
  let quer = null; // posição da coluna no arquivo → posição em `valores`, ou -1
  let valores = new Array(colunas.length).fill('');
  let campo = 0, texto = '', guarda = true, inicio = true, emAspas = false, aspaVista = false, registros = 0, vazio = true;

  const fechaCampo = () => {
    if (!cabecalho) nomes.push(texto);
    else if (guarda) valores[quer[campo]] = texto;
    texto = ''; campo++; inicio = true;
    guarda = !cabecalho || (campo < quer.length && quer[campo] >= 0);
  };
  const fechaRegistro = () => {
    if (!cabecalho) {
      cabecalho = nomes.map((n) => n.trim());
      quer = cabecalho.map((n) => colunas.indexOf(n));
      const faltam = colunas.filter((c) => !cabecalho.includes(c));
      if (faltam.length) throw new Error(`CSV sem a(s) coluna(s) ${faltam.join(', ')}`);
    } else if (!vazio) {
      registros++;
      aoRegistro(valores);
      valores.fill('');
    }
    campo = 0; vazio = true;
    guarda = quer[0] >= 0;
  };

  const trata = (pedaco) => {
    for (let i = 0; i < pedaco.length; i++) {
      const c = pedaco.charCodeAt(i);
      if (emAspas) {
        if (c === ASPAS) { emAspas = false; aspaVista = true; } else if (guarda) texto += pedaco[i];
        continue;
      }
      if (aspaVista) {
        aspaVista = false;
        if (c === ASPAS) { emAspas = true; if (guarda) texto += '"'; continue; } // aspas dobradas dentro do campo
      }
      if (c === SEP) { fechaCampo(); continue; }
      if (c === NL) { fechaCampo(); fechaRegistro(); continue; }
      if (c === CR || c === BOM) continue;
      vazio = false;
      if (c === ASPAS && inicio) { emAspas = true; inicio = false; continue; }
      inicio = false;
      if (guarda) texto += pedaco[i];
    }
  };

  for await (const bytes of corpo) trata(dec.decode(bytes, { stream: true }));
  trata(dec.decode());
  if (campo > 0 || texto) { fechaCampo(); fechaRegistro(); }
  return { registros, cabecalho };
}
