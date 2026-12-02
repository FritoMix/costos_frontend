import AxeBuilder from '@axe-core/playwright';
import { type Page, type Locator, type TestInfo } from '@playwright/test';
import { test, expect } from './avisos';
import { readFile } from 'node:fs/promises';

/**
 * Flujo crítico de planta, de punta a punta.
 *
 * Login → crear orden → iniciar → tanda de horno → recepción de saborizado
 * → análisis → exportar CSV. Usa selectores `data-testid` estables y datos
 * que el global-setup deja preparados de forma idempotente.
 *
 * Las credenciales salen de E2E_ADMIN_USER / E2E_ADMIN_PASS.
 */

const USUARIO = process.env['E2E_ADMIN_USER'] || 'admin';
const PASSWORD = process.env['E2E_ADMIN_PASS'] || '';
const CATEGORIA = process.env['E2E_CATEGORIA'] || 'Papa Hojuela';
const PRODUCTO = 'Producto E2E';
const REFERENCIA_PAPA = 'Papa E2E';
const FORMULA_PAPA = 'Fórmula E2E';

let ordenId: number | null = null;
let numeroOrden = '';
let referenciaPapaId: number | null = null;

async function iniciarSesion(page: Page): Promise<void> {
  await page.goto('/entrar');
  await expect(page.getByTestId('login-usuario')).toBeVisible();
  await page.getByTestId('login-usuario').fill(USUARIO);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/inicio/);
}

async function cancelarSalida(page: Page, enlace: Locator): Promise<void> {
  const url = page.url();
  const dialogo = page.waitForEvent('dialog', { timeout: 15_000 });
  const click = enlace.click();
  const aviso = await dialogo;
  expect(aviso.message()).toContain('cambios sin guardar');
  await aviso.dismiss();
  await click;
  await expect(page).toHaveURL(url);
}

async function fallarUnaEscritura(page: Page, ruta: string, estado = 503): Promise<void> {
  await page.route(ruta, async route => {
    if (route.request().method() === 'POST' || route.request().method() === 'PUT') {
      await route.fulfill({ status: estado, contentType: 'application/json',
        body: JSON.stringify({ detail: estado === 422 ? 'Cantidad de bultos: Usa como máximo 2 decimales.' : 'Fallo controlado E2E' }) });
    } else await route.continue();
  }, { times: 1 });
}

async function capturarPasoHorno(page: Page, info: TestInfo, nombre: string): Promise<void> {
  const original = page.viewportSize()!;
  await page.screenshot({ path: info.outputPath(`diseno-horno-${nombre}.png`), fullPage: true, animations: 'disabled' });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath(`diseno-horno-${nombre}-movil.png`), fullPage: true, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  } finally {
    await page.setViewportSize(original);
  }
}

async function esperarPaso(page: Page, paso: string): Promise<void> {
  await expect(page.getByTestId(`paso-${paso}`)).toBeVisible();
}

async function continuar(page: Page, testId: string): Promise<void> {
  const boton = page.getByTestId(testId);
  await expect(boton).toBeEnabled();
  await boton.click();
}

async function sinViolacionesCriticas(page: Page, contexto: string): Promise<void> {
  const resultado = await new AxeBuilder({ page }).analyze();
  const criticas = resultado.violations.filter((v) => v.impact === 'critical');
  expect(
    criticas,
    `${contexto}: ${criticas.map((v) => `${v.id} (${v.nodes.length} nodo(s))`).join(', ')}`,
  ).toEqual([]);
}

test.describe('Flujo crítico de planta', () => {
  // page.route no intercepta peticiones asumidas por un service worker.
  // Solo este grupo simula fallos HTTP; las demás pruebas mantienen la PWA.
  test.use({ serviceWorkers: 'block' });
  test.afterEach(async ({ page }) => {
    if (ordenId === null) {
      return;
    }
    try {
      // page.request comparte las cookies de sesión del navegador.
      // Cancelar antes de borrar libera el horno incluso si el test falló
      // mientras la orden estaba en producción.
      await page.request.post(`/api/v1/ordenes/${ordenId}/cancelar`);
      await page.request.delete(`/api/v1/ordenes/${ordenId}`);
    } catch {
      // Si el navegador ya se cerró, el global-setup limpiará en la próxima corrida.
    } finally {
      ordenId = null;
      numeroOrden = '';
    }
  });

  test('sin sesión la app arranca en /entrar y respeta la ruta pedida', async ({ page }) => {
    // Regresión: la raíz y cualquier ruta interna deben pedir sesión. El
    // fixture `page` estrena contexto limpio, sin cookies de otros tests.
    await page.goto('/');
    await expect(page).toHaveURL(/\/entrar/);
    await expect(page.getByTestId('login-usuario')).toBeVisible();
    await sinViolacionesCriticas(page, 'login sin sesión');

    // Deep link sin sesión: el guard deja la ruta pedida en `volverA`.
    await page.goto('/ordenes');
    await expect(page).toHaveURL(/\/entrar/);
    await expect(page).toHaveURL(/volverA=(%2F|\/)ordenes/);
    await expect(page.getByTestId('login-usuario')).toBeVisible();

    // Al entrar, vuelve a la ruta que había pedido (no a la de por defecto).
    // Se llena el formulario en la misma URL para no perder `volverA`.
    await page.getByTestId('login-usuario').fill(USUARIO);
    await page.getByTestId('login-password').fill('incorrecta-e2e');
    await page.getByTestId('login-submit').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Revisa el usuario' })).toBeVisible();
    await expect(page).toHaveURL(/volverA=(%2F|\/)ordenes/);
    await page.getByTestId('login-password').fill(PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/ordenes$/);
    await expect(
      page.getByRole('heading', { name: /Órdenes de Producción/ }),
    ).toBeVisible();
    // La pantalla también debe poder cargar el nuevo contrato paginado.
    const paginaOrdenes = await page.request.get('/api/v1/ordenes/pagina?pagina=1&tamano=50');
    expect(paginaOrdenes.status()).toBe(200);
    const listado = await paginaOrdenes.json();
    expect(Array.isArray(listado.items)).toBe(true);
    expect(typeof listado.total).toBe('number');

  });

  test('login, orden, horno, saborizado, análisis y exportación', async ({ page }, info) => {
    const solicitudes = new Set<string>();
    const mediciones: { accion: string; resultado: string; operacion_id: string; duracion_ms: number }[] = [];
    page.on('request', solicitud => {
      const id = solicitud.headers()['x-operacion-id'];
      if (id) solicitudes.add(id);
      if (new URL(solicitud.url()).pathname === '/api/v1/mediciones/turno' && solicitud.method() === 'POST') {
        mediciones.push(solicitud.postDataJSON());
      }
    });
    await test.step('login con credenciales de entorno', async () => {
      await page.goto('/entrar');
      await expect(page.getByTestId('login-usuario')).toBeVisible();
      await sinViolacionesCriticas(page, 'login');

      await page.getByTestId('login-usuario').fill(USUARIO);
      await page.getByTestId('login-password').fill(PASSWORD);
      await page.getByTestId('login-submit').click();

      await expect(page).toHaveURL(/\/inicio/);
      await expect(page.getByRole('heading', { name: 'Resumen de producción' })).toBeVisible();
      await sinViolacionesCriticas(page, 'inicio');
    });

    await test.step('consultar la bodega de papa', async () => {
      const escritorio = page.viewportSize()!;
      const nav = page.getByRole('banner').locator('nav');
      const bodega = nav.getByTestId('nav-bodega');
      await expect(bodega).toBeVisible();

      await page.setViewportSize({ width: 375, height: 812 });
      await expect(bodega).toBeHidden();
      await page.getByRole('button', { name: 'Abrir menú' }).click();
      await expect(bodega).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeFocused();
      await expect(bodega).toBeHidden();

      await page.setViewportSize(escritorio);
      await bodega.click();
      await expect(page.getByRole('heading', { name: /Bodega de Papa/ })).toBeVisible();
      await expect(page.getByText(REFERENCIA_PAPA).first()).toBeVisible();

      // Bodega ya no captura tipo, rendimiento ni participación.
      await expect(page.getByTestId('bodega-tipo')).toHaveCount(0);
      await expect(page.getByTestId('bodega-rendimiento')).toHaveCount(0);
      await expect(page.getByTestId('bodega-participacion')).toHaveCount(0);

      // Alta mínima: solo nombre y peso por bulto.
      await page.getByTestId('bodega-nombre').fill('Papa UI E2E');
      await page.getByTestId('bodega-peso').fill('48');
      await cancelarSalida(page, page.getByRole('link', { name: 'Ir a Fórmula de producción' }));
      await expect(page.getByTestId('bodega-nombre')).toHaveValue('Papa UI E2E');
      await fallarUnaEscritura(page, '**/api/v1/bodega/referencias-papa');
      const falloReferencia = page.waitForResponse(r =>
        r.url().endsWith('/api/v1/bodega/referencias-papa') && r.request().method() === 'POST',
        { timeout: 15_000 });
      await page.getByTestId('guardar-referencia').click();
      expect((await falloReferencia).status()).toBe(503);
      await cancelarSalida(page, page.getByRole('link', { name: 'Ir a Fórmula de producción' }));
      await expect(page.getByTestId('bodega-peso')).toHaveValue('48');
      await page.getByTestId('guardar-referencia').click();
      await expect(page.getByText('Papa UI E2E').first()).toBeVisible();
      await sinViolacionesCriticas(page, 'bodega de papa');

      // Limpieza: se borra por la API para no chocar en la próxima corrida.
      const lista = (await (
        await page.request.get('/api/v1/bodega/referencias-papa?solo_activas=false')
      ).json()) as { id: number; nombre: string }[];
      const creada = lista.find((referencia) => referencia.nombre === 'Papa UI E2E');
      if (creada) {
        await page.request.delete(`/api/v1/bodega/referencias-papa/${creada.id}`);
      }
    });

    await test.step('crear una orden con el asistente', async () => {
      await page.goto('/ordenes/nueva');
      // En instalaciones con catálogo de líneas, la elección siempre se muestra,
      // aunque solo una línea tenga hornos activos.
      if (await page.getByTestId('paso-linea').isVisible()) {
        await page.getByTestId('opcion-linea-papa').click();
      }
      await esperarPaso(page, 'destino');
      await page.getByTestId('opcion-destino-nacional').click();

      await esperarPaso(page, 'categoria');
      await page
        .getByTestId('paso-categoria')
        .getByRole('button', { name: new RegExp(CATEGORIA, 'i') })
        .click();

      await esperarPaso(page, 'producto');
      await page
        .getByTestId('paso-producto')
        .getByRole('button', { name: new RegExp(PRODUCTO, 'i') })
        .click();

      await esperarPaso(page, 'horas');
      await continuar(page, 'horas-1');

      await esperarPaso(page, 'horno');
      await page.getByTestId('opcion-horno').first().click();

      await esperarPaso(page, 'turno');
      await page.getByTestId('opcion-turno').first().click();

      await esperarPaso(page, 'unidad');
      await page.getByTestId('opcion-unidad-kg').click();

      await esperarPaso(page, 'cantidad');
      await page.getByTestId('cantidad-input').fill('250');
      await expect(page.getByTestId('continuar-orden')).toBeEnabled();
      await page.getByTestId('continuar-orden').click();

      // El supervisor ve la fórmula activa del producto en solo lectura.
      await esperarPaso(page, 'formula');
      await expect(page.getByTestId('orden-formula-activa')).toBeVisible();
      await expect(page.getByText(FORMULA_PAPA).first()).toBeVisible();
      await sinViolacionesCriticas(page, 'fórmula activa en el asistente');
      await continuar(page, 'continuar-orden');

      await esperarPaso(page, 'resumen');
      await expect(page.getByText(PRODUCTO).first()).toBeVisible();
      await page.getByTestId('crear-orden').click();

      await expect(page).toHaveURL(/\/ordenes\/\d+$/);
      ordenId = Number(page.url().match(/\/ordenes\/(\d+)$/)?.[1]);
      expect(ordenId).toBeGreaterThan(0);

      const numeroVisible = await page.getByTestId('orden-numero').innerText();
      numeroOrden = numeroVisible.replace('#', '').trim();
      expect(numeroOrden).toMatch(/^[A-Z0-9-]+$/);
      await expect(page.getByText('Pendiente', { exact: true }).first()).toBeVisible();
      await sinViolacionesCriticas(page, 'detalle de orden');

      // La orden nació con la fórmula activa: ya se puede iniciar y el
      // detalle muestra el resumen de la mezcla.
      await expect(page.getByTestId('iniciar-orden')).toBeEnabled();
      await expect(page.getByTestId('formula-resumen').first()).toBeVisible();
    });

    await test.step('ver la fórmula activa en el módulo de Bodega', async () => {
      const respuesta = await page.request.get(
        '/api/v1/bodega/referencias-papa?solo_activas=true',
      );
      const referencias = (await respuesta.json()) as { id: number; nombre: string }[];
      referenciaPapaId = referencias.find((r) => r.nombre === REFERENCIA_PAPA)?.id ?? null;
      expect(referenciaPapaId).toBeGreaterThan(0);

      // Crear una fórmula por la UI: regresión del botón que quedaba
      // deshabilitado al llenar el formulario (reactividad de signals).
      await page.goto('/bodega');
      const menu = page.getByRole('navigation', { name: 'Módulos' });
      const formulas = menu.getByTestId('nav-formula-produccion');
      const enlaceBodega = menu.getByTestId('nav-bodega');
      await expect(enlaceBodega).toHaveAttribute('aria-current', 'page');
      await formulas.click();
      await expect(page).toHaveURL(/\/formula-produccion$/);
      await expect(page.getByRole('heading', { name: 'Fórmula de producción' })).toBeVisible();
      await expect(formulas).toHaveClass(/active-link/);
      await enlaceBodega.hover();
      await expect(formulas).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(formulas).not.toHaveCSS('box-shadow', 'none');
      await expect(enlaceBodega).not.toHaveClass(/active-link/);
      await expect(formulas).toHaveAttribute('aria-current', 'page');
      await expect(menu.locator('[aria-current="page"]')).toHaveCount(1);
      await page.getByTestId('nueva-formula').click();
      await expect(page.getByTestId('formula-papa-form')).toBeVisible();
      await page.getByTestId('formula-papa-nombre').fill('Fórmula UI E2E');
      await page.getByTestId('formula-papa-producto').selectOption({ label: PRODUCTO });
      await page.getByTestId('formula-papa-referencia-0').selectOption({ label: REFERENCIA_PAPA });
      await page.getByTestId('formula-papa-bultos-0').fill('10');
      await expect(page.getByTestId('formula-papa-guardar')).toBeEnabled();
      await cancelarSalida(page, page.getByRole('link', { name: 'Volver a Fórmula de producción' }));
      await expect(page.getByTestId('formula-papa-nombre')).toHaveValue('Fórmula UI E2E');
      await page.getByTestId('formula-papa-guardar').click();
      await expect(page).toHaveURL(/\/formula-produccion\/formulas\/\d+/);
      await expect(formulas).toHaveAttribute('aria-current', 'page');
      await expect(menu.locator('[aria-current="page"]')).toHaveCount(1);

      // La URL cambia al empezar la animación: esperar a que salga el formulario
      // anterior evita seleccionar dos botones durante la transición de nueva a editar.
      await expect(page.getByRole('heading', { name: 'Nueva fórmula', exact: true })).toHaveCount(0);
      await expect(page.getByTestId('formula-papa-form')).toHaveCount(1);
      await expect(page.getByRole('heading', { name: 'Editar fórmula', exact: true })).toBeVisible();
      // Se elimina (nace inactiva) para no dejar basura en la corrida.
      await page.getByTestId('formula-papa-eliminar').click();
      await page.getByRole('button', { name: 'Sí, eliminar' }).click();
      await expect(page).toHaveURL(/\/formula-produccion/);

      // Catálogo de fórmulas: la activa del producto queda marcada.
      await page.goto('/formula-produccion');
      const tarjeta = page.locator('[data-testid^="formula-papa-"]').filter({
        hasText: FORMULA_PAPA,
      });
      await expect(tarjeta.first()).toBeVisible();
      await expect(tarjeta.first()).toContainText('Activa');
      await sinViolacionesCriticas(page, 'fórmulas de producto');

      // Editor: la capacidad del horno (50) y el reparto entre referencias.
      await tarjeta.first().getByText('Editar').click();
      await expect(page.getByTestId('formula-papa-capacidad')).toContainText('/ 50 bultos');
      await page.getByTestId('formula-papa-repartir').click();
      await expect(page.getByTestId('formula-papa-total')).toHaveText('50');
      await sinViolacionesCriticas(page, 'editor de fórmula');

      // El reparto modifica datos editables: cancelar conserva la mezcla.
      const volver = page.getByRole('link', { name: 'Volver a Fórmula de producción' });
      await cancelarSalida(page, volver);
      await expect(page.getByTestId('formula-papa-total')).toHaveText('50');
      page.once('dialog', dialog => dialog.accept());
      await volver.click();
      await expect(page).toHaveURL(/\/formula-produccion/);

      // Bandeja de órdenes: la orden creada aparece con la fórmula lista.
      await page.getByTestId('seccion-ordenes').click();
      await expect(page.getByTestId('bodega-orden-' + ordenId).first()).toBeVisible();
      await expect(page.getByText('Lista').first()).toBeVisible();
      await page.getByRole('button', { name: 'Con fórmula' }).click();
      await expect(page).toHaveURL(/vista=con_formula/);
      await expect(page.getByTestId('bodega-orden-' + ordenId).first()).toBeVisible();
      await sinViolacionesCriticas(page, 'bandeja de fórmula');
    });

    await test.step('conservar notas de fórmula de orden al cancelar la salida', async () => {
      await page.goto(`/formula-produccion/ordenes/${ordenId}`);
      await page.locator('textarea').fill('Nota pendiente E2E');
      const volver = page.getByRole('link', { name: 'Volver a Fórmula de producción' });
      await cancelarSalida(page, volver);
      await expect(page.locator('textarea')).toHaveValue('Nota pendiente E2E');
      page.once('dialog', dialog => dialog.accept());
      await volver.click();
    });

    await test.step('iniciar la producción', async () => {
      await page.goto(`/ordenes/${ordenId}`);
      await page.getByTestId('iniciar-orden').click();
      await expect(page.getByTestId('finalizar-orden')).toBeVisible();
      await expect(page.getByText(/En producción/i).first()).toBeVisible();
    });

    await test.step('registrar la tanda de horno', async () => {
      await page.goto(`/horno/${ordenId}`);
      await esperarPaso(page, 'horario');
      // V17: la app pone la hora de la tanda 1 de la orden.
      await expect(page.getByTestId('numero-tanda')).toContainText('Tanda 1 de 1');
      await continuar(page, 'continuar-horno');

      // Orden de planta: temperatura primero; parada y bultos al final de la hora.
      await esperarPaso(page, 'temperatura');
      await page.getByTestId('temperatura-180').click();
      await cancelarSalida(page, page.getByRole('link', { name: 'Salir del registro' }));
      await esperarPaso(page, 'temperatura');
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'personal_zona_humeda');
      await page.getByTestId('personal-zona-5').click();
      await page.screenshot({ path: info.outputPath('diseno-horno-personal.png'), fullPage: true, animations: 'disabled' });
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'personal_seleccion');
      await page.getByTestId('personal-seleccion-5').click();
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'aceite_inicial');
      await page.getByTestId('tecla-5').click();
      await page.getByTestId('tecla-0').click();
      await expect(page.getByTestId('teclado-valor')).toHaveText('50');
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'aceite_final');
      await page.getByTestId('tecla-4').click();
      await page.getByTestId('tecla-5').click();
      await expect(page.getByTestId('teclado-valor')).toHaveText('45');
      await page.screenshot({ path: info.outputPath('diseno-horno-aceite.png'), fullPage: true, animations: 'disabled' });
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'desperdicio');
      await page.getByTestId('sin-desperdicio').click();

      await esperarPaso(page, 'parada');
      await page.getByTestId('parada-no').click();
      await continuar(page, 'continuar-horno');

      // Con fórmula, la mezcla se precarga con el plan de cada referencia.
      await esperarPaso(page, 'mezcla');
      await expect(page.getByTestId('horno-total-tanda')).toContainText('40');
      await expect(page.getByTestId('horno-mezcla-' + referenciaPapaId)).toBeVisible();
      const bultosMezcla = page.getByTestId('horno-mezcla-' + referenciaPapaId);
      await bultosMezcla.fill('39');
      await expect(page.getByTestId('horno-total-tanda')).toContainText('39');
      await continuar(page, 'continuar-horno');
      await esperarPaso(page, 'resumen');
      await page.getByTestId('horno-atras').click();
      await esperarPaso(page, 'mezcla');
      await expect(bultosMezcla).toHaveValue('39');
      await bultosMezcla.fill('40');
      await capturarPasoHorno(page, info, 'mezcla');
      await sinViolacionesCriticas(page, 'mezcla de horno');
      await continuar(page, 'continuar-horno');

      await esperarPaso(page, 'resumen');
      await expect(page.locator('app-paso-resumen-horno')).toContainText('40 bultos');
      await capturarPasoHorno(page, info, 'resumen');
      await fallarUnaEscritura(page, `**/api/v1/ordenes/${ordenId}/registros-horno`, 422);
      const falloTanda = page.waitForResponse(r =>
        r.url().endsWith(`/api/v1/ordenes/${ordenId}/registros-horno`) && r.request().method() === 'POST',
        { timeout: 15_000 });
      await page.getByTestId('guardar-tanda').click();
      expect((await falloTanda).status()).toBe(422);
      await expect(page.locator('app-avisos')).toContainText('Cantidad de bultos: Usa como máximo 2 decimales.');
      await expect(page.getByTestId('guardar-tanda')).toBeEnabled();
      await cancelarSalida(page, page.getByRole('link', { name: 'Salir del registro' }));
      await esperarPaso(page, 'resumen');
      await page.getByTestId('guardar-tanda').click();
      await expect(page).toHaveURL(/\/horno$/);

      // La orden de una hora ya no permite otra tanda de horno.
      await page.goto(`/horno/${ordenId}`);
      await expect(page.getByTestId('horno-orden-completa')).toBeVisible();
      await expect(page.getByText(REFERENCIA_PAPA).first()).toBeVisible();
      await expect(page.getByTestId('guardar-tanda')).toHaveCount(0);

      await page.goto(`/ordenes/${ordenId}`);
      await page.getByTestId('tab-horno').click();
      await expect(page.getByText('40 bto').first()).toBeVisible();
      await expect(page.getByText('180 °C').first()).toBeVisible();
    });

    await test.step('registrar la recepción de saborizado', async () => {
      await page.goto(`/saborizado/${ordenId}`);
      await esperarPaso(page, 'horario');
      await continuar(page, 'continuar-saborizado');

      // V17: identificar el sabor, pesar las canastillas y, de último, el sabor usado.
      await esperarPaso(page, 'sabor');
      await page.getByTestId('sabor-opcion').first().click();
      await continuar(page, 'continuar-saborizado');

      await esperarPaso(page, 'canastillas');
      await page.getByTestId('tecla-2').click();
      await page.getByTestId('tecla-5').click();
      await expect(page.getByTestId('teclado-valor')).toHaveText('25');
      await page.getByTestId('agregar-canastilla').click();
      await expect(page.getByText('25 kg').first()).toBeVisible();
      // A prueba de errores: 25 kg es posible pero raro (lo normal es 3 a 12 kg).
      await expect(page.getByTestId('continuar-saborizado')).toBeDisabled();
      await page.getByTestId('confirmar-dato').click();
      await continuar(page, 'continuar-saborizado');

      await esperarPaso(page, 'cantidad_sabor');
      await page.getByTestId('tecla-2').click();
      await continuar(page, 'continuar-saborizado');

      await esperarPaso(page, 'resumen');
      await fallarUnaEscritura(page, `**/api/v1/ordenes/${ordenId}/recepciones`);
      const falloRecepcion = page.waitForResponse(r =>
        r.url().endsWith(`/api/v1/ordenes/${ordenId}/recepciones`) && r.request().method() === 'POST',
        { timeout: 15_000 });
      await page.getByTestId('registrar-recepcion').click();
      expect((await falloRecepcion).status()).toBe(503);
      await cancelarSalida(page, page.getByRole('link', { name: 'Salir del registro' }));
      await expect(page.getByText('25 kg').first()).toBeVisible();
      await page.getByTestId('registrar-recepcion').click();
      await expect(page.getByText(/Recepciones ya registradas \(1\)/)).toBeVisible();
      await expect(page.getByTestId('saborizado-orden-completa')).toBeVisible();
      await expect(page.getByTestId('registrar-recepcion')).toHaveCount(0);

      // Cambiar la corrección sin guardar también exige descartar explícitamente.
      await page.getByRole('button', { name: 'Corregir', exact: true }).click();
      await continuar(page, 'continuar-saborizado');
      await esperarPaso(page, 'sabor');
      await continuar(page, 'continuar-saborizado');
      await esperarPaso(page, 'canastillas');
      await continuar(page, 'continuar-saborizado');
      await esperarPaso(page, 'cantidad_sabor');
      await page.getByTestId('tecla-1').click();
      await expect(page.getByTestId('teclado-valor')).toHaveText('21');
      page.once('dialog', dialog => dialog.dismiss());
      await page.getByRole('button', { name: 'Cancelar corrección' }).click();
      await expect(page.getByTestId('teclado-valor')).toHaveText('21');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Cancelar corrección' }).click();
      await expect(page.getByTestId('saborizado-orden-completa')).toBeVisible();

      await page.goto(`/ordenes/${ordenId}`);
      await page.getByTestId('tab-saborizado').click();
      await expect(page.getByText('25 kg').first()).toBeVisible();
    });

    await test.step('ver análisis y exportar CSV', async () => {
      await page.goto('/analisis');
      await expect(page.getByTestId('analisis-titulo')).toBeVisible();
      await expect(page.getByText('Órdenes Procesadas')).toBeVisible();
      await expect(page.getByText(`#${numeroOrden}`).first()).toBeVisible();

      const [descarga] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('exportar-csv').click(),
      ]);

      expect(descarga.suggestedFilename()).toMatch(/^datacontrol_.*\.csv$/);
      const ruta = await descarga.path();
      expect(ruta).not.toBeNull();
      const csv = await readFile(ruta!, 'utf8');
      expect(csv).toContain('numero_orden');
      expect(csv).toContain(numeroOrden);
      expect(csv).toContain(PRODUCTO);
      for (const accion of ['abrir_nueva_orden', 'guardar_tanda', 'guardar_recepcion', 'abrir_kpi']) {
        await expect.poll(() => mediciones.some(m => m.accion === accion && m.resultado === 'ok'
          && m.duracion_ms >= 0 && solicitudes.has(m.operacion_id))).toBe(true);
      }
      expect(mediciones.some(m => m.accion === 'guardar_recepcion' && m.resultado === 'error')).toBe(true);
    });
  });
});

test('protege datos de usuario al cancelar una salida sin guardar', async ({ page }) => {
  await iniciarSesion(page);
  await page.goto('/usuarios/nuevo');
  await page.getByLabel('Nombre completo', { exact: true }).fill('Dato ficticio pendiente');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Volver a usuarios' }).click();
  await expect(page).toHaveURL(/\/usuarios\/nuevo$/);
  await expect(page.getByLabel('Nombre completo', { exact: true })).toHaveValue('Dato ficticio pendiente');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('link', { name: 'Volver a usuarios' }).click();
  await expect(page).toHaveURL(/\/usuarios$/);
});

test('protege selecciones del asistente de órdenes', async ({ page }) => {
  await iniciarSesion(page);
  await page.goto('/ordenes/nueva');
  await page.getByTestId('opcion-destino-exportacion').click();
  await esperarPaso(page, 'categoria');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Salir del asistente' }).click();
  await expect(page).toHaveURL(/\/ordenes\/nueva$/);
  await esperarPaso(page, 'categoria');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('link', { name: 'Salir del asistente' }).click();
  await expect(page).toHaveURL(/\/ordenes$/);
});

test('bodega conserva el borrador al cancelar una sustitución o un descarte', async ({ page }) => {
  await iniciarSesion(page);
  await page.goto('/bodega');
  const fila = page.getByRole('row').filter({ hasText: REFERENCIA_PAPA }).first();
  await fila.getByRole('button', { name: 'Corregir referencia' }).click();
  await page.getByTestId('bodega-nombre').fill('Borrador ficticio sin guardar');
  page.once('dialog', dialog => dialog.dismiss());
  await fila.getByRole('button', { name: 'Corregir referencia' }).click();
  await expect(page.getByTestId('bodega-nombre')).toHaveValue('Borrador ficticio sin guardar');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page.getByTestId('bodega-nombre')).toHaveValue('Borrador ficticio sin guardar');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page.getByTestId('bodega-nombre')).toHaveValue('');
  await page.getByRole('link', { name: 'Ir a Fórmula de producción' }).click();
  await expect(page).toHaveURL(/\/formula-produccion$/);
});
