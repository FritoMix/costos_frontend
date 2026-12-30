import { MedicionTurnoService } from '../../core/servicios/medicion-turno.service';
import { protegerRecarga } from '../../core/guards/cambios.guard';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import type { SafeHtml } from '@angular/platform-browser';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import type {
  CategoriaCatalogo,
  Horno,
  Linea,
  MateriaPrima,
  Producto,
  Turno,
  Variedad,
} from '../../core/modelos/catalogos.model';
import { productoSirvePara } from '../../core/modelos/catalogos.model';
import type { FormulaPapa } from '../../core/modelos/formula-papa.model';
import type { DestinoOrden, OrdenGuardar, UnidadSolicitada } from '../../core/modelos/produccion.model';
import { NOMBRE_UNIDAD, UNIDADES_DE_CONTEO } from '../../core/modelos/produccion.model';
import { CatalogosService } from '../../core/servicios/catalogos.service';
import { FormulasPapaService } from '../../core/servicios/formulas-papa.service';
import { NotificacionesService } from '../../core/servicios/notificaciones.service';
import { OrdenesService } from '../../core/servicios/ordenes.service';
import { BotonComponent } from '../../ui/boton.component';
import { IlustracionLineaComponent } from '../../ui/ilustracion-linea.component';
import { CargandoComponent } from '../../ui/cargando.component';
import { revisarCantidadOrden, revisarHoras, type Revision } from '../../core/poka-yoke';
import { RevisionPasoComponent } from '../../ui/revision-paso.component';
import { IconoComponent, type NombreIcono } from '../../ui/icono.component';

type ClavePaso =
  | 'linea'
  | 'destino'
  | 'categoria'
  | 'producto'
  | 'variedad'
  | 'horas'
  | 'horno'
  | 'turno'
  | 'unidad'
  | 'cantidad'
  | 'formula'
  | 'resumen';

/**
 * Asistente para crear una orden, paso a paso (estilo "Duolingo").
 *
 * Requerimiento del cliente: en planta se pierde tiempo llenando un
 * formulario largo. Aquí el proceso se divide en secciones de una sola
 * pregunta; en cada una el operario TOCA una opción grande que ya viene de
 * la base de datos (turnos, categorías, productos, hornos...), en vez de
 * escribir o buscar en menús.
 *
 * Diseño: un único panel centrado y autocontenido (progreso + pregunta +
 * opciones + navegación dentro de la misma tarjeta). Las listas se muestran
 * como filas uniformes de ancho completo, así el diseño queda simétrico sin
 * importar cuántas opciones haya.
 *
 * Solo es la capa visual del alta: la orden se crea con el mismo servicio y
 * las mismas reglas de negocio que ya validaba el backend.
 */
@Component({
  selector: 'app-orden-asistente',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.inert]': 'enviando() ? "" : null' },
  imports: [
    IconoComponent,
    RouterLink,
    DecimalPipe,
    BotonComponent,
    CargandoComponent,
    RevisionPasoComponent,
    IlustracionLineaComponent,
  ],
  template: `
    <!-- La línea se elige en tarjetas con imagen: ese paso usa más ancho -->
    <div class="mx-auto w-full" [class]="pasoActual() === 'linea' ? 'max-w-4xl' : 'max-w-xl'">
      @if (cargando()) {
        <app-cargando texto="Preparando el asistente…" />
      } @else {
        <div class="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-300/30">
          <!-- Cabecera: salida + progreso con porcentaje + contador -->
          <header class="flex items-center gap-4 border-b border-slate-100 px-5 py-4 sm:px-7">
            <a
              routerLink="/ordenes"
              class="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 transition hover:bg-slate-50 hover:text-slate-700 active:scale-95"
              aria-label="Salir del asistente"
            >
              <svg class="size-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </a>
            <div class="flex-1">
              <div class="relative h-2 overflow-hidden rounded-full bg-slate-200/80">
                <div
                  class="h-full rounded-full bg-marca-700 transition-all duration-500 ease-out"
                  [style.width.%]="progreso()"
                ></div>
              </div>
              <div class="mt-1.5 flex items-center justify-between text-[11px]">
                <span class="font-bold text-marca-700 tabular-nums">
                  {{ progresoRedondeado() }}% completado
                </span>
                <span class="font-medium text-slate-400 tabular-nums">
                  @if (pasosRestantes() > 0) {
                    Faltan {{ pasosRestantes() }} {{ pasosRestantes() === 1 ? 'paso' : 'pasos' }}
                  } @else {
                    Último paso
                  }
                </span>
              </div>
            </div>
            <span class="shrink-0 text-xs font-semibold text-slate-400 tabular-nums">
              <strong class="text-sm font-extrabold text-slate-800">{{ indicePaso() + 1 }}</strong> / {{ totalPasos() }}
            </span>
          </header>

          <!-- Cuerpo del paso -->
          <div class="px-5 py-8 sm:px-8" [attr.data-testid]="'paso-' + pasoActual()">
            <!-- Encabezado del paso (centrado y coherente en todos) -->
            <div class="mx-auto max-w-md text-center">
              <span class="text-[11px] font-extrabold tracking-widest text-marca-700 uppercase">
                {{ etiquetaPaso() }} · Paso {{ indicePaso() + 1 }}
              </span>
              <h2 class="mt-1.5 text-2xl font-black tracking-tight text-slate-900 text-balance sm:text-[28px]">
                {{ tituloPaso() }}
              </h2>
              @if (subtituloPaso()) {
                <p class="mx-auto mt-1.5 max-w-sm text-sm font-medium text-slate-500">{{ subtituloPaso() }}</p>
              }
            </div>

            <!-- Opciones -->
            <div class="mt-7">
              @switch (pasoActual()) {
                <!-- 0. Línea de producción: tarjetas con acento de color por línea -->
                @case ('linea') {
                  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 anim-entrada">
                    @for (linea of lineas(); track linea.id) {
                      @let elegida = lineaId() === linea.id;
                      @let disponible = tieneHorno(linea.id);
                      @let tema = temaLinea(linea.codigo);
                      <button
                        type="button"
                        [attr.data-testid]="'opcion-linea-' + linea.codigo"
                        [attr.aria-pressed]="elegida"
                        (click)="elegirLinea(linea)"
                        [disabled]="!disponible"
                        class="relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-marca-200 sm:p-5"
                        [class]="
                          elegida
                            ? tema.bordeActivo + ' bg-white ring-2 shadow-md'
                            : disponible
                              ? 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-md'
                              : 'cursor-not-allowed border-dashed border-slate-200 bg-slate-50/70'
                        "
                      >
                        <!-- Barra superior de acento -->
                        <span
                          class="absolute inset-x-0 top-0 h-1"
                          [class]="disponible ? tema.barra : 'bg-slate-200'"
                        ></span>

                        <!-- Fila superior: ícono + estado + selector -->
                        <div class="flex items-start justify-between gap-2 pt-1">
                          <span
                            class="grid size-12 shrink-0 place-items-center rounded-xl"
                            [class]="disponible ? tema.icono : 'border border-slate-200 bg-white text-slate-300'"
                          >
                            <app-ilustracion-linea [codigo]="linea.codigo" [nombre]="linea.nombre" [tamano]="30" />
                          </span>

                          <div class="flex items-center gap-2">
                            @if (disponible) {
                              <span
                                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider uppercase"
                                [class]="tema.badge"
                              >
                                <span class="size-1.5 rounded-full bg-emerald-500"></span>
                                Disponible
                              </span>
                            } @else {
                              <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                                <app-icono nombre="candado" [tamano]="12" />
                                Sin horno
                              </span>
                            }

                            @if (elegida) {
                              <span
                                class="grid size-5 shrink-0 place-items-center rounded-full text-white"
                                [class]="tema.barra"
                                [innerHTML]="iconoCheck"
                              ></span>
                            } @else {
                              <span class="size-5 shrink-0 rounded-full border-2 border-slate-300 bg-white"></span>
                            }
                          </div>
                        </div>

                        <!-- Nombre de línea -->
                        <span class="mt-3.5 text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">
                          Línea · {{ linea.codigo }}
                        </span>
                        <span
                          class="mt-0.5 text-base font-extrabold leading-snug"
                          [class]="disponible ? 'text-slate-900' : 'text-slate-400'"
                        >
                          {{ linea.nombre }}
                        </span>

                        <!-- Separador -->
                        <span class="my-3.5 block border-t border-slate-100"></span>

                        <!-- Pie de tarjeta: unidad y hornos activos -->
                        @if (disponible) {
                          <div class="mt-auto space-y-2">
                            <div class="flex items-center gap-2">
                              <span class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                                Unidad
                              </span>
                              <span
                                class="rounded-full px-2.5 py-0.5 text-xs font-bold"
                                [class]="tema.badge"
                              >
                                {{ textoUnidades(linea) }}
                              </span>
                            </div>
                            <div class="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                              <span class="size-2 rounded-full bg-emerald-500"></span>
                              <span>
                                {{ cuantosHornos(linea.id) }}
                                {{ cuantosHornos(linea.id) === 1 ? 'horno activo' : 'hornos activos' }}
                              </span>
                            </div>
                          </div>
                        } @else {
                          <span class="mt-auto text-xs font-medium text-slate-400">
                            Sin horno asignado
                          </span>
                        }
                      </button>
                    } @empty {
                      <p class="col-span-full rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-900">
                        No hay líneas configuradas. Revisa Catálogos antes de crear una orden.
                      </p>
                    }
                  </div>
                }

                <!-- 1. Destino (dos tejas grandes) -->
                @case ('destino') {
                  <div class="grid grid-cols-2 gap-3 sm:gap-4 anim-entrada">
                    <button
                      type="button"
                      data-testid="opcion-destino-nacional"
                      (click)="elegirDestino('nacional')"
                      [class]="claseTeja(destino() === 'nacional')"
                    >
                      <span [class]="claseIcono(destino() === 'nacional')"><app-icono nombre="fabrica" [tamano]="30" /></span>
                      <span class="text-base font-extrabold text-slate-900">Nacional</span>
                      <span class="text-xs font-medium text-slate-500">Consumo en el país</span>
                      @if (destino() === 'nacional') { <span [class]="claseBadge()" [innerHTML]="iconoCheck"></span> }
                    </button>
                    <button
                      type="button"
                      data-testid="opcion-destino-exportacion"
                      (click)="elegirDestino('exportacion')"
                      [class]="claseTeja(destino() === 'exportacion')"
                    >
                      <span [class]="claseIcono(destino() === 'exportacion')"><app-icono nombre="mundo" [tamano]="30" /></span>
                      <span class="text-base font-extrabold text-slate-900">Exportación</span>
                      <span class="text-xs font-medium text-slate-500">Hornos habilitados</span>
                      @if (destino() === 'exportacion') { <span [class]="claseBadge()" [innerHTML]="iconoCheck"></span> }
                    </button>
                  </div>
                }

                <!-- 2. Categoría -->
                @case ('categoria') {
                  <div class="space-y-2.5 anim-entrada">
                    @for (categoria of categoriasFiltradas(); track categoria.id) {
                      <button
                        type="button"
                        data-testid="opcion-categoria"
                        (click)="elegirCategoria(categoria.id)"
                        [class]="claseFila(categoriaId() === categoria.id)"
                      >
                        <span [class]="claseMiniatura(categoriaId() === categoria.id)">
                          @if (codigoLinea(); as codigo) {
                            <app-ilustracion-linea [codigo]="codigo" [tamano]="28" />
                          } @else {
                            {{ inicial(categoria.nombre) }}
                          }
                        </span>
                        <span class="min-w-0 flex-1 text-left">
                          <span class="block truncate font-bold text-slate-900">{{ categoria.nombre }}</span>
                          @if (nombreMateriaPrimaParaCategoria(categoria.id); as mp) {
                            <span
                              class="block text-[0.7rem] font-semibold text-marca-600 uppercase tracking-wider"
                              >Materia prima: {{ mp }}</span
                            >
                          }
                        </span>
                        <span [innerHTML]="radio(categoriaId() === categoria.id)"></span>
                      </button>
                    } @empty {
                      <p [class]="claseVacio">No hay categorías activas. Créalas en Catálogos.</p>
                    }
                  </div>
                }

                <!-- 3. Producto -->
                @case ('producto') {
                  <div class="space-y-2.5 anim-entrada">
                    @for (producto of productosFiltrados(); track producto.id) {
                      <button
                        type="button"
                        data-testid="opcion-producto"
                        (click)="elegirProducto(producto.id)"
                        [class]="claseFila(productoId() === producto.id)"
                      >
                        <span [class]="claseMiniatura(productoId() === producto.id)">
                          @if (codigoLinea(); as codigo) {
                            <app-ilustracion-linea [codigo]="codigo" [tamano]="28" />
                          } @else {
                            {{ inicial(producto.nombre_comercial) }}
                          }
                        </span>
                        <span class="min-w-0 flex-1 text-left">
                          <span class="block truncate font-bold text-slate-900">{{ producto.nombre_comercial }}</span>
                          <span class="block truncate text-xs font-medium text-slate-500">{{ nombreCategoria() }}</span>
                        </span>
                        <span [innerHTML]="radio(productoId() === producto.id)"></span>
                      </button>
                    } @empty {
                      <p [class]="claseVacio">
                        Esa categoría no tiene productos activos. Créalos en Catálogos › Productos.
                      </p>
                    }
                  </div>
                }

                <!-- 3b. Variedad de la materia prima (plátano: Hartón, FHIA 21) -->
                @case ('variedad') {
                  <div class="space-y-2.5 anim-entrada">
                    @for (variedad of variedadesDeLinea(); track variedad.id) {
                      <button
                        type="button"
                        data-testid="opcion-variedad"
                        (click)="elegirVariedad(variedad.id)"
                        [class]="claseFila(variedadId() === variedad.id)"
                      >
                        <span [class]="claseAvatar(variedadId() === variedad.id)">{{ inicial(variedad.nombre) }}</span>
                        <span class="min-w-0 flex-1 text-left">
                          <span class="block truncate font-bold text-slate-900">{{ variedad.nombre }}</span>
                        </span>
                        <span [innerHTML]="radio(variedadId() === variedad.id)"></span>
                      </button>
                    } @empty {
                      <p [class]="claseVacio">No hay tipos activos. Créalos en Catálogos › Tipos de Materia Prima.</p>
                    }
                  </div>
                }

                <!-- 4. Horas de producción (mínimo 1) -->
                @case ('horas') {
                  <div class="anim-entrada mx-auto max-w-sm">
                    <!-- Atajos de jornada -->
                    <div class="grid grid-cols-2 gap-2.5 min-[400px]:grid-cols-4">
                      @for (opcion of horasSugeridas; track opcion) {
                        <button
                          type="button"
                          [attr.data-testid]="'horas-' + opcion"
                          (click)="elegirHoras(opcion)"
                          [class]="claseHora(horas() === opcion)"
                        >
                          <span class="text-xl font-extrabold">{{ opcion }}</span>
                          <span class="text-xs font-bold uppercase tracking-wider opacity-70">
                            {{ opcion === 1 ? 'hora' : 'horas' }}
                          </span>
                        </button>
                      }
                    </div>

                    <!-- Ajuste fino -->
                    <div class="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 px-5 py-6">
                      <div class="flex items-center justify-center gap-5">
                        <button
                          type="button"
                          (click)="sumarHoras(-1)"
                          [disabled]="horas() <= 1"
                          [class]="claseStepperHoras()"
                          aria-label="Una hora menos"
                        >
                          −
                        </button>
                        <div class="min-w-28 text-center">
                          <p class="text-5xl font-extrabold text-slate-900 tabular-nums">{{ horas() }}</p>
                          <span class="mt-1 block text-xs font-extrabold uppercase tracking-widest text-slate-400">
                            {{ horas() === 1 ? 'hora' : 'horas' }}
                          </span>
                        </div>
                        <button
                          type="button"
                          (click)="sumarHoras(1)"
                          [class]="claseStepperHoras()"
                          aria-label="Una hora más"
                        >
                          +
                        </button>
                      </div>

                      <p class="mt-4 text-center text-xs font-medium text-slate-500">
                        @if (horas() <= 1) {
                          Es el mínimo permitido: una hora.
                        } @else {
                          Se programa por {{ horas() }} horas completas.
                        }
                      </p>
                    </div>
                  </div>
                }

                <!-- 5. Horno -->
                @case ('horno') {
                  <div class="space-y-2.5 anim-entrada">
                    @for (horno of hornosFiltrados(); track horno.id) {
                      <button
                        type="button"
                        data-testid="opcion-horno"
                        (click)="elegirHorno(horno.id)"
                        [class]="claseFila(hornoId() === horno.id)"
                      >
                        <span [class]="claseAvatar(hornoId() === horno.id)"><app-icono nombre="llama" [tamano]="26" /></span>
                        <span class="min-w-0 flex-1 text-left">
                          <span class="block truncate font-bold text-slate-900">{{ horno.nombre }}</span>
                          <span class="block truncate text-xs font-medium text-slate-500">
                            {{ horno.tipo_aceite ? 'Aceite ' + horno.tipo_aceite : 'Línea de producción' }}
                          </span>
                        </span>
                        <span [innerHTML]="radio(hornoId() === horno.id)"></span>
                      </button>
                    } @empty {
                      <p [class]="claseVacio">Ningún horno activo coincide. Revisa Catálogos › Hornos.</p>
                    }
                  </div>
                }

                <!-- 5. Turno -->
                @case ('turno') {
                  <div class="space-y-2.5 anim-entrada">
                    @for (turno of turnos(); track turno.id) {
                      <button
                        type="button"
                        data-testid="opcion-turno"
                        (click)="elegirTurno(turno.id)"
                        [class]="claseFila(turnoId() === turno.id)"
                      >
                        <span [class]="claseAvatar(turnoId() === turno.id)"><app-icono nombre="reloj" [tamano]="26" /></span>
                        <span class="min-w-0 flex-1 text-left">
                          <span class="block truncate font-bold text-slate-900">{{ turno.nombre }}</span>
                        </span>
                        <span [innerHTML]="radio(turnoId() === turno.id)"></span>
                      </button>
                    } @empty {
                      <p [class]="claseVacio">No hay turnos activos. Créalos en Catálogos.</p>
                    }
                  </div>
                }

                <!-- 6. Unidad (las de la línea) -->
                @case ('unidad') {
                  <div class="grid grid-cols-2 gap-3 sm:gap-4 anim-entrada">
                    @for (opcion of unidadesLinea(); track opcion) {
                      <button
                        type="button"
                        [attr.data-testid]="'opcion-unidad-' + opcion"
                        (click)="elegirUnidad(opcion)"
                        [class]="claseTeja(unidad() === opcion)"
                      >
                        <span [class]="claseIcono(unidad() === opcion)"><app-icono [nombre]="iconoUnidad(opcion)" [tamano]="30" /></span>
                        <span class="text-base font-extrabold text-slate-900">{{ nombreUnidad(opcion) }}</span>
                        <span class="text-xs font-medium text-slate-500">{{ ayudaUnidad(opcion) }}</span>
                        @if (unidad() === opcion) { <span [class]="claseBadge()" [innerHTML]="iconoCheck"></span> }
                      </button>
                    }
                  </div>
                }

                <!-- 7. Cantidad (con teclado numérico en pantalla) -->
                @case ('cantidad') {
                  <div class="anim-entrada mx-auto max-w-sm">
                    <!-- Pantalla del monto -->
                    <div class="rounded-2xl border border-slate-200 bg-slate-50/70 px-5 py-6 text-center">
                      <input
                        type="text"
                        data-testid="cantidad-input"
                        inputmode="decimal"
                        [value]="cantidadTexto()"
                        (input)="editarTexto($event)"
                        class="w-full border-0 bg-transparent text-center text-6xl font-extrabold text-slate-900 tabular-nums focus:outline-none"
                        aria-label="Cantidad"
                      />
                      <span class="mt-1 block text-xs font-extrabold uppercase tracking-widest text-slate-400">
                        {{ unidad() === 'kg' ? 'kilogramos' : nombreUnidad(unidad()).toLowerCase() }}
                      </span>
                    </div>

                    <!-- Sumas rápidas -->
                    <div class="mt-4 flex flex-wrap justify-center gap-2">
                      @for (salto of saltosRapidos(); track salto) {
                        <button
                          type="button"
                          (click)="sumarCantidad(salto)"
                          class="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-700 shadow-2xs transition hover:border-marca-400 hover:bg-marca-50 hover:text-marca-800 active:scale-95"
                        >
                          +{{ salto }}
                        </button>
                      }
                    </div>

                    <!-- Teclado numérico -->
                    <div class="mt-4 grid grid-cols-3 gap-2.5">
                      @for (n of teclas; track n) {
                        <button type="button" (click)="tecla(n)" [class]="claseTecla()">{{ n }}</button>
                      }
                      <button
                        type="button"
                        (click)="teclaDecimal()"
                        [class]="claseTecla()"
                        [disabled]="esConteo()"
                        aria-label="Punto decimal"
                      >,</button>
                      <button type="button" (click)="tecla('0')" [class]="claseTecla()">0</button>
                      <button type="button" (click)="borrar()" [class]="claseTeclaAccion()" aria-label="Borrar">
                        <svg class="mx-auto h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9.75L14.25 12m0 0l2.25 2.25M14.25 12l2.25-2.25M14.25 12L12 14.25m-2.58 4.92l-6.375-6.375a1.125 1.125 0 010-1.59L9.42 4.83c.211-.211.498-.33.796-.33H19.5a2.25 2.25 0 012.25 2.25v10.5a2.25 2.25 0 01-2.25 2.25h-9.284c-.298 0-.585-.119-.796-.33z" />
                        </svg>
                      </button>
                    </div>

                    <div class="mt-3 text-center">
                      <button
                        type="button"
                        (click)="reiniciarCantidad()"
                        class="text-xs font-bold text-slate-400 transition hover:text-slate-600"
                      >
                        Reiniciar
                      </button>
                    </div>

                    @if (unidad() === 'canastillas') {
                      <p class="mt-3 text-center text-xs font-medium text-slate-500">
                        Se convierten a kilos con el peso estándar por canastilla de Catálogos.
                      </p>
                    } @else if (esConteo()) {
                      <p class="mt-3 text-center text-xs font-medium text-slate-500">
                        La orden queda en {{ nombreUnidad(unidad()).toLowerCase() }}: los kilos reales salen de
                        lo que se pesa en saborizado.
                      </p>
                    }
                  </div>
                }

                <!-- 8. Formula activa (solo lectura) -->
                @case ('formula') {
                  <div class="anim-entrada mx-auto max-w-md space-y-3">
                    @if (cargandoFormula()) {
                      <app-cargando texto="Consultando la fórmula activa…" />
                    } @else if (formulaActiva(); as activa) {
                      <div
                        class="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 px-5 py-4 text-left"
                        data-testid="orden-formula-activa"
                      >
                        <p class="text-sm font-extrabold text-emerald-900">{{ activa.nombre }}</p>
                        <p class="text-xs font-semibold text-emerald-800">
                          Fórmula activa de {{ activa.producto.nombre_comercial }} ·
                          {{ activa.total_bultos_por_tanda }} bultos por tanda
                        </p>
                      </div>

                      <dl
                        class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 text-left"
                      >
                        @for (fila of activa.referencias; track fila.referencia_id) {
                          <div class="flex items-center justify-between gap-3 px-4 py-2.5">
                            <dt class="min-w-0 truncate text-sm font-semibold text-slate-700">
                              {{ fila.nombre }}
                              <span class="text-xs font-medium text-slate-400">
                                ({{ fila.porcentaje_produccion_pct | number: '1.0-1' }} %)
                              </span>
                            </dt>
                            <dd class="shrink-0 font-mono text-sm font-bold text-slate-900">
                              {{ fila.bultos_por_tanda }} bts
                              @if (fila.kg_fritos_por_tanda !== null) {
                                · {{ fila.kg_fritos_por_tanda | number: '1.0-2' }} kg fritos
                              }
                            </dd>
                          </div>
                        }
                        @if (activa.total_bultos_planificados) {
                          <div class="flex items-center justify-between gap-3 bg-slate-50/70 px-4 py-2.5">
                            <dt class="text-sm font-bold text-slate-700">
                              {{ activa.horas }} {{ activa.horas === 1 ? 'tanda' : 'tandas' }}
                            </dt>
                            <dd class="font-mono text-sm font-extrabold text-slate-900">
                              {{ activa.total_bultos_planificados }} bultos
                              @if (activa.total_kg_fritos_planificados !== null) {
                                · {{ activa.total_kg_fritos_planificados | number: '1.0-2' }} kg fritos
                              }
                            </dd>
                          </div>
                        }
                      </dl>

                      <p class="text-xs font-medium text-slate-500">
                        Al crear la orden, esta mezcla se copia a la orden y horno podrá iniciar.
                        Bodega puede ajustarla mientras la orden no arranque.
                      </p>
                    } @else {
                      <div
                        class="rounded-2xl border-2 border-dashed border-amber-200 bg-amber-50/70 px-5 py-6 text-center"
                        data-testid="orden-formula-pendiente"
                      >
                        <p class="text-sm font-bold text-amber-900">
                          Este producto no tiene fórmula activa.
                        </p>
                        <p class="mt-1 text-xs font-medium text-amber-800">
                          La orden se creará y Bodega recibirá el aviso para definir la mezcla. La
                          producción no podrá iniciar hasta que la fórmula esté lista.
                        </p>
                      </div>
                    }
                  </div>
                }

                <!-- 9. Resumen -->
                @case ('resumen') {
                  <div class="anim-entrada">
                    <dl class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
                      @if (lineaSeleccionada(); as linea) {
                        <div class="flex items-center justify-between gap-4 px-5 py-3">
                          <dt class="text-sm font-semibold text-slate-500">Línea</dt>
                          <dd class="text-sm font-extrabold text-slate-900">{{ linea.nombre }}</dd>
                        </div>
                      }
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="text-sm font-semibold text-slate-500">Destino</dt>
                        <dd class="text-sm font-extrabold text-slate-900 capitalize">{{ destino() }}</dd>
                      </div>
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="shrink-0 text-sm font-semibold text-slate-500">Categoría</dt>
                        <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ nombreCategoria() }}</dd>
                      </div>
                      @if (nombreMateriaPrimaCategoria(); as mp) {
                        <div class="flex items-center justify-between gap-4 px-5 py-3">
                          <dt class="shrink-0 text-sm font-semibold text-slate-500">Materia prima</dt>
                          <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ mp }}</dd>
                        </div>
                      }
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="shrink-0 text-sm font-semibold text-slate-500">Producto</dt>
                        <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ nombreProducto() }}</dd>
                      </div>
                      @if (variedadId()) {
                        <div class="flex items-center justify-between gap-4 px-5 py-3">
                          <dt class="shrink-0 text-sm font-semibold text-slate-500">Tipo</dt>
                          <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ nombreVariedad() }}</dd>
                        </div>
                      }
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="shrink-0 text-sm font-semibold text-slate-500">Duración de producción</dt>
                        <dd class="text-right text-sm font-extrabold text-slate-900">
                          {{ horas() }} {{ horas() === 1 ? 'hora' : 'horas' }}
                        </dd>
                      </div>
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="shrink-0 text-sm font-semibold text-slate-500">Horno</dt>
                        <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ nombreHorno() }}</dd>
                      </div>
                      <div class="flex items-center justify-between gap-4 px-5 py-3">
                        <dt class="shrink-0 text-sm font-semibold text-slate-500">Turno</dt>
                        <dd class="truncate text-right text-sm font-extrabold text-slate-900">{{ nombreTurno() }}</dd>
                      </div>
                      <div class="flex items-center justify-between gap-4 bg-marca-50/50 px-5 py-3.5">
                        <dt class="shrink-0 text-sm font-semibold text-slate-600">Cantidad</dt>
                        <dd class="text-base font-extrabold text-marca-700">
                          {{ cantidad() | number: '1.0-2' }} {{ unidad() === 'kg' ? 'kg' : nombreUnidad(unidad()).toLowerCase() }}
                        </dd>
                      </div>
                      @if (usaBodega()) {
                        <div class="flex items-center justify-between gap-4 px-5 py-3">
                          <dt class="shrink-0 text-sm font-semibold text-slate-500">Fórmula</dt>
                          <dd class="truncate text-right text-sm font-extrabold text-slate-900">
                            {{ resumenFormula() }}
                          </dd>
                        </div>
                      }
                    </dl>
                  </div>
                }
              }
            </div>
          </div>

          <!-- A prueba de errores: dato imposible (rojo) o raro (amarillo) -->
          <app-revision-paso
            [revision]="revision()"
            [confirmado]="confirmados().has(pasoActual())"
            (confirmar)="confirmarPaso()"
          />

          <!-- Navegación (dentro del panel) -->
          <footer class="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-7">
            <span class="hidden text-xs font-medium text-slate-400 sm:inline">
              @if (pasoActual() === 'linea' && !pasoValido()) {
                Selecciona una línea para continuar
              }
            </span>

            <div class="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
              <app-boton
                variante="secundario"
                (click)="atras()"
                [deshabilitado]="indicePaso() === 0"
                testId="orden-atras"
              >
                ← Atrás
              </app-boton>

              @if (pasoActual() === 'resumen') {
                <app-boton
                  variante="primario"
                  tamano="grande"
                  (click)="crear()"
                  [cargando]="enviando()"
                  testId="crear-orden"
                >
                  Crear orden
                </app-boton>
              } @else {
                <app-boton
                  variante="primario"
                  tamano="grande"
                  (click)="continuar()"
                  [deshabilitado]="!pasoValido()"
                  testId="continuar-orden"
                >
                  Continuar →
                </app-boton>
              }
            </div>
          </footer>
        </div>
      }
    </div>
  `,
})
export class OrdenAsistentePage {
  private estadoGuardado = '';

  private estadoFormulario(): string {
    return JSON.stringify([this.lineaId(), this.destino(), this.categoriaId(), this.productoId(),
      this.variedadId(), this.hornoId(), this.turnoId(), this.horas(), this.unidad(),
      this.cantidadTexto()]);
  }

  cambiosPendientes(): boolean {
    return this.enviando() || this.estadoFormulario() !== this.estadoGuardado;
  }

  private readonly mediciones = inject(MedicionTurnoService);
  private readonly catalogos = inject(CatalogosService);
  private readonly ordenes = inject(OrdenesService);
  private readonly avisos = inject(NotificacionesService);
  private readonly formulasPapa = inject(FormulasPapaService);
  private readonly router = inject(Router);

  protected readonly cargando = signal(true);
  protected readonly enviando = signal(false);

  // Catálogos (todos vienen de la base de datos).
  protected readonly turnos = signal<Turno[]>([]);
  protected readonly categorias = signal<CategoriaCatalogo[]>([]);
  protected readonly materiasPrimas = signal<MateriaPrima[]>([]);
  protected readonly hornos = signal<Horno[]>([]);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly lineas = signal<Linea[]>([]);
  protected readonly variedades = signal<Variedad[]>([]);

  // Selección del asistente.
  protected readonly lineaId = signal<number | null>(null);
  protected readonly variedadId = signal<number | null>(null);
  protected readonly destino = signal<DestinoOrden>('nacional');
  protected readonly categoriaId = signal<number | null>(null);
  protected readonly productoId = signal<number | null>(null);
  protected readonly hornoId = signal<number | null>(null);
  protected readonly turnoId = signal<number | null>(null);
  // Horas que se manda la orden a producción. Arranca en 1: es el mínimo
  // permitido, así el paso ya nace válido y el operario solo sube si necesita.
  protected readonly horas = signal<number>(1);
  protected readonly unidad = signal<UnidadSolicitada>('kg');

  // La cantidad se edita como TEXTO (para el teclado en pantalla y el
  // teclado físico), y de ahí se deriva el número que usa el resto.
  protected readonly cantidadTexto = signal('0');
  protected readonly cantidad = computed(() => {
    const n = Number(this.cantidadTexto());
    return Number.isFinite(n) && n > 0 ? n : 0;
  });

  protected readonly indicePaso = signal(0);

  private readonly sanitizer = inject(DomSanitizer);

  // Íconos como HTML fijo (no vienen de datos del usuario). Se marcan como
  // confiables para que Angular no elimine el SVG al sanitizar el innerHTML.
  private readonly svgCheck =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5">' +
    '<path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>';
  protected readonly iconoCheck: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(
    `<span class="block h-4 w-4">${this.svgCheck}</span>`,
  );

  // --- Línea de producción (V21) ------------------------------------------

  /** Líneas con al menos un horno activo: solo esas se pueden programar. */
  protected readonly lineasConHorno = computed(() => {
    const ids = new Set(this.hornos().map((h) => h.linea?.id).filter((id) => id !== undefined));
    return this.lineas().filter((l) => ids.has(l.id));
  });
  protected readonly lineaSeleccionada = computed(
    () => this.lineas().find((l) => l.id === this.lineaId()) ?? null,
  );
  /** Sin línea (backend viejo): se comporta como papa. */
  protected readonly usaBodega = computed(() => this.lineaSeleccionada()?.usa_bodega ?? true);
  protected readonly unidadesLinea = computed<UnidadSolicitada[]>(
    () => this.lineaSeleccionada()?.unidades_orden ?? ['kg', 'canastillas'],
  );
  protected readonly esConteo = computed(() => UNIDADES_DE_CONTEO.includes(this.unidad()));
  protected readonly variedadesDeLinea = computed(() =>
    this.variedades().filter((v) => v.linea_id === this.lineaId() && v.activo),
  );

  /** Los pasos dependen de la línea: variedad solo si la pide, fórmula solo en papa. */
  private readonly ordenPasos = computed<ClavePaso[]>(() => {
    const linea = this.lineaSeleccionada();
    const pasos: ClavePaso[] = [];
    if (this.lineas().length > 0) pasos.push('linea');
    pasos.push('destino', 'categoria', 'producto');
    if (linea?.pide_variedad) pasos.push('variedad');
    pasos.push('horas', 'horno', 'turno');
    if (this.unidadesLinea().length > 1) pasos.push('unidad');
    pasos.push('cantidad');
    if (this.usaBodega()) pasos.push('formula');
    pasos.push('resumen');
    return pasos;
  });

  protected readonly totalPasos = computed(() => this.ordenPasos().length);
  protected readonly pasoActual = computed<ClavePaso>(
    () => this.ordenPasos()[Math.min(this.indicePaso(), this.ordenPasos().length - 1)],
  );
  protected readonly progreso = computed(
    () => ((this.indicePaso() + 1) / this.totalPasos()) * 100,
  );
  protected readonly progresoRedondeado = computed(() => Math.round(this.progreso()));
  protected readonly pasosRestantes = computed(
    () => Math.max(0, this.totalPasos() - this.indicePaso() - 1),
  );

  // Textos de cada paso (etiqueta corta, título y subtítulo).
  private readonly textosPaso: Record<ClavePaso, { etiqueta: string; titulo: string; sub: string }> = {
    linea: { etiqueta: 'Línea', titulo: '¿De qué línea es la orden?', sub: 'Las líneas sin horno aparecen bloqueadas.' },
    destino: { etiqueta: 'Destino', titulo: '¿Cuál es el destino del lote?', sub: 'Mercado nacional o exportación.' },
    categoria: { etiqueta: 'Categoría', titulo: '¿Qué categoría vas a producir?', sub: 'Elige la línea de producto.' },
    producto: { etiqueta: 'Producto', titulo: '¿Qué producto exactamente?', sub: '' },
    variedad: { etiqueta: 'Tipo', titulo: '¿Qué tipo se va a fritar?', sub: 'Escoge la variedad de la materia prima.' },
    horas: {
      etiqueta: 'Duración',
      titulo: '¿Cuántas horas va a producción?',
      sub: 'Solo horas completas. Define el tiempo máximo que se puede registrar en horno y saborizado.',
    },
    horno: { etiqueta: 'Horno', titulo: '¿En qué horno se produce?', sub: '' },
    turno: { etiqueta: 'Turno', titulo: '¿En qué turno?', sub: 'Selecciona el turno operativo.' },
    unidad: { etiqueta: 'Unidad', titulo: '¿Cómo te pidieron la cantidad?', sub: 'Las unidades de esta línea.' },
    cantidad: { etiqueta: 'Cantidad', titulo: '¿Cuánto se va a producir?', sub: 'Toca para sumar o escribe el valor exacto.' },
    formula: {
      etiqueta: 'Fórmula',
      titulo: 'Fórmula activa del producto',
      sub: 'Bodega define la mezcla; tú solo la revisas antes de crear la orden.',
    },
    resumen: { etiqueta: 'Confirmación', titulo: 'Revisa y confirma', sub: 'Verifica antes de crear la orden.' },
  };

  protected readonly etiquetaPaso = computed(() => this.textosPaso[this.pasoActual()].etiqueta);
  protected readonly tituloPaso = computed(() => {
    // El de producto/horno se personaliza con el contexto elegido.
    const clave = this.pasoActual();
    if (clave === 'cantidad') {
      if (this.unidad() === 'kg') return '¿Cuántos kilos se van a producir?';
      return `¿Cuántos ${this.nombreUnidad(this.unidad()).toLowerCase()}?`;
    }
    if (clave === 'variedad') {
      return `¿Qué tipo de ${this.lineaSeleccionada()?.nombre_materia_prima ?? 'materia prima'} se va a fritar?`;
    }
    return this.textosPaso[clave].titulo;
  });
  protected readonly subtituloPaso = computed(() => {
    const clave = this.pasoActual();
    if (clave === 'producto') {
      return `Referencias de la categoría ${this.nombreCategoria()}.`;
    }
    if (clave === 'horno') {
      return this.destino() === 'exportacion'
        ? 'Hornos habilitados para exportación.'
        : 'Hornos que pueden producir esa categoría.';
    }
    return this.textosPaso[clave].sub;
  });

  // Salto del stepper de cantidad (+/-) y botones rápidos, según la unidad.
  protected readonly formulaActiva = signal<FormulaPapa | null>(null);
  protected readonly cargandoFormula = signal(false);
  private peticionFormula = 0;

  /** Formula de resumen: la activa copiada o el aviso de que Bodega la definira. */
  protected readonly resumenFormula = computed(() => {
    const activa = this.formulaActiva();
    if (activa) {
      return `Se aplicará "${activa.nombre}" (${activa.total_bultos_por_tanda} bultos por tanda)`;
    }
    return 'Sin fórmula activa: Bodega la definirá después de crear la orden';
  });

  protected readonly paso = computed(() => (this.unidad() === 'kg' ? 50 : 1));
  protected readonly saltosRapidos = computed(() =>
    this.unidad() === 'kg' ? [50, 100, 500, 1000] : this.esConteo() ? [1, 2, 5, 10] : [1, 5, 10, 20],
  );

  protected readonly productosFiltrados = computed(() => {
    const categoria = this.categoriaId();
    const destino = this.destino();
    return categoria
      ? this.productos().filter(
          (p) => p.categoria.id === categoria && productoSirvePara(p, destino),
        )
      : [];
  });

  /** Hornos de la línea elegida (todos si el backend aún no manda líneas). */
  private readonly hornosDeLinea = computed(() => {
    const linea = this.lineaId();
    return linea === null ? this.hornos() : this.hornos().filter((h) => (h.linea?.id ?? linea) === linea);
  });

  /** Categorías que fríen los hornos de la línea. */
  protected readonly categoriasFiltradas = computed(() => {
    if (this.lineaId() === null) return this.categorias();
    const ids = new Set(this.hornosDeLinea().flatMap((h) => h.categorias.map((c) => c.id)));
    return this.categorias().filter((c) => ids.has(c.id));
  });

  protected readonly hornosFiltrados = computed(() => {
    if (this.destino() === 'exportacion') {
      return this.hornosDeLinea().filter((h) => h.apto_exportacion);
    }
    const categoria = this.categoriaId();
    return categoria
      ? this.hornosDeLinea().filter((h) => h.categorias.some((c) => c.id === categoria))
      : this.hornosDeLinea();
  });

  // Nombres para el resumen.
  protected readonly nombreCategoria = computed(
    () => this.categorias().find((c) => c.id === this.categoriaId())?.nombre ?? '—',
  );
  /** Materia prima asociada a la categoría seleccionada (si la hay). */
  protected readonly nombreMateriaPrimaCategoria = computed(() => {
    const categoria = this.categorias().find((c) => c.id === this.categoriaId());
    const ids = categoria?.materia_prima_ids ?? [];
    if (!ids.length) return null;
    const primera = ids[0];
    const mp = this.materiasPrimas().find((m) => m.id === primera);
    return mp ? mp.nombre : `(${primera})`;
  });

  /** Nombre de la materia prima asociada a una categoría dada (para el paso de categoría). */
  protected nombreMateriaPrimaParaCategoria(categoriaId: number): string | null {
    const categoria = this.categorias().find((c) => c.id === categoriaId);
    const ids = categoria?.materia_prima_ids ?? [];
    if (!ids.length) return null;
    const primera = ids[0];
    const mp = this.materiasPrimas().find((m) => m.id === primera);
    return mp ? mp.nombre : `(${primera})`;
  }
  protected readonly nombreProducto = computed(
    () => this.productos().find((p) => p.id === this.productoId())?.nombre_comercial ?? '—',
  );
  protected readonly nombreHorno = computed(
    () => this.hornos().find((h) => h.id === this.hornoId())?.nombre ?? '—',
  );
  protected readonly nombreVariedad = computed(
    () => this.variedades().find((v) => v.id === this.variedadId())?.nombre ?? '—',
  );
  protected readonly nombreTurno = computed(
    () => this.turnos().find((t) => t.id === this.turnoId())?.nombre ?? '—',
  );

  // --- A prueba de errores: datos imposibles (rojo) o raros (amarillo) ---
  protected readonly confirmados = signal<Set<string>>(new Set());
  protected readonly revision = computed<Revision>(() => {
    switch (this.pasoActual()) {
      case 'horas':
        return revisarHoras(this.horas());
      case 'cantidad':
        return revisarCantidadOrden(this.cantidad(), this.unidad());
      default:
        return {};
    }
  });

  protected confirmarPaso(): void {
    this.confirmados.update((s) => new Set(s).add(this.pasoActual()));
  }

  /** Si el paso actual tiene una selección válida para poder continuar. */
  protected readonly pasoValido = computed(() => {
    const revision = this.revision();
    if (revision.error) return false;
    if (revision.aviso && !this.confirmados().has(this.pasoActual())) return false;
    switch (this.pasoActual()) {
      case 'linea':
        return this.lineaId() !== null;
      case 'variedad':
        return this.variedadId() !== null;
      case 'destino':
        return !!this.destino();
      case 'categoria':
        return this.categoriaId() !== null;
      case 'producto':
        return this.productoId() !== null;
      case 'horas':
        // Regla del negocio: nunca menos de una hora.
        return this.horas() >= 1;
      case 'horno':
        return this.hornoId() !== null;
      case 'turno':
        return this.turnoId() !== null;
      case 'unidad':
        return !!this.unidad();
      case 'cantidad':
        return this.cantidad() > 0 && (!this.esConteo() || Number.isInteger(this.cantidad()));
      default:
        return true;
    }
  });

  protected readonly claseVacio =
    'rounded-2xl border-2 border-dashed border-amber-200 bg-amber-50/60 px-5 py-6 text-center text-sm font-semibold text-amber-800';

  constructor() {
    this.estadoGuardado = this.estadoFormulario();
    protegerRecarga(() => this.cambiosPendientes());
    // Si cambia la categoría o el destino, las elecciones que dependían de
    // ellas pueden dejar de ser válidas: se limpian para no arrastrar datos
    // inconsistentes.
    effect(() => {
      const validos = this.productosFiltrados();
      if (this.productoId() && !validos.some((p) => p.id === this.productoId())) {
        this.productoId.set(null);
      }
    });
    effect(() => {
      const validas = this.categoriasFiltradas();
      if (this.categoriaId() && !validas.some((c) => c.id === this.categoriaId())) {
        this.categoriaId.set(null);
      }
    });
    effect(() => {
      const validas = this.variedadesDeLinea();
      if (this.variedadId() && !validas.some((v) => v.id === this.variedadId())) {
        this.variedadId.set(null);
      }
    });
    effect(() => {
      const validos = this.hornosFiltrados();
      if (this.hornoId() && !validos.some((h) => h.id === this.hornoId())) {
        this.hornoId.set(null);
      }
    });

    // La formula activa del producto se consulta sola: el supervisor solo la
    // visualiza y la orden la copia al crearse (si cabe en el horno).
    effect(() => {
      const productoId = this.productoId();
      const horas = this.horas();
      const numero = ++this.peticionFormula;
      // Solo la papa lleva fórmula de Bodega.
      if (!productoId || !this.usaBodega()) {
        this.formulaActiva.set(null);
        this.cargandoFormula.set(false);
        return;
      }
      this.cargandoFormula.set(true);
      this.formulasPapa.activa(productoId, horas).subscribe({
        next: (formula) => {
          if (numero === this.peticionFormula) {
            this.formulaActiva.set(formula);
            this.cargandoFormula.set(false);
          }
        },
        error: () => {
          if (numero === this.peticionFormula) {
            this.formulaActiva.set(null);
            this.cargandoFormula.set(false);
          }
        },
      });
    });

    const medicion = this.mediciones.iniciar('abrir_nueva_orden');
    forkJoin({
      turnos: this.catalogos.listarTurnos(true, false, medicion.headers),
      categorias: this.catalogos.listarCategorias(true, false, medicion.headers),
      hornos: this.catalogos.listarHornos(true, false, medicion.headers),
      productos: this.catalogos.listarProductos(true, false, medicion.headers),
      // Materias primas para mostrar la asociada a la categoría elegida.
      materiasPrimas: this.catalogos.listarMateriasPrimas(true),
      // Líneas y variedades son opcionales: sin ellas el asistente es el de papa.
      lineas: this.catalogos.listarLineas(medicion.headers).pipe(catchError(() => of([] as Linea[]))),
      variedades: this.catalogos
        .listarVariedades(undefined, true, medicion.headers)
        .pipe(catchError(() => of([] as Variedad[]))),
    }).subscribe({
      next: ({
        turnos,
        categorias,
        hornos,
        productos,
        materiasPrimas,
        lineas,
        variedades,
      }) => {
        this.turnos.set(turnos);
        this.categorias.set(categorias as CategoriaCatalogo[]);
        this.materiasPrimas.set(materiasPrimas);
        this.hornos.set(hornos);
        this.productos.set(productos);
        this.lineas.set(lineas);
        this.variedades.set(variedades);
        this.estadoGuardado = this.estadoFormulario();
        this.cargando.set(false);
        medicion.terminar('ok');
      },
      error: () => {
        this.cargando.set(false);
        medicion.terminar('error');
      },
    });
  }

  // --- Estilos (clases calculadas según selección) -------------------------

  /** Fila de lista de ancho completo (categoría, producto, horno, turno). */
  protected claseFila(seleccionada: boolean): string {
    const base =
      'flex w-full items-center gap-3.5 rounded-2xl border-2 px-4 py-3.5 text-left transition-all ' +
      'duration-150 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-500';
    return seleccionada
      ? `${base} border-marca-500 bg-marca-50/70 shadow-sm ring-4 ring-marca-500/10`
      : `${base} border-slate-200 bg-white hover:border-marca-300 hover:bg-marca-50/30`;
  }

  /** Avatar circular (inicial o emoji) al inicio de cada fila. */
  /** Línea de la orden (o la única con horno) para las miniaturas. */
  protected readonly codigoLinea = computed(() => {
    const elegida = this.lineaSeleccionada();
    if (elegida) return elegida.codigo;
    const conHorno = this.lineasConHorno();
    return conHorno.length === 1 ? conHorno[0].codigo : null;
  });

  /** Miniatura con el ícono de la línea (categorías y productos). */
  protected claseMiniatura(seleccionada: boolean): string {
    const base =
      'grid h-11 w-11 shrink-0 place-items-center rounded-lg border text-base font-extrabold transition-colors duration-150';
    return seleccionada
      ? `${base} border-marca-600 bg-marca-600 text-white`
      : `${base} border-slate-200 bg-slate-50 text-slate-700`;
  }

  protected claseAvatar(seleccionada: boolean): string {
    const base =
      'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-extrabold transition-colors duration-150';
    return seleccionada ? `${base} bg-marca-600 text-white` : `${base} bg-slate-100 text-slate-500`;
  }

  /** Teja grande centrada (destino, unidad). */
  protected claseTeja(seleccionada: boolean): string {
    const base =
      'relative flex flex-col items-center gap-1.5 rounded-2xl border-2 px-4 py-7 text-center transition-all ' +
      'duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-500';
    return seleccionada
      ? `${base} border-marca-500 bg-marca-50/70 shadow-lg shadow-marca-500/10 ring-4 ring-marca-500/10`
      : `${base} border-slate-200 bg-white hover:border-marca-300 hover:bg-marca-50/30 hover:shadow-md`;
  }

  /** Cuadro que enmarca el emoji dentro de la teja grande. */
  protected claseIcono(seleccionada: boolean): string {
    const base =
      'mb-1 flex h-14 w-14 items-center justify-center rounded-2xl text-2xl transition-colors duration-150';
    return seleccionada ? `${base} bg-marca-100` : `${base} bg-slate-100`;
  }

  /** Insignia ✓ en la esquina de la teja seleccionada. */
  protected claseBadge(): string {
    return (
      'absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-marca-600 ' +
      'text-white shadow-sm anim-escala'
    );
  }

  /** Dígitos del 1 al 9 del teclado numérico (el 0 y las acciones van aparte). */
  protected readonly teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  /** Tecla numérica del teclado en pantalla. */
  protected claseTecla(): string {
    return (
      'flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-2xl ' +
      'font-extrabold text-slate-700 shadow-2xs transition hover:border-marca-400 hover:bg-marca-50 ' +
      'hover:text-marca-800 active:scale-95 active:bg-marca-100'
    );
  }

  /** Tecla de acción (borrar): un poco más apagada. */
  protected claseTeclaAccion(): string {
    return (
      'flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 ' +
      'text-slate-500 shadow-2xs transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 active:scale-95'
    );
  }

  /** Indicador circular (radio) al final de cada fila: vacío o con ✓. */
  protected radio(seleccionada: boolean): SafeHtml {
    const html = seleccionada
      ? '<span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca-600 text-white anim-escala">' +
        `<span class="block h-3.5 w-3.5">${this.svgCheck}</span></span>`
      : '<span class="block h-6 w-6 shrink-0 rounded-full border-2 border-slate-300"></span>';
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  /**
   * Monograma de 1 o 2 letras para el avatar de las filas sin emoji: toma la
   * inicial de las dos primeras palabras (así "Papa Hojuela" → "PH" y no
   * todas quedan con la misma letra).
   */
  protected inicial(nombre: string): string {
    const palabras = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
    if (palabras.length === 0) {
      return '·';
    }
    const letras = palabras.slice(0, 2).map((p) => p[0]);
    return letras.join('').toUpperCase();
  }

  // --- Selección en cada paso (avanza sola al elegir para dar fluidez) ------

  protected tieneHorno(lineaId: number): boolean {
    return this.lineasConHorno().some((l) => l.id === lineaId);
  }

  /** Hornos activos de la línea, para mostrarlos en su tarjeta. */
  protected cuantosHornos(lineaId: number): number {
    return this.hornos().filter((h) => h.linea?.id === lineaId).length;
  }


  protected textoUnidades(linea: Linea): string {
    return linea.unidades_orden.map((u) => this.nombreUnidad(u).toLowerCase()).join(' o ');
  }

  protected temaLinea(codigo: string): {
    barra: string;
    icono: string;
    badge: string;
    bordeActivo: string;
  } {
    switch (codigo.toLowerCase()) {
      case 'papa':
        return {
          barra: 'bg-amber-700',
          icono: 'bg-amber-100/70 text-amber-800',
          badge: 'bg-amber-100/70 text-amber-800',
          bordeActivo: 'border-amber-700 ring-amber-600/30',
        };
      case 'platano':
        return {
          barra: 'bg-emerald-700',
          icono: 'bg-emerald-50 text-emerald-700',
          badge: 'bg-emerald-50 text-emerald-700',
          bordeActivo: 'border-emerald-700 ring-emerald-600/30',
        };
      case 'pellet':
        return {
          barra: 'bg-orange-700',
          icono: 'bg-orange-100/70 text-orange-800',
          badge: 'bg-orange-100/70 text-orange-800',
          bordeActivo: 'border-orange-700 ring-orange-600/30',
        };
      case 'extruido':
        return {
          barra: 'bg-yellow-600',
          icono: 'bg-yellow-100/70 text-yellow-800',
          badge: 'bg-yellow-100/70 text-yellow-800',
          bordeActivo: 'border-yellow-600 ring-yellow-500/30',
        };
      case 'trocillo':
        return {
          barra: 'bg-red-700',
          icono: 'bg-rose-50 text-red-700',
          badge: 'bg-rose-50 text-red-700',
          bordeActivo: 'border-red-700 ring-red-600/30',
        };
      case 'nachos':
        return {
          barra: 'bg-amber-600',
          icono: 'bg-orange-50 text-amber-700',
          badge: 'bg-orange-50 text-amber-700',
          bordeActivo: 'border-amber-600 ring-amber-500/30',
        };
      default:
        return {
          barra: 'bg-marca-700',
          icono: 'bg-marca-50 text-marca-700',
          badge: 'bg-marca-50 text-marca-700',
          bordeActivo: 'border-marca-700 ring-marca-600/30',
        };
    }
  }

  protected nombreUnidad(unidad: UnidadSolicitada): string {
    return NOMBRE_UNIDAD[unidad] ?? unidad;
  }

  protected iconoUnidad(unidad: UnidadSolicitada): NombreIcono {
    const iconos: Record<string, NombreIcono> = { kg: 'balanza', canastillas: 'canasta', mojes: 'cuenco', baches: 'barril', bultos: 'caja' };
    return iconos[unidad] ?? 'numero';
  }

  protected ayudaUnidad(unidad: UnidadSolicitada): string {
    if (unidad === 'kg') return 'Cantidad directa';
    if (unidad === 'canastillas') return 'Se convierten a kg';
    return 'Se cuentan enteros';
  }

  private fijarLinea(linea: Linea): void {
    if (this.lineaId() !== linea.id) {
      this.lineaId.set(linea.id);
      this.variedadId.set(null);
    }
    if (!linea.unidades_orden.includes(this.unidad())) {
      this.unidad.set(linea.unidades_orden[0] ?? 'kg');
      this.cantidadTexto.set('0');
    }
  }

  protected elegirLinea(linea: Linea): void {
    if (!this.tieneHorno(linea.id)) return;
    this.fijarLinea(linea);
    this.avanzarPronto();
  }

  protected elegirVariedad(id: number): void {
    this.variedadId.set(id);
    this.avanzarPronto();
  }

  protected elegirDestino(valor: DestinoOrden): void {
    this.destino.set(valor);
    this.avanzarPronto();
  }

  protected elegirCategoria(id: number): void {
    this.categoriaId.set(id);
    this.avanzarPronto();
  }

  protected elegirProducto(id: number): void {
    this.productoId.set(id);
    this.avanzarPronto();
  }

  protected elegirHorno(id: number): void {
    this.hornoId.set(id);
    this.avanzarPronto();
  }

  // --- Horas de producción -------------------------------------------------

  /** Jornadas típicas de planta, para elegir de un toque. */
  protected readonly horasSugeridas = [1, 2, 4, 8];

  protected elegirHoras(valor: number): void {
    this.horas.set(valor);
    this.avanzarPronto();
  }

  /**
   * Sube o baja de a UNA hora completa: en la planta no se programan medias
   * horas. Nunca baja del mínimo de 1.
   */
  protected sumarHoras(delta: number): void {
    this.horas.set(Math.max(1, Math.round(this.horas() + delta)));
  }

  protected claseHora(seleccionada: boolean): string {
    const base =
      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border-2 py-4 transition-all ' +
      'duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-500';
    return seleccionada
      ? `${base} border-marca-500 bg-marca-600 text-white shadow-lg shadow-marca-500/20`
      : `${base} border-slate-200 bg-white text-slate-700 hover:border-marca-300 hover:bg-marca-50/40`;
  }

  protected claseStepperHoras(): string {
    return (
      'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white ' +
      'text-3xl font-extrabold text-slate-600 shadow-2xs transition hover:border-marca-400 hover:bg-marca-50 ' +
      'hover:text-marca-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40'
    );
  }

  protected elegirTurno(id: number): void {
    this.turnoId.set(id);
    this.avanzarPronto();
  }

  protected elegirUnidad(valor: UnidadSolicitada): void {
    this.unidad.set(valor);
    this.cantidadTexto.set('0');
    this.avanzarPronto();
  }

  // --- Cantidad ------------------------------------------------------------

  private fijarNumero(n: number): void {
    // Convierte a texto sin ceros sobrantes: 600 -> "600", 12.5 -> "12.5".
    this.cantidadTexto.set(String(Math.max(0, Math.round(n * 100) / 100)));
  }

  protected sumarCantidad(delta: number): void {
    this.fijarNumero(this.cantidad() + delta);
  }

  protected reiniciarCantidad(): void {
    this.cantidadTexto.set('0');
  }

  /** Al escribir con el teclado físico: solo dígitos y un punto decimal. */
  protected editarTexto(evento: Event): void {
    const bruto = (evento.target as HTMLInputElement).value;
    this.cantidadTexto.set(this.limpiar(bruto));
  }

  /** Teclas del teclado numérico en pantalla. */
  protected tecla(digito: string): void {
    const actual = this.cantidadTexto();
    // Si está en "0", el dígito lo reemplaza (no queda "05").
    const nuevo = actual === '0' ? digito : actual + digito;
    if (nuevo.replace('.', '').length > 9) {
      return; // límite razonable de longitud
    }
    this.cantidadTexto.set(nuevo);
  }

  protected teclaDecimal(): void {
    if (this.esConteo()) return; // mojes, baches y bultos van enteros
    const actual = this.cantidadTexto();
    if (actual.includes('.')) {
      return;
    }
    this.cantidadTexto.set((actual === '' ? '0' : actual) + '.');
  }

  protected borrar(): void {
    const recortado = this.cantidadTexto().slice(0, -1);
    this.cantidadTexto.set(recortado === '' ? '0' : recortado);
  }

  /** Deja solo dígitos y un único punto decimal. */
  private limpiar(valor: string): string {
    let limpio = valor.replace(/[^\d.]/g, '');
    const partes = limpio.split('.');
    if (partes.length > 2) {
      limpio = partes[0] + '.' + partes.slice(1).join('');
    }
    return limpio === '' ? '0' : limpio;
  }

  // --- Navegación ----------------------------------------------------------

  /**
   * Tras elegir en un paso de una sola opción, avanza solo después de un
   * instante corto: el operario alcanza a ver el ✓ y sigue sin tocar otro
   * botón. En cantidad y resumen no auto-avanza.
   */
  private avanzarPronto(): void {
    setTimeout(() => {
      if (this.pasoValido() && this.pasoActual() !== 'resumen' && this.pasoActual() !== 'cantidad') {
        this.continuar();
      }
    }, 220);
  }

  protected continuar(): void {
    if (!this.pasoValido()) {
      return;
    }
    if (this.indicePaso() < this.totalPasos() - 1) {
      this.indicePaso.update((i) => i + 1);
      this.subirArriba();
    }
  }

  protected atras(): void {
    if (this.indicePaso() > 0) {
      this.indicePaso.update((i) => i - 1);
      this.subirArriba();
    }
  }

  private subirArriba(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected crear(): void {
    if (this.enviando()) return;
    const datos: OrdenGuardar = {
      turno_id: this.turnoId()!,
      horno_id: this.hornoId()!,
      categoria_id: this.categoriaId()!,
      producto_id: this.productoId()!,
      destino: this.destino(),
      unidad_solicitada: this.unidad(),
      cantidad_kg: this.unidad() === 'kg' ? this.cantidad() : null,
      cantidad_canastillas: this.unidad() === 'canastillas' ? this.cantidad() : null,
      horas_produccion: this.horas(),
    };
    // Campos nuevos (V21): solo viajan cuando aplican, el cuerpo de papa no cambia.
    if (this.esConteo()) {
      datos.cantidad_unidades = this.cantidad();
    }
    if (this.variedadId() !== null) {
      datos.variedad_id = this.variedadId();
    }

    this.enviando.set(true);
    this.ordenes.crear(datos).subscribe({
      next: (orden) => {
        this.estadoGuardado = this.estadoFormulario();
        this.enviando.set(false);
        this.avisos.exito(`Orden ${orden.numero_orden} creada.`);
        void this.router.navigate(['/ordenes', orden.id]);
      },
      error: () => this.enviando.set(false),
    });
  }
}
