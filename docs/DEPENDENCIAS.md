# Dependencias y verificación de seguridad

El conjunto efectivo está en `package-lock.json`. `package.json` declara Angular 22, TypeScript 6, Tailwind CSS 4, Node.js 24 para el proyecto y las herramientas de calidad. Consultar el resultado de CI del commit revisado para conocer el estado actual de vulnerabilidades.

## Comprobaciones declaradas en CI

```bash
npm ci
npm audit --omit=dev --audit-level=high
npm audit --audit-level=critical
npm run lint
npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

La primera auditoría examina dependencias de producción desde severidad alta; la segunda bloquea vulnerabilidades críticas de cualquier dependencia. El workflow ejecuta después Playwright contra el stack desechable y lecturas concurrentes con k6. Dependabot presenta actualizaciones para revisión.

`overrides` en `package.json` fija versiones de dependencias transitivas que se comprobaron con el lockfile. Revisar esas excepciones junto con cada actualización de Angular, CLI, Vite y las herramientas de prueba. No asumir que un informe de un sprint anterior describe el estado actual.

En la actualización documental de diciembre de 2026 se renovó el lockfile
para resolver avisos del CI en `body-parser`, `cross-spawn`, `engine.io` y
`follow-redirects`. La comprobación local con `npm ci`, los dos comandos de
`npm audit`, lint y compilación terminó correctamente. El estado de futuras
ejecuciones se consulta en su workflow correspondiente.
