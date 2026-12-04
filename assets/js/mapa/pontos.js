// Camada de pontos desenhada em canvas, para dezenas de milhares de focos.
// Cada ponto: { lat, lon, cor, ... }. O clique devolve o ponto mais próximo pelo evento "ponto".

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
    return z < 9 ? 1.5 : z < 10.5 ? 2.2 : z < 12 ? 3.2 : z < 14 ? 4.5 : 6;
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
    const contorno = r >= 3.2;
    g.lineWidth = 0.8;
    g.strokeStyle = 'rgba(20,14,6,.9)';
    let corAtual = null;
    for (const p of this._pontos) {
      if (p.lat < sul || p.lat > norte || p.lon < oeste || p.lon > leste) continue;
      const q = mapa.latLngToContainerPoint([p.lat, p.lon]);
      if (p.cor !== corAtual) { g.fillStyle = corAtual = p.cor; }
      if (r < 2) g.fillRect(q.x - r, q.y - r, 2 * r, 2 * r);
      else {
        g.beginPath(); g.arc(q.x, q.y, r, 0, 6.2832); g.fill();
        if (contorno) g.stroke();
      }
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
