# DATACONTROL · guía de la interfaz y su mantenimiento

Revisión `848fce8` de `costos_frontend`, 1 de diciembre de 2026. Consultar también [arquitectura](https://github.com/FritoMix/costos_Backend/blob/main/docs/PROYECTO.md) y [procesos de planta](https://github.com/FritoMix/costos_Backend/blob/main/docs/PROCESOS.md).

## 1. Tecnología y diseño

Angular 22 con componentes independientes y carga diferida, TypeScript 6, Signals para estado local, RxJS para HTTP, Tailwind CSS 4 para estilos, Karma/Jasmine para pruebas unitarias y Playwright para flujos de navegador. `src/app/app.routes.ts` define rutas, guards y permisos visibles; `src/app/layout/shell.component.ts` contiene el encabezado y el menú superior. La opción activa utiliza `RouterLinkActive` y sigue marcada en las subrutas de Fórmulas. Las pantallas de orden, horno y saborizado emplean asistentes guiados para el trabajo en planta; las listas y catálogos utilizan un diseño compacto.

La aplicación llama a `/api/v1` con URL relativa. `core/servicios` contiene clientes HTTP, `core/modelos` los contratos TypeScript, `core/interceptores` los controles transversales y `features` las pantallas. Los componentes compartidos viven en `ui`. Las reglas definitivas de cantidades, estados y permisos se vuelven a validar en FastAPI.

## 2. Pantallas y público

| Ruta | Uso | Roles de la interfaz |
| --- | --- | --- |
| `/entrar`, `/olvide-clave`, `/crear-clave` | Inicio y recuperación de acceso; creación de clave propia al recibir una temporal | Públicas las dos primeras; sesión en la última |
| `/inicio`, `/mi-cuenta` | Resumen, informe diario Excel para admin y configuración de la cuenta | Cualquier sesión; permisos específicos para acciones administrativas |
| `/ordenes`, `/ordenes/nueva`, `/ordenes/:id/editar` | Lista paginada, creación y edición de órdenes | Administrador y supervisor |
| `/ordenes/:id` | Detalle y avance de una orden | Cualquier sesión, con acciones protegidas por permisos |
| `/bodega` | Referencias de papa y proyección | Administrador, supervisor, bodeguero |
| `/formula-produccion` y subrutas | Plantillas por producto, mezcla de la orden y fórmula de la noche | Administrador y bodeguero |
| `/hornos` | Capacidad de hornos | Administrador y supervisor |
| `/horno`, `/horno/:id` | Bandeja y asistente de tanda o batch | Administrador y operario de horno |
| `/saborizado`, `/saborizado/:id` | Bandeja y recepción de saborizado | Administrador y operario de saborizado |
| `/analisis` | Indicadores, filtros, baches y exportaciones | Administrador |
| `/catalogos` y subrutas | Productos, categorías, hornos, turnos, variedades, aceite y parámetros | Administrador |
| `/usuarios` y subrutas | Cuentas, roles y recuperación temporal | Administrador; recuperación habilitada para supervisor donde corresponda |

La visibilidad del menú no concede permiso. `sesionGuard` y `rolGuard` coordinan navegación; la API comprueba de nuevo la identidad y el rol en cada solicitud.

## 3. Recorridos operativos

1. El usuario inicia sesión. La cookie de sesión se establece en la respuesta de la API y el frontend consulta `/auth/yo` para recuperar identidad al recargar. Tras inactividad o revocación se solicita nuevo acceso. No se almacena el JWT en JavaScript.
2. Bodega prepara referencias, fórmula por producto o fórmula nocturna. Supervisor crea orden por asistente; la API asigna fórmula cuando corresponde. La lista de órdenes utiliza paginación, carga, error y reintento.
3. El operario inicia una orden autorizada y completa el asistente de horno. En horno continuo registra una tanda por franja. En batch registra una vez por orden y puede corregir cantidad de baches y litros mientras la orden siga en producción y sea el autor o administrador. El formulario conserva sus valores si falla la red; ante `409` ofrece cargar el registro vigente.
4. Saborizado selecciona su orden y anota recepción y pesos de canastillas. Las pantallas bloquean operaciones repetidas mientras hay una petición en curso y advierten de cambios sin guardar antes de abandonar ciertos formularios.
5. El administrador consulta Análisis y exporta CSV/Excel, o descarga el informe diario desde Inicio. La fecha del informe la fija la API con la zona de planta.

La recuperación de contraseña puede usar una temporal entregada por un responsable, códigos personales del administrador o un código enviado a un correo verificado. El envío depende de la configuración administrativa del proveedor de correo. Ver [guía de autenticación](https://github.com/FritoMix/costos_Backend/blob/main/docs/autenticacion.md).

## 4. Datos, solicitudes y errores

`OrdenesService` encapsula el contrato de órdenes, tandas, recepciones y el `PATCH` de corrección batch. En creaciones críticas `crearUnaVez` asigna `Idempotency-Key`; si hubo un error de red o 5xx, el mismo borrador conserva la clave para reintentar. Tras un resultado o un error 4xx se libera la clave. El interceptor de errores explica estados HTTP, el de caché solo conserva GET autorizados explícitamente y limpia entradas tras escrituras, y el servicio de autenticación controla la sesión en la página.

Las entradas de asistentes y formularios se validan antes de enviarse; el servidor valida nuevamente. La guarda `cambiosGuard` pregunta antes de perder cambios, `seguirCambios` toma como base los datos cargados o confirmados y bloquea la salida si hay operación pendiente. Un error de guardado conserva el formulario. El service worker de producción gestiona recursos estáticos y actualizaciones, pero los datos productivos se confirman contra la API. [PROTECCION_FORMULARIOS.md](PROTECCION_FORMULARIOS.md) explica el alcance concreto.

## 5. Ambientes y despliegue

- Desarrollo: Node.js 24, `npm ci`, `npm run dev`, navegador en `http://localhost:3000`; el proxy lleva `/api` a `http://localhost:8000`.
- Compilación: `npm run build`; salida `dist/frontend/browser`. La configuración de producción activa hashing y service worker.
- Contenedor: `Dockerfile` compila Angular y `nginx.conf` sirve archivos, comprime recursos y reenvía `/api` al servicio `api:8000`. El proxy limita la frecuencia de login.
- Vercel: `vercel.json` reescribe `/api/*` hacia el backend Render y el resto hacia `index.html`. Si cambia el dominio de la API hay que actualizar esa regla. El backend necesita `APP_ENV=production` y el origen HTTPS autorizado en CORS. Los secretos pertenecen a Render, no al bundle Angular.

Las sesiones usan cookie `HttpOnly`, `Secure` en producción y `SameSite=Strict`. Mantener el proxy del mismo origen para que el navegador envíe esa cookie. El contenido de `/docs` y la matriz definitiva de permisos se consultan en el backend correspondiente a la versión desplegada.

## 6. Pruebas y CI

```bash
npm ci
npm run lint
npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Playwright recorre autenticación, órdenes, fórmula, horno batch, saborizado, análisis, diseño y concurrencia. Para reproducir el stack de CI en un equipo con Docker y Playwright, ubicar ambos repositorios como hermanos y ejecutar desde el frontend:

```bash
npx playwright install --with-deps chromium
E2E_ADMIN_PASS=e2e-admin-pass E2E_FRONT_PORT=4201 \
  E2E_BACKEND_CONTEXT=../../costos_Backend docker compose -f e2e/docker-compose.e2e.yml up -d --build --wait
E2E_ADMIN_PASS=e2e-admin-pass E2E_BASE_URL=http://127.0.0.1:4201 \
  E2E_SKIP_WEBSERVER=1 npm run test:e2e
docker compose -f e2e/docker-compose.e2e.yml down -v
```

El compose usa `E2E_BACKEND_CONTEXT` para localizar el backend. En CI GitHub lo descarga como `backdata` dentro del proyecto. **Ejecutar solo contra el stack desechable**: el seed crea catálogos y el teardown cancela/elimina órdenes. La suite de concurrencia rechaza destinos externos. CI ejecuta auditoría npm, lint, pruebas unitarias, compilación, E2E y lecturas concurrentes con k6. En la prueba de formulario batch se simulan conflicto y guardado en el navegador; la API se prueba aparte con PostgreSQL en CI del backend.

## 7. Mantenimiento de una funcionalidad

Al cambiar una operación, revisar la ruta en `app.routes.ts`, el tipo de `core/modelos`, el método del servicio, la pantalla y los permisos en la API. Preservar datos de formularios ante errores, controles de espera e idempotencia donde aplique. Mantener sincronizadas la documentación de procesos y las pruebas de la ruta crítica. Para fallos de producción, anotar la acción, hora local, código HTTP y `X-Request-ID` cuando esté disponible. Las lecturas de rendimiento del turno se registran desde la interfaz para cuatro acciones concretas y se interpretan con los logs de la API.
