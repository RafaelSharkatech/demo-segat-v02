// Texto do manual. Cada página tem seções; `quem` diz que visão recebe a página ou a seção.
// O contexto traz as regras da visão em uso (ctx.r), se ela pode trocar de visão (ctx.troca) e a função das figuras.

const p = (...t) => t.map((x) => `<p>${x}</p>`).join('');
const lista = (itens) => `<ul>${itens.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ul>`;
const passos = (itens) => `<ol>${itens.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ol>`;
const aviso = (t, classe = '') => `<div class="aviso ${classe}">${t}</div>`;
const n = (x) => `<span class="n">${x}</span>`;
const pt = (classe) => `<i class="pt ${classe}"></i>`;

/** Tela do painel → página do manual que a explica. */
export const PAGINA_DA_TELA = { geral: 'situacao', embargos: 'embargos', fogo: 'fogo', queimada: 'queimada', territorios: 'territorios', governanca: 'governanca' };

const completo = (ctx) => ctx.completo;

export const PAGINAS = [
  // ------------------------------------------------------------------------------------------------ 1
  {
    id: 'inicio', titulo: 'Primeiros passos',
    resumo: 'O que é o painel, como a tela está organizada e onde ver de quando é cada dado.',
    secoes: [
      {
        id: 'o-que-e', titulo: 'O que é este painel',
        corpo: () => p(
          'O painel reúne, em um mapa e em listas, dados públicos sobre fogo e embargos no recorte do Baixo Tapajós: Santarém, Belterra e Mojuí dos Campos, no Pará, e cinco áreas críticas dentro ou ao lado desses municípios.',
          'Os dados vêm de órgãos públicos (INPE, Ibama, Funai, IBGE e outros) e são lidos por uma rotina de coleta. A página não altera esses dados: ela os mostra, cruza uns com os outros e diz, em cada lugar, de onde veio o número e de quando ele é.',
        ) + aviso('Três tipos de informação aparecem na tela, sempre com rótulo: <b>dado real</b>, lido de uma fonte pública; <b>conta desta página</b>, feita sobre dado real; e <b>simulação</b>, que não é dado. Nada simulado aparece como real.'),
      },
      {
        id: 'tela', titulo: 'Como a tela é organizada',
        corpo: (ctx) => ctx.figura(ctx.completo ? 'tela-partes' : 'tela-partes-publico', 'As partes da tela, numeradas como na lista abaixo.')
          + lista([
            `${n(1)}<b>Navegação.</b> ${ctx.completo ? 'As cinco telas do painel: Situação, Embargos, Fogo, Queimada e Territórios. O ponto colorido ao lado do nome repete a cor mais grave daquele assunto.' : 'Nesta visão há uma tela, a Situação.'}`,
            `${n(2)}<b>Selo da coleta.</b> Diz a data e a hora da última coleta de dados. Clicar nele abre a janela de fontes e licenças.`,
            `${n(3)}<b>Visão em uso.</b> ${ctx.troca ? 'O seletor "ver como" mostra o painel como outro perfil o vê. Cada troca fica na trilha.' : 'O nome do perfil com que você entrou.'}`,
            `${n(4)}<b>Menu.</b> ${ctx.completo ? 'Governança, Fontes e licenças, Como a cor é definida e Sair.' : 'Fontes e licenças, Como a cor é definida e Sair.'}`,
            `${n(5)}<b>Manual e ajuda.</b> O livro abre este manual na primeira página. A interrogação abre o manual na página da tela em que você está.`,
            `${n(6)}<b>Coluna da esquerda.</b> O conteúdo da tela escolhida: primeiro a manchete com a cor, depois as listas, e por último o que abre ao clicar.`,
            `${n(7)}<b>Mapa.</b> Mostra o que a tela escolhida trata. Ele pode ser arrastado e aproximado.`,
            `${n(8)}<b>Legenda.</b> Explica só o que está no mapa naquele momento.`,
            `${n(9)}<b>Camadas.</b> Abre a lista de camadas do mapa, cada uma com a fonte e a data.`,
          ]),
      },
      {
        id: 'telas', titulo: 'O que cada tela responde', quem: completo,
        corpo: () => lista([
          '<b>Situação:</b> onde olhar agora. Uma cor e um motivo para cada área crítica e cada município.',
          '<b>Embargos:</b> os termos de embargo do Ibama e o que aconteceu dentro de cada um depois do embargo.',
          '<b>Fogo:</b> focos de calor, lugares em que o fogo voltou, alertas DETER e a simulação de avanço.',
          '<b>Queimada:</b> imagens de satélite de antes e de depois e o índice que marca a área queimada.',
          '<b>Territórios:</b> terras indígenas, áreas em estudo e aldeias, com a distância até o foco mais próximo.',
        ]),
      },
      {
        id: 'datas', titulo: 'De quando é o dado',
        corpo: () => p(
          'Cada fonte publica em um ritmo próprio, e a coleta lê todas em um mesmo momento. Por isso há duas datas a observar: a da <b>coleta</b>, no selo do cabeçalho, e a do <b>dado mais recente</b> de cada fonte, escrita junto de cada número ("INPE · até 10/12 02:03", por exemplo).',
          'Quando a coleta tem mais de 24 horas, o selo passa a dizer a idade dela ("há 2 dias") e a tela Situação troca a manchete por "Última atualização", com dia, hora, minuto e segundo. Onde não há data registrada aparece só um traço.',
        ),
      },
      {
        id: 'visao', titulo: 'O que a sua visão inclui',
        corpo: (ctx) => p(`Você está vendo o painel como <b>${ctx.perfil}</b>. Este manual mostra só o que essa visão inclui.`) + lista([
          ctx.completo ? 'Mapa e listas completos, nas cinco telas.' : 'A tela Situação, com a cor e os números por área crítica e por município. Pontos de foco, polígonos de embargo e aldeias não aparecem.',
          ctx.r.aldeias === 'completa' ? 'Aldeias com a coordenada completa, como a Funai publica.' : ctx.r.aldeias === 'arredondada' ? 'Aldeias com a coordenada arredondada a duas casas (cerca de 1 km) e a distância em quilômetros inteiros.' : null,
          ctx.r.boletim ? 'Boletim por área crítica, na tela e em PDF.' : null,
          ctx.r.insere ? 'Inserção de uma área própria para cruzar com focos e alertas.' : null,
          ctx.troca ? 'Seletor "ver como", para ver o painel como os outros perfis.' : null,
        ]),
      },
      {
        id: 'sair', titulo: 'Sair',
        corpo: () => p('Use <b>Menu → Sair</b>. A página volta à tela de entrada. Recarregar a página não encerra a sessão; fechar a aba do navegador encerra.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 2
  {
    id: 'situacao', titulo: 'Situação',
    resumo: 'A tela de abertura: uma cor e um motivo para cada área crítica e cada município.',
    secoes: [
      {
        id: 'para-que', titulo: 'Para que serve',
        corpo: (ctx) => p('A Situação responde a uma pergunta: onde olhar agora. Ela não lista todos os dados; aplica uma regra fixa aos dados da coleta e mostra o resultado como cor, com a frase do motivo ao lado.')
          + ctx.figura(ctx.completo ? 'situacao' : 'situacao-publico', 'A tela Situação: a faixa do recorte, as áreas críticas, os municípios e o mapa pintado pelas mesmas cores.'),
      },
      {
        id: 'cores', titulo: 'As três cores',
        corpo: () => `<table>
            <tr><td>${pt('alerta')}<b>Alerta</b> (vermelho)</td><td>Nas últimas 72 horas: foco de calor dentro de área embargada, dentro de terra indígena ou a até 2 km de aldeia.</td></tr>
            <tr><td>${pt('estranha')}<b>Atividade estranha</b> (laranja)</td><td>Nos últimos 7 dias: qualquer dos três casos acima; embargo cruzado por alerta DETER dos últimos 30 dias; fogo que voltou a um lugar; ou mais focos do que nos 7 dias anteriores.</td></tr>
            <tr><td>${pt('sem-sinal')}<b>Sem sinal</b> (amarelo)</td><td>Nenhuma das regras disparou, com coleta de menos de 24 horas e as fontes sem falha.</td></tr>
          </table>`
          + aviso('"Sem sinal" não quer dizer ausência de fogo. Quer dizer que nenhuma das regras desta página disparou. Por isso não há verde na tela, e a contagem de focos aparece sempre ao lado.')
          + p('A regra completa, com os limiares, está em <b>Menu → Como a cor é definida</b> e no link de mesmo nome no pé da tela.'),
      },
      {
        id: 'faixa', titulo: 'A faixa do alto',
        corpo: () => p(
          'A faixa leva a cor mais grave entre as áreas e os municípios e resume a contagem: "Baixo Tapajós · 2 áreas em alerta", seguida de quantas estão com atividade estranha e quantas sem sinal.',
          'A última parte da faixa diz a que momento a situação se refere: "situação na coleta de 10/12 12:18". Todos os períodos da regra (72 horas, 7 dias) são contados para trás a partir dessa hora, e não da hora em que você abriu a página.',
        ),
      },
      {
        id: 'lista', titulo: 'Áreas críticas e municípios',
        corpo: () => p('Cada área crítica ocupa uma linha, da mais grave para a menos grave. Em cada linha:') + lista([
          'o <b>ponto de cor</b> e o nome da área;',
          'o rótulo <b>não oficial</b> no Chapadão (PA-370), que não tem limite oficial publicado: a área é uma faixa de referência desenhada pela página ao longo da rodovia;',
          'a <b>frase do motivo</b>, por exemplo "Foco em área embargada nas últimas 72 h (1 termo)" ou "Fogo voltou a 11 lugares nos últimos 7 dias";',
          'a <b>contagem de focos</b>: "87 focos em 7 dias · 330 antes" compara os últimos 7 dias com os 7 dias anteriores.',
        ]) + p('Os três municípios aparecem abaixo, cada um com o seu ponto de cor. Clicar em uma área ou em um município abre a ficha.')
          + p('A linha <b>Sobre o recorte e as contagens</b> abre a descrição do recorte, a regra do que entra nas contagens (só o que cai dentro dos municípios ou de uma área crítica) e o atalho "Ver o recorte inteiro", que devolve o mapa à vista inicial.'),
      },
      {
        id: 'mapa', titulo: 'O mapa da Situação',
        corpo: (ctx) => lista([
          'As cinco áreas críticas aparecem pintadas com a cor de cada uma. A faixa do Chapadão fica sempre tracejada, por não ser limite oficial.',
          ctx.completo ? 'O círculo branco com um ponto no centro marca <b>onde está o motivo de um alerta</b>: o termo de embargo com foco dentro, ou o foco perto de aldeia ou dentro de terra indígena.' : null,
          'Clicar no nome de uma área no mapa abre a ficha dela.',
          'Nesta tela o mapa não traz as outras camadas. Elas entram quando você passa para a tela do assunto, ou pelo painel de camadas.',
        ]),
      },
      {
        id: 'ficha', titulo: 'Ficha da área ou do município',
        corpo: (ctx) => ctx.figura(ctx.completo ? 'situacao-ficha' : 'situacao-ficha-publico', 'A ficha de uma área: os motivos da cor, os números e o que abre ao clicar.')
          + lista([
            '<b>Por que está em alerta</b> (ou com atividade estranha): todos os motivos, do mais grave ao menos grave, cada um com a fonte e a data do dado.',
            ctx.completo ? 'Clicar em um motivo leva o mapa ao lugar e liga a camada daquele assunto.' : null,
            '<b>Números:</b> focos nos últimos 7 dias (e quantos eram nos 7 anteriores), embargos lavrados desde 01/10/2026 e alertas DETER, com a área.',
            ctx.r.aldeias !== 'oculta' ? `<b>Aldeias na área:</b> a lista das aldeias dentro da área, com a distância até o foco mais próximo nos últimos 7 dias${ctx.r.aldeias === 'arredondada' ? ', em quilômetros inteiros' : ''}.` : null,
            '<b>Área queimada pelo índice:</b> quanto da área o índice de queimada marcou, e quanto disso está em polígono embargado.',
            ctx.r.boletim ? '<b>Boletim da área:</b> abre o boletim daquela área crítica (só as áreas têm boletim; os municípios não).' : null,
            '<b>‹ Situação</b>, no alto, volta para a lista e devolve o mapa ao recorte inteiro.',
          ]),
      },
      {
        id: 'boletim', titulo: 'Boletim da área', quem: (ctx) => ctx.r.boletim,
        corpo: (ctx) => p('O boletim é um texto de modelo fixo, preenchido com as contagens da coleta para uma área crítica. Ele não é escrito à mão nem gerado por outro tipo de programa: são sempre as mesmas frases, com os números do dia.')
          + ctx.figura('boletim', 'O boletim de uma área, aberto pela ficha.')
          + passos([
            'Abra a ficha da área e clique em <b>Boletim da área</b>.',
            'Leia os blocos: área, focos, reincidência, alertas DETER, embargos, índice de queimada e terras indígenas. Cada bloco traz a fonte e a data.',
            'O bloco <b>Leitura dos números</b> diz o que cada contagem significa e o que ela não permite concluir.',
            'Clique em <b>Baixar PDF</b> para guardar o boletim. O PDF traz o mesmo texto e um mapa esquemático da área.',
          ])
          + aviso('O boletim traz um código SHA-256. Ele identifica o conteúdo: dois boletins com o mesmo código têm o mesmo texto. Não é assinatura digital.'),
      },
      {
        id: 'velha', titulo: 'Quando a coleta está velha',
        corpo: (ctx) => p(
          'Se a última coleta tem mais de 24 horas, ou se uma fonte da regra falhou, a página não afirma a situação de agora. A faixa passa a dizer <b>Última atualização</b>, com a data e a hora completas, e mostra a última situação conhecida só em contorno: pontos vazados na lista e áreas sem preenchimento no mapa.',
          'Cada linha passa a começar pela data ("Em 10/12: fogo voltou a 11 lugares"), e as manchetes das outras telas dizem a hora da última atualização do seu próprio dado.',
        ) + ctx.figura(ctx.completo ? 'situacao-ultima-atualizacao' : 'situacao-ultima-atualizacao-publico', 'A Situação com coleta de mais de 24 horas: última atualização no alto e a situação só em contorno.'),
      },
      {
        id: 'regra', titulo: 'Como a cor é definida',
        corpo: (ctx) => p('A janela <b>Como a cor é definida</b> traz a regra inteira em três blocos: o que é dado real (as fontes e as datas), o que é conta desta página (a regra, com os limiares) e o que a cor não diz.')
          + ctx.figura('cores-janela', 'A janela com a regra das cores.')
          + p('Os limiares (72 horas, 7 dias, 2 km, 30 dias, 24 horas) são escolha desta página. Não são critério oficial de nenhum órgão.'),
      },
      {
        id: 'cuidados', titulo: 'Cuidados na leitura',
        corpo: () => lista([
          'Foco de calor é calor detectado por satélite. A posição tem a incerteza do tamanho do pixel, de 375 m a 1 km.',
          'Com céu encoberto, ou sem passagem de satélite, não há foco detectado mesmo havendo fogo.',
          'Foco dentro de área embargada não diz quem queimou nem se houve descumprimento de embargo. Isso depende de apuração em campo.',
        ]),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 3
  {
    id: 'embargos', titulo: 'Embargos', quem: completo,
    resumo: 'Os termos de embargo do Ibama no recorte e o que aconteceu dentro de cada um depois do embargo.',
    secoes: [
      {
        id: 'para-que', titulo: 'Para que serve',
        corpo: (ctx) => p('A tela mostra os termos de embargo publicados pelo Ibama e, para cada polígono embargado, os focos de calor que caíram dentro dele em dia posterior ao do embargo e os alertas DETER posteriores que o cruzam.')
          + aviso('A tela abre só com os termos <b>vigentes lavrados desde 01/10/2026</b>. Embargo antigo nunca aparece como atual: os anteriores só entram se você pedir, em cinza e com o ano.')
          + ctx.figura('embargos', 'A tela Embargos: manchete, indicador, vigilância e lista de termos.'),
      },
      {
        id: 'manchete', titulo: 'Manchete e indicador',
        corpo: () => lista([
          'A <b>manchete</b> leva a cor mais grave entre os termos vigentes que contam nos indicadores e diz quantos têm foco dentro nas últimas 72 horas, em 7 dias, ou alerta DETER recente.',
          'O indicador <b>Embargos desde 01/10</b> traz o número de termos, a área em polígonos, quantos não têm polígono, quantos têm foco dentro depois do embargo e quantos foram cruzados por alerta DETER posterior.',
          'A última linha do indicador diz até quando vai o dado do Ibama e em que data a vigência foi conferida na tabela de situação. Se algum termo ainda não consta nessa tabela, o indicador diz quantos.',
          'O botão <b>?</b> do indicador abre a explicação do dado em três blocos.',
        ]),
      },
      {
        id: 'vigilancia', titulo: 'Vigilância dos termos no mapa',
        corpo: () => p('A linha <b>Mostrando</b> diz o que está no mapa: sempre a crise atual e, se você ligou, os períodos anteriores e os desembargados. Os números logo abaixo se referem a esse conjunto:') + lista([
          'termos vigentes no mapa e quantos têm polígono;',
          'com foco dentro depois do embargo;',
          'cruzados por alerta DETER posterior, com a área sobreposta;',
          'com área classificada como queimada pelo índice;',
          'quantos ainda não constam na tabela de situação do Ibama, com a vigência não conferida.',
        ]),
      },
      {
        id: 'lista', titulo: 'Lista de termos',
        corpo: () => p('Cada linha é um termo: o ponto de cor, a data em que foi lavrado, o tipo de área e o tamanho. Abaixo, quando há, o que foi encontrado dentro dele.') + lista([
          '<b>Cor do termo.</b> Vermelho: foco dentro nas últimas 72 horas. Laranja: foco dentro em 7 dias ou alerta DETER dos últimos 30 dias. Amarelo: sem sinal. Ponto vazio: termo sem polígono, que fica fora da regra de cor porque o cruzamento não é feito.',
          '<b>Ordem.</b> A lista abre com os termos com sinal primeiro. As outras ordens são: mais recentes, com foco posterior, maior área e maior área queimada.',
          '<b>Tipo.</b> Filtra pelo tipo de área informado pelo Ibama (Desmatamento, Queimada e outros).',
          '<b>"Fora da contagem"</b> marca o termo que está na caixa do recorte, mas fora dos três municípios e das áreas críticas.',
          'Clicar em uma linha leva o mapa ao termo e abre o balão dele.',
        ]),
      },
      {
        id: 'balao', titulo: 'O balão de um termo',
        corpo: (ctx) => ctx.figura('embargos-balao', 'O balão de um termo de embargo, aberto pela lista.') + lista([
          'A data do embargo vem primeiro, seguida do selo "crise atual" ou "anterior à crise atual".',
          'A <b>situação</b> na tabela do Ibama: vigente, desembargado (com a data), cancelado, ou "ainda não consta".',
          'Número do termo, tipo, área declarada e área do polígono. O painel não lê nem mostra nome, CPF ou CNPJ.',
          '<b>Focos dentro do polígono</b>, em três contagens que não se somam: satélite de referência, sensores de 375 m e demais. O mesmo fogo pode ser visto por mais de um satélite.',
          '<b>Alertas DETER que cruzam o polígono</b>, com a área sobreposta, e o <b>índice de queimada</b> dentro dele.',
          'O atalho <b>Mostrar no mapa os focos dos 60 dias</b> liga todos os focos da janela para conferir.',
        ]),
      },
      {
        id: 'periodos', titulo: 'Embargos anteriores e desembargados',
        corpo: (ctx) => ctx.figura('embargos-periodos', 'A linha "Embargos anteriores e desembargados" aberta, com um período antigo e os desembargados ligados.')
          + passos([
            'Abra a linha <b>Embargos anteriores e desembargados</b>.',
            'Clique em um período (2026 até setembro, 2025, 2020 a 2024, Antes de 2020) para somar os termos daquele período ao mapa. Eles entram em cinza e, ao aproximar, levam o ano.',
            'Clique em <b>Desembargados</b> para ver, como pontos tracejados, os termos que a tabela do Ibama dá como desembargados ou cancelados.',
            'Clique de novo no mesmo botão para tirar do mapa. O botão da crise atual fica sempre ligado.',
          ]),
      },
      {
        id: 'cobertura', titulo: 'Cobertura do embargo',
        corpo: () => p('A linha <b>Cobertura do embargo</b> abre uma conta desta página: da área que o índice de queimada marcou no recorte, quanto está dentro de polígono embargado antes das imagens, dentro de polígono embargado depois, e fora de polígono embargado. A tabela repete a conta por área crítica e por município.')
          + aviso('Esses números descrevem onde o índice marcou queimada em relação aos polígonos. Não dizem quem queimou, nem em que dia, nem se houve descumprimento de embargo.'),
      },
      {
        id: 'inserir', titulo: 'Inserir uma área', quem: (ctx) => ctx.r.insere,
        corpo: (ctx) => p('Você pode trazer uma área sua e cruzá-la com focos, alertas e índice de queimada, como é feito com cada embargo.')
          + aviso('A área inserida <b>não é salva</b>, vale só enquanto a página estiver aberta, não é termo de embargo do Ibama e não entra nos indicadores. Ela aparece no mapa sempre com o rótulo de área inserida.', 'sim')
          + ctx.figura('embargos-inserir', 'A linha "Inserir uma área" aberta, com uma área colada e o resultado do cruzamento.')
          + passos([
            'Abra a linha <b>Inserir uma área</b>. Se quiser, dê um nome.',
            'Escolha a <b>data de referência</b>: contam os focos e alertas posteriores a essa data.',
            'Escolha como informar a área: <b>Desenhar no mapa</b> (um clique por vértice; Concluir fecha o desenho; Esc cancela), <b>Colar coordenadas</b> (um vértice por linha, latitude e longitude em graus decimais) ou <b>Carregar arquivo</b> (GeoJSON ou KML com polígono, de até 5 MB).',
            'Leia o resultado no cartão da área: focos dentro, alertas DETER que a cruzam e área marcada pelo índice.',
          ])
          + p('O limite é de 10 áreas por sessão. Recarregar a página apaga todas.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 4
  {
    id: 'fogo', titulo: 'Fogo', quem: completo,
    resumo: 'Focos de calor, lugares em que o fogo voltou, a simulação de avanço e os alertas DETER.',
    secoes: [
      {
        id: 'para-que', titulo: 'Para que serve',
        corpo: (ctx) => p('A tela mostra o fogo detectado por satélite no recorte: quantos focos, de quando, em que satélite, e onde o fogo voltou depois de alguns dias sem foco.')
          + ctx.figura('fogo', 'A tela Fogo: manchete, indicadores e o cartão de focos de calor.'),
      },
      {
        id: 'indicadores', titulo: 'Manchete e indicadores',
        corpo: () => lista([
          'A <b>manchete</b> fica laranja quando há lugares em que o fogo voltou nos últimos 7 dias, ou área com mais focos do que nos 7 dias anteriores.',
          '<b>Focos · dia completo:</b> os focos do último dia inteiro no satélite de referência. Esse satélite passa uma vez por dia e não cobre a área todos os dias; por isso o indicador usa o dia inteiro, e não as últimas 24 horas.',
          '<b>Focos · 7 dias:</b> o mesmo satélite, em 7 dias, com o total de todos os satélites de órbita polar logo abaixo.',
        ]),
      },
      {
        id: 'focos', titulo: 'Focos de calor',
        corpo: () => passos([
          'Escolha o <b>período</b>: 24 h, 72 h, 7 dias, 30 dias ou 60 dias, sempre contados até a hora da coleta.',
          'Escolha os <b>satélites</b>: todos os de órbita polar, ou só o de referência, que é o usado nas séries do INPE.',
          'Se quiser, marque <b>incluir satélites geoestacionários</b>. Eles veem a área a cada poucos minutos, com menos detalhe, e só entram para as últimas 72 horas. Quando nenhum deles registrou foco na área, a opção não muda o mapa.',
          'Leia a contagem: focos no período na caixa do recorte, e quantos caem dentro dos municípios e das áreas que contam.',
          'Abra <b>Por satélite</b> para ver a contagem de cada um. Elas não devem ser somadas.',
        ]) + p('No mapa, o desenho do foco diz a idade: ponto branco cheio até 24 horas, anel branco com miolo escuro até 7 dias e ponto escuro menor nos mais antigos. Clicar em um ponto abre o balão com o satélite, a hora, a potência radiativa quando há, a coordenada e em que município ou área ele conta.'),
      },
      {
        id: 'reincidencia', titulo: 'Reincidência de focos',
        corpo: (ctx) => p('Reincidência é uma célula de cerca de 1 km que teve foco, ficou pelo menos 3 dias inteiros sem nenhum e voltou a ter. O cartão diz quantas células assim existem nos municípios e áreas e em quantas o retorno foi nos 7 dias anteriores à coleta.')
          + ctx.figura('fogo-reincidencia', 'As células de reincidência ligadas no mapa e o balão de uma delas.')
          + passos([
            'Marque <b>mostrar no mapa</b>. As células aparecem como quadrados; as de retorno recente, mais fortes.',
            'A lista traz as 100 de retorno mais recente. Clicar em uma linha leva o mapa à célula.',
            'O balão mostra cada sequência de focos, com as datas, e quantos dias a célula ficou sem foco entre uma e outra.',
          ])
          + aviso('Dias sem foco podem ser céu encoberto ou horário sem passagem de satélite. Sem dado de combate, não se distingue fogo que voltou de fogo contínuo que o satélite não viu.'),
      },
      {
        id: 'simulacao', titulo: 'Simulação de avanço',
        corpo: (ctx) => aviso('A simulação leva o rótulo <b>simulação por IA, não validada</b> no cartão, no resultado e no mapa. O ponto de partida e a previsão de vento e umidade são dados reais. A área desenhada é uma conta geométrica simples: uma elipse calculada só com vento e umidade, sem vegetação, relevo, rios ou estradas. Não serve para orientar decisão em campo.', 'sim')
          + ctx.figura('fogo-simulacao', 'A simulação de avanço a partir de um agrupamento de focos, com a área de 24 e de 48 horas.')
          + passos([
            'Em <b>Ponto de partida</b>, escolha um agrupamento de focos. São os focos de órbita polar das 48 horas antes da coleta que estão a até 1,5 km um do outro; o ponto de partida é o centro do agrupamento.',
            'Em <b>Hora da previsão</b>, escolha uma das horas oferecidas. Vento e umidade passam a vir da previsão da MET Norway para o ponto de previsão mais próximo, e o cartão diz quando ela foi coletada.',
            'Se preferir, mexa em <b>Vento de</b>, <b>Velocidade</b> e <b>Umidade</b>. A partir daí os valores são ajuste manual, e o cartão diz isso.',
            'Clique em <b>Simular</b>. O mapa desenha a área de 24 horas e a de 48 horas, com o rótulo de simulação.',
            'Leia o resultado: taxa de avanço simulada, área e frente em 24 e em 48 horas, aldeias dentro da área de 48 horas e terras indígenas tocadas.',
            '<b>Limpar</b> tira a área do mapa.',
          ]),
      },
      {
        id: 'deter', titulo: 'Alertas DETER',
        corpo: (ctx) => p('A linha <b>Alertas DETER</b> abre os alertas do INPE desde 01/08/2026: cicatriz de incêndio florestal, desmatamento, degradação e corte seletivo.')
          + ctx.figura('fogo-deter', 'A linha "Alertas DETER" aberta, com os alertas no mapa.')
          + lista([
            'O indicador traz o número de alertas e a área, com a data do alerta mais recente.',
            '<b>mostrar no mapa</b> liga os polígonos, coloridos por classe.',
            'A tabela soma alertas e área por classe; a lista traz os 100 mais recentes que contam nos indicadores.',
            'Clicar em um alerta abre o balão com a data, a classe, a área e o sensor.',
          ])
          + p('O DETER é publicado com alguns dias de atraso. A data do alerta mais recente costuma ser anterior à da coleta.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 5
  {
    id: 'queimada', titulo: 'Queimada', quem: completo,
    resumo: 'Imagens de satélite de antes e de depois do fogo e o índice que marca a área queimada.',
    secoes: [
      {
        id: 'para-que', titulo: 'Para que serve',
        corpo: () => p('A tela compara duas imagens do satélite Sentinel-2, uma de antes e uma de depois do fogo, e mostra o índice espectral de queimada calculado a partir delas. O título da tela diz o período das imagens.'),
      },
      {
        id: 'imagem', titulo: 'Imagem no mapa',
        corpo: (ctx) => ctx.figura('queimada-comparar', 'O modo "Comparar" em falsa cor: antes à esquerda da barra, depois à direita.')
          + passos([
            'Escolha <b>Antes</b>, <b>Depois</b> ou <b>Comparar</b>. "Sem imagem" tira a imagem do fundo do mapa.',
            'Escolha a composição: <b>Cor natural</b>, parecida com o que o olho vê, ou <b>Falsa cor</b>, que atravessa melhor a fumaça e mostra a cicatriz de queimada em vermelho escuro.',
            'Em "Comparar", arraste a barra sobre o mapa: antes fica à esquerda, depois à direita. A barra também anda com as setas do teclado.',
          ])
          + p('A etiqueta no pé do mapa diz o satélite, a composição e as datas das cenas que estão na tela.'),
      },
      {
        id: 'indice', titulo: 'Índice no recorte',
        corpo: (ctx) => ctx.figura('queimada-indice', 'O índice de queimada ligado no mapa, com a legenda das classes.')
          + lista([
            'Ao entrar na tela, o índice aparece sobre a imagem. A caixa <b>mostrar o índice no mapa</b> liga e desliga.',
            'As classes vão de moderada-baixa a alta. O cinza marca onde não há dado válido nas duas datas, por nuvem ou sombra.',
            'Os números dizem quanto do recorte foi classificado como queimado e quanto ficou sem dado.',
            'A nota da regra diz como a conta é feita: conta como queimado o pixel com dNBR de 0,27 ou mais, válido nas duas datas, que era vegetação antes e teve foco de calor a até 1 km entre as duas datas.',
          ])
          + aviso('O índice é conta desta página sobre imagens reais. Não foi validado em campo e não é método oficial.'),
      },
      {
        id: 'unidades', titulo: 'Por área crítica e município',
        corpo: () => p('A linha <b>Por área crítica e município</b> abre a tabela com a área queimada em cada unidade. "Da área válida" é a parte da área com dado nas duas datas que foi classificada como queimada. "Sem dado" é a parte da unidade em que o índice não pôde ser calculado.'),
      },
      {
        id: 'cenas', titulo: 'Cenas usadas',
        corpo: () => p('A linha <b>Cenas usadas</b> lista as cenas de cada quadro do satélite, com o identificador e a data, para quem quiser conferir na fonte.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 6
  {
    id: 'territorios', titulo: 'Territórios', quem: completo,
    resumo: 'Terras indígenas, áreas em estudo e aldeias da Funai, com a distância até o foco de calor mais próximo.',
    secoes: [
      {
        id: 'para-que', titulo: 'Para que serve',
        corpo: (ctx) => p('A tela mostra o que a Funai publica para o recorte e mede, para cada item, a distância até o foco de calor mais próximo nas últimas 24 horas e nos últimos 7 dias antes da coleta.')
          + ctx.figura(ctx.r.aldeias === 'completa' ? 'territorios-completa' : 'territorios', 'A tela Territórios: terras indígenas, áreas em estudo e aldeias no mapa.'),
      },
      {
        id: 'origem', titulo: 'Origem do dado',
        corpo: () => p(
          'A página consulta a Funai direto, cada vez que é aberta. O selo no alto da tela diz <b>consultado agora na Funai</b>, com a hora.',
          'Alguns navegadores recusam a conexão com o servidor da Funai. Nesse caso a página usa uma cópia datada que fica guardada com ela, e o selo passa a dizer <b>cópia de</b>, com a data. O botão <b>Consultar a Funai de novo</b> repete a consulta.',
        ),
      },
      {
        id: 'terras', titulo: 'Terras indígenas',
        corpo: () => lista([
          'Cada linha traz o nome, o povo, a área e a fase do processo (regularizada, declarada e outras).',
          '<b>Foco 24 h</b> e <b>Foco 7 dias</b> dizem a distância da borda da terra até o foco mais próximo. Quando o foco caiu dentro do limite, aparece "focos dentro", com a contagem.',
          'A cor segue a regra da Situação: vermelho para foco dentro nas últimas 72 horas, laranja para foco dentro em 7 dias, amarelo sem sinal.',
          'Clicar em uma linha leva o mapa à terra.',
        ]),
      },
      {
        id: 'estudo', titulo: 'Áreas em estudo',
        corpo: () => p('As áreas em estudo aparecem como <b>ponto oficial</b> da Funai. Não há polígono oficial publicado para elas, e a página não desenha limite nenhum. A distância é medida a partir do ponto, e a cor usa o critério das aldeias: foco a até 2 km.'),
      },
      {
        id: 'aldeias', titulo: 'Aldeias',
        corpo: (ctx) => ctx.figura(ctx.r.aldeias === 'completa' ? 'territorios-aldeia-completa' : 'territorios-aldeia', 'O balão de uma aldeia, aberto pela lista.')
          + lista([
            'A lista vem ordenada pela distância até o foco mais próximo nos últimos 7 dias.',
            'A cor: vermelho para foco a até 2 km nas últimas 72 horas, laranja em 7 dias, amarelo sem sinal.',
            ctx.r.aldeias === 'completa'
              ? 'Nesta visão a coordenada aparece completa, como a Funai publica, e a distância com uma casa decimal.'
              : 'Nesta visão a coordenada aparece arredondada a duas casas (cerca de 1 km), o ponto no mapa fica nessa posição arredondada, e a distância vem em quilômetros inteiros.',
            'A caixa <b>mostrar no mapa</b> liga e desliga os pontos. Clicar em uma aldeia abre o balão com o município, a data do cadastro e a coordenada.',
          ])
          + p('A camada de aldeias da Funai não é atualizada com frequência. A nota em "Como é calculado" diz a data do cadastro mais recente.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 7
  {
    id: 'mapa', titulo: 'Mapa e camadas',
    resumo: 'Como mover o mapa, ligar camadas e ler a fonte e a data de cada uma.',
    secoes: [
      {
        id: 'mover', titulo: 'Mover e aproximar',
        corpo: () => lista([
          'Arraste para mover. Use a roda do mouse, os botões <b>+</b> e <b>−</b> ou o gesto de pinça para aproximar.',
          'O mapa não sai muito além do recorte: fora dele não há dado coletado.',
          'A imagem de fundo é do satélite Sentinel-2, de antes do fogo. A etiqueta no pé do mapa diz as datas das cenas.',
        ]),
      },
      {
        id: 'camadas', titulo: 'Painel de camadas',
        corpo: (ctx) => ctx.figura(ctx.completo ? 'mapa-camadas' : 'mapa-camadas-publico', 'O painel de camadas aberto: cada camada com a caixa de ligar, a fonte e a data.')
          + lista([
            'O painel abre recolhido, no alto à direita do mapa, e diz quantas camadas estão ligadas. Clique nele para abrir e de novo para recolher.',
            ctx.completo ? 'Cada tela liga as camadas do seu assunto. Pelo painel você liga ou desliga qualquer uma, em qualquer tela.' : 'Nesta visão ficam no painel a imagem de satélite, os limites, as áreas críticas e as terras indígenas.',
            'Sob o nome de cada camada há um <b>rótulo</b>: "dado real", a fonte e a data do dado mais recente. Camada simulada leva "simulação".',
            'Quando a coleta tem mais de 24 horas, o rótulo acrescenta há quanto tempo foi coletado. Se a coleta de uma fonte falhou, o rótulo diz, e a tela mantém o dado da coleta anterior.',
          ]),
      },
      {
        id: 'tres-blocos', titulo: 'O "?" de cada dado',
        corpo: (ctx) => p('O botão <b>?</b> ao lado de uma camada ou de um indicador abre a explicação daquele dado, sempre em três blocos:') + lista([
          '<b>O que é real:</b> o dado, a fonte e a data da última atualização.',
          '<b>O que é simulação:</b> o que foi calculado ou desenhado pela página.',
          '<b>O que falta para ser real:</b> o que ainda não é dado. Esse bloco some quando tudo já é dado real.',
        ]) + ctx.figura('janela-tres-blocos', 'A explicação de uma camada, em três blocos, com a fonte, o endereço e a licença.')
          + p('Esse "?" é diferente da interrogação do cabeçalho: ele explica um dado; a do cabeçalho abre este manual na tela em que você está.'),
      },
      {
        id: 'legenda', titulo: 'Legenda e balões',
        corpo: () => lista([
          'A legenda, no alto do mapa, lista só o que está ligado naquele momento.',
          'Clicar em um ponto ou polígono abre um balão com os dados daquele item.',
          'Os nomes das áreas críticas ficam sempre no mapa. O do Chapadão diz "faixa de referência, não oficial".',
        ]),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 8
  {
    id: 'governanca', titulo: 'Governança e perfis', quem: completo,
    resumo: 'Quem vê o quê, as travas previstas e a trilha das ações desta sessão. Abre por Menu → Governança.',
    secoes: [
      {
        id: 'perfil', titulo: 'Perfil e o que cada um vê',
        corpo: (ctx) => ctx.figura('governanca', 'A tela Governança: o perfil em uso e a tabela do que cada perfil vê.')
          + lista([
            'O cartão <b>Perfil</b> diz com que perfil você entrou e, se for o caso, que visão está na tela.',
            'A tabela <b>O que cada perfil vê</b> compara os quatro perfis: mapa e listas, aldeias, boletim e inserção de área. A linha da visão em uso fica destacada.',
            '"Contagens por área" é a visão que traz só a tela Situação, com a cor e os números por área e por município.',
          ]),
      },
      {
        id: 'ver-como', titulo: 'Ver como outro perfil', quem: (ctx) => ctx.troca,
        corpo: () => passos([
          'No cabeçalho, abra o seletor <b>ver como</b> e escolha um perfil.',
          'A tela inteira passa a mostrar o que aquele perfil vê: telas, camadas, coordenada das aldeias, boletim e também este manual.',
          'Um aviso confirma a troca, e ela fica registrada na trilha, com a hora e o perfil.',
          'Para voltar, escolha de novo o seu perfil no seletor.',
        ]),
      },
      {
        id: 'care', titulo: 'Princípios CARE',
        corpo: () => p('Os princípios CARE, da Global Indigenous Data Alliance, tratam da governança de dados de povos indígenas: benefício coletivo, autoridade de controle, responsabilidade e ética. Eles servem de referência para as regras desta tela.'),
      },
      {
        id: 'travas', titulo: 'Travas',
        corpo: () => aviso('As travas levam o rótulo <b>simulação</b>. São interruptores de tela: mostram os controles previstos, mas não bloqueiam nem retêm nada nesta versão.', 'sim')
          + p('Cada interruptor pode ser ligado e desligado, e cada mudança gera uma linha na trilha dizendo que é simulação. O botão <b>?</b> ao lado do título explica o que falta para as travas serem reais.'),
      },
      {
        id: 'trilha', titulo: 'Trilha de auditoria',
        corpo: (ctx) => ctx.figura('governanca-trilha', 'As travas e a trilha de auditoria da sessão.')
          + lista([
            'Cada ação na tela gera uma linha: a hora, o perfil que agia e o que foi feito (troca de tela, camada ligada, área aberta, boletim, manual).',
            'A linha mais recente fica no alto.',
            'A trilha vale enquanto a página estiver aberta. Recarregar a página começa uma trilha nova.',
          ]),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 9
  {
    id: 'fontes', titulo: 'Fontes, datas e licenças',
    resumo: 'De onde vem cada dado, sob que licença, e como ler as datas.',
    secoes: [
      {
        id: 'janela', titulo: 'A janela de fontes',
        corpo: (ctx) => p('<b>Menu → Fontes e licenças</b>, ou um clique no selo da coleta, abre a tabela com uma linha por camada: fonte, licença, data do dado mais recente e data em que foi coletado.')
          + ctx.figura('fontes', 'A janela "Fontes e licenças".')
          + p('Se a última coleta de uma fonte falhou, a linha dela traz o aviso "última coleta falhou", e a tela continua com os dados da coleta anterior.'),
      },
      {
        id: 'tipos', titulo: 'Real, conta, simulação e não oficial',
        corpo: (ctx) => lista([
          '<b>Dado real:</b> embargos e situação dos termos (Ibama), focos e alertas DETER (INPE), terras, áreas em estudo e aldeias (Funai), limites (IBGE, MMA, Incra, ICMBio), imagens (Sentinel-2).',
          '<b>Conta desta página:</b> a cor da Situação, o cruzamento de embargos com focos e alertas, a reincidência, o índice de queimada e a cobertura do embargo.',
          ctx.completo ? '<b>Simulação:</b> a área da simulação de avanço e as travas da Governança.' : null,
          '<b>Não oficial:</b> a faixa do Chapadão na PA-370, desenhada pela página por falta de limite oficial publicado.',
        ]),
      },
      {
        id: 'horas', titulo: 'Horas e fusos',
        corpo: () => p('Todas as horas da tela estão no horário de Brasília. Os períodos (24 horas, 72 horas, 7 dias) são contados para trás a partir da hora da coleta.'),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 10
  {
    id: 'celular', titulo: 'No celular',
    resumo: 'Em tela estreita a lista vem primeiro e o mapa abre por um botão.',
    secoes: [
      {
        id: 'lista-mapa', titulo: 'Lista e mapa',
        corpo: (ctx) => ctx.figura(ctx.completo ? ['celular-lista', 'celular-mapa'] : ['celular-publico-lista', 'celular-publico-mapa'], 'A tela Situação no celular: a lista e o mapa.')
          + lista([
            'O botão <b>Lista | Mapa</b>, logo abaixo do cabeçalho, alterna entre a coluna de conteúdo e o mapa.',
            'A página abre na lista. Ao clicar em algo que leva a um lugar (um termo, uma célula, uma terra), ela passa sozinha para o mapa.',
            ctx.completo ? 'A navegação entre as telas fica na base da tela.' : null,
            'O manual ocupa a tela inteira, e o índice vira uma caixa de escolha no alto.',
          ]),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------ 11
  {
    id: 'limites', titulo: 'O que o painel não diz',
    resumo: 'Os limites dos dados e das contas, para não ler na tela mais do que ela mostra.',
    secoes: [
      {
        id: 'focos', titulo: 'Sobre os focos',
        corpo: () => lista([
          'Um foco é calor detectado por um sensor, com incerteza de posição do tamanho do pixel (375 m a 1 km).',
          'As contagens por satélite não se somam: o mesmo fogo é visto por mais de um.',
          'Ausência de foco não prova ausência de fogo. Nuvem, fumaça densa e horário sem passagem de satélite escondem o fogo.',
        ]),
      },
      {
        id: 'embargos', titulo: 'Sobre embargos e autoria',
        corpo: () => lista([
          'Foco ou cicatriz dentro de área embargada descreve onde o calor ou a queima foram detectados. Não aponta responsáveis.',
          'O painel não lê nem mostra nome, CPF ou CNPJ das bases de embargo.',
          'A situação do termo (vigente, desembargado, cancelado) vem da tabela do Ibama, atualizada uma vez por dia. Termo recém-lavrado pode ainda não constar.',
        ]),
      },
      {
        id: 'contas', titulo: 'Sobre as contas da página',
        corpo: (ctx) => lista([
          'A cor da Situação resulta de limiares escolhidos por esta página. Não é classificação oficial de risco.',
          'O índice de queimada não foi validado em campo. Onde há nuvem nas imagens, ele não existe.',
          ctx.completo ? 'A simulação de avanço não é validada. Não considera vegetação, relevo, rios nem estradas.' : null,
          'A faixa do Chapadão não é limite oficial.',
        ]),
      },
    ],
  },
];
