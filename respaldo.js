// Copia de seguridad: baja todos los datos a un Excel (hojas legibles + una hoja "_respaldo" con los datos exactos)
// y los vuelve a cargar desde ese mismo archivo. Lo que se cargó después de la copia no se borra.
const COLECCIONES = [
  ['presupuestosTest', 'Presupuestos'], ['planilla', 'Pedidos'], ['clientes', 'Clientes'], ['produccion', 'Producción'],
  ['ordenes', 'Órdenes de trabajo'], ['fletes', 'Flete'], ['entregas', 'Entregas'], ['horas', 'Horas'], ['presupuestos', 'Presupuestos viejos'], ['config', 'Configuración'],
];
const HOJA = '_respaldo', TROZO = 30000;

let cargandoXLSX = null;
function xlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return cargandoXLSX ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX); s.onerror = () => { cargandoXLSX = null; no(new Error('No se pudo cargar el lector de Excel (¿sin internet?)')); };
    document.head.appendChild(s);
  });
}

// Fechas de Firebase ↔ texto
const aPlano = v => {
  if (v && typeof v === 'object') {
    if (typeof v.toMillis === 'function' && 'seconds' in v) return { __ts: v.toMillis() };
    if (Array.isArray(v)) return v.map(aPlano);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aPlano(x)]));
  }
  return v;
};
const dePlano = (v, fb) => {
  if (v && typeof v === 'object') {
    if (Object.keys(v).length === 1 && typeof v.__ts === 'number') return fb.Timestamp ? fb.Timestamp.fromMillis(v.__ts) : new Date(v.__ts);
    if (Array.isArray(v)) return v.map(x => dePlano(x, fb));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dePlano(x, fb)]));
  }
  return v;
};
const fechaAR = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v;
const celda = v => {
  if (v == null) return '';
  if (typeof v === 'string') return fechaAR(v);
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') {
    if ('__ts' in v) return new Date(v.__ts).toLocaleString('es-AR');
    const t = JSON.stringify(v); return t.length > 300 ? t.slice(0, 297) + '…' : t;
  }
  return v;
};

// Hojas legibles: columnas claras para lo más usado; el resto, genérico
function filasLegibles(nombre, docs) {
  if (nombre === 'presupuestosTest') return docs.map(d => ({
    'N°': d.numero, Fecha: fechaAR(d.fecha), Cliente: d.cliente, Trabajo: d.trabajo, Estado: d.estado || 'Pendiente',
    Cantidades: (d.resumen || []).map(x => x.cant).join(' / '), 'Total c/IVA': (d.resumen || []).map(x => Math.round(x.total || 0)).join(' / '),
  }));
  if (nombre === 'ordenes') return docs.map(d => ({ 'OT N°': d.numero, Fecha: fechaAR(d.fecha), Entrega: fechaAR(d.entrega), Cliente: d.cliente, Trabajo: d.trabajo, 'Presupuesto N°': d.presupuestoNumero, Cantidad: d.cantidad }));
  const claves = [...new Set(docs.flatMap(d => Object.keys(d)))].filter(k => !['id', 'html', 'snapshot'].includes(k));
  const titulo = k => k.charAt(0).toUpperCase() + k.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase());
  return docs.map(d => Object.fromEntries(claves.map(k => [titulo(k), celda(d[k])])));
}

export async function exportarRespaldo(info, aviso = () => {}) {
  const { fb, db, user } = info;
  aviso('Leyendo los datos…');
  const X = await xlsx();
  const wb = X.utils.book_new(), crudo = [['coleccion', 'id', 'parte', 'datos']], cuenta = {};
  for (const [nombre, titulo] of COLECCIONES) {
    let snap;
    try { snap = await fb.getDocs(fb.collection(db, 'usuarios', user.uid, nombre)); } catch (e) { continue; }
    const docs = snap.docs.map(d => ({ id: d.id, ...aPlano(d.data()) }));
    cuenta[titulo] = docs.length;
    if (!docs.length) continue;
    for (const d of docs) {
      const { id, ...datos } = d, txt = JSON.stringify(datos);
      for (let i = 0, p = 0; i < txt.length || p === 0; i += TROZO, p++) crudo.push([nombre, id, p, txt.slice(i, i + TROZO)]);
    }
    if (nombre !== 'config') X.utils.book_append_sheet(wb, X.utils.json_to_sheet(filasLegibles(nombre, docs)), titulo.slice(0, 31));
  }
  const hoja = X.utils.aoa_to_sheet(crudo);
  X.utils.book_append_sheet(wb, hoja, HOJA);
  const f = new Date(), fecha = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
  X.writeFile(wb, `Pliego copia de seguridad ${fecha}.xlsx`);
  return cuenta;
}

// Lee el Excel y devuelve qué tiene, sin cambiar nada todavía
export async function leerRespaldo(file) {
  const X = await xlsx();
  const wb = X.read(await file.arrayBuffer(), { type: 'array' });
  const h = wb.Sheets[HOJA];
  if (!h) throw new Error('Este archivo no es una copia de seguridad de Pliego (no tiene la hoja "_respaldo").');
  const filas = X.utils.sheet_to_json(h, { header: 1 }).slice(1);
  const partes = new Map();
  for (const [col, id, parte, txt] of filas) {
    if (!col || !id) continue;
    const k = col + '\u0000' + id;
    if (!partes.has(k)) partes.set(k, []);
    partes.get(k)[+parte || 0] = String(txt ?? '');
  }
  const docs = [];
  for (const [k, ps] of partes) {
    const [col, id] = k.split('\u0000');
    if (!COLECCIONES.some(([n]) => n === col)) continue;
    docs.push({ col, id, datos: JSON.parse(ps.join('')) });
  }
  const resumen = {};
  for (const d of docs) { const t = COLECCIONES.find(([n]) => n === d.col)[1]; resumen[t] = (resumen[t] || 0) + 1; }
  return { docs, resumen };
}

export async function restaurarRespaldo(info, docs, aviso = () => {}) {
  const { fb, db, user } = info;
  for (let i = 0; i < docs.length; i += 400) {
    const lote = fb.writeBatch(db);
    for (const d of docs.slice(i, i + 400)) lote.set(fb.doc(db, 'usuarios', user.uid, d.col, d.id), dePlano(d.datos, fb));
    await lote.commit();
    aviso(`Restaurando… ${Math.min(i + 400, docs.length)} de ${docs.length}`);
  }
}
