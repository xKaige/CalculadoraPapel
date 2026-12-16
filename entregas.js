// Pestaña "Entregas": registro de mercadería que llega en distintos viajes (cajas × envases por caja).
// Se eligen varios ítems, se ve la suma y se cierran juntos como entregados.
// Firebase: usuarios/{uid}/entregas (un documento por ítem).
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = v => Number(v || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 });
const num = v => { let s = String(v ?? '').trim().replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; };
const fechaTxt = f => f ? f.split('-').reverse().join('/') : '';
const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const total = x => Math.round(num(x.cajas) * num(x.porCaja));
const sinT = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

let FB = null, usuario = null, dejar = null;
let items = [], editando = null, elegidos = new Set(), vista = localStorage.getItem('pliego-entregas-vista') || 'pendientes';

const sec = $('entregas');
sec.innerHTML = `
  <div class="aviso" id="enAviso"><span id="enAvisoTxt">Cargando…</span></div>
  <div id="enApp" hidden>
    <h2 class="sec" id="enTitulo">Cargar lo que llegó</h2>
    <form id="enForm" class="grid" autocomplete="off">
      <div class="full"><label for="enTrabajo">Trabajo</label><input id="enTrabajo" list="enTrabajos" required placeholder="Ej. Estuche jarabe 120 ml" style="padding-right:12px"><datalist id="enTrabajos"></datalist></div>
      <div><label for="enCajas">Cajas</label><div class="field"><input id="enCajas" inputmode="numeric" required placeholder="12"><span class="unit">cajas</span></div></div>
      <div><label for="enPorCaja">Envases por caja</label><div class="field"><input id="enPorCaja" inputmode="numeric" required placeholder="500"><span class="unit">c/u</span></div></div>
      <div><label for="enFecha">Fecha</label><input id="enFecha" type="date" required></div>
      <div><label for="enNota">Nota <small class="estado">(opcional)</small></label><input id="enNota" placeholder="Ej. 2° viaje, camioneta" style="padding-right:12px"></div>
      <div class="full en-calc" id="enCalc"></div>
      <div class="full actions" style="margin:0">
        <button type="submit" class="btn primary" id="enGuardar">Agregar</button>
        <button type="button" class="btn" id="enCancelar" hidden>Cancelar</button>
        <button type="button" class="btn danger" id="enBorrar" hidden>Borrar</button>
        <span class="estado" id="enMsg" aria-live="polite"></span>
      </div>
    </form>

    <div class="fl-cab">
      <h2 class="sec" style="margin:0">Mercadería</h2>
      <div class="mode fl-filtro" role="group" id="enVista" aria-label="Qué ver">
        <button type="button" data-v="pendientes" aria-pressed="true">Por entregar</button><button type="button" data-v="entregados" aria-pressed="false">Entregados<span class="en-falta" id="enFaltaN" hidden></span></button>
      </div>
    </div>
    <div class="ts-tabla-box" id="enLista"></div>
    <div class="en-sel" id="enSel" hidden></div>
    <div class="en-res" id="enRes"></div>
  </div>`;

function aviso(t) { $('enAviso').hidden = false; $('enAvisoTxt').innerHTML = t; $('enApp').hidden = true; }
const col = () => FB.fb.collection(FB.db, 'usuarios', usuario.uid, 'entregas');
const msg = t => { $('enMsg').textContent = t; if (t) setTimeout(() => { if ($('enMsg').textContent === t) $('enMsg').textContent = ''; }, 3500); };

function filaItem(x, conCheck) {
  const [, mes, dia] = (x.fecha || '--').split('-');
  return `<div class="fl-item en-item tsr${editando === x.id ? ' editando' : ''}${elegidos.has(x.id) ? ' elegido' : ''}" data-id="${x.id}" tabindex="0" role="button" title="Tocá para editar">
    ${conCheck ? `<label class="en-chk" title="Elegir para entregar"><input type="checkbox" data-elegir ${elegidos.has(x.id) ? 'checked' : ''} aria-label="Elegir"></label>` : ''}
    <div class="fl-cal"><span class="fl-cal-d">${x.fecha ? DIAS[new Date(x.fecha + 'T12:00:00').getDay()] : ''}</span><b>${+dia || ''}</b><span class="fl-cal-m">${MESES[+mes - 1] || ''}</span></div>
    <div class="fl-mid">
      <div class="en-trab">${esc(x.trabajo)}</div>
      <div class="en-cuenta">${n0(x.cajas)} caja${num(x.cajas) === 1 ? '' : 's'} × ${n0(x.porCaja)}${x.nota ? ` <span class="fl-detalle" style="display:inline">· ${esc(x.nota)}</span>` : ''}</div>
    </div>
    <div class="fl-der"><span class="fl-horas">${n0(total(x))}</span><span class="en-u">envases</span></div>
  </div>`;
}

function pintar() {
  document.querySelectorAll('#enVista button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === vista));
  const faltan = new Set(items.filter(x => x.entregado && !x.remitido).map(x => x.lote || x.id)).size;
  $('enFaltaN').hidden = !faltan; $('enFaltaN').textContent = faltan; $('enFaltaN').title = `${faltan} entrega${faltan === 1 ? '' : 's'} sin remitir`;
  $('enTrabajos').innerHTML = [...new Set(items.map(x => x.trabajo).filter(Boolean))].map(t => `<option value="${esc(t)}">`).join('');
  if (vista === 'pendientes') {
    const l = items.filter(x => !x.entregado);
    elegidos = new Set([...elegidos].filter(id => l.some(x => x.id === id)));
    $('enLista').innerHTML = l.length
      ? `<div class="en-todos"><label><input type="checkbox" id="enTodos" ${l.length && l.every(x => elegidos.has(x.id)) ? 'checked' : ''}> Elegir todos</label></div><div class="fl-lista">${l.map(x => filaItem(x, true)).join('')}</div>`
      : `<div class="pl-vacio">${items.length ? 'No hay mercadería por entregar.' : 'Todavía no cargaste nada. Completá el formulario de arriba cada vez que llega un viaje.'}</div>`;
    // Selección
    const sel = l.filter(x => elegidos.has(x.id));
    $('enSel').hidden = !sel.length;
    if (sel.length) {
      const cajas = sel.reduce((a, x) => a + num(x.cajas), 0), env = sel.reduce((a, x) => a + total(x), 0);
      $('enSel').innerHTML = `<div><b>${sel.length} ítem${sel.length === 1 ? '' : 's'} elegido${sel.length === 1 ? '' : 's'}</b> · ${n0(cajas)} cajas · <b class="en-big">${n0(env)} envases</b></div>
        <div class="actions" style="margin:0"><input id="enRemitoSel" placeholder="N° de remito (opcional)" aria-label="Número de remito" class="en-remito-in"><button type="button" class="btn primary" id="enEntregar">Cerrar como entregado</button><button type="button" class="btn small" id="enLimpiarSel">Quitar selección</button></div>`;
    }
    // Totales por trabajo de lo pendiente
    const porT = {};
    for (const x of l) { const k = x.trabajo || '—'; porT[k] ||= { cajas: 0, env: 0, n: 0 }; porT[k].cajas += num(x.cajas); porT[k].env += total(x); porT[k].n++; }
    const ks = Object.keys(porT).sort((a, b) => a.localeCompare(b));
    $('enRes').innerHTML = ks.length ? `<h3 class="pr-group">Por entregar, por trabajo</h3><div class="en-tot">${ks.map(k => `<div><span>${esc(k)}</span><span class="estado">${porT[k].n} viaje${porT[k].n === 1 ? '' : 's'} · ${n0(porT[k].cajas)} cajas</span><b>${n0(porT[k].env)}</b></div>`).join('')}
      ${ks.length > 1 ? `<div class="en-tot-g"><span>Total</span><span class="estado">${n0(l.reduce((a, x) => a + num(x.cajas), 0))} cajas</span><b>${n0(l.reduce((a, x) => a + total(x), 0))}</b></div>` : ''}</div>` : '';
  } else {
    // Entregados: agrupados por cierre
    $('enSel').hidden = true;
    const l = items.filter(x => x.entregado), lotes = {};
    for (const x of l) (lotes[x.lote || x.id] ||= []).push(x);
    // primero las que faltan remitir, después las más nuevas
    const orden = Object.values(lotes).sort((a, b) => (!!a[0].remitido - !!b[0].remitido) || (b[0].entregadoEl || '').localeCompare(a[0].entregadoEl || ''));
    $('enLista').innerHTML = orden.length ? orden.map(g => {
      const cajas = g.reduce((a, x) => a + num(x.cajas), 0), env = g.reduce((a, x) => a + total(x), 0);
      const L = esc(g[0].lote || g[0].id), rem = g[0].remitido;
      return `<div class="en-lote${rem ? ' remitido' : ''}"><div class="en-lote-cab"><b>Entregado el ${fechaTxt(g[0].entregadoEl)}</b><span>${g.length} ítem${g.length === 1 ? '' : 's'} · ${n0(cajas)} cajas · <b>${n0(env)} envases</b></span><button type="button" class="btn small" data-reabrir="${L}">Volver a "por entregar"</button></div>
        <div class="en-remito">${rem
          ? `<span class="en-pill ok">✓ Remitido${g[0].remito ? ' · N° ' + esc(g[0].remito) : ''}</span><button type="button" class="btn small" data-desremitir="${L}">Quitar</button>`
          : `<span class="en-pill falta">Falta remitir</span><input class="en-remito-in" data-remito-in="${L}" placeholder="N° de remito (opcional)" aria-label="Número de remito"><button type="button" class="btn small primary" data-remitir="${L}">Marcar remitido</button>`}</div>
        <div class="fl-lista">${g.map(x => filaItem(x, false)).join('')}</div></div>`;
    }).join('') : '<div class="pl-vacio">Todavía no cerraste ninguna entrega.</div>';
    $('enRes').innerHTML = '';
  }
}
function calcForm() {
  const c = num($('enCajas').value), p = num($('enPorCaja').value);
  $('enCalc').innerHTML = c > 0 && p > 0 ? `${n0(c)} cajas × ${n0(p)} = <b>${n0(Math.round(c * p))} envases</b>` : '';
}
function limpiar() {
  editando = null; const f = $('enFecha').value, t = $('enTrabajo').value, p = $('enPorCaja').value;
  $('enForm').reset(); $('enFecha').value = f || hoyISO();
  $('enTitulo').textContent = 'Cargar lo que llegó'; $('enGuardar').textContent = 'Agregar';
  $('enCancelar').hidden = $('enBorrar').hidden = true; calcForm(); pintar();
  return { t, p };
}

$('enForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!usuario) return;
  const d = { trabajo: $('enTrabajo').value.trim(), cajas: Math.round(num($('enCajas').value)), porCaja: Math.round(num($('enPorCaja').value)), fecha: $('enFecha').value, nota: $('enNota').value.trim() };
  if (!d.trabajo || !(d.cajas > 0) || !(d.porCaja > 0) || !d.fecha) { msg('Completá trabajo, cajas y envases por caja.'); return; }
  try {
    if (editando) { await FB.fb.updateDoc(FB.fb.doc(col(), editando), d); msg('Actualizado.'); limpiar(); }
    else {
      await FB.fb.addDoc(col(), { ...d, entregado: false, creado: FB.fb.serverTimestamp() });
      msg(`Agregado: ${n0(d.cajas * d.porCaja)} envases.`);
      // queda el trabajo y los envases por caja, por si llega otro viaje igual
      limpiar(); $('enTrabajo').value = d.trabajo; $('enPorCaja').value = d.porCaja; $('enCajas').focus();
    }
  } catch (err) { msg('No se pudo guardar: ' + (err.code || err.message)); }
});
$('enCancelar').addEventListener('click', () => { limpiar(); $('enTrabajo').value = ''; $('enPorCaja').value = ''; calcForm(); });
$('enBorrar').addEventListener('click', async () => {
  if (!editando) return;
  const b = $('enBorrar');
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = '¿Seguro? Tocá de nuevo'; return; }
  b.dataset.ok = ''; b.textContent = 'Borrar';
  await FB.fb.deleteDoc(FB.fb.doc(col(), editando)); msg('Borrado.'); limpiar();
});
['enCajas', 'enPorCaja'].forEach(id => $(id).addEventListener('input', calcForm));

$('enLista').addEventListener('change', e => {
  if (e.target.id === 'enTodos') {
    const l = items.filter(x => !x.entregado);
    elegidos = e.target.checked ? new Set(l.map(x => x.id)) : new Set(); pintar(); return;
  }
  if (e.target.matches('[data-elegir]')) {
    const id = e.target.closest('.en-item').dataset.id;
    e.target.checked ? elegidos.add(id) : elegidos.delete(id); pintar();
  }
});
$('enLista').addEventListener('click', async e => {
  const rm = e.target.closest('[data-remitir]'), dr = e.target.closest('[data-desremitir]');
  if (rm || dr) {
    const L = (rm || dr).dataset.remitir || (rm || dr).dataset.desremitir, g = items.filter(x => (x.lote || x.id) === L);
    const remito = rm ? ($('enLista').querySelector(`[data-remito-in="${CSS.escape(L)}"]`)?.value || '').trim() : '';
    await Promise.all(g.map(x => FB.fb.updateDoc(FB.fb.doc(col(), x.id), { remitido: !!rm, remito: rm ? remito : '' })));
    return;
  }
  const r = e.target.closest('[data-reabrir]');
  if (r) {
    const g = items.filter(x => (x.lote || x.id) === r.dataset.reabrir);
    await Promise.all(g.map(x => FB.fb.updateDoc(FB.fb.doc(col(), x.id), { entregado: false, lote: null, entregadoEl: null, remitido: false, remito: '' })));
    return;
  }
  if (e.target.closest('.en-chk') || e.target.closest('#enTodos') || e.target.closest('.en-todos')) return;
  const it = e.target.closest('.en-item'); if (!it) return;
  const x = items.find(y => y.id === it.dataset.id); if (!x) return;
  editando = x.id;
  $('enTrabajo').value = x.trabajo || ''; $('enCajas').value = x.cajas || ''; $('enPorCaja').value = x.porCaja || ''; $('enFecha').value = x.fecha || ''; $('enNota').value = x.nota || '';
  $('enTitulo').textContent = 'Editar'; $('enGuardar').textContent = 'Guardar cambios';
  $('enCancelar').hidden = $('enBorrar').hidden = false; $('enBorrar').dataset.ok = ''; $('enBorrar').textContent = 'Borrar';
  calcForm(); pintar(); sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('enLista').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('[data-remito-in]')) { e.preventDefault(); $('enLista').querySelector(`[data-remitir="${CSS.escape(e.target.dataset.remitoIn)}"]`)?.click(); return; } if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.en-item')) { e.preventDefault(); e.target.click(); } });
$('enSel').addEventListener('click', async e => {
  if (e.target.closest('#enLimpiarSel')) { elegidos = new Set(); pintar(); return; }
  const b = e.target.closest('#enEntregar'); if (!b) return;
  const sel = items.filter(x => elegidos.has(x.id) && !x.entregado); if (!sel.length) return;
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = `¿Cerrar ${sel.length} ítem${sel.length === 1 ? '' : 's'}? Tocá de nuevo`; return; }
  const lote = 'L' + Date.now().toString(36), hoy = hoyISO(), env = sel.reduce((a, x) => a + total(x), 0);
  const remito = ($('enRemitoSel')?.value || '').trim();
  await Promise.all(sel.map(x => FB.fb.updateDoc(FB.fb.doc(col(), x.id), { entregado: true, lote, entregadoEl: hoy, remitido: !!remito, remito })));
  elegidos = new Set(); msg(`Entregado: ${n0(env)} envases.`);
});
$('enVista').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  vista = b.dataset.v; try { localStorage.setItem('pliego-entregas-vista', vista); } catch (_) {} pintar();
});

function conectar(info) {
  if (dejar) { dejar(); dejar = null; }
  FB = info; usuario = info?.user || null; items = []; elegidos = new Set();
  if (!usuario) { aviso('Ingresá con Google (arriba) para cargar la mercadería.'); return; }
  $('enAviso').hidden = true; $('enApp').hidden = false;
  if (!$('enFecha').value) $('enFecha').value = hoyISO();
  dejar = info.fb.onSnapshot(col(), snap => {
    items = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || sinT(a.trabajo).localeCompare(sinT(b.trabajo)));
    if (editando && !items.some(x => x.id === editando)) limpiar(); else pintar();
  }, err => aviso('No se pudo leer: ' + esc(err.code || err.message)));
  pintar();
}
window.addEventListener('pliego-auth', () => conectar(window.pliegoFB));
if (window.pliegoFB?.listo) conectar(window.pliegoFB);
