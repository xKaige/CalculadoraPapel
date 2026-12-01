# Pliego · Herramientas de imprenta

App web instalable (PWA) con herramientas para imprenta:

- **Peso de papel**: kilos a partir de hojas, u hojas a partir de kilos.
- **Poses por pliego**: cuántos trabajos entran en un pliego, centrados en la mesa, con pinza y calle.
- **Clientes** (`clientes.js`): agenda de clientes (CUIT, IVA, contacto, dirección…) con los presupuestos de cada uno; en Presupuesto se eligen de la agenda.
- **Presupuesto** (`presupuesto.js` y `presupuesto-calculo.js`): pliego de compra y de máquina, catálogo de papeles, máquinas y terminaciones, demasía automática, ganancia, IVA, varias cantidades, presupuesto imprimible para el cliente y registro con estados. Tipos de trabajo **Imprenta**, **Packaging** (sacabocado completo con cajas encastradas, hojas sugeridas, troquelado y armado) y **Editorial** (revistas): páginas, páginas por cara del pliego, pliegos de 16/8 (frente y dorso o retiración), chapas y posturas por pliego, y tapa aparte con su propio papel.
- **Comparar** (`comparar.js`, `comparar-lector.js`): lee el PDF de una orden de trabajo recibida, reconoce medidas, papel, cantidades y precios, y los compara con un presupuesto guardado (verde coincide, rojo no). Desde ahí se genera la orden de trabajo numerada (imprimible, con control de producción y diagrama de corte).
- **Cálculo de horas**: lee el archivo del reloj de fichadas (`attlog.dat`, Excel o CSV), calcula las horas de un empleado en un rango de fechas y guarda un historial por usuario.
- **Planilla de pedidos**: registro de proveedor, material, trabajo, formato, pliegos y kilos. Requiere ingresar con Google; cada usuario tiene sus propios datos (guardados en Firebase).

## Publicar
Se publica tal cual en Vercel (sitio estático, sin build).

## Actualizar en los celulares
Cada vez que cambies algo, subí el número de `VERSION` en `sw.js` (por ejemplo `papel-v2` → `papel-v3`).

## Configurar el login con Google (Firebase)
1. Entrá a https://console.firebase.google.com y creá un proyecto (Analytics no hace falta).
2. **Authentication** → Comenzar → Método de acceso → **Google** → Habilitar → elegí un correo de soporte → Guardar.
3. **Authentication** → Configuración → **Dominios autorizados** → agregar `calculadorapapel.vercel.app`.
4. **Firestore Database** → Crear base de datos → modo producción → ubicación (por ejemplo `southamerica-east1`).
5. **Firestore Database** → **Reglas** → pegá el contenido de `firestore.rules` → Publicar.
6. ⚙ Configuración del proyecto → Tus apps → ícono **Web** (`</>`) → registrá la app → copiá los valores de `firebaseConfig` en `firebase-config.js`.
7. Subí el cambio (y aumentá `VERSION` en `sw.js`).

Los datos quedan en `usuarios/{uid}/planilla`. Las reglas impiden que un usuario lea o modifique los de otro.

## Taller compartido (varias personas, mismos datos)

1. Publicá las reglas nuevas: Firebase → **Firestore Database** → **Reglas** → pegá el contenido de `firestore.rules` → **Publicar**.
2. El dueño de los datos entra con su cuenta y toca **Taller** (arriba, al lado de Salir) → escribe el mail de Google de su compañero → **Agregar**.
3. El compañero entra con su propia cuenta: ve y edita los mismos presupuestos, pedidos, producción, clientes y configuración, en vivo.
   Desde **Taller** puede volver a sus datos propios cuando quiera. El dueño puede quitarle el acceso desde la misma ventana.
