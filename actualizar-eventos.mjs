// Actualiza eventos-cali.json leyendo la agenda de ViveCali (una vez al día).
// Guarda solo datos básicos (título, fecha, lugar, precio) y el enlace a la fuente.
// Si algo falla, NO toca el archivo: la app sigue mostrando los últimos datos buenos.
import { readFile, writeFile } from 'node:fs/promises';

const API = process.env.EVENTS_API_URL || 'https://www.vivecali.com/wp-json/tribe/events/v1/events';
const UA = 'GuiaLocalBot/1.0 (app Guia Local, una consulta al dia)';
const OUT = 'eventos-cali.json';
const MANUAL = 'eventos-manuales.json';
const MAX_PAGES = 10;

const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10); // fecha en Colombia

const decode = (s = '') =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
   .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
   .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

export function mapEvent(e) {
  const ini = (e.start_date || '').slice(0, 10) || null;
  const fin = (e.end_date || '').slice(0, 10) || ini;
  const hora = e.all_day ? 'Todo el día' : (e.start_date || '').slice(11, 16) || null;
  const precio = decode(e.cost || '') || null;
  return {
    id: 'vc-' + e.id,
    titulo: decode(e.title),
    fecha_inicio: ini,
    fecha_fin: fin,
    hora,
    lugar: decode(e.venue?.venue || '') || null,
    ciudad: decode(e.venue?.city || '') || 'Cali',
    categoria: decode(e.categories?.[0]?.name || '') || 'Evento',
    precio,
    gratis: precio ? /gratis|libre|free/i.test(precio) : false,
    enlace: e.url,
    fuente: 'ViveCali',
    patrocinado: false,
    capturado: hoy,
  };
}

async function traerTodo() {
  let url = `${API}?per_page=50`;
  const eventos = [];
  for (let i = 0; i < MAX_PAGES && url; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`La agenda respondió ${res.status} en ${url}`);
    const data = await res.json();
    if (!Array.isArray(data.events)) throw new Error('La respuesta no trae la lista "events"');
    eventos.push(...data.events.map(mapEvent));
    url = data.next_rest_url || null;
    if (url) await new Promise((r) => setTimeout(r, 1000)); // pausa de cortesía
  }
  return eventos;
}

async function leer(ruta, defecto) {
  try { return JSON.parse(await readFile(ruta, 'utf8')); } catch { return defecto; }
}

const auto = await traerTodo();
if (auto.length === 0) throw new Error('La agenda vino vacía; no se actualiza nada.');

const manuales = (await leer(MANUAL, { eventos: [] })).eventos || [];
const vigentes = [...auto, ...manuales]
  .filter((e) => (e.fecha_fin || e.fecha_inicio || '9999-12-31') >= hoy)
  .sort((a, b) => (a.fecha_inicio || '9999').localeCompare(b.fecha_inicio || '9999') ||
                  (a.hora || '').localeCompare(b.hora || ''));

const anterior = await leer(OUT, { eventos: [], fuentes: {} });
if (JSON.stringify(anterior.eventos) === JSON.stringify(vigentes)) {
  console.log('Sin cambios.');
} else {
  await writeFile(OUT, JSON.stringify({
    actualizado: hoy,
    nota: 'Datos básicos con enlace a la fuente. Fotos y textos pertenecen a cada fuente.',
    fuentes: { ViveCali: 'https://www.vivecali.com', Tuboleta: 'https://tuboleta.com' },
    eventos: vigentes,
  }, null, 2) + '\n');
  console.log(`Actualizado: ${vigentes.length} eventos.`);
}
