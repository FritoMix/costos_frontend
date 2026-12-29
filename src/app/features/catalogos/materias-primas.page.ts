import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import type { CategoriaCatalogo, MateriaPrima, MateriaPrimaGuardar } from '../../core/modelos/catalogos.model';
import { CatalogosService } from '../../core/servicios/catalogos.service';
import { NotificacionesService } from '../../core/servicios/notificaciones.service';
import { BotonComponent } from '../../ui/boton.component';
import { CargandoComponent } from '../../ui/cargando.component';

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
  imports: [ReactiveFormsModule, RouterLink, BotonComponent, CargandoComponent],
  template: `
    <div class="pagina-contenido mx-auto max-w-5xl">
      <header class="border-b border-slate-200/80 pb-5">
        <a
          routerLink="/catalogos"
          class="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-slate-900"
          >← Volver a Catálogos Maestros</a
        >
        <h1 class="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
          Materia Prima por Categoría
        </h1>
        <p class="mt-1 text-sm font-medium text-slate-500">
          Asigna qué materias primas se producen en cada categoría. El
          asistente de orden las mostrará al elegir la categoría.
        </p>
      </header>

      <!-- ===== 1. Asignar materias primas a una categoría ===== -->
      <section class="mt-8">
        <h2 class="text-lg font-bold text-marca-950 mb-4">
          Asignar materia prima a una categoría
        </h2>

        <div class="grid gap-4 sm:grid-cols-4 items-end">
          <div>
            <label class="mb-1.5 block text-xs font-bold text-slate-700"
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
            <label class="mb-1.5 block text-xs font-bold text-slate-700"
              >Materia prima disponible</label
            >
            <select
              class="campo w-full"
              [formControl]="materiaPrimaSeleccionada"
            >
              <option [value]="null">Selecciona una materia prima…</option>
              @for (mp of materiasPrimasDisponibles(); track mp.id) {
                <option [value]="mp.id">{{ mp.codigo ? mp.codigo + ' - ' : '' }}{{ mp.nombre }}</option>
              }
            </select>
          }

          @if (categoriaSeleccionada.value && materiaPrimaSeleccionada.value) {
            <app-boton
              (click)="asignarMateriaPrima()"
              [cargando]="asignando()"
              variante="primario"
              >Agregar materia prima a la categoría</app-boton
            >
          }
          @if (asignarError()) {
            <p class="text-xs font-semibold text-rose-600 mt-2">{{ asignarError() }}</p>
          }
        </div>

        <!-- Lista de materias primas ya asignadas a la categoría -->
        @if (categoriaSeleccionada.value; as catId) {
          <div class="mt-6">
            <h3 class="text-sm font-bold text-slate-600 mb-2">
              Materias primas de
              <span class="text-marca-700">{{ nombreCategoriaSeleccionada() }}</span>
            </h3>

            @if (materiasAsignadas().length === 0) {
              <p class="text-sm text-slate-500 italic">
                Ninguna materia prima asignada todavía.
              </p>
            } @else {
              <ul class="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                @for (mp of materiasAsignadas(); track mp.id) {
                  <li class="flex items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p class="font-extrabold text-slate-900">
                        @if (mp.codigo) {
                          <span class="text-xs font-bold text-marca-600 uppercase tracking-wider mr-2">
                            {{ mp.codigo }}
                          </span>
                        }
                        {{ mp.nombre }}
                      </p>
                    </div>
                    <app-boton
                      variante="peligro"
                      (click)="desasignarMateriaPrima(mp.id)"
                      [cargando]="desasignando()"
                      >Quitar</app-boton
                    >
                  </li>
                }
              </ul>
            }
          </div>
        }
      </section>

      <!-- ===== 2. CRUD de materias primas ===== -->
      <section class="mt-12 border-t border-slate-200 pt-8">
        <h2 class="text-lg font-bold text-marca-950 mb-4">
          Catálogo de materias primas
        </h2>
        <p class="text-sm text-slate-500 mb-6">
          Crea los tipos de materia prima antes de asignarlos a una categoría.
        </p>

        <form
          class="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-4"
          [formGroup]="formulario"
          (ngSubmit)="guardarMateriaPrima()"
        >
          <div class="sm:col-span-2">
            <label class="mb-1.5 block text-xs font-bold text-slate-700" for="mp-codigo"
              >Código</label
            >
            <input
              id="mp-codigo"
              class="campo"
              formControlName="codigo"
              placeholder="Ej. PLT-01"
            />
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1.5 block text-xs font-bold text-slate-700" for="mp-nombre"
              >Nombre</label
            >
            <input
              id="mp-nombre"
              class="campo"
              formControlName="nombre"
              placeholder="Ej. Maíz granulado"
            />
          </div>

          <label class="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" formControlName="activo" /> Activo
          </label>
          <div class="flex gap-2 sm:col-span-3 sm:justify-end">
            @if (editandoMateriaPrima()) {
              <app-boton variante="secundario" (click)="cancelarMateriaPrima()">Cancelar</app-boton>
            }
            <app-boton tipo="submit" [cargando]="guardandoMateriaPrima()">
              {{ editandoMateriaPrima() ? 'Guardar cambios' : 'Agregar materia prima' }}
            </app-boton>
          </div>
        </form>

        <section class="mt-6">
          @if (cargandoLista()) {
            <app-cargando texto="Cargando materias primas…" />
          } @else if (materiasPrimasLista().length === 0) {
            <p
              class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500"
            >
              Aún no hay materias primas registradas.
            </p>
          } @else {
            <ul class="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              @for (mp of materiasPrimasLista(); track mp.id) {
                <li class="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p class="font-extrabold text-slate-900">
                      @if (mp.codigo) {
                        <span class="text-xs font-bold text-marca-600 uppercase tracking-wider mr-2">
                          {{ mp.codigo }}
                        </span>
                      }
                      {{ mp.nombre }}
                      @if (!mp.activo) {
                        <span class="ml-1 text-xs font-bold text-slate-400">(inactivo)</span>
                      }
                    </p>
                    <p class="mt-1 text-xs text-slate-500">
                      @if (mp.categoria_ids?.length) {
                        <span class="font-semibold text-slate-600">En categorías:</span>
                        {{ nombresCategoriasDeMateriaPrima(mp) }}
                      } @else {
                        <span class="italic">Sin categoría asignada</span>
                      }
                    </p>
                  </div>
                  <div class="flex gap-2">
                    <app-boton variante="secundario" (click)="editarMateriaPrima(mp)">Editar</app-boton>
                    <app-boton variante="peligro" (click)="eliminarMateriaPrima(mp)">Eliminar</app-boton>
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      </section>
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

  /* ---------- Catálogos ---------- */
  protected readonly categorias = signal<CategoriaCatalogo[]>([]);
  protected readonly materiasPrimasLista = signal<MateriaPrima[]>([]);

  /* ---------- Selección de categoría para asignación ---------- */
  protected readonly categoriaSeleccionada = this.fb.control<number | null>(null);
  protected readonly materiaPrimaSeleccionada = this.fb.control<number | null>(null);

  protected readonly formAsignar = this.fb.group({});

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
