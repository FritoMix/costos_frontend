import { cambiosGuard } from './core/guards/cambios.guard';
import type { Routes } from '@angular/router';

import { rolGuard, sesionGuard } from './core/guards/sesion.guard';
import { ShellComponent } from './layout/shell.component';

/**
 * Mapa de pantallas.
 *
 * Todas se cargan con loadComponent (carga diferida): el navegador solo
 * descarga el codigo de la pantalla que se abre, no el de la app entera.
 * Eso importa en los equipos de planta y en celulares con poca señal.
 */
export const rutas: Routes = [
  {
    path: 'entrar',
    title: 'Entrar - DATACONTROL',
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    // «¿Olvidaste tu contraseña?»: sin sesión.
    path: 'olvide-clave',
    title: 'Olvidé mi contraseña - DATACONTROL',
    loadComponent: () => import('./features/auth/olvide-clave.page').then((m) => m.OlvideClavePage),
  },
  {
    // Entró con una contraseña temporal: debe crear la suya antes de seguir.
    path: 'crear-clave',
    title: 'Crear contraseña - DATACONTROL',
    canActivate: [sesionGuard],
    loadComponent: () => import('./features/auth/crear-clave.page').then((m) => m.CrearClavePage),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [sesionGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'inicio' },
      {
        path: 'inicio',
        title: 'Inicio - DATACONTROL',
        loadComponent: () => import('./features/inicio/inicio.page').then((m) => m.InicioPage),
      },
      {
        // El supervisor da contraseñas temporales a los usuarios de planta.
        path: 'recuperar-clave',
        title: 'Recuperar contraseña - DATACONTROL',
        canActivate: [rolGuard(['admin', 'supervisor'])],
        loadComponent: () =>
          import('./features/usuarios/recuperar.page').then((m) => m.RecuperarClavePage),
      },
      {
        path: 'mi-cuenta',
        title: 'Mi cuenta - DATACONTROL',
        loadComponent: () =>
          import('./features/auth/mi-cuenta.page').then((m) => m.MiCuentaPage),
      },

      // --- Ordenes (Supervisor y Administrador) ---
      // Órdenes. Ojo con los permisos: GESTIONAR una orden (listar, crear,
      // editar) es de supervisores y administradores, pero VER el detalle lo
      // puede hacer cualquiera con sesión: el operario necesita abrir la
      // orden que le asignaron, sobre todo desde el aviso que le llega.
      // El backend ya lo permite así; aquí se refleja lo mismo.
      {
        path: 'ordenes',
        children: [
          {
            path: '',
            title: 'Órdenes - DATACONTROL',
            canActivate: [rolGuard(['admin', 'supervisor'])],
            loadComponent: () =>
              import('./features/ordenes/ordenes-lista.page').then((m) => m.OrdenesListaPage),
          },
          {
            path: 'nueva',
            canDeactivate: [cambiosGuard],
            title: 'Nueva orden - DATACONTROL',
            canActivate: [rolGuard(['admin', 'supervisor'])],
            // Alta guiada por pasos (asistente tipo Duolingo). La edición
            // sigue usando el formulario clásico (ver ':id/editar').
            loadComponent: () =>
              import('./features/ordenes/orden-asistente.page').then((m) => m.OrdenAsistentePage),
          },
          {
            path: ':id/editar',
            canDeactivate: [cambiosGuard],
            title: 'Editar orden - DATACONTROL',
            canActivate: [rolGuard(['admin', 'supervisor'])],
            loadComponent: () =>
              import('./features/ordenes/orden-formulario.page').then((m) => m.OrdenFormularioPage),
          },
          {
            // Sin rolGuard: solo exige sesión (la hereda del padre). Los
            // botones de gestión dentro de la pantalla siguen ocultos para
            // quien no es dueño de la orden.
            path: ':id',
            title: 'Orden - DATACONTROL',
            loadComponent: () =>
              import('./features/ordenes/orden-detalle.page').then((m) => m.OrdenDetallePage),
          },
        ],
      },

      // --- Bodega de papa (Bodeguero, Supervisor y Administrador) ---
      {
        path: 'bodega',
        title: 'Bodega de Papa - DATACONTROL',
            canDeactivate: [cambiosGuard],
        canActivate: [rolGuard(['admin', 'supervisor', 'bodeguero'])],
        loadComponent: () =>
          import('./features/bodega/bodega-referencias.page').then((m) => m.BodegaReferenciasPage),
      },

      // --- Fórmula de producción (Bodeguero y Administrador) ---
      // Bodega define la mezcla de papa de cada orden; el detalle de la
      // orden vive aquí mismo, sin duplicar la lista del supervisor.
      {
        path: 'formula-produccion',
        canActivate: [rolGuard(['admin', 'bodeguero'])],
        children: [
          {
            path: '',
            title: 'Fórmula de producción - DATACONTROL',
            loadComponent: () =>
              import('./features/formulas/formula-produccion.page').then(
                (m) => m.FormulaProduccionPage,
              ),
          },
          {
            path: 'noche',
            title: 'Fórmula de la noche - DATACONTROL',
            loadComponent: () =>
              import('./features/formulas/formula-noche.page').then((m) => m.FormulaNochePage),
          },
          {
            path: 'ordenes/:id',
            title: 'Fórmula de la orden - DATACONTROL',
            canDeactivate: [cambiosGuard],
            loadComponent: () =>
              import('./features/formulas/formula-orden.page').then((m) => m.FormulaOrdenPage),
          },
          {
            path: 'formulas/nueva',
            title: 'Nueva fórmula - DATACONTROL',
            canDeactivate: [cambiosGuard],
            loadComponent: () =>
              import('./features/formulas/formula-papa-form.page').then(
                (m) => m.FormulaPapaFormPage,
              ),
          },
          {
            path: 'formulas/:id',
            title: 'Editar fórmula - DATACONTROL',
            canDeactivate: [cambiosGuard],
            loadComponent: () =>
              import('./features/formulas/formula-papa-form.page').then(
                (m) => m.FormulaPapaFormPage,
              ),
          },
        ],
      },

      // --- Capacidad de hornos (Administrador y Supervisor) ---
      // Reutiliza la misma pantalla de Hornos. El Supervisor solo ve el
      // formulario de capacidad; el Administrador conserva la edición completa.
      {
        path: 'hornos',
        title: 'Hornos - DATACONTROL',
        canActivate: [rolGuard(['admin', 'supervisor'])],
        loadComponent: () => import('./features/catalogos/hornos.page').then((m) => m.HornosPage),
      },

      // --- Registro de horno (Operario de Horno) ---
      {
        path: 'horno',
        canActivate: [rolGuard(['admin', 'operario_horno'])],
        children: [
          {
            path: '',
            title: 'Registro de horno - DATACONTROL',
            loadComponent: () => import('./features/horno/horno-lista.page').then((m) => m.HornoListaPage),
          },
          {
            path: ':id',
            title: 'Registrar tanda - DATACONTROL',
            canDeactivate: [cambiosGuard],
            // Registro guiado paso a paso: el horario se toma solo y cada
            // tanda dura una hora (ver horno-asistente.page.ts).
            loadComponent: () =>
              import('./features/horno/horno-asistente.page').then((m) => m.HornoAsistentePage),
          },
        ],
      },

      // --- Saborizado (Operario de Saborizado) ---
      {
        path: 'saborizado',
        canActivate: [rolGuard(['admin', 'operario_saborizado'])],
        children: [
          {
            path: '',
            title: 'Saborizado - DATACONTROL',
            loadComponent: () =>
              import('./features/saborizado/saborizado-lista.page').then((m) => m.SaborizadoListaPage),
          },
          {
            path: ':id',
            title: 'Registrar recepción - DATACONTROL',
            canDeactivate: [cambiosGuard],
            loadComponent: () =>
              import('./features/saborizado/saborizado-recepcion.page').then(
                (m) => m.SaborizadoRecepcionPage,
              ),
          },
        ],
      },

      // --- Analisis (Administrador) ---
      {
        path: 'analisis',
        title: 'Análisis - DATACONTROL',
        canActivate: [rolGuard(['admin'])],
        loadComponent: () => import('./features/analisis/analisis.page').then((m) => m.AnalisisPage),
      },

      // --- Catalogos (Administrador) ---
      {
        path: 'catalogos',
        canActivate: [rolGuard(['admin'])],
        children: [
          {
            path: '',
            title: 'Catálogos - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/catalogos-indice.page').then((m) => m.CatalogosIndicePage),
          },
          {
            path: 'categorias',
            title: 'Categorías - DATACONTROL',
            data: { catalogo: 'categorias' },
            loadComponent: () =>
              import('./features/catalogos/catalogo-simple.page').then((m) => m.CatalogoSimplePage),
          },
          {
            path: 'sabores',
            title: 'Sabores - DATACONTROL',
            data: { catalogo: 'sabores' },
            loadComponent: () =>
              import('./features/catalogos/catalogo-simple.page').then((m) => m.CatalogoSimplePage),
          },
          {
            path: 'tipos-desperdicio',
            title: 'Tipos de desperdicio - DATACONTROL',
            data: { catalogo: 'tipos-desperdicio' },
            loadComponent: () =>
              import('./features/catalogos/catalogo-simple.page').then((m) => m.CatalogoSimplePage),
          },
          {
            path: 'turnos',
            title: 'Turnos - DATACONTROL',
            loadComponent: () => import('./features/catalogos/turnos.page').then((m) => m.TurnosPage),
          },
          {
            path: 'hornos',
            title: 'Hornos - DATACONTROL',
            loadComponent: () => import('./features/catalogos/hornos.page').then((m) => m.HornosPage),
          },
          {
            path: 'productos',
            title: 'Productos - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/productos.page').then((m) => m.ProductosPage),
          },
          {
            path: 'configuracion',
            title: 'Configuración - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/configuracion.page').then((m) => m.ConfiguracionPage),
          },
          {
            path: 'variedades',
            title: 'Tipos de materia prima - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/variedades.page').then((m) => m.VariedadesPage),
          },
          {
            path: 'aceites',
            title: 'Tipos de aceite - DATACONTROL',
            loadComponent: () => import('./features/catalogos/aceites.page').then((m) => m.AceitesPage),
          },
          {
            path: 'materias-primas',
            title: 'Materia prima por categoría - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/materias-primas.page').then((m) => m.MateriasPrimasPage),
          },
          {
            path: 'densidad-aceite',
            title: 'Densidad del aceite - DATACONTROL',
            loadComponent: () =>
              import('./features/catalogos/densidad-aceite.page').then((m) => m.DensidadAceitePage),
          },
        ],
      },

      // --- Usuarios (Administrador) ---
      {
        path: 'usuarios',
        canActivate: [rolGuard(['admin'])],
        children: [
          {
            path: '',
            title: 'Usuarios - DATACONTROL',
            loadComponent: () =>
              import('./features/usuarios/usuarios-lista.page').then((m) => m.UsuariosListaPage),
          },
          {
            path: 'nuevo',
            canDeactivate: [cambiosGuard],
            title: 'Nuevo usuario - DATACONTROL',
            loadComponent: () =>
              import('./features/usuarios/usuario-formulario.page').then(
                (m) => m.UsuarioFormularioPage,
              ),
          },
          {
            path: ':id',
            title: 'Editar usuario - DATACONTROL',
            canDeactivate: [cambiosGuard],
            loadComponent: () =>
              import('./features/usuarios/usuario-formulario.page').then(
                (m) => m.UsuarioFormularioPage,
              ),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
