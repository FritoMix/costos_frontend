import { type Page } from '@playwright/test';
import { test, expect } from './avisos';

/**
 * Matriz editable aceites ↔ categorías (V35), de punta a punta.
 *
 * Crea un aceite desde la pantalla de Catálogos marcando dos categorías,
 * comprueba el payload `categoria_ids` enviado a la API, lo edita para
 * dejarlo sin restricción (`[]`) y limpia el aceite al terminar.
 */

const USUARIO = process.env['E2E_ADMIN_USER'] || 'admin';
const PASSWORD = process.env['E2E_ADMIN_PASS'] || '';
const SUFIJO = Date.now().toString().slice(-6);
const NOMBRE_ACEITE = `Aceite E2E Categorías ${SUFIJO}`;

interface ConId {
  id: number;
}

interface Categoria extends ConId {
  nombre: string;
  activo: boolean;
}

interface Aceite extends ConId {
  nombre: string;
  categoria_ids: number[];
}

async function entrar(page: Page): Promise<void> {
  await page.goto('/entrar');
  for (let intento = 1; intento <= 4; intento++) {
    await page.getByTestId('login-usuario').fill(USUARIO);
    await page.getByTestId('login-password').fill(PASSWORD);
    const [respuesta] = await Promise.all([
      page.waitForResponse(
        (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/auth/login'
      ),
      page.getByTestId('login-submit').click(),
    ]);
    if (respuesta.status() !== 429 || intento === 4) {
      expect(respuesta.status(), 'Respuesta del inicio de sesión').toBe(200);
      return;
    }
    const segundos = Number(respuesta.headers()['retry-after']);
    await new Promise((resolver) => setTimeout(resolver, (segundos > 0 ? segundos : 6) * 1000));
  }
}

test('categorías por aceite editables desde Catálogos', async ({ page }) => {
  await entrar(page);

  const respuestaCategorias = await page.request.get('/api/v1/catalogos/categorias');
  expect(respuestaCategorias.ok()).toBeTruthy();
  const categorias = ((await respuestaCategorias.json()) as Categoria[])
    .filter((c) => c.activo)
    .slice(0, 2);
  expect(categorias.length, 'Debe haber al menos dos categorías activas').toBeGreaterThanOrEqual(2);
  const elegidas = categorias.map((c) => c.id).sort((a, b) => a - b);

  let aceiteId: number | null = null;
  try {
    await page.goto('/catalogos/aceites');
    await expect(page.getByRole('heading', { name: 'Tipos de Aceite' })).toBeVisible();

    await page.getByLabel('Nombre').fill(NOMBRE_ACEITE);
    await page.getByLabel('Densidad (kg/L)').fill('0.9200');
    for (const categoria of categorias) {
      await page.getByTestId('categoria-aceite').filter({ hasText: categoria.nombre }).click();
    }

    const [creacion] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === '/api/v1/catalogos/aceites'
      ),
      page.getByRole('button', { name: 'Agregar aceite' }).click(),
    ]);
    expect(creacion.ok()).toBeTruthy();
    const cuerpoCreacion = creacion.request().postDataJSON() as { categoria_ids: number[] };
    expect([...cuerpoCreacion.categoria_ids].sort((a, b) => a - b)).toEqual(elegidas);
    aceiteId = ((await creacion.json()) as Aceite).id;

    const fila = page.locator('li').filter({ hasText: NOMBRE_ACEITE });
    await expect(fila).toContainText('Categorías:');
    await expect(fila).toContainText(categorias[0]!.nombre);

    await fila.getByRole('button', { name: 'Editar' }).click();
    for (const categoria of categorias) {
      const chip = page.getByTestId('categoria-aceite').filter({ hasText: categoria.nombre });
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await chip.click();
    }

    const [edicion] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === 'PUT' &&
          new URL(r.url()).pathname === `/api/v1/catalogos/aceites/${aceiteId}`
      ),
      page.getByRole('button', { name: 'Guardar cambios' }).click(),
    ]);
    expect(edicion.ok()).toBeTruthy();
    const cuerpoEdicion = edicion.request().postDataJSON() as { categoria_ids: number[] };
    expect(cuerpoEdicion.categoria_ids).toEqual([]);

    await expect(fila).toContainText('Sin restricción de categoría');
  } finally {
    if (aceiteId !== null) {
      await page.request.delete(`/api/v1/catalogos/aceites/${aceiteId}`);
    }
  }
});
