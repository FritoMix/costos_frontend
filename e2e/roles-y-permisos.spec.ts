import { type Page } from '@playwright/test';
import { test, expect } from './avisos';

/**
 * Matriz de permisos por rol (API + guardas de ruta), de punta a punta.
 *
 * Crea un bodeguero y un operario de horno, comprueba que cada uno solo
 * alcanza sus propias rutas y elimina ambos usuarios al terminar.
 */

const USUARIO = process.env['E2E_ADMIN_USER'] || 'admin';
const PASSWORD = process.env['E2E_ADMIN_PASS'] || '';
const SUFIJO = Date.now().toString().slice(-6);
const CLAVE_INICIAL = 'Clave-Inicial-2026!';

interface ConId {
  id: number;
}

interface Rol extends ConId {
  codigo: string;
}

async function entrar(page: Page, usuario = USUARIO, clave = PASSWORD): Promise<void> {
  await page.goto('/entrar');
  for (let intento = 1; intento <= 4; intento++) {
    await page.getByTestId('login-usuario').fill(usuario);
    await page.getByTestId('login-password').fill(clave);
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

async function api<T>(page: Page, metodo: 'get' | 'post' | 'delete', ruta: string, data?: unknown): Promise<T> {
  const respuesta = await page.request[metodo](
    `/api/v1${ruta}`,
    data === undefined ? undefined : { data },
  );
  expect(respuesta.ok(), `${metodo.toUpperCase()} ${ruta}: ${await respuesta.text()}`).toBeTruthy();
  return (respuesta.status() === 204 ? null : await respuesta.json()) as T;
}

test('bodeguero y operario de horno solo alcanzan sus rutas', async ({ page }) => {
  await entrar(page);
  const roles = await api<Rol[]>(page, 'get', '/usuarios/roles');
  const nombreBodeguero = `bodeguero_e2e_${SUFIJO}`;
  const nombreOperario = `operario_e2e_${SUFIJO}`;

  const bodeguero = await api<ConId>(page, 'post', '/usuarios', {
    nombre_completo: `Bodeguero E2E ${SUFIJO}`,
    nombre_usuario: nombreBodeguero,
    password: CLAVE_INICIAL,
    rol_id: roles.find((r) => r.codigo === 'bodeguero')!.id,
    activo: true,
  });
  const operario = await api<ConId>(page, 'post', '/usuarios', {
    nombre_completo: `Operario E2E ${SUFIJO}`,
    nombre_usuario: nombreOperario,
    password: CLAVE_INICIAL,
    rol_id: roles.find((r) => r.codigo === 'operario_horno')!.id,
    activo: true,
  });

  try {
    // --- Bodeguero ---
    await page.request.post('/api/v1/auth/logout');
    await entrar(page, nombreBodeguero, CLAVE_INICIAL);
    expect((await page.request.get('/api/v1/bodega/referencias-papa')).status()).toBe(200);
    expect((await page.request.get('/api/v1/catalogos/aceites')).status()).toBe(403);
    expect((await page.request.get('/api/v1/bodega/proyeccion')).status()).toBe(403);
    expect(
      (await page.request.post('/api/v1/catalogos/aceites', { data: { nombre: 'No permitido' } }))
        .status(),
    ).toBe(403);
    await page.goto('/catalogos/aceites');
    await expect(page).not.toHaveURL(/\/catalogos\/aceites$/);

    // --- Operario de horno ---
    await page.request.post('/api/v1/auth/logout');
    await entrar(page, nombreOperario, CLAVE_INICIAL);
    expect((await page.request.get('/api/v1/catalogos/aceites')).status()).toBe(200);
    expect(
      (await page.request.post('/api/v1/bodega/referencias-papa', { data: { nombre: 'No permitido' } }))
        .status(),
    ).toBe(403);
    expect((await page.request.get('/api/v1/bodega/proyeccion')).status()).toBe(403);
    await page.goto('/bodega');
    await expect(page).not.toHaveURL(/\/bodega$/);
  } finally {
    await page.request.post('/api/v1/auth/logout');
    await entrar(page);
    await page.request.delete(`/api/v1/usuarios/${bodeguero.id}`);
    await page.request.delete(`/api/v1/usuarios/${operario.id}`);
  }
});
