/* Apagón · transporte compartido entre la tele y los celulares (MQTT con brokers públicos, igual que Sala TV). */
window.AP = {
  BROKERS: [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://mqtt.eclipseprojects.io:443/mqtt'
  ],
  COLORES: [
    { n: 'Roja', hex: '#ff4650', rgb: [255, 70, 80] },
    { n: 'Azul', hex: '#4673ff', rgb: [70, 115, 255] },
    { n: 'Amarilla', hex: '#ffd75a', rgb: [255, 215, 90] },
    { n: 'Verde', hex: '#5aff96', rgb: [90, 255, 150] }
  ],
  LETRAS: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  topico(code, k) { return 'apagon/v1/' + code + '/' + k; },
  codigoValido(c) { return /^[0-2][A-Z2-9]{5}$/.test(c); },
  conectar(idx) {
    return new Promise((res, rej) => {
      if (!window.mqtt) { rej(new Error('sin mqtt')); return; }
      const c = mqtt.connect(AP.BROKERS[idx], {
        clientId: 'ap_' + Math.random().toString(36).slice(2, 12),
        clean: true, connectTimeout: 7000, reconnectPeriod: 2500, keepalive: 30
      });
      const t = setTimeout(() => { try { c.end(true); } catch (e) {} rej(new Error('timeout')); }, 8000);
      c.once('connect', () => { clearTimeout(t); res(c); });
    });
  },
  json(buf) { try { return JSON.parse(String(buf)); } catch (e) { return null; } },
  limpiar(v, max) { return String(v || '').replace(/[<>&"'`]/g, '').trim().slice(0, max); }
};
