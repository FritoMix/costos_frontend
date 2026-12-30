import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';

import type { CategoriaCatalogo, MateriaPrima, MateriaPrimaGuardar } from '../../core/modelos/catalogos.model';
import { CatalogosService } from '../../core/servicios/catalogos.service';
import { NotificacionesService } from '../../core/servicios/notificaciones.service';
import { BotonComponent } from '../../ui/boton.component';
import { CargandoComponent } from '../../ui/cargando.component';
import { IconoComponent } from '../../ui/icono.component';

/**
 * Materia Prima por Categoría (V36/V37).
 *
 * Cada materia prima puede asignarse a varias categorías. Desde esta pantalla
 * el administrador elige una categoría y le asigna los tipos de materia prima
 * que se usan para producirla (p. ej. categoría "Pellet" <- materia prima
 * "Maíz granulado"). Cuando el operario elige la categoría en la orden, la
 * app muestra la materia prima asociada.
 */
@Component({
  selector: 'app-materias-primas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, BotonComponent, CargandoComponent, IconoComponent],
  template: `
    <div class="pagina-contenido mx-auto max-w-5xl">
      <header class="border-b border-slate-200/80 pb-6">
        <a
          routerLink="/catalogos"
          class="mb-3 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-900"
        >
          <app-icono [nombre]="'flechaDerecha'" [tamano]="14" class="-ml-0.5" />
          ← Volver a Catálogos Maestros
        </a>
        <h1 class="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
          Materia Prima por Categoría
        </h1>
        <p class="mt-1 text-sm font-medium text-slate-500">
          Asigna qué materias primas se producen en cada categoría. El
          asistente de orden las mostrará al elegir la categoría.
        </p>
      </header>

      <!-- ===== 1. Asignar materia prima a una categoría ===== -->
      <div class="mt-8">
        <div class="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 sm:p-8">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
            <div>
              <h2 class="text-lg font-bold text-marca-950 flex items-center gap-2">
                <app-icono [nombre]="'hoja'" [tamano]="20" />
                Asignar a una categoría
              </h2>
              <p class="text-sm text-slate-500 mt-0.5">
                Elige una categoría y qué materias primas se producen en ella.
              </p>
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-4 items-end">
            <div class="sm:col-span-2">
              <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                >Categoría</label
              >
              <select
                class="campo w-full"
                [formControl]="categoriaSeleccionada"
                (change)="cargarMateriasDeCategoria()"
              >
                <option [value]="null">Selecciona una categoría…</option>
                @for (cat of categorias(); track cat.id) {
                  <option [value]="cat.id">{{ cat.nombre }}</option>
                }
              </select>
            </div>

            @if (categoriaSeleccionada.value) {
              <div class="sm:col-span-2">
                <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                  >Materia prima disponible</label
                >
                <select class="campo w-full" [formControl]="materiaPrimaSeleccionada">
                  <option [value]="null">Selecciona una materia prima…</option>
                  @for (mp of materiasPrimasDisponibles(); track mp.id) {
                    <option [value]="mp.id">{{ mp.codigo ? mp.codigo + ' - ' : '' }}{{ mp.nombre }}</option>
                  }
                </select>
              </div>
            }

            @if (categoriaSeleccionada.value && materiaPrimaSeleccionada.value) {
              <div class="sm:col-span-2">
                <app-boton
                  (click)="asignarMateriaPrima()"
                  [cargando]="asignando()"
                  variante="primario"
                  class="w-full"
                  >Agregar a la categoría</app-boton
                >
              </div>
            }
            @if (asignarError()) {
              <div class="sm:col-span-4">
                <p class="text-xs font-semibold text-rose-600 flex items-center gap-1.5 mt-1">
                  <app-icono [nombre]="'alerta'" [tamano]="12" />
                  {{ asignarError() }}
                </p>
              </div>
            }
          </div>

          <!-- Lista de materias primas ya asignadas -->
          @if (categoriaSeleccionada.value; as catId) {
            <div class="mt-8 border-t border-slate-100 pt-6">
              <div class="flex items-center justify-between mb-3">
                <h3 class="text-sm font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
                  <app-icono [nombre]="'canasta'" [tamano]="16" />
                  Materias primas de <span class="text-marca-700">{{ nombreCategoriaSeleccionada() }}</span>
                </h3>
              </div>

              @if (materiasAsignadas().length === 0) {
                <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                  <p class="text-sm text-slate-500 flex flex-col items-center gap-2">
                    <app-icono [nombre]="'basura'" [tamano]="24" class="text-slate-400" />
                    Ninguna materia prima asignada todavía.
                  </p>
                </div>
              } @else {
                <ul class="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
                  @for (mp of materiasAsignadas(); track mp.id) {
                    <li class="flex items-center justify-between gap-3 px-4 py-3">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span class="text-xs font-bold text-marca-600 uppercase tracking-wider"
                            >{{ mp.codigo }}</span
                          >
                          <span class="text-sm font-medium text-slate-700 truncate">{{ mp.nombre }}</span>
                        </div>
                      </div>
                      <app-boton
                        variante="peligro"
                        (click)="desasignarMateriaPrima(mp.id)"
                        [cargando]="desasignando()"
                        class="shrink-0"
                        >Quitar</app-boton
                      >
                    </li>
                  }
                </ul>
              }
            </div>
          }
        </div>
      </div>

      <!-- ===== 2. CRUD de materias primas ===== -->
      <div class="mt-8">
        <div class="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 sm:p-8">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
            <div>
              <h2 class="text-lg font-bold text-marca-950 flex items-center gap-2">
                <app-icono [nombre]="'caja'" [tamano]="20" />
                Catálogo de materias primas
              </h2>
              <p class="text-sm text-slate-500 mt-0.5">
                Crea los tipos de materia prima antes de asignarlos a una categoría.
              </p>
            </div>
            @if (!editandoMateriaPrima()) {
              <div class="shrink-0">
                <app-boton
                  (click)="cancelarMateriaPrima()"
                  variante="texto"
                  class="text-xs font-bold text-marca-600 hidden sm:block"
                  >Crear nueva</app-boton
                >
              </div>
            }
          </div>

          <!-- Formulario crear/editar -->
          <form
            class="grid gap-4 sm:grid-cols-4 items-end"
            [formGroup]="formulario"
            (ngSubmit)="guardarMateriaPrima()"
          >
            <div class="sm:col-span-2">
              <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                >Código</label
              >
              <input
                id="mp-codigo"
                class="campo w-full"
                formControlName="codigo"
                placeholder="Ej. PLT-01"
              />
            </div>
            <div class="sm:col-span-2">
              <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                >Nombre</label
              >
              <input
                id="mp-nombre"
                class="campo w-full"
                formControlName="nombre"
                placeholder="Ej. Maíz granulado"
              />
            </div>

            <div class="sm:col-span-2 flex items-center">
              <label class="flex items-center gap-2 text-sm font-semibold text-slate-700"
                ><input type="checkbox" formControlName="activo" /> Activo</label
              >
            </div>

            <div class="sm:col-span-2 flex gap-2 sm:justify-end">
              @if (editandoMateriaPrima()) {
                <app-boton
                  variante="secundario"
                  (click)="cancelarMateriaPrima()"
                  class="flex-1 sm:w-auto"
                  >Cancelar</app-boton
                >
              }
              <app-boton
                tipo="submit"
                [cargando]="guardandoMateriaPrima()"
                class="flex-1 sm:w-auto"
                >{{ editandoMateriaPrima() ? 'Guardar cambios' : 'Agregar materia prima' }}</app-boton
              >
            </div>
          </form>

          <!-- Listado de todas las materias primas -->
          <div class="mt-8">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
              <h3 class="text-sm font-bold text-slate-600 uppercase tracking-wider">
                Todas las materias primas
              </h3>

              <!-- Filtros -->
              <div class="flex flex-col sm:flex-row gap-3 w-full sm:w-auto items-end">
                <div>
                  <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                    >Estado</label
                  >
                  <select
                    class="campo w-full sm:w-32"
                    [formControl]="filtroEstado"
                  >
                    <option value="todos">Todos</option>
                    <option value="activo">Activo</option>
                    <option value="inactivo">Inactivo</option>
                  </select>
                </div>

                <div>
                  <label class="mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider"
                    >Categoría</label
                  >
                  <select
                    class="campo w-full sm:w-48"
                    [formControl]="filtroCategoria"
                  >
                    <option value="">Todas las categorías</option>
                    @for (cat of categorias(); track cat.id) {
                      <option [value]="cat.id">{{ cat.nombre }}</option>
                    }
                  </select>
                </div>

                <div>
                  <app-boton
                    (click)="aplicarFiltros()"
                    variante="primario"
                    class="w-full sm:w-auto"
                    >Buscar</app-boton
                  >
                </div>
              </div>
            </div>

            @if (cargandoLista()) {
              <app-cargando texto="Cargando materias primas…" />
            } @else if (materiasPrimasFiltradas().length === 0) {
              <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                <p class="text-sm text-slate-500 flex flex-col items-center gap-2">
                  <app-icono [nombre]="'basura'" [tamano]="24" class="text-slate-400" />
                  Aún no hay materias primas registradas.
                </p>
              </div>
            } @else {
              <ul class="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
                @for (mp of materiasPrimasFiltradas(); track mp.id) {
                  <li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap">
                    <div class="flex items-center gap-3 min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="text-xs font-bold text-marca-600 uppercase tracking-wider"
                          >{{ mp.codigo }}</span
                        >
                        <span class="text-sm font-medium text-slate-700 truncate">{{ mp.nombre }}</span>
                      </div>
                      @if (!mp.activo) {
                        <span class="ml-1 text-xs font-bold text-slate-400">(inactivo)</span>
                      }
                    </div>

                    <div class="text-xs text-slate-500">
                      @if (mp.categoria_ids?.length; as categoriasIds) {
                        <span class="font-semibold">En: </span>
                        {{ nombresCategoriasDeMateriaPrima(mp) }}
                      } @else {
                        <span class="italic">Sin categoría</span>
                      }
                    </div>

                    <div class="flex gap-2 shrink-0">
                      <app-boton
                        variante="secundario"
                        (click)="editarMateriaPrima(mp)"
                        class="text-xs sm:hidden"
                        >Editar</app-boton
                      >
                      <app-boton
                        variante="peligro"
                        (click)="eliminarMateriaPrima(mp)"
                        class="text-xs sm:hidden"
                        >Eliminar</app-boton
                      >
                    </div>

                    <!-- Acciones en escritorio (lado derecho) -->
                    <div class="hidden sm:flex gap-2 shrink-0">
                      <app-boton
                        variante="secundario"
                        (click)="editarMateriaPrima(mp)"
                        class="text-xs"
                        >Editar</app-boton
                      >
                      <app-boton
                        variante="peligro"
                        (click)="eliminarMateriaPrima(mp)"
                        class="text-xs"
                        >Eliminar</app-boton
                      >
                    </div>
                  </li>
                }
              </ul>
            }
          </div>
        </div>
      </div>
  `,
})
export class MateriasPrimasPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly catalogos = inject(CatalogosService);
  private readonly avisos = inject(NotificacionesService);

  /* ---------- Estado de carga ---------- */
  protected readonly cargandoLista = signal(true);
  protected readonly asignando = signal(false);
  protected readonly desasignando = signal(false);
  protected readonly guardandoMateriaPrima = signal(false);
  protected readonly asignarError = signal<string | null>(null);

  /* ---------- Filtros de listado ---------- */
  protected readonly filtroEstado = new FormControl<'todos' | 'activo' | 'inactivo'>(
    'todos',
  );
  protected readonly filtroCategoria = new FormControl<string>('');

  /** Valores aplicados al filtrar (se actualizan solo al hacer clic en Buscar). */
  protected readonly filtroEstadoAplicado = signal<'todos' | 'activo' | 'inactivo'>(
    'todos',
  );
  protected readonly filtroCategoriaAplicado = signal<string>('');

  /* ---------- Catálogos ---------- */
  protected readonly categorias = signal<CategoriaCatalogo[]>([]);
  protected readonly materiasPrimasLista = signal<MateriaPrima[]>([]);

  /* ---------- Selección de categoría para asignación ---------- */
  protected readonly categoriaSeleccionada = this.fb.control<number | null>(null);
  protected readonly materiaPrimaSeleccionada = this.fb.control<number | null>(null);

  /* ---------- Materias primas asignadas a la categoría seleccionada ---------- */
  protected readonly materiasAsignadas = signal<MateriaPrima[]>([]);

  /* ---------- CRUD de materia prima ---------- */
  protected readonly editandoMateriaPrima = signal<MateriaPrima | null>(null);
  protected readonly formulario = this.fb.group({
    codigo: this.fb.control<string | null>(null),
    nombre: this.fb.nonNullable.control('', Validators.required),
    activo: this.fb.nonNullable.control(true),
  });

  ngOnInit(): void {
    this.cargarTodo();
  }

  private cargarTodo(): void {
    this.cargandoLista.set(true);
    this.catalogos.listarCategorias(true, true).subscribe({
      next: (categorias) => {
        this.categorias.set(categorias as CategoriaCatalogo[]);
      },
    });
    this.catalogos.listarMateriasPrimas(true).subscribe({
      next: (materiasPrimas) => {
        this.materiasPrimasLista.set(materiasPrimas);
        this.cargandoLista.set(false);
      },
      error: () => this.cargandoLista.set(false),
    });
  }

  /* ---------- Asignación ---------- */

  /** Materias primas que aún NO están asignadas a la categoría seleccionada. */
  protected readonly materiasPrimasDisponibles = computed(() => {
    void this.categoriaSeleccionada.value;
    const asignados = new Set(this.materiasAsignadas().map((m) => m.id));
    return this.materiasPrimasLista().filter((mp) => mp.activo && !asignados.has(mp.id));
  });

  protected readonly nombreCategoriaSeleccionada = computed(() => {
    return this.categorias().find((c) => c.id === this.categoriaSeleccionada.value)?.nombre ?? '';
  });

  /** Materias primas filtradas por estado y categoría. */
  protected readonly materiasPrimasFiltradas = computed(() => {
    const estado = this.filtroEstadoAplicado();
    const categoriaId = Number(this.filtroCategoriaAplicado());
    return this.materiasPrimasLista().filter((mp) => {
      const pasaEstado =
        estado === 'todos' || (estado === 'activo' && mp.activo) || (estado === 'inactivo' && !mp.activo);
      const pasaCategoria =
        this.filtroCategoriaAplicado() === '' ||
        (mp.categoria_ids ?? []).includes(categoriaId);
      return pasaEstado && pasaCategoria;
    });
  });

  /** Aplica los filtros seleccionados al hacer clic en Buscar. */
  aplicarFiltros(): void {
    this.filtroEstadoAplicado.set(
      this.filtroEstado.value as 'todos' | 'activo' | 'inactivo',
    );
    this.filtroCategoriaAplicado.set(this.filtroCategoria.value ?? '');
  }

  cargarMateriasDeCategoria(): void {
    this.asignarError.set(null);
    this.materiaPrimaSeleccionada.patchValue(null);
    const categoriaId = this.categoriaSeleccionada.value;
    if (!categoriaId) {
      this.materiasAsignadas.set([]);
      return;
    }
    const categoria = this.categorias().find((c) => c.id === categoriaId);
    const ids = categoria?.materia_prima_ids ?? [];
    this.materiasAsignadas.set(
      this.materiasPrimasLista().filter((mp) => ids.includes(mp.id)),
    );
  }

  asignarMateriaPrima(): void {
    const catId = this.categoriaSeleccionada.value;
    const mpId = this.materiaPrimaSeleccionada.value;
    if (!catId || !mpId) return;

    this.asignarError.set(null);
    this.asignando.set(true);
    this.catalogos.asignarMateriaPrimaACategoria(catId, mpId).subscribe({
      next: () => {
        this.asignando.set(false);
        this.materiaPrimaSeleccionada.patchValue(null);
        this.avisos.exito('Materia prima asignada a la categoría.');
        this.cargarMateriasDeCategoria();
      },
      error: (err) => {
        this.asignando.set(false);
        this.asignarError.set(
          err?.error?.detail ||
            err?.error?.errores?.[0]?.msg ||
            'No se pudo asignar la materia prima a la categoría. Intenta de nuevo.',
        );
      },
    });
  }

  desasignarMateriaPrima(materiaPrimaId: number): void {
    const catId = this.categoriaSeleccionada.value;
    if (!catId) return;

    this.desasignando.set(true);
    this.catalogos.desasignarMateriaPrimaDeCategoria(catId, materiaPrimaId).subscribe({
      next: () => {
        this.desasignando.set(false);
        this.avisos.exito('Materia prima quitada de la categoría.');
        this.cargarMateriasDeCategoria();
      },
      error: () => this.desasignando.set(false),
    });
  }

  /* ---------- CRUD de materia prima ---------- */

  nombresCategoriasDeMateriaPrima(mp: MateriaPrima): string {
    const ids = mp.categoria_ids ?? [];
    if (!ids.length) return '';
    const nombres = this.categorias()
      .filter((c) => ids.includes(c.id))
      .map((c) => c.nombre);
    return nombres.join(', ');
  }

  editarMateriaPrima(mp: MateriaPrima): void {
    this.editandoMateriaPrima.set(mp);
    this.formulario.setValue({
      codigo: mp.codigo ?? null,
      nombre: mp.nombre,
      activo: mp.activo,
    });
  }

  cancelarMateriaPrima(): void {
    this.editandoMateriaPrima.set(null);
    this.formulario.reset({
      codigo: null,
      nombre: '',
      activo: true,
    });
  }

  guardarMateriaPrima(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const valores = this.formulario.getRawValue();
    const datos: MateriaPrimaGuardar = {
      codigo: valores.codigo?.trim() || null,
      nombre: valores.nombre.trim(),
      activo: valores.activo,
      categoria_ids: [],
    };
    const actual = this.editandoMateriaPrima();
    this.guardandoMateriaPrima.set(true);
    const peticion = actual
      ? this.catalogos.actualizarMateriaPrima(actual.id, datos)
      : this.catalogos.crearMateriaPrima(datos);
    peticion.subscribe({
      next: () => {
        this.guardandoMateriaPrima.set(false);
        this.avisos.exito(actual ? 'Materia prima actualizada.' : 'Materia prima agregada.');
        this.cancelarMateriaPrima();
        this.cargarTodo();
      },
      error: () => this.guardandoMateriaPrima.set(false),
    });
  }

  eliminarMateriaPrima(mp: MateriaPrima): void {
    this.catalogos.eliminarMateriaPrima(mp.id).subscribe({
      next: () => {
        this.avisos.exito('Materia prima eliminada.');
        this.cargarTodo();
      },
    });
  }
}
