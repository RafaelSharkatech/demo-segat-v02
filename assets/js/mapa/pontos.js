// Camada de pontos desenhada em canvas, para dezenas de milhares de focos.
// Cada ponto: { lat, lon, cor, borda, larg, k, ordem, ... }. O clique devolve o ponto mais próximo pelo evento "ponto".
// Todo ponto é opaco e leva contorno: claro com contorno escuro, ou escuro com anel claro e halo escuro,
// para aparecer tanto sobre floresta quanto sobre nuvem ou solo claro.

const L = window.L;

export const CamadaPontos = L.Layer.extend({
  initialize(opcoes = {}) {
    this._pontos = [];
    this._painel = opcoes.painel || 'overlayPane';
  },

  onAdd(mapa) {
    this._mapa = mapa;
    this._canvas = L.DomUtil.create('canvas', 'pontos leaflet-zoom-hide', mapa.getPane(this._painel));
    mapa.on('moveend zoomend resize', this._desenhar, this);
    this._desenhar();
  },

  onRemove(mapa) {
    mapa.off('moveend zoomend resize', this._desenhar, this);
    this._canvas.remove();
    this._canvas = null;
  },

  definir(pontos) {
    this._pontos = pontos;
    if (this._canvas) this._desenhar();
    return this;
  },

  _raio() {
    const z = this._mapa.getZoom();
    return z < 9 ? 2.1 : z < 10.5 ? 2.7 : z < 12 ? 3.5 : z < 14 ? 4.7 : 6;
  },

  _desenhar() {
    const mapa = this._mapa, c = this._canvas;
    if (!c) return;
    const tam = mapa.getSize(), dpr = window.devicePixelRatio || 1;
    c.width = tam.x * dpr; c.height = tam.y * dpr;
    c.style.width = `${tam.x}px`; c.style.height = `${tam.y}px`;
    L.DomUtil.setPosition(c, mapa.containerPointToLayerPoint([0, 0]));
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const b = mapa.getBounds().pad(0.03);
    const sul = b.getSouth(), norte = b.getNorth(), oeste = b.getWest(), leste = b.getEast();
    const r = this._raio();
    // um traçado por estilo: os mais antigos primeiro, os mais recentes por cima
    const ESCURO = 'rgba(16,12,6,.95)';
    const grupos = new Map();
    for (const p of this._pontos) {
      if (p.lat < sul || p.lat > norte || p.lon < oeste || p.lon > leste) continue;
      const chave = `${p.ordem || 0}|${p.cor}|${p.borda || ''}|${p.larg || ''}|${p.k || ''}`;
      let gr = grupos.get(chave);
      if (!gr) grupos.set(chave, gr = { p, lista: [] });
      gr.lista.push(mapa.latLngToContainerPoint([p.lat, p.lon]));
    }
    for (const { p, lista } of [...grupos.values()].sort((a, b) => (a.p.ordem || 0) - (b.p.ordem || 0))) {
      const rr = r * (p.k || 1), larg = p.larg || 1;
      g.beginPath();
      for (const q of lista) { g.moveTo(q.x + rr, q.y); g.arc(q.x, q.y, rr, 0, 6.2832); }
      if (p.borda) { g.lineWidth = larg + 1.6; g.strokeStyle = ESCURO; g.stroke(); } // halo escuro por fora do anel claro
      g.fillStyle = p.cor; g.fill();
      g.lineWidth = larg; g.strokeStyle = p.borda || ESCURO; g.stroke();
    }
  },

  /** Ponto mais próximo de uma posição do mapa, dentro de uma tolerância em pixels. */
  maisProximo(latlng, tolerancia = 9) {
    if (!this._canvas) return null;
    const mapa = this._mapa;
    const alvo = mapa.latLngToContainerPoint(latlng);
    const grausPorPx = 360 / (256 * 2 ** mapa.getZoom());
    const folga = grausPorPx * tolerancia * 1.5;
    let melhor = null, menor = tolerancia * tolerancia;
    for (let i = this._pontos.length - 1; i >= 0; i--) {
      const p = this._pontos[i];
      if (Math.abs(p.lat - latlng.lat) > folga || Math.abs(p.lon - latlng.lng) > folga) continue;
      const q = mapa.latLngToContainerPoint([p.lat, p.lon]);
      const d = (q.x - alvo.x) ** 2 + (q.y - alvo.y) ** 2;
      if (d < menor) { menor = d; melhor = p; }
    }
    return melhor;
  },
});
