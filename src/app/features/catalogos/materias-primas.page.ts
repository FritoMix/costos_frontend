import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import type {
  CategoriaCatalogo,
  MateriaPrima,
  MateriaPrimaGuardar,
} from '../../core/modelos/catalogos.model';
import { CatalogosService } from '../../core/servicios/catalogos.service';
import { NotificacionesService } from '../../core/servicios/notificaciones.service';
import { CargandoComponent } from '../../ui/cargando.component';

const COLORES_PUNTO = [
  'bg-orange-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-rose-500',
];

/**
 * Materia Prima por Categoría (V36/V37).
 *
 * Cada materia prima puede asignarse a varias categorías. Desde esta pantalla
 * el administrador elige una categoría y marca las materias primas que se usan
 * para producirla. Cuando el operario elige la categoría en la orden, el
 * asistente muestra las materias primas asociadas.
 */
@Component({
  selector: 'app-materias-primas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, CargandoComponent],
  template: `
    <div class="pagina-contenido mx-auto max-w-7xl space-y-6">
      <!-- ===== Cabecera + KPIs ===== -->
      <header class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <a
            routerLink="/catalogos"
            class="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-marca-700 transition hover:text-marca-900"
          >
            <svg aria-hidden="true" class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>
            Volver a Catálogos Maestros
          </a>
          <h1 class="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            Materia Prima por Categoría
          </h1>
          <p class="mt-1 max-w-xl text-sm font-medium text-slate-500">
            Asigna qué materias primas se producen en cada categoría. El asistente de orden las
            mostrará al elegir la categoría.
          </p>
        </div>

        <div class="grid grid-cols-3 gap-3 sm:flex sm:flex-wrap">
          <div class="rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-center shadow-sm sm:min-w-36 sm:px-5">
            <div class="text-xl font-black text-marca-800 sm:text-2xl">
              {{ materiasPrimasLista().length }}
            </div>
            <div class="mt-0.5 text-[10px] font-bold tracking-wider text-slate-500 uppercase sm:text-[11px]">
              Total materias primas
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-center shadow-sm sm:min-w-32 sm:px-5">
            <div class="text-xl font-black text-marca-800 sm:text-2xl">
              {{ categorias().length }}
            </div>
            <div class="mt-0.5 text-[10px] font-bold tracking-wider text-slate-500 uppercase sm:text-[11px]">
              Categorías
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-center shadow-sm sm:min-w-36 sm:px-5">
            <div class="text-xl font-black text-marca-800 sm:text-2xl">
              {{ totalAsignadas() }} / {{ totalSinAsignar() }}
            </div>
            <div class="mt-0.5 text-[10px] font-bold tracking-wider text-slate-500 uppercase sm:text-[11px]">
              Asignadas / Sin asignar
            </div>
          </div>
        </div>
      </header>

      <!-- ===== Fila principal: Asignación (izq) + Catálogo rápido (der) ===== -->
      <div class="grid items-start gap-6 lg:grid-cols-12">
        <!-- 1. Asignar a una categoría -->
        <section class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7">
          <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl border border-marca-100 bg-marca-50 text-marca-700">
                <svg aria-hidden="true" class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>
              </span>
              <h2 class="text-base font-bold text-slate-900 sm:text-lg">Asignar a una categoría</h2>
            </div>

            <span class="rounded-full border border-marca-200/80 bg-marca-50 px-3 py-1 text-xs font-bold text-marca-700">
              {{ seleccionadasIds().size }} seleccionadas
            </span>
          </div>

          <!-- Selector de categoría en pastillas -->
          <div class="mb-4">
            <p class="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">Categoría</p>
            <div class="flex flex-wrap gap-2">
              @for (cat of categorias(); track cat.id; let idx = $index) {
                @let activa = categoriaSeleccionadaId() === cat.id;
                <button
                  type="button"
                  (click)="seleccionarCategoria(cat.id)"
                  class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                  [class]="
                    activa
                      ? 'border-marca-700 bg-marca-700 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-marca-300 hover:bg-slate-50'
                  "
                >
                  <span
                    class="size-2 rounded-full"
                    [class]="activa ? 'bg-white' : colorPunto(idx)"
                  ></span>
                  <span>{{ cat.nombre }}</span>
                  <span
                    class="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none"
                    [class]="activa ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'"
                  >
                    {{ cat.materia_prima_ids?.length ?? 0 }}
                  </span>
                </button>
              }
            </div>
          </div>

          <!-- Ya asignadas a la categoría activa -->
          @if (categoriaSeleccionadaId()) {
            <div class="mb-4">
              <p class="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Ya asignadas a {{ nombreCategoriaSeleccionada() }}
              </p>
              @if (materiasYaAsignadas().length === 0) {
                <p class="text-xs italic text-slate-400">Ninguna materia prima asignada todavía.</p>
              } @else {
                <div class="flex flex-wrap gap-1.5">
                  @for (mp of materiasYaAsignadas(); track mp.id) {
                    <span class="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      <svg aria-hidden="true" class="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                      {{ mp.nombre }}
                    </span>
                  }
                </div>
              }
            </div>
          }

          <!-- Buscador de checklist -->
          <div class="relative mb-3">
            <svg
              aria-hidden="true"
              class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              [formControl]="busquedaChecklist"
              placeholder="Buscar materia prima por código o nombre..."
              class="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
            />
          </div>

          <!-- Lista con checkboxes -->
          <div class="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            @if (cargandoLista()) {
              <div class="p-6">
                <app-cargando texto="Cargando materias primas…" />
              </div>
            } @else if (materiasChecklistFiltradas().length === 0) {
              <div class="p-6 text-center text-sm text-slate-400">
                No se encontraron materias primas con ese criterio.
              </div>
            } @else {
              @for (mp of materiasChecklistFiltradas(); track mp.id) {
                @let marcada = seleccionadasIds().has(mp.id);
                <label
                  class="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors"
                  [class]="marcada ? 'bg-sky-50/70 hover:bg-sky-50' : 'bg-white hover:bg-slate-50'"
                >
                  <div class="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      [checked]="marcada"
                      (change)="alternarSeleccion(mp.id)"
                      class="size-4 shrink-0 cursor-pointer rounded border-slate-300 accent-marca-700"
                    />
                    <span class="w-16 shrink-0 truncate font-mono text-xs font-bold text-marca-700 uppercase">
                      {{ mp.codigo || '—' }}
                    </span>
                    <span class="truncate text-sm font-medium text-slate-800">
                      {{ mp.nombre }}
                    </span>
                  </div>

                  <div class="flex shrink-0 items-center gap-2">
                    @if (!mp.activo) {
                      <span class="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                        Inactivo
                      </span>
                    } @else if (marcada) {
                      <svg aria-hidden="true" class="size-4 text-marca-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    }
                  </div>
                </label>
              }
            }
          </div>

          @if (asignarError()) {
            <p class="mt-3 text-xs font-semibold text-rose-600">
              {{ asignarError() }}
            </p>
          }

          <!-- Acciones del bloque izquierdo -->
          <div class="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                (click)="seleccionarTodas()"
                [disabled]="!categoriaSeleccionadaId() || materiasChecklistFiltradas().length === 0"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg aria-hidden="true" class="size-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/></svg>
                Seleccionar todo
              </button>
              <button
                type="button"
                (click)="limpiarSeleccion()"
                [disabled]="!categoriaSeleccionadaId() || seleccionadasIds().size === 0"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg aria-hidden="true" class="size-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>
                Limpiar
              </button>
            </div>

            <button
              type="button"
              (click)="guardarAsignacion()"
              [disabled]="!categoriaSeleccionadaId() || asignando()"
              class="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-marca-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-marca-800 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
            >
              <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg>
              {{ asignando() ? 'Guardando…' : 'Guardar asignación' }}
            </button>
          </div>
        </section>

        <!-- 2. Catálogo de materias primas (crear / editar) -->
        <section class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 lg:col-span-5">
          <div class="mb-5 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <span class="grid size-9 shrink-0 place-items-center rounded-xl border border-marca-100 bg-marca-50 text-marca-700">
                <svg aria-hidden="true" class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
              </span>
              <h2 class="text-base font-bold text-slate-900 sm:text-lg">
                Catálogo de materias primas
              </h2>
            </div>

            <button
              type="button"
              (click)="cancelarMateriaPrima()"
              class="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-marca-700 transition hover:text-marca-900"
            >
              <svg aria-hidden="true" class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
              Crear nueva
            </button>
          </div>

          <form [formGroup]="formulario" (ngSubmit)="guardarMateriaPrima()" class="space-y-4">
            <div>
              <label for="mp-codigo" class="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Código
              </label>
              <input
                id="mp-codigo"
                type="text"
                formControlName="codigo"
                placeholder="Ej. PLT-01"
                class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
              />
            </div>

            <div>
              <label for="mp-nombre" class="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Nombre
              </label>
              <input
                id="mp-nombre"
                type="text"
                formControlName="nombre"
                placeholder="Ej. Maíz granulado"
                class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
              />
              @if (formulario.controls.nombre.touched && formulario.controls.nombre.invalid) {
                <p class="mt-1 text-xs font-semibold text-rose-600">
                  El nombre es obligatorio.
                </p>
              }
            </div>

            <!-- Toggle Activo -->
            <div class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div>
                <div class="text-sm font-bold text-slate-800">Activo</div>
                <div class="text-xs text-slate-500">Visible en el asistente de orden</div>
              </div>
              <button
                type="button"
                role="switch"
                [attr.aria-checked]="formulario.controls.activo.value"
                (click)="alternarActivoFormulario()"
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-500"
                [class]="formulario.controls.activo.value ? 'bg-marca-700' : 'bg-slate-300'"
              >
                <span
                  class="inline-block size-4.5 rounded-full bg-white shadow transition-transform"
                  [class]="formulario.controls.activo.value ? 'translate-x-5.5' : 'translate-x-1'"
                ></span>
              </button>
            </div>

            <div class="flex flex-col gap-2 pt-1 sm:flex-row">
              @if (editandoMateriaPrima()) {
                <button
                  type="button"
                  (click)="cancelarMateriaPrima()"
                  class="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
                >
                  Cancelar
                </button>
              }
              <button
                type="submit"
                [disabled]="guardandoMateriaPrima()"
                class="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marca-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-marca-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
                {{
                  guardandoMateriaPrima()
                    ? 'Guardando…'
                    : editandoMateriaPrima()
                      ? 'Guardar cambios'
                      : 'Agregar materia prima'
                }}
              </button>
            </div>

            <p class="text-center text-xs text-slate-400">
              La nueva materia prima queda «Sin asignar» hasta que la marques en una categoría.
            </p>
          </form>
        </section>
      </div>

      <!-- ===== 3. Tabla inferior: Todas las materias primas ===== -->
      <section class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-bold text-slate-900 sm:text-lg">Todas las materias primas</h2>
          <span class="text-xs font-semibold text-slate-500">
            {{ materiasPrimasFiltradas().length }} de {{ materiasPrimasLista().length }} registros
          </span>
        </div>

        <!-- Barra de filtros -->
        <div class="mb-5 grid items-end gap-3 sm:grid-cols-12">
          <div class="sm:col-span-5">
            <label for="filtro-buscar" class="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Buscar
            </label>
            <div class="relative">
              <svg
                aria-hidden="true"
                class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                id="filtro-buscar"
                type="search"
                [formControl]="filtroTexto"
                (keydown.enter)="aplicarFiltros()"
                placeholder="Por código o nombre..."
                class="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
              />
            </div>
          </div>

          <div class="sm:col-span-2">
            <label for="filtro-estado" class="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Estado
            </label>
            <select
              id="filtro-estado"
              [formControl]="filtroEstado"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
            >
              <option value="todos">Todos</option>
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
            </select>
          </div>

          <div class="sm:col-span-2">
            <label for="filtro-categoria" class="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Categoría
            </label>
            <select
              id="filtro-categoria"
              [formControl]="filtroCategoria"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
            >
              <option value="">Todas</option>
              @for (cat of categorias(); track cat.id) {
                <option [value]="cat.id">{{ cat.nombre }}</option>
              }
            </select>
          </div>

          <div class="flex gap-2 sm:col-span-3 sm:justify-end">
            <button
              type="button"
              (click)="aplicarFiltros()"
              class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-marca-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-marca-800 sm:flex-none sm:text-sm"
            >
              <svg aria-hidden="true" class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              Buscar
            </button>
            <button
              type="button"
              (click)="limpiarFiltros()"
              class="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:flex-none sm:text-sm"
            >
              <svg aria-hidden="true" class="size-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              Limpiar
            </button>
          </div>
        </div>

        @if (cargandoLista()) {
          <app-cargando texto="Cargando materias primas…" />
        } @else if (materiasPrimasFiltradas().length === 0) {
          <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p class="text-sm font-medium text-slate-500">
              No hay materias primas que coincidan con los filtros actuales.
            </p>
          </div>
        } @else {
          <div class="overflow-x-auto rounded-xl border border-slate-200">
            <table class="w-full min-w-160 border-collapse text-left text-sm">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <th class="px-4 py-3">Código</th>
                  <th class="px-4 py-3">Nombre</th>
                  <th class="px-4 py-3">Categorías asignadas</th>
                  <th class="px-4 py-3">Estado</th>
                  <th class="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (mp of materiasPrimasFiltradas(); track mp.id) {
                  <tr class="transition-colors hover:bg-slate-50/70">
                    <td class="px-4 py-3.5 font-mono text-xs font-bold text-marca-700 uppercase whitespace-nowrap">
                      {{ mp.codigo || '—' }}
                    </td>
                    <td class="px-4 py-3.5 font-semibold text-slate-900">
                      {{ mp.nombre }}
                    </td>
                    <td class="px-4 py-3.5">
                      @let cats = categoriasDeMateriaPrima(mp);
                      @if (cats.length > 0) {
                        <div class="flex flex-wrap gap-1.5">
                          @for (cat of cats; track cat.id) {
                            <span class="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                              <span class="size-1.5 rounded-full bg-amber-500"></span>
                              {{ cat.nombre }}
                            </span>
                          }
                        </div>
                      } @else {
                        <span class="text-xs italic text-slate-400">Sin asignar</span>
                      }
                    </td>
                    <td class="px-4 py-3.5 whitespace-nowrap">
                      @if (mp.activo) {
                        <span class="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <span class="size-1.5 rounded-full bg-emerald-500"></span>
                          Activo
                        </span>
                      } @else {
                        <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
                          <span class="size-1.5 rounded-full bg-slate-400"></span>
                          Inactivo
                        </span>
                      }
                    </td>
                    <td class="px-4 py-3.5 text-right whitespace-nowrap">
                      <div class="inline-flex items-center gap-2">
                        <button
                          type="button"
                          (click)="editarMateriaPrima(mp)"
                          class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-marca-300 hover:bg-slate-50"
                        >
                          <svg aria-hidden="true" class="size-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                          Editar
                        </button>
                        <button
                          type="button"
                          (click)="eliminarMateriaPrima(mp)"
                          class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/50 px-2.5 py-1.5 text-xs font-bold text-rose-600 transition hover:bg-rose-100"
                        >
                          <svg aria-hidden="true" class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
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
  protected readonly guardandoMateriaPrima = signal(false);
  protected readonly asignarError = signal<string | null>(null);

  /* ---------- Catálogos ---------- */
  protected readonly categorias = signal<CategoriaCatalogo[]>([]);
  protected readonly materiasPrimasLista = signal<MateriaPrima[]>([]);

  /* ---------- Panel izquierdo: asignación por categoría ---------- */
  protected readonly categoriaSeleccionadaId = signal<number | null>(null);
  protected readonly seleccionadasIds = signal<Set<number>>(new Set());
  protected readonly busquedaChecklist = new FormControl<string>('', { nonNullable: true });
  private readonly terminoChecklist = signal('');

  /* ---------- Panel derecho: CRUD materia prima ---------- */
  protected readonly editandoMateriaPrima = signal<MateriaPrima | null>(null);
  protected readonly formulario = this.fb.group({
    codigo: this.fb.control<string | null>(null),
    nombre: this.fb.nonNullable.control('', Validators.required),
    activo: this.fb.nonNullable.control(true),
  });

  /* ---------- Tabla inferior: filtros ---------- */
  protected readonly filtroTexto = new FormControl<string>('', { nonNullable: true });
  protected readonly filtroEstado = new FormControl<'todos' | 'activo' | 'inactivo'>('todos', {
    nonNullable: true,
  });
  protected readonly filtroCategoria = new FormControl<string>('', { nonNullable: true });

  protected readonly filtroTextoAplicado = signal('');
  protected readonly filtroEstadoAplicado = signal<'todos' | 'activo' | 'inactivo'>('todos');
  protected readonly filtroCategoriaAplicado = signal('');

  constructor() {
    this.busquedaChecklist.valueChanges.subscribe((valor) => {
      this.terminoChecklist.set(valor.trim().toLowerCase());
    });
  }

  ngOnInit(): void {
    this.cargarTodo();
  }

  private cargarTodo(): void {
    this.cargandoLista.set(true);
    forkJoin({
      categorias: this.catalogos.listarCategorias(true, true),
      materias: this.catalogos.listarMateriasPrimas(false, true),
    }).subscribe({
      next: ({ categorias, materias }) => {
        const cats = categorias as CategoriaCatalogo[];
        this.categorias.set(cats);
        this.materiasPrimasLista.set(materias);
        this.cargandoLista.set(false);

        const actualId = this.categoriaSeleccionadaId();
        const existeActual = actualId !== null && cats.some((c) => c.id === actualId);
        const objetivo = existeActual ? actualId : (cats[0]?.id ?? null);
        if (objetivo !== null) {
          this.seleccionarCategoria(objetivo);
        }
      },
      error: () => this.cargandoLista.set(false),
    });
  }

  /* ---------- KPIs ---------- */
  protected readonly totalAsignadas = computed(
    () => this.materiasPrimasLista().filter((mp) => (mp.categoria_ids?.length ?? 0) > 0).length,
  );

  protected readonly totalSinAsignar = computed(
    () => this.materiasPrimasLista().filter((mp) => (mp.categoria_ids?.length ?? 0) === 0).length,
  );

  /* ---------- Panel izquierdo ---------- */
  protected readonly nombreCategoriaSeleccionada = computed(() => {
    const id = this.categoriaSeleccionadaId();
    return this.categorias().find((c) => c.id === id)?.nombre ?? '';
  });

  protected readonly materiasYaAsignadas = computed(() => {
    const cat = this.categorias().find((c) => c.id === this.categoriaSeleccionadaId());
    const ids = new Set(cat?.materia_prima_ids ?? []);
    return this.materiasPrimasLista().filter((mp) => ids.has(mp.id));
  });

  protected readonly materiasChecklistFiltradas = computed(() => {
    const q = this.terminoChecklist();
    const lista = this.materiasPrimasLista();
    if (!q) return lista;
    return lista.filter(
      (mp) =>
        (mp.codigo ?? '').toLowerCase().includes(q) || mp.nombre.toLowerCase().includes(q),
    );
  });

  protected colorPunto(indice: number): string {
    return COLORES_PUNTO[indice % COLORES_PUNTO.length];
  }

  protected seleccionarCategoria(catId: number): void {
    this.asignarError.set(null);
    this.categoriaSeleccionadaId.set(catId);
    const cat = this.categorias().find((c) => c.id === catId);
    this.seleccionadasIds.set(new Set(cat?.materia_prima_ids ?? []));
  }

  protected alternarSeleccion(mpId: number): void {
    this.seleccionadasIds.update((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(mpId)) {
        siguiente.delete(mpId);
      } else {
        siguiente.add(mpId);
      }
      return siguiente;
    });
  }

  protected seleccionarTodas(): void {
    this.seleccionadasIds.update((actual) => {
      const siguiente = new Set(actual);
      for (const mp of this.materiasChecklistFiltradas()) {
        siguiente.add(mp.id);
      }
      return siguiente;
    });
  }

  protected limpiarSeleccion(): void {
    this.seleccionadasIds.set(new Set());
  }

  protected guardarAsignacion(): void {
    const catId = this.categoriaSeleccionadaId();
    if (!catId) return;

    const cat = this.categorias().find((c) => c.id === catId);
    const actuales = new Set(cat?.materia_prima_ids ?? []);
    const nuevas = this.seleccionadasIds();

    const porAgregar = [...nuevas].filter((id) => !actuales.has(id));
    const porQuitar = [...actuales].filter((id) => !nuevas.has(id));

    if (porAgregar.length === 0 && porQuitar.length === 0) {
      this.avisos.exito('La asignación ya está al día.');
      return;
    }

    const peticiones = [
      ...porAgregar.map((mpId) => this.catalogos.asignarMateriaPrimaACategoria(catId, mpId)),
      ...porQuitar.map((mpId) => this.catalogos.desasignarMateriaPrimaDeCategoria(catId, mpId)),
    ];

    this.asignarError.set(null);
    this.asignando.set(true);
    forkJoin(peticiones).subscribe({
      next: () => {
        this.asignando.set(false);
        this.avisos.exito('Asignación guardada.');
        this.cargarTodo();
      },
      error: (err) => {
        this.asignando.set(false);
        this.asignarError.set(
          err?.error?.detail ||
            err?.error?.errores?.[0]?.msg ||
            'No se pudo guardar la asignación. Intenta de nuevo.',
        );
      },
    });
  }

  /* ---------- Panel derecho: CRUD ---------- */
  protected alternarActivoFormulario(): void {
    const actual = this.formulario.controls.activo.value;
    this.formulario.controls.activo.setValue(!actual);
  }

  protected editarMateriaPrima(mp: MateriaPrima): void {
    this.editandoMateriaPrima.set(mp);
    this.formulario.setValue({
      codigo: mp.codigo ?? null,
      nombre: mp.nombre,
      activo: mp.activo,
    });
  }

  protected cancelarMateriaPrima(): void {
    this.editandoMateriaPrima.set(null);
    this.formulario.reset({
      codigo: null,
      nombre: '',
      activo: true,
    });
  }

  protected guardarMateriaPrima(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const valores = this.formulario.getRawValue();
    const actual = this.editandoMateriaPrima();
    const datos: MateriaPrimaGuardar = {
      codigo: valores.codigo?.trim() || null,
      nombre: valores.nombre.trim(),
      activo: valores.activo,
      ...(actual ? {} : { categoria_ids: [] }),
    };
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

  protected eliminarMateriaPrima(mp: MateriaPrima): void {
    this.catalogos.eliminarMateriaPrima(mp.id).subscribe({
      next: () => {
        this.avisos.exito('Materia prima eliminada.');
        this.cargarTodo();
      },
    });
  }

  /* ---------- Tabla inferior: filtros y helpers ---------- */
  protected readonly materiasPrimasFiltradas = computed(() => {
    const q = this.filtroTextoAplicado();
    const estado = this.filtroEstadoAplicado();
    const catValor = this.filtroCategoriaAplicado();
    const categoriaId = Number(catValor);
    return this.materiasPrimasLista().filter((mp) => {
      const pasaTexto =
        !q || (mp.codigo ?? '').toLowerCase().includes(q) || mp.nombre.toLowerCase().includes(q);
      const pasaEstado =
        estado === 'todos' ||
        (estado === 'activo' && mp.activo) ||
        (estado === 'inactivo' && !mp.activo);
      const pasaCategoria = catValor === '' || (mp.categoria_ids ?? []).includes(categoriaId);
      return pasaTexto && pasaEstado && pasaCategoria;
    });
  });

  protected aplicarFiltros(): void {
    this.filtroTextoAplicado.set(this.filtroTexto.value.trim().toLowerCase());
    this.filtroEstadoAplicado.set(this.filtroEstado.value);
    this.filtroCategoriaAplicado.set(this.filtroCategoria.value);
  }

  protected limpiarFiltros(): void {
    this.filtroTexto.setValue('');
    this.filtroEstado.setValue('todos');
    this.filtroCategoria.setValue('');
    this.aplicarFiltros();
  }

  protected categoriasDeMateriaPrima(mp: MateriaPrima): CategoriaCatalogo[] {
    const ids = new Set(mp.categoria_ids ?? []);
    if (ids.size === 0) return [];
    return this.categorias().filter((c) => ids.has(c.id));
  }
}
