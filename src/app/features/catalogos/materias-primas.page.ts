import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import type { CategoriaCatalogo, MateriaPrima, MateriaPrimaGuardar } from '../../core/modelos/catalogos.model';
import { CatalogosService } from '../../core/servicios/catalogos.service';
import { NotificacionesService } from '../../core/servicios/notificaciones.service';
import { BotonComponent } from '../../ui/boton.component';
import { CargandoComponent } from '../../ui/cargando.component';

/**
 * Materias primas por categoría (V36).
 *
 * Cada materia prima puede asignarse a varias categorías. Cuando el
 * operario elige una categoría en la orden, la app muestra la materia prima
 * asociada (si la hay) para que quede registrada con la orden.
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
          Define qué materia prima se produce en cada categoría (p. ej. «pellet»
          → «Máiz»). El asistente de orden mostrará la materia prima asociada
          al elegir la categoría. Sin materias primas asignadas, no restringe.
        </p>
      </header>

      <form
        class="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-4"
        [formGroup]="formulario"
        (ngSubmit)="guardar()"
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
            placeholder="Ej. Máiz / Grano"
          />
        </div>

        <div class="sm:col-span-4">
          <span class="mb-1 block text-xs font-bold text-slate-700">Categorías donde aplica</span>
          <p class="mb-2 text-xs font-medium text-slate-500">
            Marca las categorías que se producen con esta materia prima. Si no
            marcas ninguna, no restringe.
          </p>
          <div class="flex flex-wrap gap-2" data-testid="categorias-materia-prima">
            @for (cat of categorias(); track cat.id) {
              <button
                type="button"
                data-testid="categoria-materia-prima"
                (click)="alternarCategoria(cat.id)"
                [attr.aria-pressed]="categoriasElegidas().has(cat.id)"
                class="inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all"
                [class]="
                  categoriasElegidas().has(cat.id)
                    ? 'border-marca-600 bg-marca-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                "
              >
                @if (categoriasElegidas().has(cat.id)) {
                  <svg
                    class="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="3"
                    aria-hidden="true"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                }
                {{ cat.nombre }}
              </button>
            } @empty {
              <span class="text-xs text-slate-400">No hay categorías activas.</span>
            }
          </div>
        </div>

        <label class="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" formControlName="activo" /> Activo
        </label>
        <div class="flex gap-2 sm:col-span-3 sm:justify-end">
          @if (editando()) {
            <app-boton variante="secundario" (click)="cancelar()">Cancelar</app-boton>
          }
          <app-boton tipo="submit" [cargando]="enviando()">
            {{ editando() ? 'Guardar cambios' : 'Agregar materia prima' }}
          </app-boton>
        </div>
      </form>

      <section class="mt-6">
        @if (cargando()) {
          <app-cargando texto="Cargando materias primas…" />
        } @else if (materiasPrimas().length === 0) {
          <p
            class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500"
          >
            Aún no hay materias primas registradas.
          </p>
        } @else {
          <ul class="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            @for (mp of materiasPrimas(); track mp.id) {
              <li class="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p class="font-extrabold text-slate-900">
                    @if (mp.codigo) {
                      <span class="text-xs font-bold text-marca-600 uppercase tracking-wider mr-2">{{ mp.codigo }}</span>
                    }
                    {{ mp.nombre }}
                    @if (!mp.activo) {
                      <span class="ml-1 text-xs font-bold text-slate-400">(inactivo)</span>
                    }
                  </p>
                  <p class="mt-1 text-xs text-slate-500">
                    @if (nombresCategorias(mp); as nombres) {
                      <span class="font-semibold text-slate-600">Categorías:</span> {{ nombres }}
                    } @else {
                      <span class="italic">Sin restricción de categoría</span>
                    }
                  </p>
                </div>
                <div class="flex gap-2">
                  <app-boton variante="secundario" (click)="editar(mp)">Editar</app-boton>
                  <app-boton variante="peligro" (click)="eliminar(mp)">Eliminar</app-boton>
                </div>
              </li>
            }
          </ul>
        }
      </section>
    </div>
  `,
})
export class MateriasPrimasPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly catalogos = inject(CatalogosService);
  private readonly avisos = inject(NotificacionesService);

  protected readonly cargando = signal(true);
  protected readonly enviando = signal(false);
  protected readonly materiasPrimas = signal<MateriaPrima[]>([]);
  protected readonly editando = signal<MateriaPrima | null>(null);
  protected readonly categorias = signal<CategoriaCatalogo[]>([]);
  protected readonly categoriasElegidas = signal<Set<number>>(new Set());

  protected readonly formulario = this.fb.group({
    codigo: this.fb.control<string | null>(null),
    nombre: this.fb.nonNullable.control('', Validators.required),
    activo: this.fb.nonNullable.control(true),
  });

  ngOnInit(): void {
    this.catalogos.listarCategorias(false, true).subscribe({
      next: (categorias) => this.categorias.set(categorias),
    });
    this.cargar();
  }

  private cargar(): void {
    this.cargando.set(true);
    this.catalogos.listarMateriasPrimas().subscribe({
      next: (materiasPrimas) => {
        this.materiasPrimas.set(materiasPrimas);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  protected alternarCategoria(id: number): void {
    this.categoriasElegidas.update((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) {
        nuevo.delete(id);
      } else {
        nuevo.add(id);
      }
      return nuevo;
    });
  }

  protected nombresCategorias(mp: MateriaPrima): string | null {
    const ids = mp.categoria_ids ?? [];
    if (!ids.length) return null;
    const nombres = this.categorias()
      .filter((c) => ids.includes(c.id))
      .map((c) => c.nombre);
    return nombres.length ? nombres.join(', ') : ids.join(', ');
  }

  protected editar(mp: MateriaPrima): void {
    this.editando.set(mp);
    this.categoriasElegidas.set(new Set(mp.categoria_ids ?? []));
    this.formulario.setValue({
      codigo: mp.codigo ?? null,
      nombre: mp.nombre,
      activo: mp.activo,
    });
  }

  protected cancelar(): void {
    this.editando.set(null);
    this.categoriasElegidas.set(new Set());
    this.formulario.reset({
      codigo: null,
      nombre: '',
      activo: true,
    });
  }

  protected guardar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const valores = this.formulario.getRawValue();
    const datos: MateriaPrimaGuardar = {
      codigo: valores.codigo?.trim() || null,
      nombre: valores.nombre.trim(),
      activo: valores.activo,
      categoria_ids: [...this.categoriasElegidas()],
    };
    const actual = this.editando();
    this.enviando.set(true);
    const peticion = actual
      ? this.catalogos.actualizarMateriaPrima(actual.id, datos)
      : this.catalogos.crearMateriaPrima(datos);
    peticion.subscribe({
      next: () => {
        this.enviando.set(false);
        this.avisos.exito(actual ? 'Materia prima actualizada.' : 'Materia prima agregada.');
        this.cancelar();
        this.cargar();
      },
      error: () => this.enviando.set(false),
    });
  }

  protected eliminar(mp: MateriaPrima): void {
    this.catalogos.eliminarMateriaPrima(mp.id).subscribe({
      next: () => {
        this.avisos.exito('Materia prima eliminada.');
        this.cargar();
      },
    });
  }
}
