# KPITAL — Sistema de Tesorería de Caja Única Multimoneda

Aplicativo web de grado productivo para el control en tiempo real de tesorería multimoneda (`USD`, `VES`, `Digital / Banco`), diseñado con foco en **integridad contable inmutable**, **arqueo de caja ciego**, **control de acceso por roles en base de datos (RLS)** y **experiencia de uso minimalista** (modo claro/oscuro y PWA instalable).

> **Problema que resuelve:** Muchas pymes controlan el efectivo en hojas de cálculo donde cualquiera puede borrar filas, deducir el saldo antes de contar la gaveta o mezclar bolívares y dólares sin trazabilidad. **KPITAL** elimina esas vulnerabilidades trasladando la lógica crítica a transacciones ACID en PostgreSQL con auditoría completa.

---

## Capturas de pantalla

> *Reemplaza los archivos en `./docs/screenshots/` con tus capturas reales.*

| Dashboard en Tiempo Real | Arqueo de Caja Ciego |
| :---: | :---: |
| ![Dashboard](./docs/screenshots/dashboard.png) | ![Arqueo Ciego](./docs/screenshots/arqueo-ciego.png) |

| Libro de Movimientos y Comprobantes | Reportes y Flujo de Caja |
| :---: | :---: |
| ![Movimientos](./docs/screenshots/movimientos.png) | ![Reportes](./docs/screenshots/reportes.png) |

| Panel Técnico y Modo Sandbox | Modo Oscuro |
| :---: | :---: |
| ![Panel Técnico](./docs/screenshots/panel-tecnico.png) | ![Modo Oscuro](./docs/screenshots/modo-oscuro.png) |

---

## Arquitectura y decisiones técnicas clave

### 1. Inmutabilidad contable y precisión financiera
- **Cero `DELETE` físicos:** bloqueados mediante triggers `BEFORE DELETE` en PostgreSQL (`movimientos`, `arqueos`, `categorias`) y sin permisos `DELETE` otorgados al rol `authenticated`.
- **Anulaciones auditables:** un trigger `BEFORE UPDATE` impide alterar montos, fechas, terceros o referencias; la única transición permitida es `ACTIVO → ANULADO` con motivo obligatorio (≥ 5 caracteres), fecha y usuario responsable.
- **Precisión monetaria estricta:** todos los montos en PostgreSQL usan **`NUMERIC(14, 2)`** (nunca `FLOAT`), y en el cliente los cálculos operan en centavos enteros para evitar errores de punto flotante.

### 2. Arqueo de caja ciego y operaciones ACID (PostgreSQL RPC)
- **Conteo ciego real:** mientras el cajero cuenta el dinero (con calculadora rápida de billetes en `USD` y `VES` + saldo digital), la interfaz **no recibe ni muestra** el saldo esperado por el sistema.
- **Transacción ACID `registrar_arqueo(...)`:** al confirmar el cierre, el servidor adquiere un *advisory lock* transaccional, calcula el saldo real por cada método, guarda el acta de arqueo, detecta estados `CUADRADO`, `SOBRANTE`, `FALTANTE` o **`MIXTO`** (evitando ocultar faltantes en efectivo detrás de sobrantes en otra moneda) e inserta automáticamente movimientos `AJUSTE_ARQUEO` cuando hay diferencia.
- **Canjes / traslados atómicos (`registrar_traslado(...)`):** vincula las dos patas (`SALIDA` + `ENTRADA`) bajo un mismo `transfer_group_id` y las excluye automáticamente de los gráficos y totales de ingresos/egresos en Reportes.
- **Comprobante imprimible (`@media print`):** acta formal de cierre con comparativo, desglose de billetes y firmas.

### 3. Seguridad y control de acceso por 3 roles (RLS)
| Rol | Alcance en interfaz y PostgreSQL |
| :--- | :--- |
| **`ADMIN` (👑 Propietario)** | Acceso total. Su bandera `es_propietario` está protegida por trigger en BD: nadie puede borrarlo, desactivarlo ni degradarlo. Único rol capaz de promover/gestionar `ADMIN` y `TECNICO`. |
| **`ADMIN`** | Saldos en tiempo real, reportes, historial de arqueos, anulaciones, categorías, tasa BCV y gestión de cuentas `OPERADOR`. |
| **`OPERADOR`** | Registra entradas, salidas, traslados y arqueos ciegos. Por RLS, solo consulta sus propios registros del día y nunca ve el saldo acumulado ni botones de anulación. |
| **`TECNICO`** | Aislado por RLS de todas las tablas financieras. Accede únicamente al **Diagnóstico del Sistema** (`system_health_logs`, latencia DB, Realtime, Storage, pruebas de API BCV y CallMeBot) y a un **Modo Sandbox** en memoria/`localStorage` sin impacto real. |

### 4. Experiencia operativa moderna
- **Tiempo real:** suscripción a Supabase Realtime (`postgres_changes`) en `movimientos` y `arqueos`.
- **Comprobantes privados comprimidos:** compresión en navegador con Canvas (`WebP`/`JPEG`, máx. `1200px`, `~250 KB`) o PDF (≤ 5 MB), selector nativo móvil (**Cámara**, **Fotos múltiples**, **PDF**), almacenamiento en bucket privado `comprobantes` y vista previa tipo carrusel con URLs firmadas temporales.
- **Tasa BCV con 1 clic:** consulta `ve.dolarapi.com/v1/dolares/oficial` con respaldo manual e historial en `tasas_cambio`.
- **Exportación contable:** descarga directa a **Excel (`.xlsx`)** y **PDF** desde *Movimientos* y *Reportes*.
- **Alertas de arqueo por WhatsApp:** Supabase Edge Function (`whatsapp-arqueo-alert`) vía CallMeBot con secretos en servidor (`Deno.env.get`), ejecución no bloqueante y solo al cerrar arqueos.
- **PWA instalable + Modo oscuro:** `vite-plugin-pwa` (caché de assets estáticos, sin cola offline para proteger consistencia financiera) y tema claro/oscuro persistido sin parpadeo.

---

## Stack tecnológico

- **Frontend:** React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Lucide Icons
- **Exportación / PWA:** SheetJS (`xlsx`), jsPDF + AutoTable, `vite-plugin-pwa`
- **Backend / BaaS:** Supabase (PostgreSQL, Auth, Row Level Security, RPCs PL/pgSQL, Storage privado, Realtime, Edge Functions en Deno)
- **Despliegue:** Cloudflare Workers Static Assets (`wrangler.jsonc`)

---

## Estructura del proyecto

```text
kpital-tesoreria/
├── .env.example
├── package.json
├── vite.config.ts
├── wrangler.jsonc
├── public/
│   └── pwa-icon.svg
├── supabase/
│   ├── schema.sql                                # Esquema unificado listo para ejecutar una vez
│   └── functions/
│       └── whatsapp-arqueo-alert/
│           └── index.ts                          # Edge Function CallMeBot (solo arqueos)
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── lib/supabase.ts                           # Cliente único Supabase
    ├── context/
    │   ├── AuthContext.tsx                       # Sesión real + roles/permisos
    │   └── ThemeContext.tsx                      # Modo claro / oscuro
    ├── services/
    │   ├── cashService.ts                        # Implementación Supabase de ICashService
    │   ├── sandboxCashService.ts                 # Servicio aislado para Modo Sandbox técnico
    │   ├── userService.ts                        # Gestión jerárquica de usuarios
    │   └── healthService.ts                      # Diagnósticos y system_health_logs
    ├── types/cash.ts
    ├── utils/
    │   ├── bcvRate.ts
    │   ├── export.ts
    │   ├── format.ts
    │   ├── imageCompression.ts
    │   └── receiptPaths.ts
    └── components/
        ├── admin/UsersManagerModal.tsx
        ├── arqueo/ArqueoReceiptModal.tsx
        ├── auth/LoginView.tsx
        ├── layout/{Header,Sidebar}.tsx
        ├── movements/{CategoryManagerModal,MovementDetailModal,MovementModal,ReceiptPreviewModal,TransferModal,VoidMovementModal}.tsx
        ├── ui/{Badge,EmptyState,Toast}.tsx
        └── views/{ArqueoView,DashboardView,MovementsView,ReportsView,TecnicoDiagnosticsView,TecnicoSandboxView}.tsx
```

---

## Instalación local paso a paso

### 1. Clonar e instalar dependencias
```bash
git clone https://github.com/tu-usuario/kpital-tesoreria.git
cd kpital-tesoreria
npm install
```

### 2. Configurar variables de entorno
Copia `.env.example` a `.env` y completa tus credenciales públicas de Supabase (**Project Settings → API**):
```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-o-publishable
```

### 3. Crear la base de datos en Supabase
1. Crea un proyecto nuevo en [supabase.com](https://supabase.com).
2. Abre **SQL Editor → New query**, pega todo el contenido de `supabase/schema.sql` y ejecuta **Run**.
3. En **Authentication → Users**, crea tu usuario inicial (con *Auto Confirm User*).
4. Promuévelo a **Administrador Principal (Propietario)** ejecutando en el SQL Editor:
   ```sql
   UPDATE public.profiles
   SET rol = 'ADMIN', es_propietario = true
   WHERE email = 'admin@ejemplo.com';
   ```

### 4. (Opcional) Desplegar la Edge Function de alertas WhatsApp
```bash
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase secrets set CALLMEBOT_PHONE=+580000000000 CALLMEBOT_APIKEY=tu_apikey
npx supabase functions deploy whatsapp-arqueo-alert
```

### 5. Ejecutar en desarrollo o compilar producción
```bash
npm run dev        # Servidor local en http://localhost:5173
npm run typecheck  # Verificación estricta de TypeScript
npm run build      # Build de producción + Service Worker PWA en dist/
```

---

## Licencia

Proyecto de uso demostrativo y portafolio profesional.
