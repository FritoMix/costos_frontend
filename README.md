# DATACONTROL · frontend

Interfaz de control de producción de Productos Alimenticios Fritomix SAS. El backend vive en [`FritoMix/costos_Backend`](https://github.com/FritoMix/costos_Backend); la documentación integral de arquitectura y procesos se encuentra en su carpeta `docs/`.

## Documentación

- [Interfaz y módulos](docs/INTERFAZ.md). Pantallas, roles, estado, navegación, formularios, carga y nuevas funciones.
- [Arquitectura y tecnología](https://github.com/FritoMix/costos_Backend/blob/main/docs/PROYECTO.md).
- [Flujos de planta y reglas](https://github.com/FritoMix/costos_Backend/blob/main/docs/PROCESOS.md).
- [Protección de formularios](docs/PROTECCION_FORMULARIOS.md) y [concurrencia operativa](docs/PRUEBAS_SIMULTANEAS.md).

## Preparación local

Requiere Node.js 24 y npm. Levantar primero la API Python en `http://localhost:8000` con PostgreSQL de desarrollo. La configuración `proxy.conf.json` reenvía `/api` hacia ese servidor.

```bash
npm ci
npm run dev
```

Abrir `http://localhost:3000`. Los scripts siguientes comprueban el frontend:

```bash
npm run lint
npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

`npm run test:e2e` exige un stack desechable con frontend, API y PostgreSQL, además de `E2E_ADMIN_PASS`. La suite crea y borra datos de prueba. La [guía de interfaz](docs/INTERFAZ.md) contiene el procedimiento completo. En Vercel, `vercel.json` reenvía `/api/*` a Render y permite recargar las rutas de Angular.
