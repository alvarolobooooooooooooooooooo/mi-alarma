/* «Mantener para hablar» (BloK): el micrófono del celular → A-law (G.711) de 8 kHz, lo que toca la bocina de la Tapo.
   Corre en el hilo de audio del navegador (AudioWorklet). Junta trozos de 80 ms (640 bytes) y los manda a app.js,
   que los publica a la PC por MQTT. Al soltar el botón, app.js manda 'fin' y aquí se entrega lo que quedaba.
   80 ms (antes 200): la voz sale antes del celular (2026-12-09) y son 2 trozos justos de la PC (bocina.CHUNK). */

const TROZO = 640; // 80 ms a 8 kHz
const FINES = [0x1F, 0x3F, 0x7F, 0xFF, 0x1FF, 0x3FF, 0x7FF, 0xFFF];

// float -1..1 → A-law: el g711.c de Sun, igual que lin2alaw de la PC (bocina.py)
function alaw(x) {
  let pcm = (Math.max(-1, Math.min(1, x)) * 32767) | 0;
  pcm >>= 3;
  let mask = 0xD5;
  if (pcm < 0) { mask = 0x55; pcm = -pcm - 1; }
  let seg = 0;
  while (seg < 8 && pcm > FINES[seg]) seg++;
  if (seg >= 8) return 0x7F ^ mask;
  const aval = (seg << 4) | (seg < 2 ? (pcm >> 1) & 0x0F : (pcm >> seg) & 0x0F);
  return aval ^ mask;
}

class BlokHablar extends AudioWorkletProcessor {
  constructor() {
    super();
    // Si el navegador no abrió el audio a 8 kHz (sampleRate es el del contexto), se baja promediando: un filtro
    // simple contra el «aliasing» que alcanza para la voz
    this.paso = sampleRate / 8000;
    this.pos = 0;
    this.suma = 0;
    this.cuantos = 0;
    this.buf = new Uint8Array(TROZO);
    this.k = 0;
    this.port.onmessage = (e) => {
      if (e.data !== 'fin') return;
      this.port.postMessage({ audio: this.buf.slice(0, this.k), fin: true });
      this.k = 0;
    };
  }

  process(entradas) {
    const canal = entradas[0] && entradas[0][0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      this.suma += canal[i];
      this.cuantos += 1;
      this.pos += 1;
      if (this.pos < this.paso) continue;
      this.pos -= this.paso;
      this.buf[this.k++] = alaw(this.suma / this.cuantos);
      this.suma = 0;
      this.cuantos = 0;
      if (this.k === TROZO) {
        this.port.postMessage({ audio: this.buf });
        this.buf = new Uint8Array(TROZO);
        this.k = 0;
      }
    }
    return true;
  }
}

registerProcessor('blok-hablar', BlokHablar);
