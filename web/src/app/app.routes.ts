import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { unsavedChangesGuard } from './shared/side-panel';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'callback',
    loadComponent: () => import('./features/auth/callback.page').then((m) => m.CallbackPage),
  },
  {
    path: 'workspace',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/workspace/workspace.page').then((m) => m.WorkspacePage),
  },
  {
    path: 'users',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/users/users.page').then((m) => m.UsersPage),
  },
  {
    path: 'structure',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/structure.page').then((m) => m.StructurePage),
  },
  {
    path: 'assets/intake',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/asset-intake.page').then((m) => m.AssetIntakePage),
  },
  {
    path: 'assets',
    runGuardsAndResolvers: 'always',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/assets.page').then((m) => m.AssetsPage),
  },
  {
    path: 'published-assets',
    pathMatch: 'full',
    redirectTo: ({ queryParams }) =>
      inject(Router).createUrlTree(['/assets/intake'], { queryParams }),
  },
  {
    path: 'transfers',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/transfers.page').then((m) => m.TransfersPage),
  },
  {
    path: 'tickets',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/tickets.page').then((m) => m.TicketsPage),
  },
  {
    path: 'inventories',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/inventories.page').then((m) => m.InventoriesPage),
  },
  {
    path: 'reports',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/reports.page').then((m) => m.ReportsPage),
  },
  {
    path: 'disposals',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/disposals.page').then(m => m.DisposalsPage),
  },
  { path: '**', redirectTo: '' },
];
