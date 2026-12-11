// Pestaña "Flete": viajes del fletero con hora de entrada y salida; suma las horas y calcula el importe a pagar.
// Firebase: usuarios/{uid}/fletes (un documento por viaje) y usuarios/{uid}/config/flete (precio por hora).
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: d });
const pesos = v => '$ ' + Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = v => { let s = String(v ?? '').trim().replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; };
const fechaTxt = f => f ? f.split('-').reverse().join('/') : '';
const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const diaSem = f => f ? DIAS[new Date(f + 'T12:00:00').getDay()] : '';

// Minutos entre entrada y salida (si salió después de medianoche, se suma un día)
const minutos = (e, s) => {
  if (!e || !s) return 0;
  const [eh, em] = e.split(':').map(Number), [sh, sm] = s.split(':').map(Number);
  let m = (sh * 60 + sm) - (eh * 60 + em);
  if (m < 0) m += 24 * 60;
  return m;
};
const ahoraHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const abierto = f => f.entra && !f.sale;   // llegó pero todavía no se cargó la salida
const horasTxt = m => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')} min` : ''}`;

let FB = null, usuario = null, dejar = [];
let fletes = [], precioHora = 0, editando = null, filtro = localStorage.getItem('pliego-flete-filtro') || 'pendientes';

const sec = $('flete');
sec.innerHTML = `
  <div class="aviso" id="flAviso"><span id="flAvisoTxt">Cargando…</span></div>
  <div id="flApp" hidden>
    <h2 class="sec" id="flTitulo">Nuevo viaje</h2>
    <form id="flForm" class="grid" autocomplete="off">
      <div><label for="flFecha">Fecha</label><input id="flFecha" type="date" required></div>
      <div><label for="flDetalle">Detalle <small class="estado">(opcional)</small></label><input id="flDetalle" placeholder="Ej. entrega Kiosco Don Pepe" style="padding-right:12px"></div>
      <div class="fl-hcol"><label for="flEntra">Hora que entró</label><div class="fl-hora"><input id="flEntra" type="time" required><button type="button" class="btn small" data-ahora="flEntra">Ahora</button></div></div>
      <div class="fl-hcol"><label for="flSale">Hora que salió <small class="estado">(se puede cargar después)</small></label><div class="fl-hora"><input id="flSale" type="time"><button type="button" class="btn small" data-ahora="flSale">Ahora</button></div></div>
      <div class="full estado" id="flHorasForm"></div>
      <div class="full actions" style="margin:0">
        <button type="submit" class="btn primary" id="flGuardar">Agregar viaje</button>
        <button type="button" class="btn" id="flCancelar" hidden>Cancelar</button>
        <button type="button" class="btn danger" id="flBorrar" hidden>Borrar</button>
        <span class="estado" id="flMsg" aria-live="polite"></span>
      </div>
    </form>

    <div class="fl-cab">
      <h2 class="sec" style="margin:0">Viajes</h2>
      <div class="mode fl-filtro" role="group" id="flFiltro" aria-label="Qué viajes ver">
        <button type="button" data-f="pendientes" aria-pressed="true">Sin pagar</button><button type="button" data-f="pagados" aria-pressed="false">Pagados</button><button type="button" data-f="todos" aria-pressed="false">Todos</button>
      </div>
    </div>
    <div class="ts-tabla-box" id="flLista"></div>

    <div class="result fl-total" aria-live="polite">
      <div class="grid fl-total-g">
        <div><div class="label">Total de horas</div><div class="big" id="flTotHoras">—</div><div class="hint" id="flTotDet"></div></div>
        <div><label for="flPrecio">Precio por hora</label><div class="field"><input id="flPrecio" inputmode="decimal" placeholder="Ej. 15.000"><span class="unit">$ / h</span></div></div>
      </div>
      <div class="label" style="margin-top:12px">Importe a pagar</div>
      <div class="big" id="flImporte">—</div>
      <div class="actions" style="margin:6px 0 0"><button type="button" class="btn small" id="flMarcarPagado" hidden>Marcar estos viajes como pagados</button><span class="estado" id="flPagoMsg"></span></div>
    </div>
  </div>`;

function aviso(t) { $('flAviso').hidden = false; $('flAvisoTxt').innerHTML = t; $('flApp').hidden = true; }
const col = () => FB.fb.collection(FB.db, 'usuarios', usuario.uid, 'fletes');
const msg = t => { $('flMsg').textContent = t; if (t) setTimeout(() => { if ($('flMsg').textContent === t) $('flMsg').textContent = ''; }, 3500); };

const visibles = () => fletes.filter(f => filtro === 'todos' || (filtro === 'pagados' ? f.pagado : !f.pagado));

function pintar() {
  document.querySelectorAll('#flFiltro button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === filtro));
  const l = visibles();
  if (!l.length) {
    $('flLista').innerHTML = `<div class="pl-vacio">${fletes.length ? (filtro === 'pendientes' ? 'No hay viajes sin pagar.' : 'No hay viajes en esta vista.') : 'Todavía no cargaste viajes. Completá el formulario de arriba.'}</div>`;
  } else {
    // Lista de viajes: fecha tipo calendario (día de la semana, número y mes), horario alineado, horas y pagado
    $('flLista').innerHTML = `<div class="fl-lista">${l.map(f => {
      const m = minutos(f.entra, f.sale), [, mes, dia] = (f.fecha || '--').split('-');
      return `<div class="fl-item tsr${editando === f.id ? ' editando' : ''}${abierto(f) ? ' curso' : ''}" data-id="${f.id}" tabindex="0" role="button" title="Tocá para editar">
        <div class="fl-cal"><span class="fl-cal-d">${diaSem(f.fecha)}</span><b>${+dia || ''}</b><span class="fl-cal-m">${MESES[+mes - 1] || ''}</span></div>
        <div class="fl-mid">
          <div class="fl-horario"><span class="fl-hh">${esc(f.entra)}<span class="fl-flecha">→</span>${abierto(f) ? '<span class="fl-curso">en curso</span>' : esc(f.sale)}</span>${!abierto(f) && f.sale < f.entra ? '<small class="fl-mas1">+1 día</small>' : ''}</div>
          ${f.detalle ? `<div class="fl-detalle">${esc(f.detalle)}</div>` : ''}
        </div>
        <div class="fl-der">${abierto(f)
          ? '<button type="button" class="btn small primary" data-salida title="Cargar la salida con la hora actual">Salió ahora</button>'
          : `<span class="fl-horas">${horasTxt(m)}</span><label class="fl-pag"><input type="checkbox" data-pagado ${f.pagado ? 'checked' : ''}> pagado</label>`}</div>
      </div>`;
    }).join('')}</div>`;
  }
  totales();
}
function totales() {
  const todos = visibles(), l = todos.filter(f => !abierto(f)), enCurso = todos.length - l.length, m = l.reduce((a, f) => a + minutos(f.entra, f.sale), 0), h = m / 60;
  $('flTotHoras').textContent = l.length ? horasTxt(m) : '—';
  $('flTotDet').textContent = (l.length ? `${fmt(h, 2)} horas · ${l.length} viaje${l.length === 1 ? '' : 's'}${filtro === 'pendientes' ? ' sin pagar' : filtro === 'pagados' ? ' pagados' : ''}` : '')
    + (enCurso ? `${l.length ? ' · ' : ''}${enCurso} en curso (se suma cuando cargues la salida)` : '');
  $('flImporte').textContent = l.length && precioHora > 0 ? pesos(h * precioHora) : '—';
  if (document.activeElement !== $('flPrecio')) $('flPrecio').value = precioHora > 0 ? fmt(precioHora, 2) : '';
  $('flMarcarPagado').hidden = !(filtro === 'pendientes' && l.length);
  const b = $('flMarcarPagado'); if (b.dataset.ok !== '1') b.textContent = enCurso ? 'Marcar como pagados (sin los que están en curso)' : 'Marcar estos viajes como pagados';
}
function horasForm() {
  const m = minutos($('flEntra').value, $('flSale').value);
  $('flHorasForm').textContent = $('flEntra').value && $('flSale').value ? `Horas de este viaje: ${horasTxt(m)}${$('flSale').value < $('flEntra').value ? ' (salió al día siguiente)' : ''}`
    : $('flEntra').value ? 'Sin hora de salida: el viaje queda "en curso" y se suma cuando la cargues.' : '';
}
function limpiar() {
  editando = null; $('flForm').reset(); $('flFecha').value = hoyISO();
  $('flTitulo').textContent = 'Nuevo viaje'; $('flGuardar').textContent = 'Agregar viaje';
  $('flCancelar').hidden = $('flBorrar').hidden = true; horasForm(); pintar();
}

$('flForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!usuario) return;
  const d = { fecha: $('flFecha').value, entra: $('flEntra').value, sale: $('flSale').value, detalle: $('flDetalle').value.trim() };
  if (!d.fecha || !d.entra) return;
  if (d.sale && d.entra === d.sale) { msg('La hora de salida es igual a la de entrada.'); return; }
  try {
    if (editando) { await FB.fb.updateDoc(FB.fb.doc(col(), editando), d); msg('Viaje actualizado.'); }
    else { await FB.fb.addDoc(col(), { ...d, pagado: false, creado: FB.fb.serverTimestamp() }); msg(d.sale ? 'Viaje agregado: ' + horasTxt(minutos(d.entra, d.sale)) + '.' : `Entrada a las ${d.entra} guardada. Cuando se vaya, tocá "Salió ahora" o editá el viaje.`); }
    const f = d.fecha; limpiar(); $('flFecha').value = f;   // la fecha queda, por si carga varios del mismo día
  } catch (err) { msg('No se pudo guardar: ' + (err.code || err.message)); }
});
$('flCancelar').addEventListener('click', limpiar);
$('flBorrar').addEventListener('click', async () => {
  if (!editando) return;
  if ($('flBorrar').dataset.ok !== '1') { $('flBorrar').dataset.ok = '1'; $('flBorrar').textContent = '¿Seguro? Tocá de nuevo'; return; }
  $('flBorrar').dataset.ok = ''; $('flBorrar').textContent = 'Borrar';
  await FB.fb.deleteDoc(FB.fb.doc(col(), editando)); msg('Viaje borrado.'); limpiar();
});
['flEntra', 'flSale'].forEach(id => $(id).addEventListener('input', horasForm));
$('flForm').addEventListener('click', e => { const b = e.target.closest('[data-ahora]'); if (!b) return; $(b.dataset.ahora).value = ahoraHM(); horasForm(); });

$('flLista').addEventListener('change', e => {
  if (!e.target.matches('[data-pagado]')) return;
  const id = e.target.closest('.fl-item').dataset.id;
  FB.fb.updateDoc(FB.fb.doc(col(), id), { pagado: e.target.checked });
});
$('flLista').addEventListener('click', e => {
  if (e.target.matches('[data-pagado]')) return;
  if (e.target.closest('[data-salida]')) {
    const id = e.target.closest('.fl-item').dataset.id, f = fletes.find(x => x.id === id), h = ahoraHM();
    FB.fb.updateDoc(FB.fb.doc(col(), id), { sale: h }).then(() => msg(`Salida a las ${h}: ${horasTxt(minutos(f.entra, h))}.`));
    return;
  }
  if (e.target.closest('.fl-pag')) return;
  const tr = e.target.closest('.fl-item'); if (!tr) return;
  const f = fletes.find(x => x.id === tr.dataset.id); if (!f) return;
  editando = f.id;
  $('flFecha').value = f.fecha || ''; $('flEntra').value = f.entra || ''; $('flSale').value = f.sale || ''; $('flDetalle').value = f.detalle || '';
  $('flTitulo').textContent = 'Editar viaje'; $('flGuardar').textContent = 'Guardar cambios';
  $('flCancelar').hidden = $('flBorrar').hidden = false; $('flBorrar').dataset.ok = ''; $('flBorrar').textContent = 'Borrar';
  horasForm(); pintar();
  sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('flLista').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.fl-item')) { e.preventDefault(); e.target.click(); } });
$('flFiltro').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  filtro = b.dataset.f; try { localStorage.setItem('pliego-flete-filtro', filtro); } catch (_) {} pintar();
});
$('flPrecio').addEventListener('input', () => {
  precioHora = num($('flPrecio').value); totales();
  clearTimeout($('flPrecio')._t);
  $('flPrecio')._t = setTimeout(() => { if (usuario) FB.fb.setDoc(FB.fb.doc(FB.db, 'usuarios', usuario.uid, 'config', 'flete'), { precioHora }, { merge: true }).catch(() => {}); }, 600);
});
$('flMarcarPagado').addEventListener('click', async () => {
  const l = visibles().filter(f => !abierto(f)); if (!l.length) return;
  const b = $('flMarcarPagado');
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = `¿Marcar ${l.length} viaje${l.length === 1 ? '' : 's'} como pagado${l.length === 1 ? '' : 's'}? Tocá de nuevo`; return; }
  b.dataset.ok = ''; b.textContent = 'Marcar estos viajes como pagados';
  const total = $('flImporte').textContent;
  await Promise.all(l.map(f => FB.fb.updateDoc(FB.fb.doc(col(), f.id), { pagado: true, pagadoEl: hoyISO() })));
  $('flPagoMsg').textContent = `Listo: ${l.length} viaje${l.length === 1 ? '' : 's'} pagado${l.length === 1 ? '' : 's'}${total !== '—' ? ' (' + total + ')' : ''}.`;
});

function conectar(info) {
  dejar.forEach(f => f()); dejar = [];
  FB = info; usuario = info?.user || null; fletes = [];
  if (!usuario) { aviso('Ingresá con Google (arriba) para cargar los viajes del flete.'); return; }
  $('flAviso').hidden = true; $('flApp').hidden = false;
  if (!$('flFecha').value) $('flFecha').value = hoyISO();
  dejar.push(info.fb.onSnapshot(col(), snap => {
    fletes = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.entra || '').localeCompare(a.entra || ''));
    if (editando && !fletes.some(f => f.id === editando)) limpiar(); else pintar();
  }, err => aviso('No se pudieron leer los viajes: ' + esc(err.code || err.message))));
  dejar.push(info.fb.onSnapshot(info.fb.doc(info.db, 'usuarios', usuario.uid, 'config', 'flete'), d => {
    precioHora = d.exists() ? num(d.data().precioHora) : 0; totales();
  }, () => {}));
  pintar();
}
window.addEventListener('pliego-auth', () => conectar(window.pliegoFB));
if (window.pliegoFB?.listo) conectar(window.pliegoFB);
